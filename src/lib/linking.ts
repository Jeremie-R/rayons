import { tagLabel } from './tags'
import type { Project, Tag } from './types'

// A project and everything in it share one tag (see docs/ARCHITECTURE.md):
// - The project leads. Whatever joins a tagged project takes its tag (and an event loses a
//   colour of its own).
// - Joining an untagged project with a tag gives that tag to the project, and so to the rest.
// - Re-tagging something that's in a project re-tags the project, and so everything in it.
// When that changes the tag of things other than the one you're acting on, or overrides a tag
// you chose, the app asks first (`ask`, with the words for it in `question`).

export type Plan =
  /** Nothing else to align: do just what was asked. */
  | { kind: 'plain' }
  /** The thing takes the project's tag. */
  | { kind: 'item'; tag: Tag; ask: boolean }
  /** The project takes this tag, and everything in it does too. */
  | { kind: 'project'; tag: Tag; ask: boolean }

type Linked = Pick<Project, 'name' | 'tag' | 'tags'>

/** Tags in the project other than `except` (what would change if the whole project took `tag`). */
const othersThan = (project: Linked, tag: Tag, except: Tag = null) =>
  [...new Set([...(project.tag ? [project.tag] : []), ...project.tags])].filter((t) => t !== tag && t !== except)

/** Something tagged `itemTag` (with a colour of its own, for an event) joins `project`. */
export function planJoin(project: Linked, itemTag: Tag, hasColour = false): Plan {
  if (project.tag) {
    if (project.tag === itemTag && !hasColour) return { kind: 'plain' }
    return { kind: 'item', tag: project.tag, ask: (itemTag !== null && itemTag !== project.tag) || hasColour }
  }
  if (!itemTag) return { kind: 'plain' }
  return { kind: 'project', tag: itemTag, ask: othersThan(project, itemTag).length > 0 }
}

/** Something in `project`, tagged `from`, is re-tagged `to`. */
export function planRetag(project: Linked, from: Tag, to: Tag): Plan {
  if (from === to) return { kind: 'plain' }
  const others = othersThan(project, to, from)
  if (project.tag === to && others.length === 0) return { kind: 'plain' }
  return { kind: 'project', tag: to, ask: project.tag !== null || others.length > 0 }
}

/** The project itself is re-tagged `to`. */
export function planProjectTag(project: Linked, to: Tag): Plan {
  if (project.tag === to) return { kind: 'plain' }
  // Taking the tag off takes it off everything inside: worth a question when there's any.
  const ask = to === null ? project.tags.length > 0 : othersThan(project, to, project.tag).length > 0
  return { kind: 'project', tag: to, ask }
}

const named = (tag: Tag) => (tag ? `“${tagLabel(tag)}”` : 'no tag')

/** The words for the question a plan asks. `what` is "This conversation" or "This event". */
export function question(plan: Plan, project: Linked, what: string, itemTag: Tag = null, hasColour = false) {
  if (plan.kind === 'item') {
    const change = itemTag && itemTag !== plan.tag ? `goes from ${named(itemTag)} to ${named(plan.tag)}` : `becomes ${named(plan.tag)}`
    return {
      title: `Take ${project.name}’s tag?`,
      body: `${project.name} is tagged ${named(plan.tag)}, and everything in a project shares its tag. ${what} ${change}${hasColour ? ' and loses its own colour' : ''}.`,
      confirm: `Add as ${tagLabel(plan.tag)}`,
    }
  }
  const tag = plan.kind === 'project' ? plan.tag : null
  const others = othersThan(project, tag, itemTag).map(named).join(', ')
  return {
    title: tag ? `Tag all of ${project.name} ${named(tag)}?` : `Remove ${project.name}’s tag?`,
    body: tag
      ? `Everything in a project shares its tag, so ${project.name} and all its mail and events become ${named(tag)}${others ? ` (some are ${others} now)` : ''}. Events lose any colour of their own.`
      : `Everything in a project shares its tag, so all its mail and events lose theirs too.`,
    confirm: tag ? `Tag all ${tagLabel(tag)}` : 'Remove tags',
  }
}
