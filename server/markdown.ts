// Notes and project notes are stored as the editor's HTML (older ones as plain text). The
// assistant API (api/assistant) reads them as Markdown or plain text, and writes Markdown back
// as the same small HTML the editor writes. No DOM on the server: a small tag walker is enough
// for what the editor produces (paragraphs, headings, lists, quotes, code, links, pictures).

/** Same test as src/lib/html.ts: notes written before the editor were plain text. */
export const looksLikeHtml = (value: string) =>
  /^\s*<(p|h[1-6]|ul|ol|blockquote|pre|hr|img|div)[\s>/]/i.test(value) || /<\/(p|h[1-6]|ul|ol|li|blockquote|pre|div|strong|b|em|i|u|s|del|code|a)>|<br\s*\/?>/i.test(value)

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

  const box = (checked: boolean) => (md ? (checked ? '[x] ' : '[ ] ') : checked ? '☑ ' : '☐ ')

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
      else out += /\s$/.test(out) ? collapsed.replace(/^ /, '') : collapsed
      freshItem = false
      continue
    }
    if (!rawTag) continue
    const tag = rawTag.toLowerCase()
    const open = !closing
    switch (tag) {
      case 'p':
      case 'div':
        // A checklist item's text sits in <div><p>.
        if (tag === 'div' && lists.length) break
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
          const checked = attribute(attrs, 'data-checked')
          if (checked) out += box(checked === 'true')
          freshItem = true
        } else newline()
        break
      case 'input':
        // A checkbox the item itself didn't say.
        if (/checkbox/i.test(attribute(attrs, 'type')) && out.endsWith('- ')) out += box(/\schecked\b/i.test(attrs))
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

/** Bold, italics, strike, code and links inside one line, as Markdown or as simple HTML tags. */
function inline(text: string) {
  // Finished pieces wait outside the text, so marks in an address or in code aren't read as style.
  const kept: string[] = []
  const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`
  const link = (url: string) => {
    const safe = safeUrl(url.replace(/&amp;/g, '&'))
    return safe && keep(`<a href="${escapeHtml(safe)}">`)
  }
  const html = escapeHtml(text)
    .replace(/`([^`]+)`/g, (_, code: string) => keep(`<code>${code}</code>`))
    .replace(/&lt;a\s(?:(?!&gt;).)*?href=(?:&quot;|')(.*?)(?:&quot;|')(?:(?!&gt;).)*&gt;(.*?)&lt;\/a&gt;/gi, (_, url: string, label: string) => {
      const open = link(url)
      return open ? `${open}${label}${keep('</a>')}` : label
    })
    .replace(/&lt;(\/?)(strong|b|em|i|u|s|del|code|br)\s*\/?&gt;/gi, (_, slash: string, tag: string) => keep(`<${slash}${tag.toLowerCase()}>`))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label: string, url: string) => {
      const open = link(url)
      return open ? `${open}${label}${keep('</a>')}` : whole
    })
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a?: string, b?: string) => `<strong>${a ?? b}</strong>`)
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)|(^|[^_\w])_([^_\s][^_]*?)_(?!\w)/g, (_, p1?: string, a?: string, p2?: string, b?: string) => `${p1 ?? p2 ?? ''}<em>${a ?? b}</em>`)
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
  return html.replace(/\u0000(\d+)\u0000/g, (_, i: string) => kept[Number(i)])
}

const BLOCK = /<\/?(p|div|h[1-6]|ul|ol|li|blockquote|pre)[\s>/]/i

/**
 * What an assistant writes, as the editor's HTML: Markdown, plain text, simple HTML, or a mix.
 * HTML keeps its known tags and safe links, nothing else; text around it is read as Markdown.
 */
export function toEditorHtml(value: string): string {
  if (!BLOCK.test(value.replace(/```[\s\S]*?(```|$)|`[^`\n]*`/g, ''))) return markdownToHtml(value)
  let out = ''
  let loose = ''
  let depth = 0
  const flush = () => {
    if (loose.trim()) out += markdownToHtml(loose.trim())
    loose = ''
  }
  const source = value.replace(/<(script|style|template|iframe)\b[\s\S]*?(<\/\1\s*>|$)/gi, '')
  const token = /```[\s\S]*?(?:```|$)|<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<`]+|[<`]/gi
  for (const match of source.matchAll(token)) {
    const [whole, slash, rawTag, attrs = ''] = match
    if (whole.startsWith('<!--')) continue
    if (!rawTag) {
      if (depth) out += escapeHtml(decode(whole))
      else loose += whole.replace(/&(amp|quot|apos|nbsp|#39);/g, (entity) => decode(entity))
      continue
    }
    const tag = rawTag.toLowerCase()
    if (/^(p|div|h[1-6]|ul|ol|li|blockquote|pre|hr)$/.test(tag)) {
      if (!depth) flush()
      if (tag === 'hr') out += '<hr>'
      else if (slash) {
        if (depth) out += `</${tag}>`
        depth = Math.max(depth - 1, 0)
      } else {
        const type = attribute(attrs, 'data-type')
        const checked = attribute(attrs, 'data-checked')
        const start = Number(attribute(attrs, 'start'))
        out += `<${tag}${/^task(List|Item)$/.test(type) ? ` data-type="${type}"` : ''}${/^(true|false)$/.test(checked) ? ` data-checked="${checked}"` : ''}${tag === 'ol' && start > 1 ? ` start="${start}"` : ''}>`
        depth++
      }
    } else if (!depth) loose += whole
    else if (/^(strong|b|em|i|u|s|del|code|br)$/.test(tag)) out += `<${slash}${tag}>`
    else if (tag === 'a') {
      const href = safeUrl(attribute(attrs, 'href'))
      if (slash) out += '</a>'
      else if (href) out += `<a href="${escapeHtml(href)}">`
    } else if (tag === 'input' && /checkbox/i.test(attribute(attrs, 'type'))) out += `<input type="checkbox"${/\schecked\b/i.test(attrs) ? ' checked' : ''}>`
  }
  flush()
  return out
}

/** Markdown (or plain text) as the editor's HTML. Nested lists come out flat. */
export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let paragraph: string[] = []
  let list: { kind: 'ul' | 'ol' | 'tasks'; items: string[]; checked: boolean[] } | null = null
  let quote: string[] | null = null

  const flushParagraph = () => {
    if (paragraph.length) out.push(`<p>${paragraph.map(inline).join('<br>')}</p>`)
    paragraph = []
  }
  const flushList = () => {
    if (list) {
      const { kind, items, checked } = list
      const item = (text: string, i: number) => `<li${kind === 'tasks' ? ` data-type="taskItem" data-checked="${checked[i]}"` : ''}><p>${inline(text)}</p></li>`
      out.push(`<${kind === 'ol' ? 'ol' : kind === 'ul' ? 'ul' : 'ul data-type="taskList"'}>${items.map(item).join('')}</${kind === 'ol' ? 'ol' : 'ul'}>`)
    }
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
    const task = /^\s*(?:[-*+]\s+)?\[([ xX])\]\s+(.*)$/.exec(line)
    const item = task ?? /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line)
    if (item) {
      flushParagraph()
      const kind = task ? 'tasks' : item[1] ? 'ul' : 'ol'
      if (list && list.kind !== kind) flushList()
      list ??= { kind, items: [], checked: [] }
      list.items.push(task ? task[2] : item[3])
      list.checked.push(!!task && task[1] !== ' ')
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
