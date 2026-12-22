import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { CloseIcon, DownloadIcon, OpenLinkIcon } from '../components/icons'
import { useFeedback } from '../components/overlays'
import { Button, IconButton, Spinner } from '../components/ui'
import { useIsMobile } from '../lib/hooks'
import { openExternal } from '../lib/links'
import { isNative, openInAnotherApp } from '../lib/native'
import { errorText } from '../mail/actions'
import { ZoomArea } from './ZoomArea'

// Opening a file: an attachment, or a file kept in a project.
// - Desktop: PDFs and pictures open in a new tab (the browser shows them), the rest downloads.
// - Phones: PDFs and pictures open here, full screen. A phone's browser has no PDF viewer of its
//   own, and the Android app's web view can't open a file in a new tab at all.
// - Anything else in the Android app goes to the phone's own app for it.

export interface OpenableFile {
  name: string
  mimeType: string
  /** Where to read it: a blob: URL or a signed address. */
  url: () => Promise<string>
}

type Kind = 'pdf' | 'image' | 'other'

/** By type, or by name when the sender's mail program only said "a file". */
function kindOf({ name, mimeType }: OpenableFile): Kind {
  if (mimeType === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf'
  if (/^image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)$/.test(mimeType) || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(name)) return 'image'
  return 'other'
}

async function read(file: OpenableFile, kind: Kind): Promise<Blob> {
  const response = await fetch(await file.url())
  if (!response.ok) throw new Error('This file could not be loaded.')
  const blob = await response.blob()
  return kind === 'pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob
}

const OpenFileContext = createContext<(file: OpenableFile) => Promise<void>>(async () => {})

/** Opens a file the way this device can. */
export const useOpenFile = () => useContext(OpenFileContext)

const PdfPages = lazy(() => import('./PdfPages'))

export function FileViewerProvider({ children }: { children: ReactNode }) {
  const mobile = useIsMobile()
  const notify = useFeedback()
  const navigate = useNavigate()
  const location = useLocation()
  const [viewing, setViewing] = useState<{ id: string; file: OpenableFile; kind: Kind } | null>(null)
  // The viewer is a step in the history, so the phone's Back closes it.
  const shown = viewing && (location.state as { file?: string } | null)?.file === viewing.id ? viewing : null

  const open = useCallback(
    async (file: OpenableFile) => {
      const kind = kindOf(file)
      if ((isNative || mobile) && kind !== 'other') {
        const id = crypto.randomUUID()
        setViewing({ id, file, kind })
        navigate({ pathname: location.pathname, search: location.search }, { state: { file: id } })
        return
      }
      try {
        if (isNative) return await openInAnotherApp(file.name, file.mimeType, await read(file, kind))
        const url = await file.url()
        if (!url.startsWith('blob:')) return openExternal(url)
        const link = document.createElement('a')
        link.href = url
        link.target = '_blank'
        link.rel = 'noopener'
        if (kind === 'other') link.download = file.name
        link.click()
      } catch (error) {
        notify(errorText(error), { tone: 'error' })
      }
    },
    [mobile, notify, navigate, location.pathname, location.search],
  )

  return (
    <OpenFileContext.Provider value={open}>
      {children}
      {shown && <FileViewer key={shown.id} file={shown.file} kind={shown.kind} onClose={() => navigate(-1)} />}
    </OpenFileContext.Provider>
  )
}

function FileViewer({ file, kind, onClose }: { file: OpenableFile; kind: Kind; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  useEffect(() => {
    let cancelled = false
    read(file, kind).then(
      (result) => !cancelled && setBlob(result),
      (reason: unknown) => !cancelled && setError(errorText(reason)),
    )
    return () => {
      cancelled = true
    }
  }, [file, kind])

  /** Another app on the phone; from a browser, a download. */
  const passOn = async () => {
    if (!blob) return
    try {
      if (isNative) return await openInAnotherApp(file.name, blob.type || file.mimeType, blob)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (reason) {
      setError(errorText(reason))
    }
  }
  const passOnLabel = isNative ? 'Open in another app' : 'Download'
  // At once, not after a moment like elsewhere: the file and then the PDF reader both take one.
  const waiting = (
    <div className="loading">
      <Spinner label={`Loading ${file.name}`} />
    </div>
  )
  const PassOnIcon = isNative ? OpenLinkIcon : DownloadIcon

  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-label={file.name}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header className="viewer__header">
        <IconButton icon={CloseIcon} label="Close" size={20} onClick={onClose} />
        <h2 className="viewer__name">{file.name}</h2>
        <IconButton icon={PassOnIcon} label={passOnLabel} size={20} disabled={!blob} onClick={() => void passOn()} />
      </header>
      {error ? (
        <div className="viewer__message" role="alert">
          <p>{error}</p>
          {blob && (
            <Button icon={PassOnIcon} onClick={() => void passOn()}>
              {passOnLabel}
            </Button>
          )}
        </div>
      ) : !blob ? (
        waiting
      ) : kind === 'pdf' ? (
        <Suspense fallback={waiting}>
          <PdfPages blob={blob} onError={setError} />
        </Suspense>
      ) : (
        <Picture blob={blob} name={file.name} onError={setError} />
      )}
    </dialog>
  )
}

function Picture({ blob, name, onError }: { blob: Blob; name: string; onError: (message: string) => void }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return <ZoomArea>{() => url && <img className="viewer__page" src={url} alt={name} onError={() => onError('This picture could not be shown.')} />}</ZoomArea>
}
