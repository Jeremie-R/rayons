// Notes and project notes are stored as the editor's HTML (older ones as plain text). The
// assistant API (api/assistant) reads them as Markdown or plain text, and writes Markdown back
// as the same small HTML the editor writes. No DOM on the server: a small tag walker is enough
// for what the editor produces (paragraphs, headings, lists, quotes, code, links, pictures).

/** Same test as src/lib/html.ts: notes written before the editor were plain text. */
export const looksLikeHtml = (value: string) => /^\s*<(p|h[1-6]|ul|ol|blockquote|pre|hr|img|div)[\s>/]/i.test(value)

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })

const attribute = (attrs: string, name: string) => {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs)
  return match ? decode(match[2] ?? match[3] ?? match[4] ?? '') : ''
}

/** The editor's HTML as Markdown (`plain`: as readable text, without Markdown marks). */
export function htmlTo(html: string, as: 'markdown' | 'text'): string {
  if (!looksLikeHtml(html)) return html
  const md = as === 'markdown'
  let out = ''
  const lists: { ordered: boolean; n: number }[] = []
  let quote = 0
  let pre = false
  let freshItem = false
  let href: string | null = null
  let linkStart = 0

  const quotePrefix = () => (md ? '> '.repeat(quote) : '')
  const linePrefix = () => quotePrefix() + '   '.repeat(lists.length)
  const atLineStart = () => out === '' || out.endsWith('\n')
  const newline = () => {
    out = out.replace(/[ \t]+$/, '')
    if (out && !out.endsWith('\n')) out += '\n'
  }
  const blank = () => {
    newline()
    if (out && !out.endsWith('\n\n')) out += (quotePrefix().trimEnd() ? quotePrefix().trimEnd() + '\n' : '\n')
  }
  const mark = (text: string) => {
    if (md && !pre) out += text
  }

  const token = /<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+)/gi
  for (let match = token.exec(html); match; match = token.exec(html)) {
    const [, closing, rawTag, attrs = '', text] = match
    if (text !== undefined) {
      const value = decode(text)
      if (pre) {
        out += value
        continue
      }
      const collapsed = value.replace(/\s+/g, ' ')
      if (!collapsed.trim() && atLineStart()) continue
      if (atLineStart()) out += linePrefix() + collapsed.replace(/^ /, '')
      else out += collapsed
      freshItem = false
      continue
    }
    if (!rawTag) continue
    const tag = rawTag.toLowerCase()
    const open = !closing
    switch (tag) {
      case 'p':
      case 'div':
        if (open) {
          if (freshItem) freshItem = false
          else if (lists.length) newline()
          else blank()
        } else newline()
        break
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        if (open) {
          blank()
          out += quotePrefix() + (md ? '#'.repeat(Number(tag[1])) + ' ' : '')
        } else newline()
        break
      case 'ul':
      case 'ol':
        if (open) {
          if (lists.length) newline()
          else blank()
          lists.push({ ordered: tag === 'ol', n: (Number(attribute(attrs, 'start')) || 1) - 1 })
        } else {
          lists.pop()
          newline()
        }
        break
      case 'li':
        if (open) {
          newline()
          const list = lists[lists.length - 1]
          const bullet = list?.ordered ? `${++list.n}. ` : '- '
          out += quotePrefix() + '   '.repeat(Math.max(lists.length - 1, 0)) + bullet
          freshItem = true
        } else newline()
        break
      case 'blockquote':
        if (open) {
          blank()
          quote++
        } else {
          quote = Math.max(quote - 1, 0)
          newline()
        }
        break
      case 'pre':
        if (open) {
          blank()
          if (md) out += quotePrefix() + '```\n'
          pre = true
        } else {
          pre = false
          newline()
          if (md) out += quotePrefix() + '```\n'
        }
        break
      case 'br':
        out += '\n' + (pre ? '' : linePrefix())
        break
      case 'hr':
        blank()
        out += md ? '---\n' : '\n'
        break
      case 'strong':
      case 'b':
        mark('**')
        break
      case 'em':
      case 'i':
        mark('_')
        break
      case 's':
      case 'strike':
      case 'del':
        mark('~~')
        break
      case 'code':
        mark('`')
        break
      case 'a':
        if (open) {
          href = attribute(attrs, 'href') || null
          linkStart = out.length
          if (md && href) out += '['
        } else if (href) {
          const label = out.slice(linkStart + (md ? 1 : 0))
          if (md) out += `](${href})`
          else if (label.trim() !== href) out += ` (${href})`
          href = null
        }
        break
      case 'img': {
        const src = attribute(attrs, 'src')
        const alt = attribute(attrs, 'alt')
        if (atLineStart()) out += linePrefix()
        out += md ? `![${alt}](${src.startsWith('data:') ? '' : src})` : alt ? `[picture: ${alt}]` : '[picture]'
        break
      }
      default:
        break
    }
  }
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const safeUrl = (url: string) => (/^(https?:|mailto:)/i.test(url) ? url : null)

/** Bold, italics, strike, code and links inside one line. */
function inline(text: string) {
  const codes: string[] = []
  let html = escapeHtml(text).replace(/`([^`]+)`/g, (_, code: string) => {
    codes.push(code)
    return `\u0000${codes.length - 1}\u0000`
  })
  html = html
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label: string, url: string) => {
      const safe = safeUrl(url.replace(/&amp;/g, '&'))
      return safe ? `<a href="${escapeHtml(safe)}">${label}</a>` : whole
    })
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a?: string, b?: string) => `<strong>${a ?? b}</strong>`)
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)|(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, (_, p1?: string, a?: string, p2?: string, b?: string) => `${p1 ?? p2 ?? ''}<em>${a ?? b}</em>`)
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
  return html.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code>${codes[Number(i)]}</code>`)
}

/** Markdown (or plain text) as the editor's HTML. Nested lists come out flat. */
export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let quote: string[] | null = null

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map(inline).join('<br>')}</p>`)
    paragraph = []
  }
  const flushList = () => {
    if (list) out.push(`<${list.ordered ? 'ol' : 'ul'}>${list.items.map((item) => `<li><p>${inline(item)}</p></li>`).join('')}</${list.ordered ? 'ol' : 'ul'}>`)
    list = null
  }
  const flushQuote = () => {
    if (quote) out.push(`<blockquote>${markdownToHtml(quote.join('\n'))}</blockquote>`)
    quote = null
  }
  const flush = () => {
    flushParagraph()
    flushList()
    flushQuote()
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = /^\s*```/.exec(line)
    if (fence) {
      flush()
      const code: string[] = []
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i])
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }
    const quoted = /^\s*>\s?(.*)$/.exec(line)
    if (quoted) {
      flushParagraph()
      flushList()
      ;(quote ??= []).push(quoted[1])
      continue
    }
    flushQuote()
    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }
    const heading = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (heading) {
      flush()
      // The editor offers two heading sizes.
      const level = Math.min(heading[1].length, 3)
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`)
      continue
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush()
      out.push('<hr>')
      continue
    }
    const item = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line)
    if (item) {
      flushParagraph()
      const ordered = !item[1]
      if (list && list.ordered !== ordered) flushList()
      ;(list ??= { ordered, items: [] }).items.push(item[3])
      continue
    }
    if (list) {
      // A line under a list item continues it.
      list.items[list.items.length - 1] += ' ' + line.trim()
      continue
    }
    paragraph.push(line.trim())
  }
  flush()
  return out.join('')
}
