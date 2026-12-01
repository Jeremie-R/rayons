# The Android app

`android/` is a [Capacitor](https://capacitorjs.com) app: the same web app, from the files in
`dist/`, inside an Android app, plus two home-screen widgets written in plain Android.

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

## Widgets

`android/app/src/main/java/com/roberrini/rayons/`:

- **Unread mail** (`UnreadWidget`): "12 unread"; opens the inbox.
- **Today** (`TodayWidget`): the date and today's events, one at a time with ⌃⌄; opens the calendar.

Colours come from the phone (Material You, `res/values-v31/widget_colors.xml`) and follow light
and dark; older phones get Rayons' own (`res/values/widget_colors.xml`).

Widgets run while the app is closed, so they don't share its sign-in (Supabase refresh tokens are
single-use). When you sign in, the app asks `api/widget` for a **device key** (`register`); the
phone keeps it, the server keeps only its SHA-256 (`device_tokens`). `WidgetSync` (WorkManager)
sends it to `api/widget` (`today`) every 30 minutes, when the app goes to the background, and
when a widget is added; the answer is the inbox's unread count and today's events. Signing out
in the app deletes the key on both sides.
