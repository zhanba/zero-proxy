import {
  Check,
  Copy,
  Ellipsis,
  FlaskConical,
  FolderInput,
  LayoutGrid,
  List,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  SearchX,
  Trash2,
  Waypoints,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  describeProfile,
  isCustom,
  orderedProfiles,
  type Profile,
  quantity,
  references,
  togglePin,
  typeNames,
} from '../core/model'
import { useApp } from '../ui/app'
import { IconButton, Menu, MenuItem, ProfileIcon } from '../ui/components'
import { ActiveProfile } from './ActiveProfile'
import type { Actions } from './main'

function ProfileMenu({ profile, go, show }: Actions & { profile: Profile }) {
  const { config, notify, save } = useApp()
  const pinned = config.pinned.includes(profile.id)
  const custom = isCustom(profile)
  return (
    <Menu
      label={`More actions for ${profile.name}`}
      className="icon-btn profile-menu"
      trigger={<Ellipsis size={20} />}
    >
      {custom && (
        <MenuItem onClick={() => show({ type: 'edit', profile })}>
          <Pencil size={16} />
          Edit profile
        </MenuItem>
      )}
      {profile.type === 'auto' && (
        <MenuItem onClick={() => go('rules', profile.id)}>
          <Waypoints size={16} />
          Manage rules
        </MenuItem>
      )}
      {(profile.type === 'auto' || profile.type === 'fixed') && (
        <MenuItem onClick={() => go('test', profile.id)}>
          <FlaskConical size={16} />
          Test route
        </MenuItem>
      )}
      <MenuItem
        onClick={() =>
          save(togglePin(config, profile.id), pinned ? 'Profile unpinned' : 'Profile pinned')
        }
      >
        {pinned ? <PinOff size={16} /> : <Pin size={16} />}
        {pinned ? 'Unpin profile' : 'Pin profile'}
      </MenuItem>
      {custom && (
        <>
          <MenuItem onClick={() => show({ type: 'copy', profile })}>
            <Copy size={16} />
            Duplicate profile
          </MenuItem>
          <hr />
          <MenuItem
            danger
            onClick={() => {
              if (config.activeId === profile.id)
                return notify('Switch to another profile before deleting this one.', true)
              const first = references(config, profile.id)[0]
              if (first)
                return notify(`Update the rules in “${first.name}” before deleting this proxy.`, true)
              show({ type: 'delete', profile })
            }}
          >
            <Trash2 size={16} />
            Delete profile
          </MenuItem>
        </>
      )}
    </Menu>
  )
}

export function Home({ go, show }: Actions) {
  const { config, active, save, activate, busy } = useApp()
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const { view } = config.preferences
  const profiles = orderedProfiles(config)
  const visible = profiles.filter((p) =>
    [p.name, typeNames[p.type], describeProfile(p, config), p.type]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  const groups = [
    {
      label: 'Pinned',
      items: visible.filter((p) => config.pinned.includes(p.id)),
    },
    {
      label: config.pinned.length ? 'Other profiles' : 'All profiles',
      items: visible.filter((p) => !config.pinned.includes(p.id)),
    },
  ]
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key !== '/' ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open],:popover-open') ||
        document.activeElement === search.current
      )
        return
      e.preventDefault()
      search.current?.focus()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  return (
    <>
      <div className="page-head">
        <h1>Profiles</h1>
        <div className="row">
          <button
            type="button"
            aria-label="Import"
            className="btn import-button"
            onClick={() => show({ type: 'import' })}
          >
            <FolderInput size={17} />
            <span>Import</span>
          </button>
          <button type="button" className="btn primary" onClick={() => show({ type: 'create' })}>
            <Plus size={18} />
            New profile
          </button>
        </div>
      </div>
      <div className="workspace">
        <section className="directory" aria-label="Profile list">
          <div className="profiles-bar">
            <div className="search-box">
              <Search size={16} />
              <input
                ref={search}
                value={query}
                aria-label="Search profiles"
                placeholder="Search profiles"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setQuery('')
                    search.current?.blur()
                  }
                }}
              />
              {query ? (
                <IconButton label="Clear search" onClick={() => setQuery('')}>
                  <X size={14} />
                </IconButton>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div className="view-toggle">
              {(['list', 'grid'] as const).map((mode) => (
                <IconButton
                  label={mode === 'list' ? 'List view' : 'Grid view'}
                  key={mode}
                  disabled={busy}
                  aria-pressed={view === mode}
                  onClick={() => save({ ...config, preferences: { ...config.preferences, view: mode } })}
                >
                  {mode === 'grid' ? <LayoutGrid size={17} /> : <List size={18} />}
                </IconButton>
              ))}
            </div>
          </div>

          {groups.map(
            ({ label, items }) =>
              items.length > 0 && (
                <section key={label} className="profile-group" aria-label={label}>
                  <h2 className="overline">
                    {label}
                    <span>{String(items.length).padStart(2, '0')}</span>
                  </h2>
                  <div className={`profiles ${view}`}>
                    {items.map((p) => {
                      const selected = active?.id === p.id
                      const summary = describeProfile(p, config)
                      return (
                        <article className={`profile-row${selected ? ' active' : ''}`} key={p.id}>
                          <button
                            type="button"
                            className="profile-select"
                            title={`Switch to ${p.name}`}
                            aria-pressed={selected}
                            disabled={busy}
                            onClick={() => activate(p.id)}
                          >
                            <span className="sr-only">Switch to </span>
                            <ProfileIcon profile={p} size={21} />
                            <span className="profile-details">
                              <strong className="truncate" title={p.name}>
                                {p.name}
                              </strong>
                              <span
                                className={`profile-description truncate${p.type === 'fixed' ? ' mono' : ''}`}
                                title={summary}
                              >
                                {summary}
                              </span>
                            </span>
                            {selected && (
                              <span className="active-label">
                                <Check size={14} strokeWidth={2.25} />
                                Active
                              </span>
                            )}
                          </button>
                          <ProfileMenu profile={p} show={show} go={go} />
                        </article>
                      )
                    })}
                  </div>
                </section>
              ),
          )}
          {query && (
            <span aria-live="polite" className="sr-only">
              {quantity(visible.length, 'result')}
            </span>
          )}
          {!visible.length && (
            <div className="empty panel">
              <SearchX />
              <h3>No matching profiles</h3>
              <button type="button" className="link" onClick={() => setQuery('')}>
                Clear search
              </button>
            </div>
          )}
        </section>
        <ActiveProfile go={go} show={show} />
      </div>
    </>
  )
}
