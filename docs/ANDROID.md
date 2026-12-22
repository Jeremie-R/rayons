# The Android app

`android/` is a [Capacitor](https://capacitorjs.com) app: the same web app, from the files in
`dist/`, inside an Android app, plus three home-screen widgets written in plain Android.

## Build

```sh
bun run android
```

That builds the web app with the live settings in `.env.local`, copies it into `android/`, builds
a debug APK with the Java that comes with Android Studio, and leaves it at
`builds/Rayons-<version>.apk` (not committed). Install it by opening that file on the phone, or with
`adb install -r builds/Rayons-<version>.apk`. The Capacitor CLI needs Node 24; `bun --bun x cap`
runs it on Bun's own runtime instead.

The APK is signed with this Mac's Android debug key. Its fingerprint is in
`public/.well-known/assetlinks.json`; building on another machine (or with a release key later)
means adding that key's SHA-256 there, or sign-in replies won't open the app directly.

## How it differs from the website

- **Server calls** go to the website (`serverUrl` in `src/lib/native.ts`): the app's own origin is
  `https://localhost`. The api/ functions answer it with CORS headers (`preflight` in
  `server/http.ts`).
- **Sign-in**: Google refuses to sign in inside a web view, so its page opens in a Chrome tab.
  Google replies to `https://rayons.app.roberrini.com/auth/callback`; Android hands that address to
  the app (an App Link, verified by `assetlinks.json`), and the app finishes the sign-in. If the
  link isn't verified yet, the reply opens in Chrome, which notices the `app.` state and passes it
  on to the app with an `intent://` link (`src/main.tsx`).
- **System bars**: drawn edge to edge; the page pads itself with `env(safe-area-inset-*)`, and the
  bar icons follow the app's light or dark theme (`src/lib/theme.ts`).

- **Attachments**: a web view can't open files in a new tab, so PDFs and pictures open in Rayons'
  own viewer, and other files go to the phone's app for them (`FilesPlugin`: a copy in the app's
  cache, shared through the FileProvider with the app picked, deleted after an hour).

## Widgets

`android/app/src/main/java/com/roberrini/rayons/`:

- **Unread mail** (`UnreadWidget`): "12 unread", or "All read"; opens the inbox.
- **Today** (`TodayWidget`): the date and today's events, one at a time with the small arrows on
  the right (it starts at the next one not over yet); opens the calendar.
- **Mail count** (`CountWidget`, 1×1): a rounded eight-point star (`widget_star.xml`) with an
  envelope over the unread count ("99+" past 99), or a sun when nothing is unread; opens the inbox.

Colours come from the phone (Material You, `res/values-v31/widget_colors.xml`) and follow light
and dark; older phones get Rayons' own (`res/values/widget_colors.xml`).

**Settings → Widgets** (shown only in the app, `src/screens/WidgetsPanel.tsx`): each widget's
colour (the phone's, or one of Rayons' eight, painted light or dark with
`RemoteViews.setColorStateList`), how often they refresh (15 minutes to 2 hours), whether Today
lists all-day events, when they last updated and a "Refresh now". Saved on the phone
(`WidgetStore`), kept across sign-outs.

Widgets run while the app is closed, so they don't share its sign-in (Supabase refresh tokens are
single-use). When you sign in, the app asks `api/widget` for a **device key** (`register`); the
phone keeps it, the server keeps only its SHA-256 (`device_tokens`). `WidgetSync` (WorkManager)
sends it to `api/widget` (`today`) at the chosen rate, a minute after midnight (for the new day),
when the app goes to the background, and when a widget is added. Times go out in full RFC 3339
(with seconds): Google Calendar refuses "…T00:00+01:00", which once left Today empty; the answer is the inbox's unread count and today's events. Signing out
in the app deletes the key on both sides.

## Today, in brief

`BriefPlugin` wraps ML Kit's GenAI Prompt API (beta, `com.google.mlkit:genai-prompt`): Gemini Nano
through Android's AICore, on the phones that have it. `prompt` takes the instructions and the
material in one text (about 4,000 tokens at most) and answers in prose or a short list. Where the
Prompt API isn't there, ML Kit's GenAI Summarization (`genai-summarization`) is the fallback: up to
three English bullets, from at least ~400 characters. `availability` answers "unsupported" when
neither is there (the emulator included), and the home page shows nothing.

From the app icon, Rayons opens on home: `MainActivity.onNewIntent` sees the launcher's intent
(the activity is `singleTask`) and fires `rayonslaunch` in the web view. Recents brings no intent
and widgets send their own page, so both stay where they point.
