import { serverUrl } from '../lib/native'
import { linkLabel, openExternal, splitLinks } from '../lib/links'
import { tooltip } from './ui'

// Text with its links as small chips: the site's icon, its name and the gist of the address.
// The full address is in the tooltip; a click opens it in a new tab (or the phone's browser).

const LOCAL = /^(localhost|\d+\.\d+\.\d+\.\d+|.*\.(test|example|local))$/i

export function LinkChip({ url }: { url: string }) {
  const { site, detail, host } = linkLabel(url)
  return (
    <a
      className="link-chip"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        openExternal(url)
      }}
      {...tooltip(url)}
    >
      {host && !LOCAL.test(host) && <img className="link-chip__icon" src={serverUrl(`/api/logo?domain=${encodeURIComponent(host)}`)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = 'none')} />}
      <span className="link-chip__site">{site}</span>
      {detail && <span className="link-chip__detail">{detail}</span>}
    </a>
  )
}

/** Plain text (line breaks kept) with every link as a chip. */
export function LinkedText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`linked-text ${className}`}>
      {splitLinks(text).map((piece, index) => (typeof piece === 'string' ? <span key={index}>{piece}</span> : <LinkChip key={index} url={piece.url} />))}
    </span>
  )
}
