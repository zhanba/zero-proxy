export const conditionLabels = {
  domain: 'Domain and subdomains',
  host: 'Host wildcard',
  url: 'URL wildcard',
  cidr: 'IPv4 range',
  scheme: 'Protocol',
}
export type Condition = keyof typeof conditionLabels

export function normalizeHost(input: string) {
  const value = input.trim()
  if (!value || /[\s/?#%@\\]/.test(value)) return ''
  const ipv6 = value.includes(':')
  if (ipv6 && !value.includes('::') && !value.startsWith('[') && value.split(':').length !== 8) return ''
  try {
    const url = new URL(`http://${ipv6 && !value.startsWith('[') ? `[${value}]` : value}`)
    if (url.port || (ipv6 && value.includes(']') && !value.endsWith(']'))) return ''
    const host = url.hostname.replace(/\.$/, '')
    if (host.startsWith('[')) return host
    if (host.length > 253 || !host.split('.').every((s) => /^[a-z0-9_-]{1,63}$/.test(s))) return ''
    return host
  } catch {
    return ''
  }
}

function validCidr(input: string) {
  const [ip, bits] = input.split('/')
  return (
    !!ip &&
    /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(input) &&
    Number(bits) <= 32 &&
    ip.split('.').every((part) => Number(part) <= 255)
  )
}

export function normalizePattern(type: Condition, input: string) {
  const value = input.trim()
  if (!value || value.length > 512 || /\s/.test(value)) return ''
  switch (type) {
    case 'domain':
      return normalizeHost(value)
    case 'host':
      if (!/[*?]/.test(value)) return normalizeHost(value)
      return /^[\w.*?-]+$/.test(value) ? value.toLowerCase() : ''
    case 'url':
      return value
    case 'cidr':
      return validCidr(value) ? value : ''
    case 'scheme':
      return /^(https?|wss?)$/i.test(value) ? value.toLowerCase() : ''
  }
}

export function normalizeBypass(input: string): string {
  const entry = input.trim().toLowerCase()
  if (entry === '<local>' || validCidr(entry)) return entry
  if (entry === '::1') return '[::1]'
  const parts = /^(?:(https?):\/\/)?(\[[a-f0-9:.]+\]|[\w*.-]+)(?::(\d{1,5}))?$/.exec(entry)
  if (!parts?.[2] || (parts[3] && (+parts[3] < 1 || +parts[3] > 65535))) return ''
  const host = normalizePattern('host', parts[2].replace(/^\./, '*.'))
  if (!host) return ''
  return (parts[1] ? `${parts[1]}://` : '') + host + (parts[3] ? `:${Number(parts[3])}` : '')
}
