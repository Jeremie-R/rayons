import { TAGS, type Project, type Tag, type TagId } from './types'

/** A colour's name, for screen readers, tooltips and menus. */
export const TAG_NAMES: Record<TagId, string> = {
  pink: 'Pink',
  blue: 'Blue',
  coral: 'Coral',
  mint: 'Mint',
  yellow: 'Yellow',
  red: 'Red',
  purple: 'Purple',
  sky: 'Light blue',
}

export const tagLabel = (tag: Tag) => (tag ? TAG_NAMES[tag] : 'No colour')

/** A project's colour: its own tag, or else the first tag of what's in it. */
export const projectTag = (project: Pick<Project, 'tag' | 'tags'>): Tag => project.tag ?? project.tags[0] ?? null

/** Its own tag first, then the tags of its mail and events. */
export const projectTags = (project: Pick<Project, 'tag' | 'tags'>): TagId[] =>
  project.tag ? [project.tag, ...TAGS.filter((tag) => tag !== project.tag && project.tags.includes(tag))] : TAGS.filter((tag) => project.tags.includes(tag))
