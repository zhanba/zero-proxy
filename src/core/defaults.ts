import type { Config, FixedProfile, Rule } from './model'

export const defaultBypass = ['<local>', 'localhost', '127.0.0.1', '[::1]']

export function initialConfig(preview = false): Config {
  const local: FixedProfile = {
    type: 'fixed',
    id: 'local',
    name: 'Local proxy',
    color: 'blue',
    server: { scheme: 'http', host: '127.0.0.1', port: 7890 },
    bypass: [...defaultBypass],
  }
  const socks: FixedProfile = {
    type: 'fixed',
    id: 'socks',
    name: preview ? 'Development' : 'Local SOCKS5',
    color: 'teal',
    server: { scheme: 'socks5', host: '127.0.0.1', port: 1080 },
    bypass: [...defaultBypass],
  }
  const examples: Rule[] = [
    'github.com',
    'githubusercontent.com',
    'npmjs.org',
    'stackoverflow.com',
    'developer.mozilla.org',
    'localhost',
  ].map((pattern, i) => ({
    id: `demo-${i}`,
    pattern,
    type: 'domain',
    target: i < 2 ? 'local' : i < 4 ? 'socks' : 'direct',
    enabled: true,
  }))
  return {
    version: 2,
    activeId: preview ? 'auto' : null,
    pinned: ['direct', 'system', 'auto', 'local'],
    profiles: [
      {
        type: 'auto',
        id: 'auto',
        name: 'Auto Switch',
        color: 'orange',
        fallback: 'direct',
        rules: preview ? examples : [],
      },
      local,
      socks,
      {
        type: 'pac',
        id: 'pac',
        name: preview ? 'PAC script' : 'Sample PAC',
        color: 'violet',
        source: 'script',
        value: preview
          ? 'function FindProxyForURL(url, host) {\n  if (dnsDomainIs(host, ".example.org")) return "PROXY 127.0.0.1:7890";\n  return "DIRECT";\n}'
          : 'function FindProxyForURL(url, host) {\n  return "DIRECT";\n}',
      },
    ],
    preferences: { theme: 'system', view: 'list', reload: false, badge: true, startup: null },
  }
}
