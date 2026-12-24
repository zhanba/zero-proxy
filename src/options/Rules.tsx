import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  FlaskConical,
  GitPullRequest,
  ListFilter,
  Pencil,
  Plus,
  Search,
  Trash2,
  Waypoints,
} from 'lucide-react'
import { useState } from 'react'
import {
  type AutoProfile,
  type Condition,
  conditionLabels,
  findProfile,
  normalizePattern,
  quantity,
  type Rule,
  ruleTargets,
  upsertProfile,
} from '../core/model'
import { useApp } from '../ui/app'
import { Footer, IconButton, Modal, Select, Switch } from '../ui/components'
import { ListEditor } from './ListEditor'
import type { Actions } from './main'
import './rules.css'

const examples: Record<Condition, [string, string]> = {
  domain: ['example.com', 'Include the domain and all its subdomains. Leave out the protocol and path.'],
  host: [
    '*.example.com',
    'Use * for any length and ? for one character. *.example.com matches subdomains only.',
  ],
  url: [
    'https://*.example.com/*',
    'Use * and ? as wildcards. HTTPS hides the path and query, so match the host or port instead.',
  ],
  cidr: ['192.168.0.0/16', 'Matches numeric IPv4 hosts only. Domain names do not trigger a DNS lookup.'],
  scheme: ['https', 'Enter http, https, ws or wss, one per line.'],
}
const pageSize = 40

export function TargetSelect({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (id: string) => void
  label: string
}) {
  const { config } = useApp()
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {ruleTargets(config).map((p) => (
        <option value={p.id} key={p.id}>
          {p.name}
        </option>
      ))}
    </Select>
  )
}

function RuleEditor({
  rule,
  profile,
  close,
  revision,
}: {
  rule?: Rule
  profile: AutoProfile
  close: () => void
  revision: number
}) {
  const { config, save, busy } = useApp()
  const [type, setType] = useState<Condition>(rule?.type ?? 'domain')
  const [pattern, setPattern] = useState(rule?.pattern ?? '')
  const [target, setTarget] = useState(
    rule?.target ?? ruleTargets(config).find((p) => p.type === 'fixed')?.id ?? 'direct',
  )
  const [first, setFirst] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    const lines = pattern
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!lines.length) return setError('Enter a pattern.')
    const additions: Rule[] = []
    const unique = new Set(
      profile.rules.filter((r) => r.id !== rule?.id && r.type === type).map((r) => r.pattern),
    )
    for (const line of lines) {
      const normalized = normalizePattern(type, line)
      if (!normalized) return setError(`Check the format of “${line}”.`)
      if (unique.has(normalized))
        return setError(`A rule already uses “${line}”. Edit the existing rule.`)
      additions.push({
        id: rule?.id ?? crypto.randomUUID(),
        type,
        pattern: normalized,
        target,
        enabled: rule?.enabled ?? true,
      })
      unique.add(normalized)
    }
    const rules = rule
      ? profile.rules.flatMap((r) => (r.id === rule.id ? additions : [r]))
      : first
        ? [...additions, ...profile.rules]
        : [...profile.rules, ...additions]
    if (rules.length > 10000) return setError('Each profile can have up to 10,000 rules.')
    if (
      await save(
        upsertProfile(config, { ...profile, rules }),
        rule ? 'Rule updated' : `Added ${quantity(additions.length, 'rule')}`,
        revision,
      )
    )
      close()
  }
  return (
    <Modal title={rule ? 'Edit rule' : 'Add rule'} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="modal-content stack">
          <label className="field">
            Match type
            <Select
              value={type}
              onChange={(e) => {
                setType(e.target.value as Condition)
                setError('')
              }}
            >
              {Object.entries(conditionLabels).map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label className="field" htmlFor="match-pattern">
            Pattern
            {rule ? (
              <input
                id="match-pattern"
                spellCheck={false}
                placeholder={examples[type][0]}
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
              />
            ) : (
              <textarea
                id="match-pattern"
                rows={4}
                maxLength={1024 * 1024}
                className="code"
                spellCheck={false}
                placeholder={`${examples[type][0]}\nOne pattern per line`}
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
              />
            )}
            <span className="hint">{examples[type][1]}</span>
          </label>
          <label className="field">
            Route to
            <TargetSelect label="Route to" value={target} onChange={setTarget} />
          </label>
          {!rule && (
            <div className="row separate">
              <span>Place above existing rules</span>
              <Switch
                label="Place above existing rules"
                checked={first}
                onChange={() => setFirst(!first)}
              />
            </div>
          )}
          {error && (
            <div className="alert" role="alert">
              <AlertCircle size={16} />
              {error}
            </div>
          )}
        </div>
        <Footer close={close} disabled={busy} text={rule ? 'Save changes' : 'Add rule'} />
      </form>
    </Modal>
  )
}

function RuleList({ profile, go, show }: Actions & { profile: AutoProfile }) {
  const { config, active, busy, save, revision, activate } = useApp()
  const [dialog, setDialog] = useState<{
    action: 'edit' | 'remove' | 'list'
    rule?: Rule
    revision: number
  }>()
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const close = () => setDialog(undefined)
  const { rules } = profile
  const results = rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => rule.pattern.toLowerCase().includes(query.trim().toLowerCase()))
  const start = Math.max(0, Math.min(offset, Math.floor((results.length - 1) / pageSize) * pageSize))
  function update(changes: Partial<AutoProfile>, text?: string, base = revision) {
    return save(upsertProfile(config, { ...profile, ...changes }), text, base)
  }

  async function move(index: number, step: number) {
    const list = [...rules]
    const source = list[index]
    if (!source || !list[index + step]) return
    list.splice(index, 1)
    list.splice(index + step, 0, source)
    if (await update({ rules: list })) setOffset(Math.floor((index + step) / pageSize) * pageSize)
  }

  return (
    <>
      <div className="rules-workspace">
        <div className="rule-column">
          <aside className="rule-options panel" aria-label="Routing settings">
            <div className="row rule-caption">
              <span className="overline">Routing settings</span>
              {active?.id === profile.id && (
                <span className="rule-status">
                  <Check size={14} />
                  Active
                </span>
              )}
            </div>
            <div className="rule-config">
              <div className="rule-identity">
                <label className="field">
                  Auto Switch profile
                  <Select value={profile.id} onChange={(e) => go('rules', e.target.value)}>
                    {config.profiles
                      .filter((p) => p.type === 'auto')
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </label>
                <IconButton label="Edit profile" onClick={() => show({ type: 'edit', profile })}>
                  <Pencil size={16} />
                </IconButton>
              </div>
              <label className="field">
                Fallback profile
                <TargetSelect
                  value={profile.fallback}
                  label="Fallback profile"
                  onChange={(fallback) => update({ fallback }, 'Fallback updated')}
                />
              </label>
              {active?.id !== profile.id && (
                <button
                  className="btn compact"
                  type="button"
                  disabled={busy}
                  onClick={() => activate(profile.id)}
                >
                  Activate profile
                </button>
              )}
            </div>
            <section className="list-source">
              <div className="row">
                <div>
                  <h2 className="overline">Rule list</h2>
                  {profile.list && (
                    <span className={`chip${profile.list.enabled ? ' enabled' : ''}`}>
                      {profile.list.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                  )}
                  <p className="hint">
                    {profile.list
                      ? `${profile.list.format === 'Switchy' ? 'SwitchyOmega' : profile.list.format} · ${profile.list.text ? `Route matches to ${findProfile(config, profile.list.target)?.name}` : 'Ready to fetch'}`
                      : 'After manual rules, check a list of domains, AutoProxy or SwitchyOmega conditions.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn compact"
                onClick={() => setDialog({ action: 'list', revision })}
              >
                <ListFilter size={16} />
                {profile.list ? 'Manage list' : 'Add list'}
              </button>
            </section>
            <button
              type="button"
              className="link"
              onClick={() => show({ type: 'create', kind: 'auto' })}
            >
              New Auto Switch profile
              <ArrowRight size={14} />
            </button>
          </aside>
        </div>{' '}
        <section className="panel rule-list">
          <div className="panel-head">
            <div>
              <h2>
                Manual rules <span className="count">{String(rules.length).padStart(2, '0')}</span>
              </h2>
              <p>The first matching rule wins.</p>
            </div>
            <div className="row rule-controls">
              {(rules.length > 0 || query) && (
                <div className="search-box">
                  <Search size={16} />
                  <input
                    placeholder="Search rules"
                    aria-label="Search rules"
                    value={query}
                    onChange={(e) => {
                      setOffset(0)
                      setQuery(e.target.value)
                    }}
                  />
                </div>
              )}
              <button
                type="button"
                className="btn primary"
                onClick={() => setDialog({ action: 'edit', revision })}
              >
                <Plus size={17} />
                Add rule
              </button>
            </div>
          </div>
          {results.length ? (
            <div className="rule-table">
              <div className="rule-row rule-head overline">
                <span>#</span>
                <span>Pattern</span>
                <span>Route to</span>
                <span>On</span>
                <span>Actions</span>
              </div>
              {results.slice(start, start + pageSize).map(({ rule, index }) => {
                const target = findProfile(config, rule.target)
                return (
                  <div key={rule.id} className={`rule-row${!rule.enabled ? ' disabled' : ''}`}>
                    <span className="rule-index">{String(index + 1).padStart(2, '0')}</span>
                    <div className="rule-condition">
                      <strong>{rule.pattern}</strong>
                      <small>{conditionLabels[rule.type]}</small>
                    </div>
                    <span className="row rule-target">
                      <span className="color-dot" data-color={target?.color} />
                      <span className="truncate" title={target?.name}>
                        {target?.name}
                      </span>
                    </span>
                    <Switch
                      checked={rule.enabled}
                      label={`Enable rule ${rule.pattern}`}
                      disabled={busy}
                      onChange={() =>
                        update({
                          rules: rules.map((r) =>
                            r.id === rule.id ? { ...r, enabled: !r.enabled } : r,
                          ),
                        })
                      }
                    />
                    <div className="row rule-actions">
                      <IconButton
                        label={`Move up ${rule.pattern}`}
                        onClick={() => move(index, -1)}
                        disabled={!!query || busy || index === 0}
                      >
                        <ArrowUp size={16} />
                      </IconButton>
                      <IconButton
                        label={`Move down ${rule.pattern}`}
                        onClick={() => move(index, 1)}
                        disabled={!!query || busy || index === rules.length - 1}
                      >
                        <ArrowDown size={16} />
                      </IconButton>
                      <IconButton
                        label={`Edit ${rule.pattern}`}
                        onClick={() => setDialog({ action: 'edit', rule, revision })}
                      >
                        <Pencil size={15} />
                      </IconButton>
                      <IconButton
                        label={`Delete ${rule.pattern}`}
                        onClick={() => setDialog({ action: 'remove', rule, revision })}
                      >
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="empty">
              <GitPullRequest />
              <h3>{query ? 'No matching rules' : 'No rules yet'}</h3>
              {query ? (
                <button className="link" type="button" onClick={() => setQuery('')}>
                  Clear search
                </button>
              ) : (
                <p>Add a domain or URL to route matching requests to a specific proxy.</p>
              )}
            </div>
          )}
          {results.length > pageSize && (
            <div className="row pagination">
              <span>
                {start + 1} – {Math.min(start + pageSize, results.length)} / {results.length}
              </span>
              <button
                type="button"
                className="btn compact"
                disabled={start === 0}
                onClick={() => setOffset(start - pageSize)}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn compact"
                disabled={start + pageSize >= results.length}
                onClick={() => setOffset(start + pageSize)}
              >
                Next
              </button>
            </div>
          )}
        </section>
      </div>{' '}
      {dialog?.action === 'list' && (
        <ListEditor profile={profile} close={close} revision={dialog.revision} />
      )}
      {dialog?.action === 'edit' && (
        <RuleEditor profile={profile} rule={dialog.rule} close={close} revision={dialog.revision} />
      )}
      {dialog?.action === 'remove' && (
        <Modal title="Delete rule" onClose={close}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                await update(
                  { rules: rules.filter((r) => r.id !== dialog.rule?.id) },
                  'Rule deleted',
                  dialog.revision,
                )
              )
                close()
            }}
          >
            <p className="modal-content">Delete the rule for “{dialog.rule?.pattern}”?</p>
            <Footer close={close} text="Confirm deletion" danger disabled={busy} />
          </form>
        </Modal>
      )}
    </>
  )
}

export function Rules({ id, go, show }: Actions & { id?: string }) {
  const { config, active } = useApp()
  const autos = config.profiles.filter((p) => p.type === 'auto')
  const profile = autos.find((p) => p.id === id) ?? autos.find((p) => p.id === active?.id) ?? autos[0]
  return (
    <>
      <div className="page-head">
        <h1>Rules</h1>
        {profile && (
          <button className="btn" type="button" onClick={() => go('test', profile.id)}>
            <FlaskConical size={17} />
            Test route
          </button>
        )}
      </div>
      {profile ? (
        <RuleList key={profile.id} profile={profile} show={show} go={go} />
      ) : (
        <div className="panel empty">
          <Waypoints />
          <h3>Create an Auto Switch profile first</h3>
          <button
            className="btn primary"
            type="button"
            onClick={() => show({ type: 'create', kind: 'auto' })}
          >
            New Auto Switch profile
          </button>
        </div>
      )}
    </>
  )
}
