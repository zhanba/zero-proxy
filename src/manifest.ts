import pkg from '../package.json' with { type: 'json' }

export function manifest(worker: string): chrome.runtime.ManifestV3 {
  return {
    manifest_version: 3,
    name: 'Ziglane Proxy Switcher',
    short_name: 'Ziglane',
    description:
      'Switch between your own proxies, route sites by rule, and preview routing decisions locally. No proxy service included.',
    version: pkg.version,
    minimum_chrome_version: '125',
    optional_host_permissions: ['https://*/*'],
    permissions: ['proxy', 'storage', 'activeTab'],
    icons: { 16: 'icons/16.png', 32: 'icons/32.png', 48: 'icons/48.png', 128: 'icons/128.png' },
    action: { default_popup: 'popup.html', default_title: 'Ziglane' },
    background: { service_worker: worker, type: 'module' },
    options_ui: { page: 'index.html', open_in_tab: true },
  }
}
