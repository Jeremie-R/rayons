// Small helpers for the HTML that notes and outgoing mail are written in.

export const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const BLOCKS = 'p|h[1-6]|ul|ol|li|blockquote|pre|hr|div'
const INLINE = 'strong|b|em|i|u|s|del|code|a|span|br|input|label'

/**
 * HTML, rather than plain text: it starts with a block, or has tags in it. Notes written before
 * the editor are plain text. (server/markdown.ts has the same test.)
 */
export const looksLikeHtml = (value: string) =>
  /^\s*<(p|h[1-6]|ul|ol|blockquote|pre|hr|img|div)[\s>/]/i.test(value) || /<\/(p|h[1-6]|ul|ol|li|blockquote|pre|div|strong|b|em|i|u|s|del|code|a)>|<br\s*\/?>/i.test(value)

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

const taskHtml = (checked: boolean, text: string) => `<li data-type="taskItem" data-checked="${checked}"><p>${text}</p></li>`

/** Plain text → paragraphs, keeping single line breaks; "- " and "- [ ] " lines become lists. */
export function textToHtml(text: string) {
  let out = ''
  let lines: string[] = []
  let list: { tasks: boolean; items: string } | null = null
  const flush = () => {
    if (lines.length) out += `<p>${lines.join('<br>')}</p>`
    if (list) out += `<ul${list.tasks ? ' data-type="taskList"' : ''}>${list.items}</ul>`
    lines = []
    list = null
  }
  for (const line of text.trim().split('\n')) {
    const task = /^\s*(?:[-*•]\s+)?\[([ xX]?)\]\s+(.+)$/.exec(line)
    const item = task ? null : /^\s*[-*•]\s+(.+)$/.exec(line)
    if (task || item) {
      if (lines.length || (list && list.tasks !== !!task)) flush()
      list ??= { tasks: !!task, items: '' }
      list.items += task ? taskHtml(/x/i.test(task[1]), escapeHtml(task[2])) : `<li><p>${escapeHtml(item![1])}</p></li>`
      continue
    }
    if (list || !line.trim()) flush()
    if (line.trim()) lines.push(escapeHtml(line))
  }
  flush()
  return out
}

const ESCAPED_END = new RegExp(`&lt;/(?:${BLOCKS}|${INLINE})&gt;|&lt;(?:br|hr)\\s*/?&gt;`, 'i')
const ESCAPED_TAG = new RegExp(`&lt;(/?(?:${BLOCKS}|${INLINE})(?:\\s(?:(?!&gt;)[^<>])*)?/?)&gt;`, 'gi')
const ESCAPED_BLOCK = new RegExp(`(?:<br\\s*/?>\\s*)*(&lt;/?(?:${BLOCKS})(?:\\s(?:(?!&gt;)[^<>])*)?/?&gt;)(?:\\s*<br\\s*/?>)*`, 'gi')

/** Tags that were saved as text ("&lt;strong&gt;") become tags again, except in code. */
const reviveTags = (html: string) =>
  html
    .split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/i)
    .map((part, index) => (index % 2 ? part : part.replace(ESCAPED_BLOCK, '$1').replace(ESCAPED_TAG, (_, tag: string) => `<${tag.replace(/&quot;/g, '"').replace(/&#39;/g, "'")}>`)))
    .join('')

/** HTML from anywhere (an assistant, mostly) in the shape the editor writes. */
function tidyHtml(value: string) {
  const escaped = ESCAPED_END.test(value.replace(/<(pre|code)[\s\S]*?<\/\1>/gi, ''))
  let source = escaped ? reviveTags(value) : value
  if (!new RegExp(`<(${BLOCKS})[\\s>/]`, 'i').test(source)) {
    // Only bold, links and the like: its line breaks still count.
    source = source
      .trim()
      .split(/\n{2,}/)
      .map((block) => `<p>${block.replace(/(<br\s*\/?>)?\n/gi, '<br>')}</p>`)
      .join('')
  }
  const doc = parse(source)
  doc.querySelectorAll('script, style, template, iframe, object').forEach((el) => el.remove())
  if (escaped) doc.querySelectorAll('p').forEach((p) => !p.textContent?.trim() && !p.querySelector('img, br') && p.remove())

  // Checkboxes, as <input> or "[ ]", make a list a checklist.
  doc.querySelectorAll('li:not([data-type="taskItem"])').forEach((li) => {
    const box = [...li.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((input) => input.closest('li') === li)
    const walker = doc.createTreeWalker(li, NodeFilter.SHOW_TEXT)
    let first = walker.nextNode()
    while (first && !first.textContent?.trim()) first = walker.nextNode()
    const mark = first?.parentElement?.closest('li') === li ? /^\s*\[([ xX])\]\s+/.exec(first.textContent ?? '') : null
    if (!box && !mark) return
    li.setAttribute('data-type', 'taskItem')
    li.setAttribute('data-checked', String(box ? box.hasAttribute('checked') : /x/i.test(mark![1])))
    if (box) box.remove()
    else first!.textContent = first!.textContent!.slice(mark![0].length)
    if (li.parentElement?.matches('ul, ol')) li.parentElement.setAttribute('data-type', 'taskList')
  })
  doc.querySelectorAll('[data-type="taskList"]').forEach((list) => {
    for (const li of list.children) {
      if (li.getAttribute('data-type') === 'taskItem') continue
      li.setAttribute('data-type', 'taskItem')
      li.setAttribute('data-checked', 'false')
    }
    if (list.tagName === 'OL') {
      const ul = doc.createElement('ul')
      ul.setAttribute('data-type', 'taskList')
      ul.append(...list.childNodes)
      list.replaceWith(ul)
    }
  })

  // Indentation between tags isn't text; words outside any block get a paragraph.
  doc.querySelectorAll('ul, ol').forEach((list) => list.childNodes.forEach((node) => node.nodeType === Node.TEXT_NODE && !node.textContent?.trim() && node.remove()))
  let loose: HTMLElement | null = null
  for (const node of [...doc.body.childNodes]) {
    if (node instanceof Element && node.matches('p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, hr, div, img, table')) {
      loose = null
      continue
    }
    if (!loose && !node.textContent?.trim()) {
      node.remove()
      continue
    }
    if (!loose) {
      loose = doc.createElement('p')
      node.before(loose)
    }
    loose.append(node)
  }
  return doc.body.innerHTML
}

const tidied = new Map<string, string>()

/** What the editor should open, and notes show: HTML tidied, older plain text converted. */
export function asEditorHtml(value: string) {
  const known = tidied.get(value)
  if (known !== undefined) return known
  const html = looksLikeHtml(value) ? tidyHtml(value) : textToHtml(value)
  if (tidied.size > 400) tidied.clear()
  tidied.set(value, html)
  return html
}

/** HTML → readable text, for previews and search (one line per block). */
export function htmlToText(value: string) {
  if (!looksLikeHtml(value)) return value
  const doc = parse(asEditorHtml(value))
  doc.querySelectorAll('li[data-type="taskItem"]').forEach((li) => {
    li.querySelector('label')?.remove()
    li.prepend(li.getAttribute('data-checked') === 'true' ? '☑ ' : '☐ ')
  })
  doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
  doc.querySelectorAll('p, h1, h2, h3, h4, li, blockquote, pre, hr').forEach((block) => {
    // A list item ends its own line.
    if (block.tagName === 'P' && block.closest('li') && !block.nextElementSibling) return
    block.append('\n')
  })
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

/** The note with its nth checkbox ticked or unticked. */
export function toggleTask(value: string, index: number) {
  const doc = parse(asEditorHtml(value))
  const item = doc.querySelectorAll('li[data-type="taskItem"]')[index]
  if (!item) return value
  const checked = item.getAttribute('data-checked') !== 'true'
  item.setAttribute('data-checked', String(checked))
  item.querySelector(':scope > label > input')?.toggleAttribute('checked', checked)
  return doc.body.innerHTML
}
