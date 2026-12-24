import { z } from 'zod'
import { listFormats, listLimit, listUrl, parseList } from './lists'

import {
  type Condition,
  conditionLabels,
  normalizeBypass,
  normalizeHost,
  normalizePattern,
} from './patterns'
export const colors = ['blue', 'violet', 'green', 'orange', 'teal', 'pink', 'slate'] as const
export const schemes = ['http', 'https', 'socks4', 'socks5'] as const
export const profileNameLimit = 48
export {
  type Condition,
  conditionLabels,
  normalizeBypass,
  normalizeHost,
  normalizePattern,
} from './patterns'
export type Color = (typeof colors)[number]
export const builtins = [
  { id: 'direct', name: 'Direct', type: 'direct', color: 'green' },
  { id: 'system', name: 'System', type: 'system', color: 'slate' },
] as const
export const typeNames = {
  direct: 'Direct',
  system: 'System',
  fixed: 'Proxy server',
  auto: 'Auto Switch',
  pac: 'PAC script',
}

const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const endpointSchema = z.object({
  scheme: z.enum(schemes),
  host: z
    .string()
    .transform(normalizeHost)
    .refine(Boolean, 'Enter a hostname or IP address without a protocol or port.'),
  port: z.number().int().min(1).max(65535),
})
export const ruleSchema = z
  .object({
    id: idSchema,
    type: z.enum(Object.keys(conditionLabels) as Condition[]),
    pattern: z.string(),
    target: idSchema,
    enabled: z.boolean(),
  })
  .transform((rule) => ({ ...rule, pattern: normalizePattern(rule.type, rule.pattern) }))
  .refine((rule) => !!rule.pattern, 'Check the pattern format.')
const common = {
  id: idSchema,
  name: z.string().trim().min(1).max(profileNameLimit),
  color: z.enum(colors),
}
const fixedSchema = z
  .object({
    ...common,
    type: z.literal('fixed'),
    server: endpointSchema.optional(),
    http: endpointSchema.optional(),
    https: endpointSchema.optional(),
    bypass: z
      .array(z.string().transform(normalizeBypass).refine(Boolean, 'Invalid bypass entry.'))
      .max(2048),
  })
  .refine((p) => p.server || p.http || p.https, 'Set up at least one proxy server.')
const listSchema = z.object({
  format: z.enum(listFormats),
  target: idSchema,
  enabled: z.boolean(),
  text: z.string().max(listLimit),
  url: z
    .string()
    .max(4096)
    .refine((value) => !!listUrl(value))
    .optional(),
})
const autoSchema = z.object({
  ...common,
  type: z.literal('auto'),
  rules: z.array(ruleSchema).max(10000),
  fallback: idSchema,
  list: listSchema.optional(),
})
export function validPac(source: 'url' | 'script', value: string) {
  if (source === 'script') return /\bFindProxyForURL\b/.test(value)
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}
const pacSchema = z
  .object({
    ...common,
    type: z.literal('pac'),
    source: z.enum(['url', 'script']),
    value: z
      .string()
      .trim()
      .min(1)
      .max(1024 * 1024),
  })
  .refine((p) => validPac(p.source, p.value), 'Enter a valid PAC URL or script.')
export const profileSchema = z.discriminatedUnion('type', [fixedSchema, autoSchema, pacSchema])
const configSchema = z.object({
  version: z.literal(2),
  activeId: idSchema.nullable(),
  profiles: z.array(profileSchema).max(200),
  pinned: z.array(idSchema).max(202),
  preferences: z.object({
    theme: z.enum(['light', 'dark', 'system']),
    view: z.enum(['grid', 'list']),
    reload: z.boolean(),
    badge: z.boolean(),
    startup: idSchema.nullable(),
  }),
})
export type Endpoint = z.infer<typeof endpointSchema>
export type Rule = z.infer<typeof ruleSchema>
export type Config = z.infer<typeof configSchema>
export type FixedProfile = z.infer<typeof fixedSchema>
export type RuleList = z.infer<typeof listSchema>
export type AutoProfile = z.infer<typeof autoSchema>
export type CustomProfile = z.infer<typeof profileSchema>
export type Profile = CustomProfile | (typeof builtins)[number]
export type Preferences = Config['preferences']

export function allProfiles(config: Config): Profile[] {
  return [...builtins, ...config.profiles]
}

export function orderedProfiles(config: Config) {
  const profiles = allProfiles(config)
  const byId = new Map(profiles.map((profile) => [profile.id, profile]))
  const pinned = new Set(config.pinned)
  return [
    ...config.pinned.flatMap((id) => byId.get(id) ?? []),
    ...profiles.filter((profile) => !pinned.has(profile.id)),
  ]
}

export function findProfile(config: Config, id: string | null) {
  return allProfiles(config).find((p) => p.id === id)
}

export function ruleTargets(config: Config) {
  return allProfiles(config).filter((p) => p.type === 'fixed' || p.type === 'direct')
}

// Make space for a copy label or sequence number without splitting a surrogate pair.
export function availableProfileName(base: string, taken: ReadonlySet<string>, label = '') {
  for (let index = 1; ; index++) {
    const suffix = index === 1 ? label : `${label} (${index})`
    const prefix = base.slice(0, profileNameLimit - suffix.length).replace(/[\ud800-\udbff]$/, '')
    const name = prefix.trimEnd() + suffix
    if (!taken.has(name.toLowerCase())) return name
  }
}

// Match only the built-in names shipped by 0.1.0. Never translate custom
// names or external profiles, even if the user writes them in another language.
const oldPresets = new Map([
  ['auto/\u81ea\u52a8\u5207\u6362', 'Auto Switch'],
  ['local/\u672c\u5730\u4ee3\u7406', 'Local proxy'],
  ['socks/\u5f00\u53d1\u73af\u5883', 'Development'],
  ['socks/\u672c\u5730 SOCKS5', 'Local SOCKS5'],
  ['pac/PAC \u811a\u672c', 'PAC script'],
  ['pac/PAC \u793a\u4f8b', 'Sample PAC'],
])

// Profile references use IDs, so resolving a conflict with an English
// built-in label does not change the user's routing decisions.
const previousConfig = configSchema.extend({ version: z.literal(1) }).transform((saved): Config => {
  const reserved = new Set<string>(builtins.map((p) => p.name.toLowerCase()))
  const taken = new Set([...reserved, ...saved.profiles.map((p) => p.name.toLowerCase())])
  const profiles = saved.profiles.map((p) => {
    const translated = oldPresets.get(`${p.id}/${p.name}`)
    if (!translated && !reserved.has(p.name.toLowerCase())) return p
    const name = availableProfileName(translated ?? p.name, taken)
    taken.add(name.toLowerCase())
    return { ...p, name }
  })
  return { ...saved, version: 2, profiles }
})

export function validateConfig(input: unknown): Config {
  const legacy = input && typeof input === 'object' && 'version' in input && input.version === 1
  const result = (legacy ? previousConfig : configSchema).safeParse(input)
  if (!result.success) {
    const path = result.error.issues[0]?.path.join('.')
    throw new Error(`Invalid settings. Check ${path || 'the backup file'}.`)
  }
  const config = result.data
  const profiles = allProfiles(config)
  const ids = new Set(profiles.map((p) => p.id))
  const names = new Set(profiles.map((p) => p.name.toLowerCase()))
  if (ids.size !== profiles.length || names.size !== profiles.length)
    throw new Error('Profiles need unique names and IDs.')
  if ([config.activeId, config.preferences.startup, ...config.pinned].some((id) => id && !ids.has(id)))
    throw new Error('These settings refer to a missing profile.')
  if (new Set(config.pinned).size !== config.pinned.length)
    throw new Error('A profile can only be pinned once.')
  const targets = new Set(ruleTargets(config).map((p) => p.id))
  for (const p of config.profiles) {
    if (p.type !== 'auto') continue
    if (
      !targets.has(p.fallback) ||
      (p.list && !targets.has(p.list.target)) ||
      p.rules.some((rule) => !targets.has(rule.target))
    )
      throw new Error(`Choose Direct or an existing proxy as the target for “${p.name}”.`)
    if (p.list) {
      const parsed = parseList(p.list.text, p.list.format)
      if (p.list.enabled && !parsed.entries.length)
        throw new Error(`Check the rule list for “${p.name}”.`)
    }
    if (new Set(p.rules.map((r) => r.id)).size !== p.rules.length)
      throw new Error('Rule IDs must be unique.')
  }
  if (new TextEncoder().encode(JSON.stringify(config)).length > 4 * 1024 * 1024)
    throw new Error('Settings exceed 4 MB. Remove some rules or shorten your scripts.')
  return config
}

export function upsertProfile(config: Config, profile: CustomProfile): Config {
  const exists = config.profiles.some((p) => p.id === profile.id)
  return {
    ...config,
    profiles: exists
      ? config.profiles.map((p) => (p.id === profile.id ? profile : p))
      : [...config.profiles, profile],
  }
}

export function references(config: Config, id: string) {
  return config.profiles.filter(
    (p) =>
      p.type === 'auto' &&
      (p.fallback === id || p.list?.target === id || p.rules.some((r) => r.target === id)),
  )
}

export function removeProfile(config: Config, id: string): Config {
  if (config.activeId === id) throw new Error('Switch to another profile first.')
  if (references(config, id).length) throw new Error('Update the rules that use this profile first.')
  return {
    ...config,
    profiles: config.profiles.filter((p) => p.id !== id),
    pinned: config.pinned.filter((key) => key !== id),
    preferences: {
      ...config.preferences,
      startup: config.preferences.startup === id ? null : config.preferences.startup,
    },
  }
}

export function togglePin(config: Config, id: string): Config {
  return {
    ...config,
    pinned: config.pinned.includes(id)
      ? config.pinned.filter((key) => key !== id)
      : [...config.pinned, id],
  }
}

export function quantity(count: number, noun: string) {
  return `${count} ${count === 1 ? noun : noun === 'entry' ? 'entries' : `${noun}s`}`
}

export function describeProfile(profile: Profile, config: Config): string {
  switch (profile.type) {
    case 'system':
      return 'Connect using system settings'
    case 'direct':
      return 'Connect without a proxy'
    case 'fixed': {
      const server = profile.server
      if (!server || profile.http || profile.https) return 'Per-protocol settings'
      return `${server.scheme.toUpperCase()} · ${server.host}:${server.port}`
    }
    case 'auto': {
      const fallback =
        profile.fallback === 'direct' ? 'Direct' : findProfile(config, profile.fallback)?.name
      return `${quantity(profile.rules.filter((r) => r.enabled).length, 'rule')}${profile.list?.enabled ? ' + list' : ''} · Fallback to ${fallback}`
    }
    case 'pac':
      return profile.source === 'script' ? 'Local PAC script' : new URL(profile.value).hostname
  }
}

export function isCustom(p: Profile): p is CustomProfile {
  return p.type !== 'direct' && p.type !== 'system'
}
