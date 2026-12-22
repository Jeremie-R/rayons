<div align="center">

<img src="docs/screenshots/hero.jpg" alt="Rayons: the inbox on a computer with a mail open and linked to its project, and the home screen on a phone with a summary of what's going on" width="100%">

# Rayons

**Your mail, calendar and notes, organised around what you're working on.**<br>
A calm layer on top of Gmail and Google Calendar, for the house move, the class, the trip, and everything in between.

**[Open Rayons →](https://rayons.app.roberrini.com)** · **[Get the Android app](https://github.com/Jeremie-R/rayons/releases/latest)**

Free and open source · Works in any browser · Your mail stays in Gmail

</div>

---

Your inbox knows about the lease, the delivery and the key handover. Your calendar knows about the move. Your notes know the van is booked for Saturday. But none of them know they're all about the same thing.

Rayons puts them together. Make a **project** for each thing in your life, and the mail, events, files and notes that belong to it gather in one place. Nothing moves out of Google: Rayons reads Gmail and Google Calendar as they are, and everything you do in Rayons is written back there.

## Start the day knowing what's going on

Home shows what needs you: a short **Top of mind** note, what's coming up this week, your unread mail, your projects and pinned notes.

Top of mind actually reads your mail and calendar. It says who wrote, what they ask and when things are due, and notices when a mail is about an upcoming event. It's written by a model **on your device** when there is one (Gemini Nano on recent Android phones, the model built into Chrome on desktop), or by **Claude** with your own Anthropic key. Without either, nothing is sent anywhere and the section stays hidden.

<p align="center">
  <img src="docs/screenshots/desktop-home.jpg" alt="Home on desktop: Top of mind, coming up, unread mail, projects and pinned notes" width="100%">
</p>

## One place for each project

A project gathers everything about one thing: its **events** on a timeline, its **mail**, its **files** (uploaded, or attached to its mail) and its **notes**, plus an Overview for the longer thinking.

Add a conversation or an event to a project with one key. A project and everything in it share one colour, so a glance at your inbox or calendar tells you what each thing belongs to. Projects are Gmail labels too, so they still make sense in Gmail, and Gmail filters can file mail into them for you.

<p align="center">
  <img src="docs/screenshots/desktop-project.jpg" alt="The House move project: its events on a timeline and its notes" width="100%">
</p>

## Mail that stays out of your way

Unread first, then the rest. Filter by colour, search, archive, reply, unsubscribe in one tap, translate a mail into your language with <kbd>t</kbd>, and see at a glance which project a conversation belongs to and what's next in it.

Mail you've read but kept in the inbox stays there as something to think about. Rayons treats it that way, in the inbox and in Top of mind.

<p align="center">
  <img src="docs/screenshots/desktop-inbox.jpg" alt="The inbox with a mail open, linked to the House move project and its next event" width="100%">
</p>

## Your Google Calendar, in colour

Schedule, day, week, month and year views. Create or change an event and it changes in Google Calendar, colour included. Links in an event (a video call, a ticket, a document) become chips you can tap.

<p align="center">
  <img src="docs/screenshots/desktop-calendar.jpg" alt="The calendar's week view with colourful events" width="100%">
</p>

## Notes, like sticky notes

Quick notes in a colourful grid. Pin the ones you need often, give a note a colour, attach it to a project, and paste a link to make it a chip. Pinned notes show on Home.

<p align="center">
  <img src="docs/screenshots/desktop-notes.jpg" alt="Notes in a masonry grid: pinned first, each in its colour, some linked to a project" width="100%">
</p>

## Made for your phone too

On a phone, Rayons is a proper app: a tab bar, pull to refresh, light and dark themes, attached PDFs and pictures that open right there, and pinch to zoom on wide newsletters.

<p align="center">
  <img src="docs/screenshots/phone-home.jpg" alt="Home on a phone" width="200">
  <img src="docs/screenshots/phone-inbox.jpg" alt="The inbox on a phone" width="200">
  <img src="docs/screenshots/phone-thread.jpg" alt="A mail on a phone, linked to its project" width="200">
</p>
<p align="center">
  <img src="docs/screenshots/phone-calendar.jpg" alt="The calendar's schedule on a phone" width="200">
  <img src="docs/screenshots/phone-project.jpg" alt="A project on a phone" width="200">
  <img src="docs/screenshots/phone-notes.jpg" alt="Notes on a phone" width="200">
</p>

### The Android app

The Android app adds three **home-screen widgets** in your phone's own colours: unread mail, today's events with arrows to step through them, and a small star with the unread count (a sun when there's none). Tap one and Rayons opens on that page.

1. On your phone, download the APK from the **[latest release](https://github.com/Jeremie-R/rayons/releases/latest)**. It needs Android 8 or newer.
2. Open it and allow installing from your browser when Android asks.
3. Sign in with Google, then add the widgets: touch and hold an empty spot on your home screen, then **Widgets → Rayons**.

## Fast with a keyboard

Every action has a shortcut: <kbd>j</kbd> / <kbd>k</kbd> to move through mail, <kbd>e</kbd> to archive, <kbd>r</kbd> to reply, <kbd>p</kbd> to add to a project, <kbd>g</kbd> <kbd>c</kbd> for the calendar, <kbd>⌘</kbd> <kbd>K</kbd> for the command bar. Press <kbd>?</kbd> anywhere to see them all.

## Your data stays yours

- **Nothing is copied.** Mail and events are read from Google each time. A colour is a Gmail label or a Calendar event colour, and a project is a Gmail label (`Rayons/Projects/House move`), so it all still makes sense in Gmail.
- **Only what Rayons adds is stored:** projects, notes, uploaded files and your contacts list, in a private database.
- **Your Google access is encrypted** and only ever used by Rayons' server to talk to Google on your behalf.
- **Summaries stay on your device**, unless you choose to add your own Claude key.
- **Your assistant sees only what you allow.** Give your own AI assistant a key to read your projects and notes (editing is a separate switch); mail and events are never shared, and keys can be revoked any time.

[Privacy policy](https://rayons.app.roberrini.com/privacy.html)

## Try it

**[Open Rayons](https://rayons.app.roberrini.com)** and choose **Try the demo** to look around with made-up mail, events and projects (the ones in these pictures), kept in your browser. Or **Continue with Google** to use your own.

Rayons is a personal project that isn't verified by Google yet. When you sign in, Google says it "hasn't verified this app": choose **Advanced → Go to Rayons** to continue. It's open to a limited number of people for now.

## Credits

- Icons: [Untitled UI](https://www.untitledui.com/free-icons) (MIT)
- Design: [Figma file](https://www.figma.com/design/kwWOiSDfXg26xfXaL1k5Bb/side-project)

## Licence

[MIT](LICENSE): use, change and share the code however you like.

## For developers

Vite, React 19, TypeScript and plain CSS on the front. Vercel functions (`api/`) talk to Gmail and Google Calendar, Supabase holds projects, notes, files and the encrypted Google tokens, and Capacitor wraps the same web app for Android.

```bash
bun install
bun run dev
```

Open http://localhost:5175. With no configuration it runs as the demo. To use your own Gmail, follow [docs/SETUP.md](docs/SETUP.md).

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how data flows, and why Google stays the record
- [docs/SETUP.md](docs/SETUP.md): Google Cloud, Supabase and Vercel
- [docs/ANDROID.md](docs/ANDROID.md): building the Android app and its widgets
- [docs/ARCHITECTURE.md#assistant-access](docs/ARCHITECTURE.md#assistant-access): the API your own AI assistant uses to read (and maybe edit) projects and notes, described at `/api/assistant/openapi.json`
- `scripts/screenshots/run.sh` regenerates the pictures in this README from the demo (macOS)

| | |
|---|---|
| `src/screens` | Home, Inbox, Calendar, Projects, Notes, Settings |
| `src/mail`, `src/calendar`, `src/notes` | Thread list and reader; calendar views and the event editor; the notes grid |
| `src/data` | The `Backend` interface, with a demo and a live implementation; a small query cache |
| `api/`, `server/` | Gmail, Calendar, project, widget and assistant endpoints; Google sign-in |
| `android/` | The Capacitor app, its widgets and the on-device summary |
| `supabase/` | Tables, row-level security, storage bucket |
