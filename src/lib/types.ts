// The Rayons object model. See docs/ARCHITECTURE.md for where each piece is stored.
//
// Mail threads and calendar events live in Google; Rayons reads and writes them there.
// Projects, their notes and uploaded files live in Supabase. A thread or event joins a
// project through a Gmail label or a private event property, so Google stays the record.

/**
 * Colours: the one way to mark mail, events and projects (each has one, or none). They carry no
 * fixed meaning; what a colour stands for is up to you. In Gmail a colour is a label
 * "Rayons/<Colour>"; on an event it is Google Calendar's own event colour. A project and
 * everything in it share one colour (lib/linking). In the code a colour is still called a tag.
 */
export const TAGS = ['pink', 'blue', 'coral', 'mint', 'yellow', 'red', 'purple', 'sky'] as const
export type TagId = (typeof TAGS)[number]
export type Tag = TagId | null

export interface Person {
  name: string
  email: string
}

export interface Attachment {
  id: string
  messageId: string
  filename: string
  mimeType: string
  size: number
}

export interface Message {
  id: string
  threadId: string
  from: Person
  to: Person[]
  cc: Person[]
  /** ISO date-time. */
  date: string
  snippet: string
  /** Plain-text body (always present, derived from HTML when the mail only has HTML). */
  text: string
  /** Raw HTML body when the mail has one. Sanitised and sandboxed before display. */
  html?: string
  attachments: Attachment[]
  /** Message-ID header, used to thread replies. */
  messageIdHeader?: string
  references?: string
}

/** The fields shown in a mail list. */
export interface ThreadSummary {
  id: string
  subject: string
  snippet: string
  /** Who the latest message is from. */
  from: Person
  /** Who the latest message went to (shown in Sent). */
  to: Person[]
  /** ISO date-time of the latest message. */
  date: string
  unread: boolean
  /** Not in the inbox any more. */
  archived: boolean
  spam: boolean
  tag: Tag
  projectId: string | null
  messageCount: number
  hasAttachments: boolean
  /** Sender offers a one-click or mailto unsubscribe. */
  canUnsubscribe: boolean
  /** Gmail's change number for the conversation: when it hasn't moved, nothing in it changed. */
  historyId?: string
}

/** What the server sends for a conversation the browser already has, unchanged. */
export interface UnchangedThread {
  id: string
  historyId: string
  unchanged: true
}

export interface Thread extends ThreadSummary {
  messages: Message[]
}

export type MailBox = 'inbox' | 'archived' | 'spam' | 'sent'

export interface ThreadQuery {
  box: MailBox
  tag?: TagId | 'all'
  projectId?: string
  search?: string
}

export interface CalendarInfo {
  id: string
  name: string
  color: string
  primary: boolean
  canEdit: boolean
}

export interface CalendarEvent {
  /** Unique across calendars: `${calendarId}|${eventId}`. */
  id: string
  calendarId: string
  title: string
  /**
   * Timed events: ISO date-time with offset. All-day events: `YYYY-MM-DD`, with `end`
   * exclusive (the day after the last day), as Google stores them.
   */
  start: string
  end: string
  allDay: boolean
  location: string
  description: string
  tag: Tag
  projectId: string | null
  /** The mail conversation this event came from or belongs with, with or without a project. */
  threadId: string | null
  /** Opens the event in Google Calendar. */
  link?: string
  /** False for events you were invited to and can't move. */
  canEdit: boolean
  /** Its picture: a theme picked by hand, 'none', or null to choose from the title. */
  art?: string | null
  /**
   * A birthday or other yearly date. Google keeps these apart from ordinary events: only the
   * colour can change here, and they are removed as a whole series, never one year.
   */
  birthday?: {
    /** The yearly series, as an event id. */
    seriesId: string
    /** Its contact's page in Google Contacts, where the date itself is kept. */
    contactLink?: string
  }
}

export type EventDraft = Pick<CalendarEvent, 'title' | 'start' | 'end' | 'allDay' | 'location' | 'description' | 'tag' | 'projectId' | 'threadId' | 'art'> & {
  calendarId?: string
}

export interface Project {
  id: string
  name: string
  notes: string
  status: 'active' | 'archived'
  createdAt: string
  updatedAt: string
  archivedAt: string | null
  /** The project's colour, shared by everything in it. */
  tag: Tag
  /** Rolled up from the colours of its threads and events (never set by hand). */
  tags: TagId[]
  /** Unread mail in this project. Shown on archived projects as "there's news". */
  unreadCount: number
}

/** A short note, like a sticky note: kept in Rayons (Supabase). */
export interface Note {
  id: string
  title: string
  /** The editor's HTML; older notes are plain text (lib/html reads both). */
  body: string
  /** Its colour; in a project, the project's (lib/linking). */
  tag: Tag
  projectId: string | null
  pinned: boolean
  createdAt: string
  updatedAt: string
}

export type NoteDraft = Pick<Note, 'title' | 'body' | 'tag' | 'projectId' | 'pinned'>

/** A key an outside assistant uses to read (and maybe edit) projects and notes (api/assistant). */
export interface AssistantKey {
  id: string
  name: string
  /** The key's first characters ("ray_Ab12"), to recognise it. */
  hint: string
  /** Off: read only. */
  canEdit: boolean
  createdAt: string
  lastUsed: string | null
}

export interface ProjectFile {
  id: string
  projectId: string
  name: string
  size: number
  mimeType: string
  /** Uploaded to the project, or an attachment of one of its mails. */
  source: 'upload' | 'mail'
  createdAt: string
  /** For mail attachments. */
  messageId?: string
  attachmentId?: string
}

export interface Draft {
  to: Person[]
  cc: Person[]
  bcc?: Person[]
  subject: string
  /** Plain text, always sent alongside the HTML for mail programs that want it. */
  text: string
  /** The message as written in the editor. Pasted pictures are data: URLs; they are sent as inline parts. */
  html?: string
  /** Replying in a thread. */
  threadId?: string
  /** Files sent along with the message (not pictures in the text, which travel inside `html`). */
  attachments?: OutgoingFile[]
}

/** A file attached to a message being written. */
export interface OutgoingFile {
  filename: string
  mimeType: string
  size: number
  /** The file's bytes, in base64. */
  data: string
}

/** Someone you can write to: from Google Contacts, or remembered from mail you read and wrote. */
export interface Contact {
  email: string
  name: string
  source: 'google' | 'mail'
  photo?: string | null
  /** Times you wrote to them, and opened a conversation with them in it. */
  sent: number
  seen: number
  /** ISO date-time. */
  lastSeen: string
}

export interface Account {
  email: string
  name: string
  picture?: string
}
