import { describe, expect, it } from 'vitest'
import { applyImport, exportBackup, parseBackup } from '../src/core/backup'
import { initialConfig } from '../src/core/defaults'
import {
  availableProfileName,
  normalizeBypass,
  normalizeHost,
  removeProfile,
  validateConfig,
} from '../src/core/model'
import { testRoute } from '../src/core/routing'

const legacy = {
  schemaVersion: 2,
  '+Development': {
    name: 'Development',
    profileType: 'FixedProfile',
    fallbackProxy: { host: 'proxy.example.test', port: 1080, scheme: 'socks5' },
    bypassList: [
      { conditionType: 'BypassCondition', pattern: '::1' },
      { pattern: 'localhost' },
      '127.0.0.1',
    ],
  },
  '+auto switch': {
    name: 'auto switch',
    profileType: 'SwitchProfile',
    defaultProfileName: 'direct',
    rules: [
      {
        profileName: 'direct',
        condition: { conditionType: 'HostWildcardCondition', pattern: 'intranet.example.com' },
      },
      {
        profileName: 'Development',
        condition: { conditionType: 'HostWildcardCondition', pattern: '*.example.com|*.example.net' },
      },
      {
        profileName: 'Development',
        condition: { conditionType: 'HostWildcardCondition', pattern: '**.example.org' },
      },
    ],
  },
}

describe('migrating and backing up', () => {
  it('reads backups from before the rename and exports the new format', () => {
    const config = initialConfig(true)
    const old = JSON.stringify({ app: 'zero-proxy', config })
    expect(parseBackup(old).config).toEqual(config)
    expect(JSON.parse(exportBackup(config))).toEqual({ app: 'ziglane', config })
  })
  it('keeps routing references separate when names collide with English built-ins', () => {
    const backup = {
      schemaVersion: 2,
      '+Direct': { ...legacy['+Development'], name: 'Direct' },
      '+System': {
        profileType: 'SwitchProfile',
        defaultProfileName: 'direct',
        rules: [
          {
            profileName: 'Direct',
            condition: { conditionType: 'HostWildcardCondition', pattern: 'test.example.org' },
          },
        ],
      },
    }
    const { config, warnings } = parseBackup(JSON.stringify(backup))
    const [fixed, auto] = config.profiles
    expect(fixed?.name).toBe('Direct (2)')
    expect(auto?.name).toBe('System (2)')
    expect(warnings).toHaveLength(2)
    if (!fixed || auto?.type !== 'auto') throw new Error('Missing migrated profiles')
    expect(testRoute(config, auto, 'test.example.org').target).toBe(fixed.id)
    expect(testRoute(config, auto, 'other.example.org').target).toBe('direct')
  })

  it('fits suffixes without cutting a Unicode character in two', () => {
    const base = 'W'.repeat(42)
    const name = `${base}🌐`
    const label = availableProfileName(name, new Set(), ' copy')
    expect(label).toBe(`${base} copy`)
    expect(availableProfileName(name, new Set([label.toLowerCase()]), ' copy')).toBe(
      `${base.slice(0, 39)} copy (2)`,
    )
  })

  it('round-trips the native backup and safely replaces settings', () => {
    const config = initialConfig(true)
    config.preferences.startup = 'local'
    const restored = parseBackup(exportBackup(config))
    expect(restored.config).toEqual(config)
    const replacement = applyImport(initialConfig(), restored.config, true)
    expect(replacement.activeId).toBeNull()
    expect(replacement.preferences.startup).toBeNull()
    expect(replacement.profiles).toEqual(config.profiles)
  })
  it('supports base64 .bak with Unicode, wildcard variants and multiple alternatives', () => {
    const plan = parseBackup(Buffer.from(JSON.stringify(legacy), 'utf8').toString('base64'))
    expect(plan.warnings).toEqual([])
    const [server, auto] = plan.config.profiles
    if (server?.type !== 'fixed' || auto?.type !== 'auto') throw new Error('missing profiles')
    expect(server.bypass).toEqual(['[::1]', 'localhost', '127.0.0.1'])
    expect(server.name).toBe('Development')
    for (const url of ['test.example.com', 'example.com', 'example.net', 'test.example.org']) {
      expect(testRoute(plan.config, auto, url).directive).toBe('SOCKS5 proxy.example.test:1080')
    }
    for (const url of ['intranet.example.com', 'example.org', 'notexample.net']) {
      expect(testRoute(plan.config, auto, url).directive).toBe('DIRECT')
    }
  })

  it('migrates an attached rule list and remaps its target when merging', () => {
    const backup = {
      ...legacy,
      '+auto switch': { ...legacy['+auto switch'], defaultProfileName: '__ruleListOf_auto switch' },
      '+__ruleListOf_auto switch': {
        profileType: 'RuleListProfile',
        defaultProfileName: 'direct',
        matchProfileName: 'Development',
        format: 'AutoProxy',
        sourceUrl: 'https://rules.example.test/list',
        ruleList: '[AutoProxy 0.2.9]\n||listed.example.test\n@@||local.listed.example.test',
      },
    }
    const plan = parseBackup(JSON.stringify(backup))
    expect(plan.warnings).toHaveLength(0)
    const current = initialConfig(true)
    const merged = applyImport(current, plan.config, false)
    const added = merged.profiles.slice(current.profiles.length)
    const [server, auto] = added
    expect(added).toHaveLength(2)
    if (server?.type !== 'fixed' || auto?.type !== 'auto') throw new Error('migration failed')
    expect(server.id).not.toBe(plan.config.profiles[0]?.id)
    expect(server.name).toBe('Development (2)')
    expect(auto.list?.target).toBe(server.id)
    expect(testRoute(merged, auto, 'listed.example.test').target).toBe(server.id)
    expect(testRoute(merged, auto, 'local.listed.example.test').target).toBe('direct')
    expect(testRoute(merged, auto, 'www.example.com').target).toBe(server.id)
    expect(merged.activeId).toBe('auto')
    expect(merged.profiles.slice(0, current.profiles.length)).toEqual(current.profiles)
    expect(() => removeProfile(merged, server.id)).toThrow()
  })

  it('resolves simple virtual profiles before remapping references, and skips cycles', () => {
    const plan = parseBackup(
      JSON.stringify({
        '+Work': { profileType: 'VirtualProfile', defaultProfileName: 'Development' },
        '+Loop': { profileType: 'VirtualProfile', defaultProfileName: 'Loop' },
        '+Route': {
          profileType: 'SwitchProfile',
          defaultProfileName: 'direct',
          rules: [
            {
              profileName: 'Work',
              condition: { conditionType: 'HostWildcardCondition', pattern: '*.example.com' },
            },
          ],
        },
        '+Development': legacy['+Development'],
      }),
    )
    expect(plan.warnings.join(' ')).toMatch(/Converted.*Work.*Skipped virtual profile.*Loop/)
    const merged = applyImport(initialConfig(true), plan.config, false)
    expect(merged.profiles.some((p) => p.name === 'Loop')).toBe(false)
    for (const name of ['Route', 'Work']) {
      const profile = merged.profiles.find((p) => p.name === name)
      if (profile?.type !== 'auto') throw new Error('Expected an automatic profile')
      expect(testRoute(merged, profile, 'docs.example.com').directive).toBe(
        'SOCKS5 proxy.example.test:1080',
      )
    }
  })

  it('preserves remote-only list URLs disabled without fetching and reports unsupported data', () => {
    const data = {
      ...legacy,
      '+Development': {
        ...legacy['+Development'],
        auth: { all: { username: 'user', password: 'should-not-persist' } },
      },
      '+remote-list': {
        profileType: 'AutoProxyRuleListProfile',
        sourceUrl: 'https://example.test/list',
        matchProfileName: 'Development',
      },
      '+pac': { profileType: 'PacProfile', pacUrl: 'https://example.test/proxy.pac' },
      '+unsupported': { profileType: 'VirtualProfile' },
    }
    const plan = parseBackup(JSON.stringify(data))
    expect(plan.warnings).toHaveLength(3)
    expect(JSON.stringify(plan)).not.toContain('should-not-persist')
    const list = plan.config.profiles.find((p) => p.name === 'remote-list')
    expect(list).toMatchObject({
      type: 'auto',
      list: { enabled: false, text: '', url: 'https://example.test/list' },
    })
    expect(plan.config.profiles.find((p) => p.name === 'pac')).toMatchObject({
      type: 'pac',
      source: 'url',
    })
  })

  it('rejects unreadable or malformed data', () => {
    for (const raw of [
      '',
      '{}',
      'null',
      '{',
      '{"app":"ziglane","config":{}}',
      '{"app":"zero-proxy","config":{}}',
      'x'.repeat(8 * 1024 * 1024 + 1),
    ]) {
      expect(() => parseBackup(raw)).toThrow()
    }
    const config = initialConfig()
    expect(() => validateConfig({ ...config, activeId: 'unknown' })).toThrow()
    expect(() =>
      validateConfig({ ...config, profiles: [...config.profiles, config.profiles[0]] }),
    ).toThrow()
    expect(() =>
      validateConfig({ ...config, profiles: [{ ...config.profiles[0], fallback: 'system' }] }),
    ).toThrow()
    expect(() => removeProfile(initialConfig(true), 'auto')).toThrow()
  })
})

describe('input validation', () => {
  it.each([
    'user:pass@proxy.com',
    'host:8080',
    'proxy/path',
    '127.0.0.1#abc',
    'https://proxy',
    'a b',
    '*',
    'x; DIRECT',
    '10.0.0.999',
    '[::1]:123',
  ])('rejects invalid hosts %s', (value) => {
    expect(normalizeHost(value)).toBe('')
  })
  it('normalizes IDNA, IPv6 and bypass hosts', () => {
    expect(normalizeHost('bücher.example')).toMatch(/^xn--/)
    expect(normalizeHost('2001:db8::2')).toBe('[2001:db8::2]')
    expect(normalizeBypass('.example.com')).toBe('*.example.com')
    expect(normalizeBypass('https://EXAMPLE.com:8443')).toBe('https://example.com:8443')
    expect(normalizeBypass('10.1.0.0/33')).toBe('')
    expect(normalizeBypass('<-loopback>')).toBe('')
  })
})

describe('inline PAC syntax', () => {
  it('checks syntax and the entry point without executing user code', async () => {
    const { pacProblem } = await import('../src/core/pac')
    expect(pacProblem('function FindProxyForURL(url,host){\nreturn (;\n}')).toContain('line 2')
    expect(pacProblem('// function FindProxyForURL(url,host) {}')).toContain('synchronous')
    expect(pacProblem('async function FindProxyForURL(){return "DIRECT"}')).toBeDefined()
    expect(
      pacProblem('throw new Error(); function FindProxyForURL(url,host){return "DIRECT"}'),
    ).toBeUndefined()
    expect(pacProblem('var FindProxyForURL = (url, host) => "DIRECT"')).toBeUndefined()
    expect(pacProblem('this["FindProxyForURL"] = function () {return "DIRECT"}')).toBeUndefined()
    expect(pacProblem('const find = () => "DIRECT"; globalThis.FindProxyForURL = find')).toBeUndefined()
    expect(pacProblem('var FindProxyForURL = (function(){ return () => "DIRECT" })()')).toBeUndefined()
  })

  it.each([
    'var FindProxyForURL = 42',
    'FindProxyForURL = async () => "DIRECT"',
    'const FindProxyForURL = function* () { yield "DIRECT" }',
    'const FindProxyForURL = "DIRECT"',
    'const FindProxyForURL = () => "DIRECT"',
    'let FindProxyForURL = () => "DIRECT"',
    'let FindProxyForURL; FindProxyForURL = () => "DIRECT"',
    'const local = {}; local.FindProxyForURL = () => "DIRECT"',
  ])('rejects an unusable entry in %s', async (source) => {
    const { pacProblem } = await import('../src/core/pac')
    expect(pacProblem(source)).toContain('synchronous')
  })

  it('prevents an invalid script from entering through a native backup', () => {
    const config = initialConfig()
    const pac = config.profiles.find((p) => p.type === 'pac')
    if (!pac) throw new Error('missing PAC')
    pac.value = 'function FindProxyForURL(url, host) { } invalid statement'
    expect(() => parseBackup(exportBackup(config))).toThrow(/syntax error/)
  })
})
