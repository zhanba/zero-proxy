import { z } from 'zod'
import { initialConfig } from './defaults'
import { listUrl, omegaHost, parseList } from './lists'
import {
  type AutoProfile,
  allProfiles,
  availableProfileName,
  builtins,
  type Color,
  type Config,
  type CustomProfile,
  normalizeBypass,
  normalizePattern,
  profileSchema,
  type Rule,
  type RuleList,
  validateConfig,
} from './model'
import { pacProblem } from './pac'

export type ImportPlan = {
  config: Config
  source: 'Ziglane' | 'ZeroOmega / SwitchyOmega'
  warnings: string[]
}

export function exportBackup(config: Config) {
  const data = { app: 'ziglane', config }
  const pretty = JSON.stringify(data, null, 2)
  return new TextEncoder().encode(pretty).length > maxFileSize ? JSON.stringify(data) : pretty
}

export const maxFileSize = 8 * 1024 * 1024

function readJson(text: string): unknown {
  try {
    const raw = text.trim()
    if (raw.startsWith('{')) return JSON.parse(raw)
    const bytes = Uint8Array.from(atob(raw), (ch) => ch.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new Error('Could not read this file. Choose a JSON or .bak backup from Ziglane or ZeroOmega.')
  }
}

const object = z.record(z.string(), z.unknown())
const legacyRule = z.object({
  profileName: z.string(),
  condition: z.object({
    conditionType: z.string(),
    pattern: z.string().optional(),
    scheme: z.string().optional(),
    ip: z.string().optional(),
    prefixLength: z.number().optional(),
  }),
  disabled: z.boolean().optional(),
})

function legacyCondition(input: z.infer<typeof legacyRule>['condition']) {
  const pattern = input.pattern?.trim() ?? ''
  switch (input.conditionType) {
    case 'HostWildcardCondition':
      return omegaHost(pattern)
    case 'TrueCondition':
      return { type: 'host', pattern: '*' } as const
    case 'UrlWildcardCondition':
      return { type: 'url', pattern } as const
    case 'KeywordCondition':
      return { type: 'url', pattern: `http://*${pattern}*` } as const
    case 'SchemeCondition':
      return { type: 'scheme', pattern: input.scheme ?? pattern } as const
    case 'IpCondition':
      return { type: 'cidr', pattern: `${input.ip}/${input.prefixLength}` } as const
    default:
      return null
  }
}

function migrateList(
  value: Record<string, unknown>,
  name: string,
  targets: Map<string, string>,
  warnings: string[],
) {
  const target = targets.get(String(value.matchProfileName ?? 'direct'))
  if (!target) {
    warnings.push(`Skipped the list for “${name}” because its target is missing.`)
    return
  }
  const format =
    value.format === 'AutoProxy' || value.profileType === 'AutoProxyRuleListProfile'
      ? 'AutoProxy'
      : 'Switchy'
  const url =
    typeof value.sourceUrl === 'string' && listUrl(value.sourceUrl) ? value.sourceUrl : undefined
  if (value.sourceUrl && !url) warnings.push(`Dropped the invalid or non-HTTPS list URL for “${name}”.`)
  let text = ''
  try {
    const parsed = parseList(typeof value.ruleList === 'string' ? value.ruleList : '', format)
    if (parsed.entries.length) text = parsed.text
    if (parsed.skipped.length)
      warnings.push(`Skipped ${parsed.skipped.length} unsupported entries in the list for “${name}”.`)
  } catch {
    warnings.push(`Could not read the list for “${name}”.`)
  }
  if (!text && !url) {
    warnings.push(`Skipped the empty list for “${name}”. It has no valid URL.`)
    return
  }
  if (!text)
    warnings.push(`“${name}” contains only a list URL. Fetch the list in Rules before enabling it.`)
  return { target, format, text, url, enabled: Boolean(text) } satisfies RuleList
}

function migrateOmega(data: Record<string, unknown>): ImportPlan {
  const profiles: CustomProfile[] = []
  const warnings: string[] = []
  const targets = new Map([['direct', 'direct']])
  const lists = new Map<string, Record<string, unknown>>()
  const aliases = new Map<string, string>()
  const automatic: { name: string; value: Record<string, unknown> }[] = []
  for (const [key, raw] of Object.entries(data)) {
    if (!key.startsWith('+')) continue
    const parsed = object.safeParse(raw)
    if (!parsed.success) {
      warnings.push(`Skipped “${key.slice(1)}” because its format is invalid.`)
      continue
    }
    const value = parsed.data
    const name = typeof value.name === 'string' ? value.name : key.slice(1)
    const id = crypto.randomUUID()
    if (
      ['RuleListProfile', 'AutoProxyRuleListProfile', 'SwitchyRuleListProfile'].includes(
        String(value.profileType),
      )
    ) {
      lists.set(name, value)
      continue
    }
    if (value.profileType === 'SwitchProfile') {
      automatic.push({ name, value })
      continue
    }
    if (
      value.profileType === 'VirtualProfile' &&
      typeof value.defaultProfileName === 'string' &&
      (value.rules === undefined || (Array.isArray(value.rules) && value.rules.length === 0))
    ) {
      aliases.set(name, value.defaultProfileName)
      continue
    }
    let candidate: unknown
    if (value.profileType === 'FixedProfile') {
      if (value.auth) warnings.push(`Credentials for “${name}” will not be imported.`)
      if (value.proxyForFtp) warnings.push(`Skipped the FTP proxy for “${name}”.`)
      const bypass: string[] = []
      if (Array.isArray(value.bypassList)) {
        for (const line of value.bypassList) {
          const item = typeof line === 'string' ? line : line?.pattern
          const entry = typeof item === 'string' && normalizeBypass(item)
          if (entry) bypass.push(entry)
          else warnings.push(`Skipped an unsupported bypass rule in “${name}”.`)
        }
      }
      const palette: Color[] = ['orange', 'teal', 'pink', 'blue']
      candidate = {
        name,
        id,
        type: 'fixed',
        server: value.fallbackProxy ?? value.singleProxy ?? undefined,
        http: value.proxyForHttp ?? undefined,
        https: value.proxyForHttps ?? undefined,
        color: palette[profiles.length % palette.length],
        bypass,
      }
    } else if (value.profileType === 'PacProfile') {
      candidate = {
        name,
        id,
        type: 'pac',
        color: 'violet',
        source: value.pacUrl ? 'url' : 'script',
        value: value.pacUrl || value.pacScript,
      }
    } else {
      warnings.push(`Skipped “${name}” because this profile type is unsupported.`)
      continue
    }
    const result = profileSchema.safeParse(candidate)
    if (!result.success) {
      warnings.push(`Skipped “${name}” because its settings are incomplete.`)
      continue
    }
    if (result.data.type === 'pac' && result.data.source === 'script') {
      const problem = pacProblem(result.data.value)
      if (problem) {
        warnings.push(`Skipped “${name}”. ${problem}`)
        continue
      }
    }
    profiles.push(result.data)
    if (result.data.type === 'fixed' && name !== 'direct') targets.set(name, id)
  }

  // Virtual profiles can have a mutable target in Omega. Resolve a simple
  // alias only if its original target is known, regardless of export order.
  const baseTargets = new Map(targets)
  for (const [name, destination] of aliases) {
    const target = baseTargets.get(destination)
    if (!target || targets.has(name) || lists.has(destination)) {
      warnings.push(`Skipped virtual profile “${name}”. Its target must be Direct or a proxy server.`)
      continue
    }
    targets.set(name, target)
    automatic.push({ name, value: { defaultProfileName: destination, rules: [] } })
    warnings.push(
      `Converted “${name}” to Auto Switch. Rules using it now refer directly to “${destination}”.`,
    )
  }
  const referenced = new Set(automatic.map((p) => p.value.defaultProfileName))
  for (const name of lists.keys()) {
    if (!referenced.has(name)) automatic.push({ name, value: { rules: [], defaultProfileName: name } })
  }
  for (const { name, value } of automatic) {
    const fallbackName = String(value.defaultProfileName ?? 'direct')
    const attached = lists.get(fallbackName)
    const list = attached && migrateList(attached, name, targets, warnings)
    const fallback = targets.get(
      attached ? String(attached.defaultProfileName ?? 'direct') : fallbackName,
    )
    if (!fallback || !Array.isArray(value.rules)) {
      warnings.push(`Skipped “${name}”. Check its fallback profile and rule list.`)
      continue
    }
    const rules: Rule[] = []
    for (const [index, raw] of value.rules.entries()) {
      const parsed = legacyRule.safeParse(raw)
      const target = parsed.success && targets.get(parsed.data.profileName)
      const rawCondition = parsed.success && parsed.data.condition
      const conditions =
        rawCondition && rawCondition.conditionType === 'HostWildcardCondition'
          ? (rawCondition.pattern ?? '').split('|').map(omegaHost)
          : [rawCondition && legacyCondition(rawCondition)]
      if (
        !parsed.success ||
        !target ||
        conditions.some((c) => !c || !normalizePattern(c.type, c.pattern))
      ) {
        warnings.push(`Skipped rule ${index + 1} in “${name}” because it could not be converted.`)
        continue
      }
      for (const condition of conditions) {
        if (condition)
          rules.push({ id: crypto.randomUUID(), ...condition, target, enabled: !parsed.data.disabled })
      }
    }
    profiles.push({ id: crypto.randomUUID(), name, type: 'auto', color: 'blue', fallback, rules, list })
  }
  if (!profiles.length) throw new Error('No supported profiles found in this backup.')
  const config = initialConfig()
  // Resolve display names after translating every rule reference to a stable ID.
  const names = new Set<string>(builtins.map((p) => p.name.toLowerCase()))
  config.profiles = profiles.map((profile) => {
    const name = availableProfileName(profile.name.trim(), names)
    names.add(name.toLowerCase())
    if (name !== profile.name) warnings.push(`Renamed “${profile.name}” to “${name}”.`)
    return { ...profile, name }
  })
  config.pinned = ['direct', 'system', ...profiles.slice(0, 3).map((p) => p.id)]
  return { source: 'ZeroOmega / SwitchyOmega', warnings, config: validateConfig(config) }
}

export function parseBackup(text: string): ImportPlan {
  if (new TextEncoder().encode(text).length > maxFileSize) throw new Error('Backups can be up to 8 MB.')
  const parsed = object.safeParse(readJson(text))
  if (!parsed.success) throw new Error('Invalid backup data.')
  const data = parsed.data
  if (data.app === 'ziglane' || data.app === 'zero-proxy') {
    const config = validateConfig(data.config)
    for (const profile of config.profiles) {
      if (profile.type !== 'pac' || profile.source !== 'script') continue
      const problem = pacProblem(profile.value)
      if (problem) throw new Error(`“${profile.name}” — ${problem}`)
    }
    return { config, source: 'Ziglane', warnings: [] }
  }
  if (data.schemaVersion === 2 || Object.keys(data).some((key) => key.startsWith('+')))
    return migrateOmega(data)
  throw new Error('Unknown format. Choose a Ziglane or ZeroOmega backup.')
}

// Imported profiles are never auto-activated. Merging remaps internal references
// as a unit, so same-name profiles cannot accidentally redirect a rule.
export function applyImport(current: Config, incoming: Config, replace: boolean): Config {
  if (replace)
    return validateConfig({
      ...incoming,
      activeId: null,
      preferences: { ...incoming.preferences, startup: null },
    })
  const ids = new Map(incoming.profiles.map((p) => [p.id, crypto.randomUUID()]))
  const remap = (id: string) => ids.get(id) ?? id
  const names = new Set(allProfiles(current).map((p) => p.name.toLowerCase()))
  const profiles = incoming.profiles.map((p) => {
    const name = availableProfileName(p.name, names)
    names.add(name.toLowerCase())
    const next = { ...p, id: remap(p.id), name }
    if (next.type !== 'auto') return next
    const auto: AutoProfile = {
      ...next,
      fallback: remap(next.fallback),
      list: next.list && { ...next.list, target: remap(next.list.target) },
      rules: next.rules.map((r) => ({ ...r, target: remap(r.target) })),
    }
    return auto
  })
  return validateConfig({ ...current, profiles: [...current.profiles, ...profiles] })
}
