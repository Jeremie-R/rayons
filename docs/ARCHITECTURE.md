# Architecture

## The model

| Object | Lives in | Holds | Links |
|---|---|---|---|
| Mail thread | Gmail | subject, messages, read/unread, archived, spam | one colour, 0–1 project |
| Calendar event | Google Calendar | title, time, place, notes | one colour, 0–1 project, 0–1 mail thread |
| Project | Supabase | name, notes, one colour, active/archived | 0–many threads, events, files |
| File | Supabase Storage, or a Gmail attachment | the file | one project |
| Note | Supabase (`notes`) | title, text, pinned | one colour, 0–1 project |
| Colour | fixed set of 8, nameless | pink, blue, coral, mint, yellow, red, purple, light blue; or none | threads, events, notes and projects |
| Contact | Supabase | name, address, photo, how often you wrote to / heard from them | suggestions in To, Cc, Bcc |

Colours carry no fixed meaning: what one stands for is up to the person. (They replaced four
named tags, admin, event, buy and knowledge, which became pink, blue, coral and mint. In the
code a colour is still called a tag.)

Notes are Keep-like sticky notes, kept in Supabase (Google Keep's API is only open to Workspace
accounts). They follow the same colour rule as mail and events.

The home screen (`/`) gathers what's next: upcoming events, unread mail, recent projects and
pinned notes, from the same cached lists the other screens use.

"Top of mind" on the home page (`src/lib/brief.ts`, `src/screens/Brief.tsx`) is written by, in
order: Claude, when the person added their own Anthropic API key in Settings → Summary
(`src/lib/claude.ts`, Claude Haiku 5.5 at low effort); otherwise a model on the device; otherwise
nobody, and the section isn't shown. The key is the one secret the browser holds on purpose: it
is the person's own, kept in localStorage on that device, sent only to Anthropic (the SDK's
browser mode), never to `server/` or Supabase. With a key, the material below goes to Anthropic.
On the device, the model is asked, with instructions, to say what is going on (who
wrote, what they ask, what is due, how things connect), not to sum up: Chrome's Prompt API
(`LanguageModel`) on desktop, or Gemini Nano's Prompt API through ML Kit in the Android app
(`BriefPlugin.java`). Where only a summarizer exists (Chrome's Summarizer, ML Kit's summarizer), it
sums up the same material without the instructions. It reads, most important first: unread mail
(the text of the latest message, quoted history left out), today's events, mail read but kept in
the inbox (to think about or follow up), the rest of the week, recent projects and pinned notes.
Nothing is sent anywhere. Without a model the section isn't shown; when the model can't write, a
plain digest stands in. The last summary is kept in localStorage and rewritten only when what it
reads changes.

A project and everything in it share one colour (`src/lib/linking.ts`):
- The project leads: a thread or event that joins a coloured project takes its colour.
- Something coloured joining a project without one gives the project its colour, and so the rest.
- Changing the colour of anything in a project changes the project's and everything in it; so
  does changing the project's own colour. The server does this in one call (`api/projects` `setTag`), changing only
  the threads and events that differ.
- When that would change other things' colours, or override one you picked, the app asks first.
The rolled-up `tags` (colours of what's in it, never set by hand) still show in the list after the
project's own, since older projects may still hold mixed colours until something changes.

## Google is the record

Rayons doesn't copy mail or events. It stores links *in Google*:

| In Rayons | In Google |
|---|---|
| Colour of a thread | Gmail label `Rayons/<Colour>` (`Rayons/Pink`…; the old `Rayons/admin`… labels are renamed in place the first time, so mail and Gmail filters keep them) |
| Thread in a project | Gmail label `Rayons/Projects/<project name>` (label id kept on the project row) |
| Colour of an event | the event's own `colorId` (pink 4 Flamingo, blue 1 Lavender, coral 6 Tangerine, mint 2 Sage, yellow 5 Banana, red 11 Tomato, purple 3 Grape, light blue 7 Peacock; Blueberry and Basil read as blue and mint, Graphite as none). The old `rayonsTag` property is read until the event is next saved |
| Project or mail on an event | private extended properties `rayonsProject`, `rayonsThread` on the event |
| Unread, archived, spam, trash | Gmail's own `UNREAD`, `INBOX`, `SPAM`, `TRASH` |

Why:
- Nothing to keep in sync, so nothing gets out of sync. Change a label in Gmail and Rayons sees it.
- Gmail filters can tag and file mail for you (a filter that adds `Rayons/Coral` to receipts, say).
- If you stop using Rayons, your organisation is still there in Gmail.
- Private extended properties stay on *your* copy of an event, even one someone else organised.

The cost: every screen asks Google, so lists take a few hundred milliseconds, and there are no notifications yet. When that starts to hurt, the next step is a cache table in Supabase fed by Gmail push notifications (`users.watch` through Pub/Sub) and Calendar sync tokens. The screens wouldn't change; only `liveBackend` would.

When a mail joins or leaves a project, the events linked to it follow (unless one was put in another project on purpose): `followThreadProject` in `server/calendar.ts`.

Writing: the composer and project notes share one editor (TipTap, `src/components/RichEditor.tsx`, loaded on demand). It writes HTML and takes Markdown as you type. Mail goes out as multipart/alternative (text and HTML); pictures pasted into it are made smaller in the browser and sent as inline parts (`cid:`), like Gmail. Other files (the paperclip, or dropped onto the text) go as attachments around it all (multipart/mixed). Everything travels inside one request, so attached files can add up to 3 MB (Vercel takes 4.5 MB, and base64 adds a third). Opening an attachment (or a project's file) goes through `src/files/FileViewer.tsx`: on desktop PDFs and pictures open in a new tab; on phones they open full screen inside Rayons (PDFs drawn by pdf.js, loaded on demand; its fonts and decoders are copied to `assets/pdfjs-<version>/` by `vite.config.ts`). Contacts come from Google (People API: saved contacts and "other contacts", imported on request) and from mail you open or write (`remember_contacts` in Supabase). Sender pictures: a contact's photo, else the domain's BIMI logo or site icon from `api/logo` (public, cached a week), else the first letter.

Birthdays (Google's `eventType: birthday`, mostly from Google Contacts) are not ordinary events: Google refuses our private properties and removing a single year, so they open without Edit, take a colour as a series, and are removed as a series (`CalendarEvent.birthday`).

An event can belong with a mail without any project (an invitation, a booking): it carries the thread id, and the conversation shows those events in a small calendar rail. "New event from this mail" takes its title from the subject and its date from the first date written in the mail, when there is one (`src/lib/guessDate.ts`).

Speed: the browser keeps recent lists and conversations on the device (localStorage, live accounts only, cleared on sign-out) and shows them at once while fresh ones load; archive, trash and spam take the row out of the list before the server answers; hovering a row, and the conversations either side of the open one, load ahead. On the server, inbox rows come from one Gmail batch request rather than one request each, the sign-in token is checked locally against Supabase's published keys, and every api/ response carries a `Server-Timing` header (auth, account, list, threads, total) to see where time goes.

Staying under Gmail's limits (about 250 quota units per person per second; reading a conversation costs 10): the server paces its own calls below 200 units a second and honours `Retry-After` when Google pushes back (`spend` in `server/google.ts`). Lists send the change numbers (`historyId`) of conversations the browser already has, and only changed ones are read again, so a refresh where nothing moved costs 10 units instead of about 310. In the browser, changes to mail go one at a time and retry quietly if Google is busy; lists and project numbers refresh once, shortly after a burst of actions; rows load ahead only when the pointer rests on them, one at a time.

Changes still on their way to Gmail are counted in `src/data/sync.ts`: a grey cloud appears (rail on desktop, above the tab bar on phones) only when a change has waited more than 0.6 s, a change that fails after its retries turns it into a warning with "Try again", and closing the page while changes are pending asks first.

Projects keep two numbers from Google so the project list loads instantly: the rolled-up `tags` and `unread_count`. The server refreshes them after a change and every few minutes when the list is open (`server/projects.ts`).

## Behaviour decided in the spec

From the object model doc, and the answers in it:
- Colours are a closed set of eight with no names, one (or none) per thread, event or project.
- The mail client stays a mail client: a thread in a project still shows in the inbox and its colour.
- Archiving a project archives its mail. Archiving mail never archives a project. New mail in an archived project doesn't reopen it; the project shows "n new" in the archived list.
- Mail attachments and uploaded files appear together in the project's files. An event needs a project to hold files.
- A thread in a project shows a strip ("House move · next: Furniture delivery…") that opens the project page with that thread selected. An event in a project shows the project at the top of its editor.

Still open (next steps):
- Turn "here is an event you're attending" mail into events, and so into projects (invitations and `.ics` first).
- Merge two projects.
- Reply with a file from the project, or upload one.
- Several Google accounts per person (the tables allow it; the screens assume one).
- Dragging events to move them; notifications; offline.

## Sign-in and tokens

```
Browser ──(1) authorization code + PKCE──▶ Google consent (our domain on it)
Browser ◀─(2) one-time code at /auth/callback
Browser ──(3) code──▶ api/google/connect ──▶ Google token endpoint (with client secret)
                          │  refresh token → AES-256-GCM → google_tokens
                          │  ID token → Supabase signInWithIdToken
Browser ◀─(4) Supabase session
Browser ──(5) Bearer <Supabase JWT>──▶ api/gmail, api/calendar, api/projects ──▶ Google APIs
```

- The client secret and Google tokens never reach the browser. Tokens are encrypted with `TOKEN_ENCRYPTION_KEY` before they're stored; `google_tokens` has row-level security on and no policies, so only the server's secret key can read it.
- Scopes: `gmail.modify` (read, label, archive, send; not permanent delete), `calendar.events`, `calendar.calendarlist.readonly`.
- If Google refuses the refresh token (access revoked, password changed, 7-day expiry in testing mode), the account is marked `reconnect` and the app shows a "Sign in again" bar.

## Assistant access

The person can let their own AI assistant read their projects and notes (Settings → Assistant,
`src/screens/AssistantPanel.tsx`). Mail, events and Google tokens are never part of it.

- Keys look like `ray_…`. `api/assistant-keys` (signed in) makes, names, limits and revokes them;
  a new key is shown once and only its SHA-256 is kept (`assistant_keys`, server-only like
  `device_tokens`). Each key is read-only unless "Allow editing" is on; it shows when it was last used.
- `api/assistant` (`server/assistant.ts`) answers `Authorization: Bearer ray_…`: list and get
  projects; list, get and search notes; with an editing key, create and change projects and notes
  (no deleting). Writes with a read-only key get 403; a revoked key gets 401. Every query is
  filtered by the key's owner. Responses allow any origin (keys travel in a header, not cookies).
- `/api/assistant/openapi.json` (no key) describes it in OpenAPI 3.1 for the assistant to import.
- Notes are stored as the editor's HTML. The API reads them as Markdown (or `format=text|html`)
  and asks for Markdown (`WRITE_MARKDOWN`); simple HTML is understood too. Either becomes that HTML
  (`toEditorHtml` in `server/markdown.ts`). `src/lib/html.ts` tidies what is already stored: old
  plain-text notes, and HTML that was saved as text. Checklists are TipTap task lists. A note put in a coloured
  project takes its colour; renaming a project also renames its Gmail label.
- One function serves every path: `vercel.json` rewrites `/api/assistant/*` to it, and the dev
  server falls back to the nearest `api/` file up the path.

## Mail safety

- HTML mail is sanitised with DOMPurify, then shown in an `<iframe sandbox>` without `allow-scripts`. Links open in a new tab; styles in the mail are dropped.
- Attachments download as blobs; HTML-ish types are served as `application/octet-stream`.
- One-click unsubscribe (RFC 8058) is sent by the server only to public `https` addresses; otherwise the app opens the unsubscribe page or `mailto:` for you to finish.

## Front end

- `src/data/backend.ts` is the only thing screens talk to. `demoBackend` (in-browser, seeded by `demoSeed.ts`) and `liveBackend` implement it, so every screen works without an account and the demo is a real test of the UI.
- `src/data/store.tsx`: `useQuery(key, fetcher)` plus `invalidate(prefix)`. Keys are listed in `keys`.
- Layout: a 64px rail, a 352px list and a detail pane from 720px up; below that one pane at a time with a tab bar. Desktop follows the Figma file; the phone layout is our proposal.
- Illustrations are drawn in code: `src/components/art.tsx` (shapes and people) and `src/components/cubist.tsx` (the cubist set, chosen in Settings → Appearance and kept on the device, `src/lib/artStyle.ts`). Lines are contours through hand-placed points (`src/lib/strokes.ts`), not SVG displacement filters, which leave jagged edges. Event pictures follow the same choice (`src/calendar/EventArt.tsx`, `src/calendar/CubistEvents.tsx`).
- Styles are plain CSS with tokens in `src/styles/tokens.css`. Contrast changes from the Figma file are listed at the top of that file.
