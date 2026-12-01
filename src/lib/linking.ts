import { tagLabel } from './tags'
import type { Project, Tag } from './types'

// A project and everything in it share one colour (see docs/ARCHITECTURE.md). In code a colour
// is a "tag".
// - The project leads. Whatever joins a coloured project takes its colour.
// - Joining a project without a colour gives it yours, and so the rest of it.
// - Changing the colour of something in a project changes the project's, and so everything's.
// When that changes the colour of things other than the one you're acting on, or overrides a
// colour you chose, the app asks first (`ask`, with the words for it in `question`).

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

/** Something with the colour `itemTag` joins `project`. */
export function planJoin(project: Linked, itemTag: Tag): Plan {
  if (project.tag) {
    if (project.tag === itemTag) return { kind: 'plain' }
    return { kind: 'item', tag: project.tag, ask: itemTag !== null }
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

const named = (tag: Tag) => (tag ? tagLabel(tag).toLowerCase() : 'no colour')

/** The words for the question a plan asks. `what` is "This conversation" or "This event". */
export function question(plan: Plan, project: Linked, what: string, itemTag: Tag = null) {
  if (plan.kind === 'item') {
    const change = itemTag && itemTag !== plan.tag ? `goes from ${named(itemTag)} to ${named(plan.tag)}` : `turns ${named(plan.tag)}`
    return {
      title: `Take ${project.name}’s colour?`,
      body: `${project.name} is ${named(plan.tag)}, and everything in a project shares its colour. ${what} ${change}.`,
      confirm: `Add as ${named(plan.tag)}`,
    }
  }
  const tag = plan.kind === 'project' ? plan.tag : null
  const others = othersThan(project, tag, itemTag).map(named).join(', ')
  return {
    title: tag ? `Make all of ${project.name} ${named(tag)}?` : `Take ${project.name}’s colour off?`,
    body: tag
      ? `Everything in a project shares its colour, so ${project.name} and all its mail and events turn ${named(tag)}${others ? ` (some are ${others} now)` : ''}.`
      : `Everything in a project shares its colour, so all its mail and events lose theirs too.`,
    confirm: tag ? `Make all ${named(tag)}` : 'Remove colours',
  }
}
