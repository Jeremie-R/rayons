import { TAGS, type EventColour, type Project, type Tag, type TagId } from './types'

export const TAG_INFO: Record<TagId, { label: string; meaning: string }> = {
  admin: { label: 'admin', meaning: 'Bills, contracts, banks, appointments: the paperwork of life.' },
  event: { label: 'event', meaning: 'Something that happens at a time: invitations, bookings, tickets, deliveries.' },
  buy: { label: 'buy', meaning: 'Orders, receipts, shipping updates and things you plan to buy.' },
  knowledge: { label: 'knowledge', meaning: 'Things to read or keep: newsletters, course material, references.' },
}

export const tagLabel = (tag: Tag) => (tag ? TAG_INFO[tag].label : 'no tag')

export const COLOUR_LABELS: Record<EventColour, string> = { yellow: 'Yellow', red: 'Red', purple: 'Purple', sky: 'Light blue' }

/** A project's colour: its own tag, or else the first tag of what's in it. */
export const projectTag = (project: Pick<Project, 'tag' | 'tags'>): Tag => project.tag ?? project.tags[0] ?? null

/** Its own tag first, then the tags of its mail and events. */
export const projectTags = (project: Pick<Project, 'tag' | 'tags'>): TagId[] =>
  project.tag ? [project.tag, ...TAGS.filter((tag) => tag !== project.tag && project.tags.includes(tag))] : TAGS.filter((tag) => project.tags.includes(tag))
