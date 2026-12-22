import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { Spinner } from '../components/ui'
import { ZoomArea } from './ZoomArea'

// A PDF, drawn by pdf.js (Mozilla's). Loaded on demand. Its fonts, character maps and picture
// decoders are files of their own, copied next to the app by vite.config.ts.

GlobalWorkerOptions.workerSrc = workerUrl
const FILES = `${import.meta.env.BASE_URL}assets/pdfjs-${__PDFJS_VERSION__}/`

/** Phones refuse larger canvases, or run out of memory. */
const MAX_PIXELS = 12_000_000

export default function PdfPages({ blob, onError }: { blob: Blob; onError: (message: string) => void }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [ratio, setRatio] = useState(Math.SQRT2)

  useEffect(() => {
    let cancelled = false
    let close: (() => void) | undefined
    void (async () => {
      try {
        const task = getDocument({
          data: new Uint8Array(await blob.arrayBuffer()),
          cMapUrl: `${FILES}cmaps/`,
          standardFontDataUrl: `${FILES}standard_fonts/`,
          wasmUrl: `${FILES}wasm/`,
          iccUrl: `${FILES}iccs/`,
        })
        close = () => void task.destroy()
        if (cancelled) return close()
        const document = await task.promise
        // Other pages take the first one's shape until they're drawn.
        const { width, height } = (await document.getPage(1)).getViewport({ scale: 1 })
        if (cancelled) return
        setRatio(height / width)
        setPdf(document)
      } catch (error) {
        if (cancelled) return
        console.error('Could not open the PDF', error)
        onError((error as Error).name === 'PasswordException' ? 'This PDF is locked with a password, which Rayons can’t ask for yet.' : 'This PDF could not be shown.')
      }
    })()
    return () => {
      cancelled = true
      close?.()
    }
  }, [blob])

  if (!pdf)
    return (
      <div className="loading">
        <Spinner label="Opening the PDF" />
      </div>
    )
  return <ZoomArea>{(width) => Array.from({ length: pdf.numPages }, (_, i) => <Page key={i} pdf={pdf} number={i + 1} width={width} ratio={ratio} />)}</ZoomArea>
}

/** One page, drawn while it's on screen or nearly, and let go again when it's far away. */
function Page({ pdf, number, width, ratio: guess }: { pdf: PDFDocumentProxy; number: number; width: number; ratio: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [ratio, setRatio] = useState(guess)

  useEffect(() => {
    const el = box.current!
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: el.closest('.viewer__area'), rootMargin: '100% 0px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!near) {
      box.current?.replaceChildren()
      return
    }
    let cancelled = false
    let stop: (() => void) | undefined
    void (async () => {
      const page = await pdf.getPage(number)
      if (cancelled) return
      const size = page.getViewport({ scale: 1 })
      setRatio(size.height / size.width)
      const wanted = (width / size.width) * window.devicePixelRatio
      const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (size.width * size.height)))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      const task = page.render({ canvas, viewport })
      stop = () => task.cancel()
      await task.promise
      // The old drawing stays (stretched) until the sharp one is ready.
      if (!cancelled) box.current?.replaceChildren(canvas)
    })().catch((error: unknown) => {
      if (!cancelled) console.error(`Could not draw page ${number}`, error)
    })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [pdf, number, near, width])

  return <div ref={box} className="viewer__page" role="img" aria-label={`Page ${number} of ${pdf.numPages}`} style={{ aspectRatio: `1 / ${ratio}` }} />
}
