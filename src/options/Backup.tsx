import { AlertCircle, ArrowDownToLine, FileCheck2, FileUp, Info } from 'lucide-react'
import { useRef, useState } from 'react'
import { applyImport, exportBackup, type ImportPlan, maxFileSize, parseBackup } from '../core/backup'
import { type Config, quantity, typeNames } from '../core/model'
import { useApp } from '../ui/app'
import { Footer, Modal } from '../ui/components'
import { Disk } from '../ui/Disk'
import type { Actions } from './main'
import './backup.css'

function exportFile(config: Config) {
  const blob = new Blob([exportBackup(config)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `ziglane-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 15000)
}

function countRules(config: Config) {
  return config.profiles.reduce((n, p) => n + (p.type === 'auto' ? p.rules.length : 0), 0)
}

export function BackupPage({ show }: Pick<Actions, 'show'>) {
  const { config } = useApp()
  return (
    <>
      <div className="page-head">
        <h1>Backups</h1>
      </div>

      <div className="panel transfers">
        <section className="transfer">
          <div className="disk-bed">
            <Disk />
          </div>
          <div>
            <h2>Export settings</h2>
            <p>
              Save {quantity(config.profiles.length, 'custom profile')},{' '}
              {quantity(countRules(config), 'rule')} and your preferences to a local JSON file.
            </p>
          </div>
          <button className="btn primary" type="button" onClick={() => exportFile(config)}>
            <ArrowDownToLine size={16} /> Export backup
          </button>
        </section>
        <section className="transfer">
          <div className="disk-bed">
            <Disk importing />
          </div>
          <div>
            <h2>Import settings</h2>
            <p>
              Preview profiles from Ziglane, ZeroOmega or SwitchyOmega, then merge them or replace your
              settings.
            </p>
          </div>
          <button className="btn" type="button" onClick={() => show({ type: 'import' })}>
            <FileUp size={16} /> Choose backup
          </button>
        </section>
      </div>
      <p className="tip">
        <Info size={16} />
        Keep backups private. Files can include internal addresses, PAC scripts and subscription links.
      </p>
    </>
  )
}

export function ImportDialog({ close }: { close: () => void }) {
  const { config, save, busy, preview, revision } = useApp()
  const [plan, setPlan] = useState<ImportPlan>()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [replace, setReplace] = useState(false)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function read(file: File | undefined) {
    if (!file) return
    setError('')
    setPlan(undefined)
    setReplace(false)
    try {
      if (file.size > maxFileSize) throw new Error('Backups can be up to 8 MB.')
      const result = parseBackup(await file.text())
      setName(file.name)
      setPlan(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this file.')
    }
  }

  async function submit() {
    if (!plan) return
    try {
      const result = applyImport(config, plan.config, replace)
      if (await save(result, `Imported ${quantity(plan.config.profiles.length, 'profile')}`, revision))
        close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import this file.')
    }
  }

  return (
    <Modal title="Import settings" onClose={close} className="import-modal">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <div className="modal-content stack">
          <input
            type="file"
            accept=".json,.bak,application/json"
            ref={input}
            aria-label="Backup file"
            hidden
            onChange={(e) => {
              read(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          {!plan ? (
            <>
              <button
                type="button"
                className={`drop${drag ? ' over' : ''}`}
                onClick={() => input.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDrag(true)
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDrag(false)
                  read(e.dataTransfer.files[0])
                }}
              >
                <FileUp size={30} />
                <strong>Choose a file or drop it here</strong>
                <small>JSON or .bak, up to 8 MB</small>
              </button>
              <p className="hint">
                Preview profiles from Ziglane, ZeroOmega or SwitchyOmega on this device before importing.
              </p>
            </>
          ) : (
            <>
              <div className="row file-row">
                <FileCheck2 size={21} />
                <strong className="truncate">{name}</strong>
                <button className="link end" type="button" onClick={() => input.current?.click()}>
                  Choose another
                </button>
              </div>
              <div>
                <p className="hint">
                  {plan.source} · {quantity(plan.config.profiles.length, 'profile')} ·{' '}
                  {quantity(countRules(plan.config), 'rule')}
                </p>
                <div className="import-summary">
                  {plan.config.profiles.map((p) => (
                    <div key={p.id} className="row">
                      <span className="color-dot" data-color={p.color} />
                      <span className="truncate">{p.name}</span>
                      <small className="end">{typeNames[p.type]}</small>
                    </div>
                  ))}
                </div>
              </div>
              {!!plan.warnings.length && (
                <details className="import-warnings" open>
                  <summary>{quantity(plan.warnings.length, 'import warning')}</summary>
                  <ul>
                    {plan.warnings.slice(0, 100).map((w, i) => (
                      <li key={w + String(i)}>{w}</li>
                    ))}
                  </ul>
                  {plan.warnings.length > 100 && <small>Showing the first 100 warnings</small>}
                </details>
              )}
              <div className="segments">
                <button type="button" aria-pressed={!replace} onClick={() => setReplace(false)}>
                  Merge profiles
                </button>
                <button type="button" aria-pressed={replace} onClick={() => setReplace(true)}>
                  Replace all
                </button>
              </div>
              {replace ? (
                <p className="warning">
                  <AlertCircle size={17} />
                  This replaces your profiles and preferences, clears the startup profile and restores
                  the browser default. Export a backup first.
                </p>
              ) : (
                <p className="hint">
                  Keep current settings and the active profile. Duplicate names get a number. Review the
                  imported rules before switching.
                </p>
              )}
            </>
          )}
          {preview && (
            <p className="tip">
              <Info size={16} />
              This preview stores data separately from the installed extension.
            </p>
          )}
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
        </div>
        {plan && (
          <Footer
            close={close}
            disabled={busy}
            danger={replace}
            text={replace ? 'Confirm replacement' : 'Import profiles'}
          />
        )}
      </form>
    </Modal>
  )
}
