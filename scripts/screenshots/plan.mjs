// The screenshot plans (desktop.json, phone.json) for shoot.swift: the demo's made-up mail,
// events, projects and notes, in the light theme.
// Usage: node plan.mjs <output dir> [base url]
import { writeFileSync } from 'node:fs'

const OUT = process.argv[2]
const BASE = process.argv[3] ?? 'http://localhost:5175'

// What "Top of mind" says in the pictures: a stand-in for the model (WebKit has none), written
// from the demo's own mail.
const BRIEF =
  'Solgården’s lease for Rosengatan 12 is ready to sign before the key handover, and Nordhem moved your furniture delivery to the new address.\n\n' +
  'Maja wants one confusing navigation example for the crit, Sam asks about lunch on Wednesday, and your tax refund of 3 420 SEK is approved.'

// Opens a page of the app the way a link inside it does.
const go = (path) => `history.pushState(null, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate')); window.scrollTo(0, 0)`

const setup = [
  { url: `${BASE}/`, js: "localStorage.setItem('rayons:demo-mode', '1'); localStorage.setItem('rayons:theme', 'light')" },
  { url: `${BASE}/notes`, wait: 2 },
  {
    js: `window.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({ prompt: async () => ${JSON.stringify(BRIEF)}, destroy() {} }),
    }`,
  },
]

const shots = (list) => list.flatMap(([path, name, wait = 1.5, extra]) => [{ js: go(path), wait }, ...(extra ? [{ js: extra, wait: 0.6 }] : []), { shot: name }])

const plans = {
  desktop: {
    width: 1440,
    height: 900,
    steps: [
      ...setup,
      ...shots([
        ['/', 'desktop-home.jpg', 2.5],
        ['/inbox/t1', 'desktop-inbox.jpg'],
        ['/calendar?view=week', 'desktop-calendar.jpg'],
        // The event strip ends scrolled to the last events, with a past one half in view: line up its start.
        ['/projects/p-house', 'desktop-project.jpg', 2, `const s = document.querySelector('.event-strip'); const cut = [...s.querySelectorAll('.event-card')].find((c) => c.getBoundingClientRect().right > s.getBoundingClientRect().left + 20); if (cut) s.scrollLeft += cut.getBoundingClientRect().left - s.getBoundingClientRect().left - 2`],
        ['/notes', 'desktop-notes.jpg'],
      ]),
    ],
  },
  phone: {
    width: 390,
    height: 844,
    steps: [
      ...setup,
      ...shots([
        ['/', 'phone-home.jpg', 2.5],
        ['/inbox', 'phone-inbox.jpg'],
        ['/inbox/t1', 'phone-thread.jpg'],
        ['/calendar?view=schedule', 'phone-calendar.jpg'],
        ['/projects/p-house', 'phone-project.jpg', 2],
        ['/notes', 'phone-notes.jpg'],
      ]),
    ],
  },
}

for (const [name, plan] of Object.entries(plans)) {
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ ...plan, quality: 0.92, outDir: OUT }, null, 2))
}
