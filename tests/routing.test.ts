import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { initialConfig } from '../src/core/defaults'
import {
  type AutoProfile,
  type Condition,
  type FixedProfile,
  type Rule,
  validateConfig,
} from '../src/core/model'
import { compilePac, proxyConfig, testRoute } from '../src/core/routing'

function fixture() {
  const config = initialConfig()
  const auto = config.profiles.find((p): p is AutoProfile => p.type === 'auto')
  const fixed = config.profiles.find((p): p is FixedProfile => p.type === 'fixed')
  if (!auto || !fixed) throw new Error('missing fixture')
  return { config, auto, fixed }
}
function rule(type: Condition, pattern: string, target = 'local', enabled = true): Rule {
  return { id: crypto.randomUUID(), type, pattern, target, enabled }
}

describe('route evaluation and PAC', () => {
  it.each([
    ['domain', 'example.com', 'example.com', true],
    ['domain', 'example.com', 'https://A.B.example.com:443/abc', true],
    ['domain', 'example.com', 'notexample.com', false],
    ['host', '*.example.com', 'example.com', false],
    ['host', 'a?.*.example.com', 'a2.dev.example.com', true],
    ['host', 'a?.*.example.com', 'a20.dev.example.com', false],
    ['url', 'https://example.com/path*', 'https://example.com/path/1', false],
    ['url', 'http://example.com/path*', 'http://example.com/path/1', true],
    ['url', '*://example.com:8443/*', 'https://example.com:8443/path', true],
    ['url', '*#abc', 'http://example.com/path#abc', false],
    ['scheme', 'http', 'https://example.com', false],
    ['scheme', 'http', 'http://example.com', true],
    ['cidr', '10.64.0.0/10', '10.127.0.1', true],
    ['cidr', '10.64.0.0/10', '10.128.0.1', false],
    ['cidr', '192.168.0.1/32', '192.168.0.1', true],
    ['cidr', '0.0.0.0/0', 'example.com', false],
    ['cidr', '0.0.0.0/0', '192.168.0.3', true],
  ] as const)('%s %s with %s', (type, pattern, input, matches) => {
    const { config, auto } = fixture()
    auto.rules = [rule(type, pattern)]
    const result = testRoute(config, auto, input)
    const expected = matches ? 'PROXY 127.0.0.1:7890' : 'DIRECT'
    expect(result.directive).toBe(expected)
    const script = compilePac(config, auto)
    expect(
      runInNewContext(
        `${script}\nFindProxyForURL(url,host)`,
        { url: result.url, host: result.host },
        { timeout: 1000 },
      ),
    ).toBe(expected)
  })

  it('respects priority, disabled rules and a remote fallback', () => {
    const { config, auto } = fixture()
    auto.fallback = 'socks'
    auto.rules = [
      rule('host', '*', 'local', false),
      rule('host', 'cdn.example.com', 'direct'),
      rule('domain', 'example.com'),
    ]
    expect(testRoute(config, auto, 'cdn.example.com')).toMatchObject({ index: 1, directive: 'DIRECT' })
    expect(testRoute(config, auto, 'api.example.com').directive).toBe('PROXY 127.0.0.1:7890')
    expect(testRoute(config, auto, 'example.net').directive).toBe('SOCKS5 127.0.0.1:1080')
  })

  it('never treats pattern text as JavaScript in generated scripts', () => {
    const { config, auto } = fixture()
    auto.rules = [rule('url', 'café");throw(new.Error());/*')]
    const script = compilePac(config, auto)
    expect(Buffer.byteLength(script)).toBe(script.length)
    expect(
      runInNewContext(
        `${script}\nFindProxyForURL("https://example.com/", "example.com")`,
        {},
        { timeout: 1000 },
      ),
    ).toBe('DIRECT')
  })

  it('matches bypass syntax and implicit localhost safety rules', () => {
    const { config, fixed } = fixture()
    fixed.bypass = [
      '*.internal.net',
      '192.168.0.0/16',
      '<local>',
      'https://example.com:8443',
      '[2001:db8::1]',
    ]
    for (const input of [
      'work.internal.net',
      '192.168.1.16',
      'printer',
      'https://example.com:8443',
      '[2001:db8::1]',
    ]) {
      expect(testRoute(config, fixed, input).directive).toBe('DIRECT')
    }
    for (const input of ['internal.net', '192.169.1.16', 'http://example.com:8443', 'example.com']) {
      expect(testRoute(config, fixed, input).directive).toMatch(/^PROXY /)
    }
    for (const input of [
      'localhost',
      'a.localhost',
      '[::1]',
      '127.9.9.9',
      '169.254.1.1',
      '[fe80::a]',
      '0.0.0.0',
    ]) {
      expect(testRoute(config, fixed, input).bypass).toBe('implicit')
    }
  })

  it('supports per-protocol overrides, transport schemes and direct omissions', () => {
    const { config, fixed, auto } = fixture()
    fixed.server = undefined
    fixed.http = { scheme: 'socks4', host: 's.example.org', port: 1080 }
    fixed.https = { scheme: 'https', host: 'p.example.org', port: 443 }
    auto.fallback = fixed.id
    expect(proxyConfig(config, fixed)).toEqual({
      mode: 'fixed_servers',
      rules: { bypassList: fixed.bypass, proxyForHttp: fixed.http, proxyForHttps: fixed.https },
    })
    expect(testRoute(config, auto, 'http://example.com').directive).toBe('SOCKS s.example.org:1080')
    expect(testRoute(config, auto, 'https://example.com').directive).toBe('HTTPS p.example.org:443')
    fixed.http = undefined
    expect(testRoute(config, auto, 'http://example.com').directive).toBe('DIRECT')
  })

  it('supports either a URL or inline PAC and sets mandatory', () => {
    const { config } = fixture()
    const pac = config.profiles.find((p) => p.type === 'pac')
    if (!pac) throw new Error('missing fixture')
    expect(proxyConfig(config, pac).pacScript).toEqual({ data: pac.value, mandatory: true })
    const url = 'https://example.com/proxy.pac'
    expect(proxyConfig(config, { ...pac, source: 'url', value: url }).pacScript).toEqual({
      url,
      mandatory: true,
    })
  })

  it.each(['ws', 'wss'])('follows Chromium proxy precedence for %s requests', (scheme) => {
    const { config, auto, fixed } = fixture()
    fixed.http = { scheme: 'http', host: 'proxy.test', port: 8080 }
    fixed.https = { scheme: 'https', host: 'secure.test', port: 8443 }
    auto.fallback = fixed.id
    const url = `${scheme}://chat.example.org/`
    function check(expected: string) {
      for (const profile of [fixed, auto]) {
        expect(testRoute(config, profile, url).directive).toBe(expected)
      }
      expect(
        runInNewContext(
          `${compilePac(config, auto)}\nFindProxyForURL(url, "chat.example.org")`,
          { url },
          { timeout: 1000 },
        ),
      ).toBe(expected)
    }
    check('PROXY 127.0.0.1:7890')
    fixed.server = undefined
    check('HTTPS secure.test:8443')
    fixed.https = undefined
    check('PROXY proxy.test:8080')
  })

  it('handles international domains, credentials, invalid URLs and URL sanitization', () => {
    const { config, auto } = fixture()
    auto.rules = [rule('domain', 'bücher.example')]
    const parsed = validateConfig(config).profiles.find((p) => p.type === 'auto')
    if (!parsed) throw new Error('missing fixture')
    expect(testRoute(config, parsed, 'www.bücher.example').target).toBe('local')
    expect(testRoute(config, parsed, 'https://example.org/private?x=1#hash').url).toBe(
      'https://example.org/',
    )
    for (const input of ['', 'invalid domain', 'file:///tmp/a', 'https://user:pass@example.com']) {
      expect(() => testRoute(config, auto, input)).toThrow()
    }
  })
})
