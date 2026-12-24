import {
  ArrowRight,
  BookOpen,
  CircleHelp,
  ExternalLink,
  Monitor,
  Moon,
  RotateCcw,
  Sun,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { allProfiles, type Preferences } from '../core/model'
import { isExtension } from '../platform/client'
import { useApp } from '../ui/app'
import { Select, Switch } from '../ui/components'
import type { Actions } from './main'
import './settings.css'

const themes = [
  { key: 'light', icon: Sun, name: 'Light' },
  { key: 'dark', icon: Moon, name: 'Dark' },
  { key: 'system', icon: Monitor, name: 'System' },
] as const

function ListPermissions() {
  const { notify } = useApp()
  const [origins, setOrigins] = useState<string[]>([])
  useEffect(() => {
    function read() {
      chrome.permissions
        .getAll()
        .then((value) => setOrigins((value.origins ?? []).filter((site) => site.startsWith('https://'))))
    }
    read()
    chrome.permissions.onRemoved.addListener(read)
    chrome.permissions.onAdded.addListener(read)
    return () => {
      chrome.permissions.onRemoved.removeListener(read)
      chrome.permissions.onAdded.removeListener(read)
    }
  }, [])
  if (!origins.length) return null
  async function revoke(site: string) {
    try {
      const removed = await chrome.permissions.remove({ origins: [site] })
      notify(
        removed ? 'Access revoked. Saved rules are still available.' : 'Could not revoke access.',
        !removed,
      )
    } catch {
      notify('Check site permissions in the browser’s extension settings.', true)
    }
  }
  return (
    <section className="panel settings">
      <h2>Rule list permissions</h2>
      {origins.map((origin) => (
        <div className="setting-row" key={origin}>
          <div>
            <strong>{new URL(origin).hostname}</strong>
            <p>Revoking access keeps the local copy. The next update will ask for permission.</p>
          </div>
          <button type="button" className="btn compact" onClick={() => revoke(origin)}>
            Revoke
          </button>
        </div>
      ))}
    </section>
  )
}

export function Settings() {
  const { config, save, busy, activate, siteTools, setSiteTools, preview } = useApp()
  const prefs = config.preferences
  const change = (patch: Partial<Preferences>) =>
    save({ ...config, preferences: { ...prefs, ...patch } })
  return (
    <>
      <div className="page-head">
        <h1>Settings</h1>
      </div>
      <div className="stack">
        <section className="panel settings">
          <h2>Appearance</h2>
          <div className="setting-row">
            <div>
              <strong>Theme</strong>
              <p>Use the same theme in settings and the toolbar.</p>
            </div>
            <div className="segments">
              {themes.map((t) => (
                <button
                  key={t.key}
                  disabled={busy}
                  type="button"
                  aria-pressed={t.key === prefs.theme}
                  onClick={() => change({ theme: t.key })}
                >
                  <t.icon size={16} />
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <div className="setting-row">
            <div>
              <strong>Toolbar badge</strong>
              <p>Show a short label for the active profile on the extension icon.</p>
            </div>
            <Switch
              disabled={busy}
              label="Toolbar badge"
              checked={prefs.badge}
              onChange={() => change({ badge: !prefs.badge })}
            />
          </div>
        </section>
        <section className="panel settings">
          <h2>Switching</h2>
          <div className="setting-row">
            <div>
              <strong>Startup profile</strong>
              <p>Choose which profile to use when the browser starts.</p>
            </div>
            <Select
              disabled={busy}
              aria-label="Startup profile"
              value={prefs.startup ?? ''}
              onChange={(e) => change({ startup: e.target.value || null })}
            >
              <option value="">Keep last selection</option>
              {allProfiles(config).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="setting-row">
            <div>
              <strong>Reload active tab</strong>
              <p>Reload the page after switching profiles or adding a site rule from the toolbar.</p>
            </div>
            <Switch
              disabled={busy}
              label="Reload active tab"
              checked={prefs.reload}
              onChange={() => change({ reload: !prefs.reload })}
            />
          </div>
          <div className="setting-row">
            <div>
              <strong>Browser default</strong>
              <p>
                Release control and keep your profiles and rules. Your startup preference still applies
                next time.
              </p>
            </div>
            <button
              className="btn"
              type="button"
              onClick={() => activate(null)}
              disabled={busy || !config.activeId}
            >
              <RotateCcw size={16} />
              Restore default
            </button>
          </div>
        </section>
        <section className="panel settings">
          <h2>Privacy</h2>
          <div className="setting-row">
            <div>
              <strong>Site tools</strong>
              <p>
                {preview
                  ? 'The web preview uses github.com as an example. It cannot read your tabs.'
                  : 'Allow Ziglane to read the active tab URL when you open the popup. The route is checked locally. Saving a rule keeps the host.'}
              </p>
              <a className="link" href="./privacy.html" target="_blank" rel="noreferrer">
                Privacy policy <ExternalLink size={14} />
              </a>
            </div>
            <Switch label="Site tools" checked={siteTools} onChange={() => setSiteTools(!siteTools)} />
          </div>
        </section>
        {isExtension && <ListPermissions />}
      </div>
    </>
  )
}

const help = [
  [
    'How do I start?',
    'Install the extension, then edit Local proxy or create a profile with your proxy provider’s host and port. Click its name to activate it. Ziglane keeps your existing settings until you choose a profile. The example ports 7890 and 1080 need a running proxy on your device.',
  ],
  [
    'How do I route just a few sites through a proxy?',
    'Open Rules and select an Auto Switch profile. Set the fallback to Direct. Add a domain rule with your proxy as its target, then activate the profile. You can also add an exact host from the toolbar.',
  ],
  [
    'Why did my rule miss?',
    'The first enabled match wins. A domain rule for example.com includes the root and subdomains. A host wildcard like *.example.com includes only subdomains. HTTPS hides paths and queries. The browser automatically bypasses loopback and link-local addresses.',
  ],
  [
    'How can I bring my ZeroOmega settings over?',
    'Export your old settings, then choose a JSON or .bak file in Backups. Check the import warnings before merging. Common proxies, PAC scripts and single-target lists are supported. Fetch URL-only lists manually. Check any rules that used authentication, regular expressions or nested profiles before switching.',
  ],
  [
    'How do I get back online?',
    'Choose Direct or use Restore default in Settings. Check that the proxy is running and that the protocol and port match. For PAC profiles, check the URL or script. If you have multiple proxy extensions, disable the conflicting one before switching.',
  ],
  [
    'What stays on this device?',
    'Profiles and rules stay in browser storage. With Site tools enabled, Ziglane reads the current URL when you open the popup. It keeps no browsing log. Route tests run locally. Your chosen proxy handles routed traffic. Chrome downloads remote PAC files. Manual rule list updates request permission for that host.',
  ],
]
export function Help({ go }: Pick<Actions, 'go'>) {
  const { preview } = useApp()
  return (
    <>
      <div className="page-head">
        <h1>Help</h1>
      </div>
      <div className="stack">
        {preview && (
          <section className="panel help-lead">
            <span className="profile-icon" data-color="blue">
              <BookOpen size={21} />
            </span>
            <div>
              <h2>Web preview</h2>
              <p>
                This preview uses example profiles and stores changes locally in this site. Your browser
                proxy stays unchanged. To apply a profile, load the unpacked extension in Chrome or Edge.
              </p>
              <a className="link" href="./popup.html" target="_blank" rel="noreferrer">
                Preview toolbar
                <ExternalLink size={14} />
              </a>
            </div>
          </section>
        )}
        <section className="panel settings keymap">
          <h2>Keyboard shortcuts</h2>
          <div className="setting-row">
            <span>Search profiles</span>
            <kbd>/</kbd>
          </div>
          <div className="setting-row">
            <span>Move through an open menu</span>
            <div className="row">
              <kbd>↑</kbd>
              <kbd>↓</kbd>
            </div>
          </div>
          <div className="setting-row">
            <span>Use the selected action</span>
            <kbd>Enter</kbd>
          </div>
          <div className="setting-row">
            <span>Clear search or close a dialog</span>
            <kbd>Esc</kbd>
          </div>
        </section>
        <section className="panel settings help">
          <h2 className="row">
            <CircleHelp size={19} />
            Common questions
          </h2>
          {help.map(([q, a], i) => (
            <details key={q} open={i === 0}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <div className="row">
          <button type="button" className="link" onClick={() => go('profiles')}>
            View profiles
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </>
  )
}
