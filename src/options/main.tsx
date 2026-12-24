import {
  Archive,
  CircleHelp,
  FlaskConical,
  Layers,
  Menu as MenuIcon,
  PanelTop,
  Settings2,
  Waypoints,
  X,
} from 'lucide-react'
import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { version } from '../../package.json'
import { type CustomProfile, removeProfile, upsertProfile } from '../core/model'
import { AppProvider, useApp, Warning } from '../ui/app'
import { Brand, Footer, IconButton, Modal } from '../ui/components'
import { ProfileSwitcher } from './ActiveProfile'
import { BackupPage, ImportDialog } from './Backup'
import { ProfileEditor } from './Editor'
import { Home } from './Home'
import { Rules } from './Rules'
import { Help, Settings } from './Settings'
import { Tester } from './Tester'
import './options.css'

const nav = [
  { id: 'profiles', label: 'Profiles', icon: Layers },
  { id: 'rules', label: 'Rules', icon: Waypoints },
  { id: 'test', label: 'Route tester', icon: FlaskConical },
  { id: 'backup', label: 'Backups', icon: Archive },
] as const
const other = [
  { id: 'settings', label: 'Settings', icon: Settings2 },
  { id: 'help', label: 'Help', icon: CircleHelp },
] as const
const pages = [...nav, ...other]
type Page = (typeof pages)[number]['id']
type Dialog =
  | { type: 'create'; kind?: CustomProfile['type'] }
  | { type: 'edit' | 'copy' | 'delete'; profile: CustomProfile }
  | { type: 'import' }

export interface Actions {
  show: (dialog: Dialog) => void
  go: (page: Page, id?: string) => void
}

function Navigation({ current, close }: { current: Page; close?: () => void }) {
  const { preview } = useApp()
  function links(items: typeof nav | typeof other) {
    return items.map(({ id, label, icon: Icon }) => (
      <a
        key={id}
        className="nav-link"
        href={`#${id}`}
        aria-label={label}
        title={label}
        aria-current={id === current ? 'page' : undefined}
        onClick={close}
      >
        <Icon size={17} />
        <span>{label}</span>
      </a>
    ))
  }
  return (
    <>
      <a href={`#${nav[0].id}`} className="home-link" aria-label="Ziglane home" onClick={close}>
        <Brand />
      </a>
      {close && (
        <IconButton label="Close navigation" className="end" onClick={close}>
          <X size={18} />
        </IconButton>
      )}
      <nav className="primary-nav" aria-label="Main">
        {links(nav)}
      </nav>
      <nav className="tools-nav" aria-label="Tools">
        {current !== 'profiles' && <ProfileSwitcher compact close={close} />}
        {preview && (close || current === 'profiles') && (
          <a
            href="./popup.html"
            target="_blank"
            rel="noreferrer"
            className="preview-link"
            title="Open the toolbar preview"
          >
            <PanelTop size={15} />
            Web preview
          </a>
        )}
        {links(other)}
      </nav>
    </>
  )
}

function route() {
  const [name, key] = location.hash.slice(1).split('/')
  const page = pages.find((item) => item.id === name) ?? nav[0]
  return { ...page, key }
}

function Options() {
  const { config, busy, save, revision } = useApp()
  const [page, setPage] = useState(route)
  const [dialog, setDialog] = useState<(Dialog & { revision: number }) | null>(null)
  const drawer = useRef<HTMLDialogElement>(null)
  const show: Actions['show'] = (action) => setDialog({ ...action, revision })
  const close = () => setDialog(null)
  const go: Actions['go'] = (to, id) => {
    location.hash = to + (id ? `/${id}` : '')
  }

  useEffect(() => {
    function onHash() {
      setPage(route())
      drawer.current?.close()
      setDialog(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    document.title = `${page.label} · Ziglane`
  }, [page.label])

  async function submitProfile(profile: CustomProfile) {
    const creating = dialog?.type !== 'edit'
    if (
      !(await save(
        upsertProfile(config, profile),
        creating ? `Created ${profile.name}` : 'Changes saved',
        dialog?.revision,
      ))
    )
      return
    close()
    if (creating && profile.type === 'auto') go('rules', profile.id)
  }

  return (
    <div className="app-shell">
      <header className="app-bar">
        <div className="top-line">
          <Navigation current={page.id} />
          <IconButton
            label="Open navigation"
            className="drawer-toggle"
            onClick={() => drawer.current?.showModal()}
          >
            <MenuIcon size={22} />
          </IconButton>
        </div>
      </header>
      <dialog
        ref={drawer}
        className="drawer"
        aria-label="Navigation"
        onMouseDown={(event) => {
          if (event.clientX < event.currentTarget.getBoundingClientRect().left)
            event.currentTarget.close()
        }}
      >
        <Navigation current={page.id} close={() => drawer.current?.close()} />
      </dialog>
      <main data-page={page.id}>
        <Warning />
        {page.id === 'profiles' && <Home show={show} go={go} />}
        {page.id === 'rules' && <Rules show={show} go={go} id={page.key} />}
        {page.id === 'test' && <Tester go={go} id={page.key} />}
        {page.id === 'backup' && <BackupPage show={show} />}
        {page.id === 'settings' && <Settings />}
        {page.id === 'help' && <Help go={go} />}
      </main>
      <footer className="app-footer">
        <span>
          Ziglane <span className="version">v{version}</span>
        </span>
        <div className="row">
          <a href="./privacy.html" target="_blank" rel="noreferrer">
            Privacy
          </a>
          <a href="#help">Help &amp; shortcuts</a>
        </div>
      </footer>
      {dialog && (dialog.type === 'create' || dialog.type === 'edit' || dialog.type === 'copy') && (
        <ProfileEditor
          initial={dialog.type === 'create' ? undefined : dialog.profile}
          kind={dialog.type === 'create' ? dialog.kind : undefined}
          copy={dialog.type === 'copy'}
          onSave={submitProfile}
          close={close}
        />
      )}
      {dialog?.type === 'delete' && (
        <Modal title="Delete profile" onClose={close}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (
                await save(removeProfile(config, dialog.profile.id), 'Profile deleted', dialog.revision)
              )
                close()
            }}
          >
            <div className="modal-content">
              Delete “{dialog.profile.name}”{dialog.profile.type === 'auto' ? ' and all its rules' : ''}?
              This cannot be undone.
            </div>
            <Footer
              close={close}
              text="Confirm deletion"
              danger
              disabled={busy || revision !== dialog.revision}
            />
          </form>
        </Modal>
      )}
      {dialog?.type === 'import' && <ImportDialog close={close} />}
    </div>
  )
}

const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    <StrictMode>
      <AppProvider>
        <Options />
      </AppProvider>
    </StrictMode>,
  )
