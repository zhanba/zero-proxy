import { AlertCircle, Braces, Check, Info, Server, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { defaultBypass } from '../core/defaults'
import {
  allProfiles,
  availableProfileName,
  type Color,
  type CustomProfile,
  colors,
  type Endpoint,
  normalizeBypass,
  normalizeHost,
  profileNameLimit,
  profileSchema,
  ruleTargets,
  schemes,
  typeNames,
  validPac,
} from '../core/model'
import { pacProblem } from '../core/pac'
import { useApp } from '../ui/app'
import { Footer, Modal, Select, Switch } from '../ui/components'
import './editor.css'

const colorNames: Record<Color, string> = {
  blue: 'Blue',
  green: 'Green',
  violet: 'Violet',
  orange: 'Orange',
  teal: 'Teal',
  pink: 'Pink',
  slate: 'Slate',
}
const kinds = [
  { type: 'fixed', icon: Server, color: 'blue' },
  { type: 'auto', icon: Shuffle, color: 'orange' },
  { type: 'pac', icon: Braces, color: 'violet' },
] as const
const serverLabels = { server: 'Default proxy', http: 'HTTP', https: 'HTTPS' }
type Slot = keyof typeof serverLabels
const slots = Object.keys(serverLabels) as Slot[]
const defaultEndpoint: Endpoint = { host: '127.0.0.1', port: 7890, scheme: 'http' }
const samplePac = 'function FindProxyForURL(url, host) {\n  return "DIRECT";\n}'

function ServerFields({
  slot,
  endpoint,
  change,
}: {
  slot: Slot
  endpoint: Endpoint
  change: (endpoint: Endpoint) => void
}) {
  const label = serverLabels[slot]
  return (
    <div className="server-fields">
      <label className="field">
        Protocol
        <Select
          aria-label={`${label} protocol`}
          value={endpoint.scheme}
          onChange={(e) => change({ ...endpoint, scheme: e.target.value as Endpoint['scheme'] })}
        >
          {schemes.map((s) => (
            <option key={s} value={s}>
              {s.toUpperCase()}
            </option>
          ))}
        </Select>
      </label>
      <label className="field host-field">
        Server address
        <input
          aria-label={`${label} server address`}
          value={endpoint.host}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => change({ ...endpoint, host: e.target.value })}
          placeholder="127.0.0.1"
        />
      </label>
      <label className="field">
        Port
        <input
          aria-label={`${label} port`}
          type="number"
          inputMode="numeric"
          min="1"
          max="65535"
          value={endpoint.port || ''}
          onChange={(e) => change({ ...endpoint, port: Number(e.target.value) })}
          placeholder="7890"
        />
      </label>
    </div>
  )
}

function FixedFields({
  servers,
  change,
  bypass,
  setBypass,
}: {
  servers: Partial<Record<Slot, Endpoint>>
  change: (slot: Slot, endpoint?: Endpoint) => void
  bypass: string
  setBypass: (bypass: string) => void
}) {
  const [separate, setSeparate] = useState(Boolean(servers.http || servers.https || !servers.server))
  return (
    <>
      {separate ? (
        slots.map((slot) => {
          const endpoint = servers[slot]
          return (
            <div className="server-block" key={slot}>
              <div className="row">
                <strong>{serverLabels[slot]}</strong>
                <Switch
                  checked={!!endpoint}
                  label={`Configure ${serverLabels[slot]}`}
                  onChange={() =>
                    change(slot, endpoint ? undefined : (servers.server ?? defaultEndpoint))
                  }
                />
              </div>
              {endpoint && (
                <ServerFields slot={slot} endpoint={endpoint} change={(value) => change(slot, value)} />
              )}
            </div>
          )
        })
      ) : (
        <ServerFields
          slot="server"
          endpoint={servers.server ?? defaultEndpoint}
          change={(value) => change('server', value)}
        />
      )}
      <div className="row separate">
        <span>Use separate servers for HTTP and HTTPS</span>
        <Switch
          label="Use separate servers for HTTP and HTTPS"
          checked={separate}
          onChange={() => {
            if (separate) {
              change('server', servers.server ?? servers.http ?? servers.https ?? defaultEndpoint)
              change('http')
              change('https')
            }
            setSeparate(!separate)
          }}
        />
      </div>
      {separate && (
        <p className="hint">
          HTTP and HTTPS use the default proxy when no override is set, or connect directly if there is
          no default. WebSockets use the first configured proxy in this order — default, HTTPS, HTTP.
        </p>
      )}
      <label className="field">
        Bypass proxy for
        <textarea
          className="code"
          rows={3}
          spellCheck={false}
          value={bypass}
          onChange={(e) => setBypass(e.target.value)}
          placeholder="*.example.com, 192.168.0.0/16"
        />
        <span className="hint">
          Separate hosts, wildcards, IPv4 ranges or &lt;local&gt; with commas or line breaks.
        </span>
      </label>
    </>
  )
}

interface EditorProps {
  initial?: CustomProfile
  kind?: CustomProfile['type']
  copy: boolean
  onSave: (profile: CustomProfile) => Promise<void>
  close: () => void
}

export function ProfileEditor({ initial, kind, copy, onSave, close }: EditorProps) {
  const { config, busy } = useApp()
  const [id] = useState(() => (initial && !copy ? initial.id : crypto.randomUUID()))
  const [type, setType] = useState(initial?.type ?? kind ?? 'fixed')
  const [name, setName] = useState(() => {
    if (!copy || !initial) return initial?.name ?? ''
    const names = new Set(allProfiles(config).map((profile) => profile.name.toLowerCase()))
    return availableProfileName(initial.name, names, ' copy')
  })
  const [color, setColor] = useState<Color>(
    initial?.color ?? kinds.find((k) => k.type === type)?.color ?? 'blue',
  )
  const [error, setError] = useState('')
  const fixed = initial?.type === 'fixed' ? initial : undefined
  const automatic = initial?.type === 'auto' ? initial : undefined
  const pac = initial?.type === 'pac' ? initial : undefined
  const [servers, setServers] = useState<Partial<Record<Slot, Endpoint>>>({
    server: fixed ? fixed.server : defaultEndpoint,
    http: fixed?.http,
    https: fixed?.https,
  })
  const [bypass, setBypass] = useState((fixed?.bypass ?? defaultBypass).join(', '))
  const [fallback, setFallback] = useState(automatic?.fallback ?? 'direct')
  const [source, setSource] = useState(pac?.source ?? 'url')
  const [url, setUrl] = useState(pac?.source === 'url' ? pac.value : '')
  const [script, setScript] = useState(pac?.source === 'script' ? pac.value : samplePac)

  async function submit() {
    setError('')
    if (!name.trim()) return setError('Enter a profile name.')
    if (
      allProfiles(config).some((p) => p.id !== id && p.name.toLowerCase() === name.trim().toLowerCase())
    )
      return setError('Choose a different name. A profile already uses this one.')
    const common = { id, name, color }
    let next: CustomProfile
    if (type === 'fixed') {
      if (!Object.values(servers).some(Boolean)) return setError('Enable at least one proxy server.')
      for (const slot of slots) {
        const endpoint = servers[slot]
        if (!endpoint) continue
        if (!normalizeHost(endpoint.host))
          return setError(
            `Enter a hostname or IP address for ${serverLabels[slot]} without a protocol or port.`,
          )
        if (!Number.isInteger(endpoint.port) || endpoint.port < 1 || endpoint.port > 65535)
          return setError('Enter a whole number between 1 and 65535.')
      }
      const entries = bypass
        .split(/[,\uFF0C;\uFF1B\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      const invalid = entries.find((s) => !normalizeBypass(s))
      if (invalid) return setError(`Invalid bypass entry “${invalid}”.`)
      next = { ...common, type, ...servers, bypass: [...new Set(entries)] }
    } else if (type === 'auto') {
      next = { ...common, type, fallback, rules: automatic?.rules ?? [], list: automatic?.list }
    } else {
      const value = source === 'url' ? url : script
      if (source === 'script') {
        const problem = pacProblem(value)
        if (problem) return setError(problem)
      } else if (!validPac(source, value))
        return setError('Enter an HTTP or HTTPS URL without a username or password.')
      next = { ...common, type, source, value }
    }
    const result = profileSchema.safeParse(next)
    if (!result.success)
      return setError(
        'Check your settings. A profile can have up to 2,048 bypass entries or a 1 MB PAC script.',
      )
    await onSave(result.data)
  }

  return (
    <Modal
      title={copy ? 'Duplicate profile' : initial ? 'Edit profile' : 'New profile'}
      onClose={close}
      className="editor"
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="modal-content stack">
          {!initial && !kind && (
            <div className="kind-select">
              {kinds.map((k) => (
                <button
                  key={k.type}
                  type="button"
                  aria-pressed={type === k.type}
                  onClick={() => {
                    setType(k.type)
                    setColor(k.color)
                    setError('')
                  }}
                >
                  <k.icon size={19} />
                  {typeNames[k.type]}
                </button>
              ))}
            </div>
          )}
          <label className="field">
            Profile name
            <input
              value={name}
              maxLength={profileNameLimit}
              placeholder="Work network"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="row color-fields">
            <span>Color</span>
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                data-color={c}
                aria-pressed={color === c}
                aria-label={colorNames[c]}
                title={colorNames[c]}
                onClick={() => setColor(c)}
              >
                {color === c && <Check size={14} />}
              </button>
            ))}
          </div>
          <hr />
          {type === 'fixed' && (
            <FixedFields
              servers={servers}
              change={(slot, value) => setServers((prev) => ({ ...prev, [slot]: value }))}
              bypass={bypass}
              setBypass={setBypass}
            />
          )}
          {type === 'auto' && (
            <>
              <label className="field">
                Fallback profile
                <Select value={fallback} onChange={(e) => setFallback(e.target.value)}>
                  {ruleTargets(config).map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </label>
              <p className="hint">
                Requests use this profile when no rule matches.{' '}
                {!initial || copy ? 'Add rules after saving.' : 'Open Rules to edit matches.'}
              </p>
            </>
          )}
          {type === 'pac' && (
            <>
              <div className="segments">
                <button type="button" aria-pressed={source === 'url'} onClick={() => setSource('url')}>
                  Remote URL
                </button>
                <button
                  type="button"
                  aria-pressed={source === 'script'}
                  onClick={() => setSource('script')}
                >
                  Local script
                </button>
              </div>
              {source === 'url' ? (
                <label className="field">
                  PAC URL
                  <input
                    type="url"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="https://example.com/proxy.pac"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </label>
              ) : (
                <label className="field">
                  PAC script
                  <textarea
                    className="code"
                    rows={7}
                    spellCheck={false}
                    value={script}
                    onChange={(e) => setScript(e.target.value)}
                  />
                </label>
              )}
              <p className="warning">
                <Info size={16} />
                {source === 'url'
                  ? 'Chrome downloads and runs the PAC when selected. Use a trusted HTTPS URL. A broken PAC can block requests.'
                  : 'Only use a script you trust. Syntax checks cannot guarantee a working route.'}
              </p>
            </>
          )}
          {config.activeId === id && (
            <p className="hint">This profile is active. Changes take effect when you save.</p>
          )}
          {error && (
            <p className="alert" role="alert">
              <AlertCircle size={16} />
              {error}
            </p>
          )}
        </div>
        <Footer
          close={close}
          disabled={busy}
          text={
            !initial || copy
              ? type === 'auto'
                ? 'Create and add rules'
                : 'Create profile'
              : 'Save changes'
          }
        />
      </form>
    </Modal>
  )
}
