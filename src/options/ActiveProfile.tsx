import { ChevronDown, FlaskConical, FolderInput, Pencil, RotateCcw, Waypoints } from 'lucide-react'
import {
  type Config,
  findProfile,
  isCustom,
  orderedProfiles,
  type Profile,
  quantity,
  typeNames,
} from '../core/model'
import { useApp } from '../ui/app'
import { Menu, MenuItem, ProfileIcon } from '../ui/components'
import { Device } from '../ui/Device'
import type { Actions } from './main'

function details(active: Profile | undefined, config: Config) {
  switch (active?.type) {
    case 'auto':
      return [
        ['Routing', 'Rule-based'],
        [
          'Enabled rules',
          String(active.rules.filter((r) => r.enabled).length) + (active.list?.enabled ? ' + list' : ''),
        ],
        ['Fallback', findProfile(config, active.fallback)?.name],
      ]
    case 'fixed': {
      const perProtocol = active.http || active.https
      const address = active.server
      return [
        ['Protocol', perProtocol ? 'Per protocol' : address?.scheme.toUpperCase()],
        ['Default server', address ? `${address.host}:${address.port}` : 'Direct'],
        ['Bypass', quantity(active.bypass.length, 'entry')],
      ]
    }
    case 'pac':
      return [
        ['Routing', typeNames.pac],
        ['Source', active.source === 'script' ? 'Local script' : new URL(active.value).hostname],
        ['On failure', 'Block request'],
      ]
  }
}
export function ProfileSwitcher({ compact = false, close }: { compact?: boolean; close?: () => void }) {
  const { config, active, warning, activate, busy } = useApp()
  const name = active?.name ?? 'Browser default'
  async function select(id: string | null) {
    if (await activate(id)) close?.()
  }
  return (
    <Menu
      label={compact ? `Switch profile · ${name}` : 'Switch profile'}
      wide
      className={compact ? 'profile-toggle' : 'icon-btn end'}
      trigger={
        <>
          {compact && (
            <>
              <span className={`status-dot${active && !warning ? '' : ' idle'}`} />
              <span className="truncate">{name}</span>
            </>
          )}
          <ChevronDown size={compact ? 14 : 19} />
        </>
      }
    >
      {orderedProfiles(config).map((p) => (
        <MenuItem key={p.id} selected={active?.id === p.id} disabled={busy} onClick={() => select(p.id)}>
          <ProfileIcon profile={p} size={16} />
          <span className="truncate">{p.name}</span>
        </MenuItem>
      ))}
      {config.activeId && (
        <>
          <hr />
          <MenuItem onClick={() => select(null)}>
            <RotateCcw size={16} />
            Restore browser default
          </MenuItem>
        </>
      )}
    </Menu>
  )
}

export function ActiveProfile({ show, go }: Actions) {
  const { config, active, warning, activate, busy } = useApp()
  const facts = details(active, config)
  const target = active?.type === 'auto' || active?.type === 'fixed' ? active : undefined
  return (
    <aside className="inspector panel" aria-label="Current profile">
      <div className="instrument">
        <div className="instrument-heading">
          <span className="overline">
            <span className={`status-dot${active && !warning ? '' : ' idle'}`} />{' '}
            {warning ? 'Check settings' : active ? 'Active profile' : 'Browser default'}
          </span>
          <span className="registration" aria-hidden="true">
            +
          </span>
        </div>
        <Device mode={active?.type ?? 'default'} />
        <div className="instrument-base" aria-hidden="true">
          <span className="registration">+</span>
          <span className="registration">+</span>
        </div>
      </div>
      <div className="inspector-body">
        <div className="row current-title">
          <h2 className={active ? 'truncate' : undefined} title={active?.name}>
            {active?.name ?? 'No profile selected'}
          </h2>
          <ProfileSwitcher />
        </div>
        {facts ? (
          <dl className="facts">
            {facts.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd className="truncate" title={value}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="current-note">
            {active?.type === 'system'
              ? 'Your operating system decides how to connect. Changes to its proxy settings apply here too.'
              : active?.type === 'direct'
                ? 'Sites connect directly, even if a proxy is set on your device. Choose another profile to route traffic through a proxy.'
                : 'Your browser keeps its current proxy settings. Choose a profile to start routing, or import one from ZeroOmega.'}
          </p>
        )}
        <div className="current-actions">
          {active?.type === 'auto' ? (
            <button className="btn" type="button" onClick={() => go('rules', active.id)}>
              <Waypoints size={16} />
              Manage rules
            </button>
          ) : active && isCustom(active) ? (
            <button
              className="btn"
              type="button"
              onClick={() => show({ type: 'edit', profile: active })}
            >
              <Pencil size={15} />
              Edit profile
            </button>
          ) : !active ? (
            <button className="btn" type="button" onClick={() => show({ type: 'import' })}>
              <FolderInput size={16} />
              Import from ZeroOmega
            </button>
          ) : null}
          {target && (
            <button className="btn" type="button" onClick={() => go('test', target.id)}>
              <FlaskConical size={16} />
              Test route
            </button>
          )}
          {active && (!isCustom(active) || active.type === 'pac') && (
            <button className="btn" type="button" disabled={busy} onClick={() => activate(null)}>
              <RotateCcw size={15} />
              {active.type === 'pac' ? 'Restore default' : 'Restore browser default'}
            </button>
          )}
        </div>
      </div>
    </aside>
  )
}
