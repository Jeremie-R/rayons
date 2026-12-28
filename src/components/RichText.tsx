import { createElement, Fragment, useMemo, type ReactNode } from 'react'
import { asEditorHtml } from '../lib/html'
import { isUrl, openExternal, splitLinks } from '../lib/links'
import { LinkChip } from './LinkedText'

// A note's text to read: the editor's HTML as React elements, only the tags listed here. Bare
// addresses show as chips; checkboxes can be ticked in place.

const TAGS: Record<string, string> = { p: 'p', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3', ul: 'ul', ol: 'ol', li: 'li', blockquote: 'blockquote', pre: 'pre', strong: 'strong', b: 'strong', em: 'em', i: 'em', u: 'u', s: 's', strike: 's', del: 's', code: 'code' }

export function RichText({ value, className = '', onToggle }: { value: string; className?: string; onToggle?: (index: number) => void }) {
  const body = useMemo(() => new DOMParser().parseFromString(asEditorHtml(value), 'text/html').body, [value])
  let tasks = 0

  const children = (node: Node, plain = false): ReactNode[] => [...node.childNodes].map((child, index) => <Fragment key={index}>{render(child, plain)}</Fragment>)

  const render = (node: Node, plain: boolean): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? ''
      return plain ? text : splitLinks(text).map((piece, index) => (typeof piece === 'string' ? piece : <LinkChip key={index} url={piece.url} />))
    }
    if (!(node instanceof HTMLElement)) return null
    const tag = node.tagName.toLowerCase()
    if (tag === 'br') return <br />
    if (tag === 'hr') return <hr />
    if (tag === 'label' || tag === 'input') return null
    if (tag === 'img') {
      const src = node.getAttribute('src') ?? ''
      return /^(https:|data:image\/)/i.test(src) ? <img src={src} alt={node.getAttribute('alt') ?? ''} loading="lazy" /> : null
    }
    if (tag === 'a') {
      const href = node.getAttribute('href') ?? ''
      const words = node.textContent ?? ''
      if (/^https?:/i.test(href) && isUrl(words)) return <LinkChip url={href} />
      if (!/^(https?:|mailto:|tel:)/i.test(href)) return children(node, plain)
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            event.stopPropagation()
            if (!/^https?:/i.test(href)) return
            event.preventDefault()
            openExternal(href)
          }}
        >
          {children(node, true)}
        </a>
      )
    }
    if (tag === 'li' && node.dataset.type === 'taskItem') {
      const index = tasks++
      const checked = node.dataset.checked === 'true'
      return (
        <li data-type="taskItem" data-checked={checked}>
          <label onClick={(event) => event.stopPropagation()}>
            <input type="checkbox" checked={checked} disabled={!onToggle} onChange={() => onToggle?.(index)} aria-label={node.textContent?.trim() || 'Checkbox'} />
          </label>
          <div>{children(node)}</div>
        </li>
      )
    }
    if (tag === 'ul' && node.dataset.type === 'taskList') return <ul data-type="taskList">{children(node)}</ul>
    const known = TAGS[tag]
    if (!known) return children(node, plain)
    const start = tag === 'ol' ? Number(node.getAttribute('start')) || undefined : undefined
    return createElement(known, start ? { start } : null, ...children(node, plain || tag === 'pre' || tag === 'code'))
  }

  return <div className={`rich rich--view ${className}`}>{children(body)}</div>
}
