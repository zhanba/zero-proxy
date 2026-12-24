import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Globe2,
  Plus,
  RotateCcw,
  Settings,
  Waypoints,
} from 'lucide-react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  type AutoProfile,
  type Config,
  describeProfile,
  findProfile,
  normalizeHost,
  orderedProfiles,
  type Profile,
  quantity,
  type Rule,
  ruleTargets,
  upsertProfile,
} from '../core/model'
import { testRoute } from '../core/routing'
import { activeTab, isExtension, openOptions } from '../platform/client'
import { AppProvider, useApp, Warning } from '../ui/app'
import { Brand, IconButton, ProfileIcon, Select } from '../ui/components'
import { Device } from '../ui/Device'
import './popup.css'

type Tab = NonNullable<Awaited<ReturnType<typeof activeTab>>>

function resolveSite(config: Config, active: Profile | undefined, tab: Tab) {
  if (active?.type !== 'auto' && active?.type !== 'fixed') return active?.name ?? 'Browser default'
  const result = testRoute(config, active, tab.url)
  return result.directive === 'DIRECT' ? 'Direct' : findProfile(config, result.target)?.name
}

function SiteEditor({ tab, close, refresh }: { tab: Tab; close: () => void; refresh: () => void }) {
  const { config, active, busy, save } = useApp()
  const autos = config.profiles.filter((p) => p.type === 'auto')
  const [autoId, setAutoId] = useState(active?.type === 'auto' ? active.id : autos[0]?.id)
  const profile = autos.find((p) => p.id === autoId)
  const host = normalizeHost(new URL(tab.url).hostname)
  const exact = profile?.rules.find((r) => r.type === 'host' && r.pattern === host)
  const [choice, setChoice] = useState<string>()
  const target =
    choice ??
    exact?.target ??
    (active?.type === 'fixed'
      ? active.id
      : (ruleTargets(config).find((p) => p.type === 'fixed')?.id ?? 'direct'))
  async function submit(auto: AutoProfile) {
    const rule: Rule = {
      id: exact?.id ?? crypto.randomUUID(),
      type: 'host',
      pattern: host,
      target,
      enabled: true,
    }
    const rules = [rule, ...auto.rules.filter((r) => r.id !== rule.id)]
    const updated = upsertProfile(config, { ...auto, rules })
    if (await save({ ...updated, activeId: auto.id }, 'Site rule updated')) {
      close()
      refresh()
    }
  }

  return (
    <div className="popup-edit stack">
      <div className="row">
        <IconButton label="Back" onClick={close}>
          <ArrowLeft size={19} />
        </IconButton>
        <h2>Site rule</h2>
      </div>
      <div className="site-host">
        <Globe2 size={16} />
        <strong>{host}</strong>
      </div>
      {profile ? (
        <>
          <label className="field">
            Auto Switch profile
            <Select
              value={profile.id}
              onChange={(e) => {
                setChoice(undefined)
                setAutoId(e.target.value)
              }}
            >
              {autos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="field">
            Route this site to
            <Select value={target} onChange={(e) => setChoice(e.target.value)}>
              {ruleTargets(config).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          <p className="hint">
            {exact
              ? 'Update the rule for this host and move it to the top.'
              : 'Add a rule for this exact host at the top of the list.'}{' '}
            {active?.id !== profile.id && `Saving will activate “${profile.name}”.`}
          </p>
          <button type="button" disabled={busy} className="btn primary" onClick={() => submit(profile)}>
            {active?.id === profile.id ? 'Save rule' : 'Save and activate'}
          </button>
        </>
      ) : (
        <>
          <p>Create an Auto Switch profile to add site rules.</p>
          <button type="button" className="btn" onClick={() => openOptions('rules')}>
            Manage rules
          </button>
        </>
      )}
    </div>
  )
}

function Popup() {
  const { config, active, busy, activate, preview, warning, notify, siteTools, setSiteTools } = useApp()
  const [tab, setTab] = useState<Tab>()
  const [editing, setEditing] = useState(false)
  const [prompt, setPrompt] = useState(false)
  useEffect(() => {
    if (!siteTools) {
      setTab(undefined)
      setEditing(false)
      return
    }
    setPrompt(false)
    let current = true
    activeTab().then(
      (value) => {
        if (current && value && normalizeHost(new URL(value.url).hostname)) setTab(value)
      },
      () => {
        if (current) setTab(undefined)
      },
    )
    return () => {
      current = false
    }
  }, [siteTools])
  function refresh() {
    if (config.preferences.reload && isExtension) {
      const reload = tab?.id !== undefined ? chrome.tabs.reload(tab.id) : chrome.tabs.reload()
      reload.catch(() => notify('Profile switched. Reload this tab manually.', true))
    }
  }
  async function change(id: string | null) {
    if (await activate(id)) refresh()
  }
  const ordered = orderedProfiles(config)
  const host = tab && normalizeHost(new URL(tab.url).hostname)
  const auto = active?.type === 'auto' ? active : undefined
  const matched = tab && auto?.rules.find((r) => r.type === 'host' && r.pattern === host)
  const title = active?.name ?? 'Browser default'
  const remotePac = active?.type === 'pac' && active.source === 'url'
  return (
    <div className="popup">
      <header>
        <Brand />
        {preview && <span className="overline">Preview</span>}
        <div className="row end popup-tools">
          {config.activeId && !remotePac && !editing && !prompt && (
            <IconButton label="Restore default" disabled={busy} onClick={() => change(null)}>
              <RotateCcw size={17} />
            </IconButton>
          )}
          <IconButton label="Settings" onClick={() => openOptions('settings')}>
            <Settings size={18} />
          </IconButton>
        </div>
      </header>
      <Warning />
      {prompt ? (
        <div className="popup-edit stack">
          <div className="row">
            <IconButton label="Back" onClick={() => setPrompt(false)}>
              <ArrowLeft size={19} />
            </IconButton>
            <h2>Site tools</h2>
          </div>
          <p>
            Allow Ziglane to read the current tab’s URL when you open this popup? It uses the URL on this
            device to show the expected route and help you add a site rule.
          </p>
          <p className="hint">
            Only the host is kept if you save a rule. Turn this off any time in Settings. Profile
            switching works either way.
          </p>
          <button className="btn primary" type="button" onClick={() => setSiteTools(true)}>
            Enable site tools
          </button>
          <button className="btn" type="button" onClick={() => setPrompt(false)}>
            Not now
          </button>
        </div>
      ) : editing && tab ? (
        <SiteEditor tab={tab} close={() => setEditing(false)} refresh={refresh} />
      ) : (
        <>
          <section className="popup-active">
            <Device mode={active?.type ?? 'default'} />
            <div className="row overline">
              <span className={`status-dot${warning || !active ? ' idle' : ''}`} />
              {warning ? 'Check settings' : active ? 'Active profile' : 'No profile selected'}
            </div>
            <h2 className="truncate" title={title}>
              {title}
            </h2>
            {tab && (
              <div className="row popup-site">
                <span className="truncate" title={host}>
                  {host}
                </span>
                <ChevronRight size={13} />
                <span className="truncate">{resolveSite(config, active, tab)}</span>
              </div>
            )}
          </section>
          {remotePac && (
            <div className="pac-recovery">
              <span>Remote PAC selected. If sites stop loading, restore the browser settings.</span>
              <button type="button" className="link" disabled={busy} onClick={() => change(null)}>
                <RotateCcw size={15} /> Restore default
              </button>
            </div>
          )}
          <nav className="popup-list" aria-label="Switch profile">
            {ordered.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`popup-item${config.pinned.length && ordered[config.pinned.length]?.id === p.id ? ' divider' : ''}`}
                aria-pressed={p.id === active?.id}
                title={`Switch to ${p.name}`}
                disabled={busy}
                onClick={() => change(p.id)}
              >
                <span className="sr-only">Switch to </span>
                <ProfileIcon profile={p} size={18} />
                <span className="truncate">{p.name}</span>
                {p.id === active?.id ? (
                  <Check size={17} className="end selected-check" />
                ) : (
                  <small className="truncate end" title={describeProfile(p, config)}>
                    {p.type === 'fixed'
                      ? (p.server?.scheme.toUpperCase() ?? 'Multiple')
                      : p.type === 'auto'
                        ? quantity(p.rules.filter((r) => r.enabled).length, 'rule')
                        : p.type === 'pac'
                          ? p.source === 'url'
                            ? 'Remote'
                            : 'Local'
                          : ''}
                  </small>
                )}
              </button>
            ))}
          </nav>
          <footer>
            {!siteTools ? (
              <button type="button" className="link" onClick={() => setPrompt(true)}>
                <Globe2 size={15} /> Site tools
              </button>
            ) : tab ? (
              <button type="button" className="link" onClick={() => setEditing(true)}>
                <Plus size={15} />
                {matched ? 'Edit site rule' : 'Add site rule'}
              </button>
            ) : (
              <button type="button" className="link" onClick={() => openOptions('rules')}>
                <Waypoints size={15} />
                Rules
              </button>
            )}
            <button type="button" className="link" onClick={() => openOptions()}>
              Manage profiles
              <ArrowUpRight size={15} />
            </button>
          </footer>
        </>
      )}
    </div>
  )
}

if (!isExtension) document.body.classList.add('standalone')
const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    <StrictMode>
      <AppProvider>
        <Popup />
      </AppProvider>
    </StrictMode>,
  )
