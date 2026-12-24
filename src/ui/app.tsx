import { AlertCircle, CheckCircle2, LoaderCircle, X } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { type Config, findProfile, type Profile } from '../core/model'
import { request, subscribe } from '../platform/client'
import { blockedReason, type Snapshot } from '../platform/state'
import './base.css'

type Notice = { text: string; error?: boolean }
interface AppState {
  config: Config
  active?: Profile
  preview: boolean
  siteTools: boolean
  setSiteTools(enabled: boolean): Promise<boolean>
  busy: boolean
  warning?: string
  saveError?: string
  clearSaveError: () => void
  revision: number
  save(config: Config, message?: string, revision?: number, force?: boolean): Promise<boolean>
  activate(id: string | null): Promise<boolean>
  notify(text: string, error?: boolean): void
  dismiss?: () => void
}

const AppContext = createContext<AppState | null>(null)
export function useApp() {
  const app = useContext(AppContext)
  if (!app) throw new Error('Missing application provider')
  return app
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Snapshot>()
  const [failure, setFailure] = useState('')
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState('')
  const clearSaveError = useCallback(() => setSaveError(''), [])
  const [notice, setNotice] = useState<Notice>()
  const timer = useRef<number>(undefined)
  const update = useCallback((next: Snapshot) => {
    setState((prev) => (prev && prev.revision > next.revision ? prev : next))
    document.documentElement.dataset.theme = next.config.preferences.theme
  }, [])
  const refresh = useCallback(() => {
    request({ type: 'read' }).then(update, (error) => setFailure(error.message))
  }, [update])
  useEffect(() => {
    const unsubscribe = subscribe(refresh)
    refresh()
    return () => {
      unsubscribe()
      clearTimeout(timer.current)
    }
  }, [refresh])

  function notify(text: string, error = false) {
    clearTimeout(timer.current)
    setNotice({ text, error })
    timer.current = window.setTimeout(() => setNotice(undefined), error ? 7000 : 2600)
  }

  if (!state)
    return (
      <div className="loading">
        {failure ? (
          <>
            <AlertCircle />
            <span>{failure}</span>
            <button type="button" className="btn" onClick={refresh}>
              Retry
            </button>
          </>
        ) : (
          <LoaderCircle className="spin" aria-label="Loading settings" />
        )}
      </div>
    )

  const { config, revision, control, error } = state
  const preview = control === 'preview'
  const active =
    preview || control === 'controlled_by_this_extension'
      ? findProfile(config, config.activeId)
      : undefined
  const blocked = blockedReason(control)
  const warning =
    blocked ||
    error ||
    (config.activeId && !active
      ? 'Ziglane no longer controls the proxy. Select a profile to reconnect.'
      : undefined)

  async function save(next: Config, message?: string, base = revision, force = false) {
    if (busy) return false
    setSaveError('')
    setBusy(true)
    try {
      const response = await request({ type: 'save', config: next, revision: base, force })
      update(response)
      if (message) notify(message)
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save changes. Try again.'
      if (document.querySelector('dialog.modal[open]')) setSaveError(message)
      else notify(message, true)
      refresh()
      return false
    } finally {
      setBusy(false)
    }
  }

  function activate(id: string | null) {
    const profile = findProfile(config, id)
    const message =
      (preview ? 'Preview · ' : '') +
      (profile ? `Switched to ${profile.name}` : 'Restored browser defaults')
    return save({ ...config, activeId: id }, message, revision, true)
  }

  async function setSiteTools(enabled: boolean) {
    try {
      update(await request({ type: 'siteTools', enabled }))
      return true
    } catch {
      notify('Could not update site tools. Try again.', true)
      return false
    }
  }

  const dismiss =
    error && !blocked
      ? () => {
          request({ type: 'dismiss' }).then(update, (err) => notify(err.message, true))
        }
      : undefined

  return (
    <AppContext.Provider
      value={{
        config,
        revision,
        active,
        busy,
        preview,
        siteTools: state.siteTools,
        setSiteTools,
        save,
        activate,
        notify,
        warning,
        dismiss,
        saveError,
        clearSaveError,
      }}
    >
      {children}
      <div className="toast-container" role="status" aria-live="polite">
        {notice && (
          <div className={`toast${notice.error ? ' error' : ''}`}>
            {notice.error ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
            <span>{notice.text}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Dismiss notification"
              onClick={() => setNotice(undefined)}
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </AppContext.Provider>
  )
}

export function Warning() {
  const { warning, dismiss } = useApp()
  if (!warning) return null
  return (
    <div role="alert" className="warning">
      <AlertCircle size={17} />
      <span>{warning}</span>
      {dismiss && (
        <button type="button" aria-label="Dismiss error" onClick={dismiss} className="icon-btn">
          <X size={16} />
        </button>
      )}
    </div>
  )
}
