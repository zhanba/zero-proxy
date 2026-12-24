import { ArrowRight, FlaskConical, Info, Play } from 'lucide-react'
import { useState } from 'react'
import { conditionLabels, findProfile } from '../core/model'
import { testRoute } from '../core/routing'
import { useApp } from '../ui/app'
import { ProfileIcon, Select } from '../ui/components'
import type { Actions } from './main'

export function Tester({ id, go }: Pick<Actions, 'go'> & { id?: string }) {
  const { config, active, preview } = useApp()
  const profiles = config.profiles.filter((p) => p.type === 'auto' || p.type === 'fixed')
  const profile =
    profiles.find((p) => p.id === id) ?? profiles.find((p) => p.id === active?.id) ?? profiles[0]
  const [value, setValue] = useState(preview ? 'github.com' : '')
  const [submitted, setSubmitted] = useState(value)
  const [error, setError] = useState('')
  const result = submitted && profile ? testRoute(config, profile, submitted) : undefined
  const rule = result && profile?.type === 'auto' ? profile.rules[result.index] : undefined
  const target = result
    ? findProfile(config, result.directive === 'DIRECT' ? 'direct' : result.target)
    : undefined
  const via = result && findProfile(config, result.target)
  function run(input: string) {
    if (!profile) return
    setValue(input)
    setError('')
    try {
      testRoute(config, profile, input)
      setSubmitted(input)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid URL.')
      setSubmitted('')
    }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Route tester</h1>
          <p>Check a route without switching profiles or visiting the site.</p>
        </div>
      </div>
      {!profile ? (
        <div className="empty panel">
          <FlaskConical />
          <h3>No profiles to test</h3>
          <button type="button" className="link" onClick={() => go('profiles')}>
            Create a proxy or Auto Switch profile
            <ArrowRight size={15} />
          </button>
        </div>
      ) : (
        <div className="stack">
          <section className="panel">
            <form
              className="test-form"
              onSubmit={(e) => {
                e.preventDefault()
                run(value)
              }}
            >
              <label className="field">
                Profile
                <Select value={profile.id} onChange={(e) => go('test', e.target.value)}>
                  {profiles.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="field">
                Hostname or URL
                <input
                  className="mono"
                  placeholder="https://example.com"
                  autoComplete="off"
                  spellCheck={false}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value)
                    setSubmitted('')
                    setError('')
                  }}
                />
              </label>
              <button type="submit" className="btn primary">
                <Play size={15} />
                Test route
              </button>
            </form>
            {error && (
              <p role="alert" className="alert test-error">
                {error}
              </p>
            )}
            <div className="row examples">
              <span>Examples</span>
              {['github.com', 'example.com', 'localhost'].map((s) => (
                <button className="chip" type="button" key={s} onClick={() => run(s)}>
                  {s}
                </button>
              ))}
            </div>
          </section>
          {result && target && (
            <section className="panel test-results" aria-live="polite">
              <section className="trace" aria-label="Request path">
                <div className="hop">
                  <ProfileIcon profile={{ type: 'system', color: 'slate' }} size={21} />
                  <span className="overline">Request</span>
                  <strong className="truncate" title={result.host}>
                    {result.host}
                  </strong>
                </div>
                <span className="wire" aria-hidden="true" />
                <div className="hop">
                  <ProfileIcon profile={profile} size={21} />
                  <span className="overline">Profile</span>
                  <strong className="truncate" title={profile.name}>
                    {profile.name}
                  </strong>
                </div>
                <span className="wire" aria-hidden="true" />
                <div className="hop">
                  <ProfileIcon profile={target} size={21} />
                  <span className="overline">Route</span>
                  <strong className="truncate" title={target.name}>
                    {target.name}
                  </strong>
                </div>
              </section>
              <div className="trace-body">
                <div className="panel-head">
                  <h2>Route details</h2>
                  {profile.type === 'auto' && (
                    <button className="link" type="button" onClick={() => go('rules', profile.id)}>
                      Manage rules <ArrowRight size={14} />
                    </button>
                  )}
                </div>
                <dl>
                  <div>
                    <dt>URL used for matching</dt>
                    <dd className="mono">{result.url}</dd>
                  </div>
                  <div>
                    <dt>Decision</dt>
                    <dd>
                      <p>
                        {result.bypass === 'implicit'
                          ? 'The browser bypasses loopback and link-local addresses automatically.'
                          : rule
                            ? `Rule ${result.index + 1} · ${conditionLabels[rule.type]} · ${rule.pattern}`
                            : result.listMatch
                              ? (result.listMatch.exclude
                                  ? 'List exception · Using fallback for '
                                  : 'Rule list · ') + result.listMatch.pattern
                              : profile.type === 'auto'
                                ? 'No match · Using fallback'
                                : 'Using the proxy settings'}
                      </p>
                      {result.bypass && result.bypass !== 'implicit' && (
                        <p>
                          {via?.name} bypassed {result.bypass}
                        </p>
                      )}
                      {via?.type === 'fixed' && result.directive === 'DIRECT' && !result.bypass && (
                        <p>No proxy is set for this protocol.</p>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Proxy directive</dt>
                    <dd>
                      <code>{result.directive}</code>
                    </dd>
                  </div>
                </dl>
              </div>
            </section>
          )}
          <div className="tip">
            <Info size={16} />
            HTTPS hides the path and query. This local test skips custom PAC scripts and connection
            checks.
          </div>
        </div>
      )}
    </>
  )
}
