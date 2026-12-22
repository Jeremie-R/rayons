import { cpSync, existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import pdfjs from 'pdfjs-dist/package.json' with { type: 'json' }
import pkg from './package.json' with { type: 'json' }

// Runs the Vercel functions in api/ on the dev server, so `bun run dev` is the whole app.
// /api/gmail → api/gmail.ts, /api/google/connect → api/google/connect.ts. Each file exports
// handlers named after HTTP methods (POST, GET) that take a Request and return a Response.
function apiFunctions(): Plugin {
  return {
    name: 'rayons-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        // The nearest file up the path: /api/assistant/notes/1 → api/assistant.ts when there is
        // no api/assistant/notes/1.ts (on Vercel, vercel.json rewrites those paths to it).
        const segments = url.pathname.split('/').filter(Boolean)
        let file: string | undefined
        for (let i = segments.length; i > 0 && !file; i--) {
          const candidate = `api/${segments.slice(0, i).join('/')}.ts`
          if (/^api(\/[a-z0-9-]+)+\.ts$/.test(candidate) && existsSync(candidate)) file = candidate
        }
        if (!file) {
          res.statusCode = 404
          res.end()
          return
        }
        try {
          const mod = await server.ssrLoadModule('/' + file)
          const handler = mod[req.method ?? 'GET']
          if (typeof handler !== 'function') {
            res.statusCode = 405
            res.end()
            return
          }
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const headers = new Headers()
          for (const [name, value] of Object.entries(req.headers)) {
            if (typeof value === 'string') headers.set(name, value)
          }
          const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
          const response: Response = await handler(
            new Request(`http://localhost:${server.config.server.port ?? 5175}${req.url}`, {
              method: req.method,
              headers,
              body: hasBody ? Buffer.concat(chunks) : undefined,
            }),
          )
          res.statusCode = response.status
          response.headers.forEach((value, name) => res.setHeader(name, value))
          res.end(Buffer.from(await response.arrayBuffer()))
        } catch (error) {
          server.config.logger.error(String((error as Error).stack ?? error))
          res.statusCode = 500
          res.end(JSON.stringify({ error: 'server_error' }))
        }
      })
    },
  }
}

// The files pdf.js reads by name while it draws a PDF (src/files/PdfPages.tsx): fonts for PDFs
// that don't bring their own, character maps, picture decoders. The version is in the path, as
// assets/ is cached for good.
function pdfjsFiles(): Plugin {
  const folders = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
  const base = `/assets/pdfjs-${pdfjs.version}/`
  let outDir = 'dist'
  return {
    name: 'rayons-pdfjs',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use(base, (req, res, next) => {
        const [folder, name] = (req.url ?? '').split('?')[0].slice(1).split('/')
        const file = `node_modules/pdfjs-dist/${folder}/${name}`
        if (!folders.includes(folder) || !/^[\w.-]+$/.test(name ?? '') || !existsSync(file)) return next()
        res.end(readFileSync(file))
      })
    },
    closeBundle() {
      if (!existsSync(outDir)) return
      for (const folder of folders) cpSync(`node_modules/pdfjs-dist/${folder}`, `${outDir}${base}${folder}`, { recursive: true })
    },
  }
}

export default defineConfig(({ mode }) => {
  // The api/ functions read their settings from process.env, as on Vercel, where every
  // variable (VITE_ ones included) reaches the functions. Only VITE_ ones reach the browser.
  const env = loadEnv(mode, process.cwd(), '')
  for (const [name, value] of Object.entries(env)) {
    if (process.env[name] === undefined) process.env[name] = value
  }
  return {
    plugins: [react(), apiFunctions(), pdfjsFiles()],
    define: { __APP_VERSION__: JSON.stringify(pkg.version), __PDFJS_VERSION__: JSON.stringify(pdfjs.version) },
    server: { host: true, port: 5175 },
  }
})
