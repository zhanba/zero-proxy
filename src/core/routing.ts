import { indexList, type ListIndex } from './lists'
import type { AutoProfile, Config, Endpoint, FixedProfile, Profile, Rule } from './model'

interface Target {
  id: string
  server: string
  http?: string
  https?: string
  bypass: string[]
}

interface RoutingTable {
  rules: Pick<Rule, 'type' | 'pattern' | 'target' | 'enabled'>[]
  fallback: string
  proxies: Target[]
  list?: ListIndex
}

export interface Decision {
  index: number
  target: string
  directive: string
  bypass?: string
  listMatch?: { pattern: string; exclude: boolean }
}

// This function is serialized into the PAC file. Keep it self-contained, with no
// imports, closure variables, or DOM APIs. It also powers the offline tester.
export function decide(table: RoutingTable, url: string, hostname: string): Decision {
  const host = hostname.toLowerCase().replace(/^\[|\]$|\.$/g, '')
  const scheme = url.slice(0, url.indexOf(':'))
  const port =
    /^[a-z]+:\/\/(?:\[[^\]]+\]|[^/:]+):(\d+)/.exec(url)?.[1] ??
    (scheme === 'https' || scheme === 'wss' ? '443' : '80')

  // Iterative wildcard matching avoids turning imported pattern text into code.
  function glob(input: string, pattern: string) {
    let i = 0
    let j = 0
    let star = -1
    let resume = 0
    while (i < input.length) {
      if (pattern[j] === '*') {
        star = j++
        resume = i
      } else if (pattern[j] === '?' || pattern[j] === input[i]) {
        i++
        j++
      } else if (star !== -1) {
        j = star + 1
        i = ++resume
      } else return false
    }
    while (pattern[j] === '*') j++
    return j === pattern.length
  }

  function inRange(cidr: string) {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false
    const [ip, bits] = cidr.split('/')
    const toNumber = (input: string) =>
      input.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0)
    const mask = Number(bits) === 0 ? 0 : -1 << (32 - Number(bits))
    return !!ip && (toNumber(ip) & mask) === (toNumber(host) & mask)
  }

  function bypasses(entry: string) {
    if (entry === '<local>') return !hostname.includes('.') && !hostname.includes(':')
    if (/\/\d+$/.test(entry)) return inRange(entry)
    const parts = /^(?:(https?):\/\/)?(\[[a-f0-9:.]+\]|[\w*.-]+)(?::(\d+))?$/.exec(entry)
    if (!parts?.[2] || (parts[1] && parts[1] !== scheme) || (parts[3] && parts[3] !== port)) return false
    return glob(host, parts[2].replace(/^\[|\]$/g, ''))
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '::' ||
    host === '0.0.0.0' ||
    host === '::ffff:0:0' ||
    /^fe[89ab][a-f0-9]:/.test(host) ||
    inRange('127.0.0.0/8') ||
    inRange('169.254.0.0/16')
  ) {
    return { index: -1, target: 'direct', directive: 'DIRECT', bypass: 'implicit' }
  }

  function matches(type: Rule['type'], pattern: string) {
    switch (type) {
      case 'domain':
        return host === pattern.replace(/^\[|\]$/g, '') || host.endsWith(`.${pattern}`)
      case 'host':
        return glob(host, pattern.replace(/^\[|\]$/g, ''))
      case 'url':
        return glob(url, pattern)
      case 'cidr':
        return inRange(pattern)
      case 'scheme':
        return scheme === pattern
      default:
        return false
    }
  }
  function fromList(list: ListIndex) {
    let best = list.hosts[`$${host}`] ?? Infinity
    let pattern = host
    let suffix = host
    while (suffix) {
      const rank = list.domains[`$${suffix}`]
      if (rank && Math.abs(rank) < Math.abs(best)) {
        best = rank
        pattern = suffix
      }
      const pos = suffix.indexOf('.')
      if (pos === -1) break
      suffix = suffix.slice(pos + 1)
    }
    for (const [rank, type, value] of list.other) {
      if (Math.abs(rank) >= Math.abs(best)) break
      if (matches(type, value)) return { pattern: value, exclude: rank < 0 }
    }
    return best === Infinity ? undefined : { pattern, exclude: best < 0 }
  }
  const index = table.rules.findIndex((rule) => rule.enabled && matches(rule.type, rule.pattern))
  const listMatch = index === -1 && table.list ? fromList(table.list) : undefined
  const target =
    table.rules[index]?.target ??
    (listMatch && !listMatch.exclude && table.list ? table.list.target : table.fallback)
  const proxy = table.proxies.find((p) => p.id === target)
  if (!proxy) return { index, target, listMatch, directive: 'DIRECT' }
  const bypass = proxy.bypass.find(bypasses)
  if (bypass) return { index, target, listMatch, directive: 'DIRECT', bypass }
  // Chromium checks the fallback, HTTPS and HTTP proxies in that order
  // for both ws and wss. Keep automatic rules and the tester consistent.
  if (scheme === 'ws' || scheme === 'wss') {
    const directive = proxy.server !== 'DIRECT' ? proxy.server : (proxy.https ?? proxy.http ?? 'DIRECT')
    return { index, target, listMatch, directive }
  }
  const override = scheme === 'http' ? proxy.http : scheme === 'https' ? proxy.https : undefined
  return { index, target, listMatch, directive: override ?? proxy.server }
}

function directive(server: Endpoint | undefined) {
  if (!server) return 'DIRECT'
  const type = { http: 'PROXY', https: 'HTTPS', socks4: 'SOCKS', socks5: 'SOCKS5' }[server.scheme]
  return `${type} ${server.host}:${server.port}`
}

export function routingTable(config: Config, profile: AutoProfile | FixedProfile): RoutingTable {
  const rules = profile.type === 'auto' ? profile.rules : []
  const fallback = profile.type === 'auto' ? profile.fallback : profile.id
  const ids = new Set([fallback, ...rules.map((r) => r.target)])
  const list = profile.type === 'auto' && profile.list?.enabled ? indexList(profile.list) : undefined
  if (list) ids.add(list.target)
  const proxies = config.profiles.filter((p): p is FixedProfile => p.type === 'fixed' && ids.has(p.id))
  return {
    rules: rules.map(({ type, pattern, target, enabled }) => ({ type, pattern, target, enabled })),
    fallback,
    list,
    proxies: proxies.map((p) => ({
      id: p.id,
      server: directive(p.server),
      bypass: p.bypass,
      http: p.http && directive(p.http),
      https: p.https && directive(p.https),
    })),
  }
}

export function compilePac(config: Config, profile: AutoProfile) {
  const table = routingTable(config, profile)
  table.rules = table.rules.filter((rule) => rule.enabled)
  const data = JSON.stringify(table).replace(
    /[^\x20-\x7e]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )
  return [
    `var routingTable = ${data};`,
    `var resolveRoute = (${decide.toString()});`,
    'function FindProxyForURL(url, host) { return resolveRoute(routingTable, url, host).directive; }',
  ].join('\n')
}

export function proxyConfig(config: Config, profile: Profile): chrome.proxy.ProxyConfig {
  switch (profile.type) {
    case 'direct':
    case 'system':
      return { mode: profile.type }
    case 'fixed': {
      const rules: chrome.proxy.ProxyRules = { bypassList: profile.bypass }
      if (profile.http || profile.https) {
        if (profile.http) rules.proxyForHttp = profile.http
        if (profile.https) rules.proxyForHttps = profile.https
        if (profile.server) rules.fallbackProxy = profile.server
      } else if (profile.server) rules.singleProxy = profile.server
      return { mode: 'fixed_servers', rules }
    }
    case 'auto':
      return { mode: 'pac_script', pacScript: { data: compilePac(config, profile), mandatory: true } }
    case 'pac':
      return {
        mode: 'pac_script',
        pacScript:
          profile.source === 'url'
            ? { url: new URL(profile.value).href, mandatory: true }
            : { data: profile.value, mandatory: true },
      }
  }
}

export function testRoute(config: Config, profile: AutoProfile | FixedProfile, input: string) {
  const value = input.trim()
  let url: URL
  try {
    url = new URL(/^[\w+-]+:\/\//.test(value) ? value : `https://${value}`)
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) || url.username || url.password)
      throw new Error()
  } catch {
    throw new Error('Enter a valid hostname or URL, like https://example.com.')
  }
  url.hash = ''
  // Chromium strips paths and queries from secure URLs before invoking PAC.
  const sanitized = ['https:', 'wss:'].includes(url.protocol) ? `${url.origin}/` : url.href
  const result = decide(routingTable(config, profile), sanitized, url.hostname)
  return { ...result, url: sanitized, host: url.hostname }
}
