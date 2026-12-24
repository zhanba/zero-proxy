import { readFileSync } from 'node:fs'

// The extension and the static website publish the same reviewed Markdown.
// Support only headings, paragraphs and HTTPS links. Never inject raw HTML.
export function documentBody(name: 'PRIVACY' | 'SUPPORT') {
  return readFileSync(new URL(`../${name}.md`, import.meta.url), 'utf8')
    .trim()
    .split(/\r?\n\r?\n/)
    .map((paragraph) => {
      const tag = paragraph.startsWith('# ') ? 'h1' : paragraph.startsWith('## ') ? 'h2' : 'p'
      const text = paragraph
        .replace(/^#{1,2} /, '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replace(/\[([^\]]+)]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noreferrer">$1</a>')
      return `<${tag}>${text}</${tag}>`
    })
    .join('\n')
}
