import { type Condition, normalizePattern } from './patterns'

export const listFormats = ['Domains', 'AutoProxy', 'Switchy'] as const
export type ListFormat = (typeof listFormats)[number]
export const listLimit = 1024 * 1024
export const maxEntries = 20000

export function listUrl(value: string) {
  try {
    const url = new URL(value)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.hostname.includes('*') &&
      !url.hash
    )
      return url
  } catch {}
}

export function decodeList(text: string) {
  const source = text.trim()
  if (!source.startsWith('W0F1dG9Qcm94')) return source
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(atob(source), (ch) => ch.charCodeAt(0)),
    )
  } catch {
    throw new Error('Could not decode the AutoProxy list. Check the Base64 text.')
  }
}

export interface ListEntry {
  type: Condition
  pattern: string
  exclude: boolean
}

function makeEntry(type: Condition, input: string, exclude: boolean): ListEntry | undefined {
  const pattern = normalizePattern(type, input)
  if (pattern) return { type, pattern, exclude }
}

export function omegaHost(pattern: string) {
  const suffix = pattern.replace(/^\*?\./, '')
  if (suffix !== pattern && !/[*?]/.test(suffix)) return { type: 'domain', pattern: suffix } as const
  return { type: 'host', pattern: pattern.replace(/^\*\*\./, '*.') } as const
}

function parseEntry(text: string, format: ListFormat) {
  if (format === 'AutoProxy') {
    const exclude = text.startsWith('@@')
    const value = exclude ? text.slice(2) : text
    if (!value || value === '|' || value.startsWith('/') || value.includes('$')) return
    if (value.startsWith('||')) {
      const host = value.slice(2).replace(/\^$/, '')
      if (!host.includes('*')) return makeEntry('domain', host, exclude)
      return makeEntry('host', host, exclude)
    }
    if (value.includes('^')) return
    if (value.startsWith('|')) {
      const url = value.slice(1)
      return makeEntry('url', url.endsWith('|') ? url.slice(0, -1) : `${url}*`, exclude)
    }
    // Legacy Omega keyword patterns apply to HTTP URLs only.
    return makeEntry('url', `http://*${value}*`, exclude)
  }
  const exclude = text.startsWith('!')
  const value = exclude ? text.slice(1).trim() : text
  if (format === 'Switchy') {
    const match = /^(\w*):\s+(.+)$/.exec(value)
    const name = match?.[1]?.toLowerCase() ?? ''
    const raw = match?.[2] ?? value
    if (['url', 'urlwildcard', 'urlwildcardcondition', 'u', 'uw'].includes(name))
      return makeEntry('url', raw, exclude)
    if (['ip', 'ipcondition'].includes(name)) return makeEntry('cidr', raw, exclude)
    if (['keyword', 'k'].includes(name)) return makeEntry('url', `http://*${raw}*`, exclude)
    if (
      !['', 'h', 'w', 'hw', 'wildcard', 'host', 'hostwildcard', 'hostwildcardcondition'].includes(name)
    )
      return
    const { type, pattern } = omegaHost(raw)
    return makeEntry(type, pattern, exclude)
  }
  const suffix = value.replace(/^\*?\./, '')
  return makeEntry(/[*?]/.test(suffix) ? 'host' : 'domain', suffix, exclude)
}

export function parseList(input: string, format: ListFormat) {
  if (input.length > listLimit || new TextEncoder().encode(input).length > listLimit)
    throw new Error('Rule lists can be up to 1 MB.')
  const text = decodeList(input)
  if (/<(!doctype|html|body|script)\b/i.test(text))
    throw new Error('This URL returned a web page. Enter the URL of the raw list.')
  if (format === 'Switchy' && /^@with\s+results?\s*$/im.test(text))
    throw new Error('Choose a SwitchyOmega list with one target profile.')
  const skipped: number[] = []
  const entries: ListEntry[] = []
  const exceptions: ListEntry[] = []
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    const line = raw.trim()
    if (
      !line ||
      /^[#;]/.test(line) ||
      /^\[(AutoProxy|SwitchyOmega)\b/i.test(line) ||
      (format === 'AutoProxy' && line.startsWith('!')) ||
      (format === 'Switchy' && line.startsWith('@note '))
    )
      continue
    const entry = parseEntry(line, format)
    if (!entry) skipped.push(i + 1)
    else if (entry.exclude && format !== 'Switchy') exceptions.push(entry)
    else entries.push(entry)
    if (exceptions.length + entries.length > maxEntries)
      throw new Error('Each list can contain up to 20,000 rules.')
  }
  return { entries: exceptions.concat(entries), skipped, text }
}

// The sign represents an exception. Absolute values preserve list order even
// when lookups are served by the fast path for exact hosts and suffixes.
export interface ListIndex {
  target: string
  hosts: Record<string, number>
  domains: Record<string, number>
  other: [number, Condition, string][]
}

export function indexList(list: { text: string; format: ListFormat; target: string }): ListIndex {
  const index: ListIndex = { target: list.target, hosts: {}, domains: {}, other: [] }
  const { entries } = parseList(list.text, list.format)
  for (const [i, { pattern, type, exclude }] of entries.entries()) {
    const rank = exclude ? -i - 1 : i + 1
    const key = `$${pattern.replace(/^\[|\]$/g, '')}`
    if (type === 'domain') index.domains[key] ??= rank
    else if (type === 'host' && !/[*?]/.test(pattern)) index.hosts[key] ??= rank
    else index.other.push([rank, type, pattern])
  }
  return index
}
