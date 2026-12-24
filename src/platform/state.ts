import { initialConfig } from '../core/defaults'
import { type Config, findProfile, validateConfig } from '../core/model'
import { inspectPac } from '../core/pac'
import { proxyConfig } from '../core/routing'

// Keep the original key so unpacked upgrades preserve settings and preview data.
export const storageKey = 'zero-proxy.config'
// A backup from someone else cannot opt this device into reading tab URLs.
export const siteToolsKey = 'ziglane.siteTools'
export interface Stored {
  revision: number
  config: Config
}
export interface Snapshot extends Stored {
  control: chrome.types.LevelOfControl | 'preview'
  siteTools: boolean
  error?: string
}
export type Request =
  | { type: 'read' }
  | { type: 'siteTools'; enabled: boolean }
  | { type: 'save'; revision: number; config: Config; force?: boolean }
  | { type: 'dismiss' }

export type Response = { ok: true; snapshot: Snapshot } | { ok: false; error: string }

export function parseStored(value: unknown, preview = false): Stored {
  if (value === undefined || value === null) return { revision: 0, config: initialConfig(preview) }
  if (
    typeof value !== 'object' ||
    !('revision' in value) ||
    !('config' in value) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision)
  )
    throw new Error('Could not read saved settings. Nothing changed.')
  return { revision: value.revision, config: validateConfig(value.config) }
}

export function prepareSave(previous: Stored, message: Extract<Request, { type: 'save' }>): Stored {
  if (previous.revision !== message.revision)
    throw new Error(
      'Another window changed your settings. Close the editor and check the latest version before trying again.',
    )
  return { revision: previous.revision + 1, config: validateConfig(message.config) }
}

function activeProxy(config: Config) {
  const profile = findProfile(config, config.activeId)
  return profile ? proxyConfig(config, profile) : null
}

// Validate the selected user script only at the apply boundary. An invalid
// legacy script must never prevent the user from restoring browser defaults.
function browserSettings(config: Config, value: chrome.proxy.ProxyConfig | null) {
  const profile = findProfile(config, config.activeId)
  if (!value || profile?.type !== 'pac' || profile.source !== 'script') return value
  const result = inspectPac(profile.value)
  if (result.error !== undefined) throw new Error(result.error)
  return { ...value, pacScript: { data: result.data, mandatory: true } }
}

export interface ProxyAdapter {
  control(): Promise<chrome.types.LevelOfControl>
  apply(value: chrome.proxy.ProxyConfig | null): Promise<void>
  save(value: Stored): Promise<void>
}

export function blockedReason(control: Snapshot['control']) {
  if (control === 'not_controllable') return 'Your administrator manages these proxy settings.'
  if (control === 'controlled_by_other_extensions')
    return 'Another extension controls the proxy. Disable it before switching.'
}

// Apply changes before publishing them to open UIs. If persistence fails,
// restore our old configuration (or release control if we had none).
export async function commit(adapter: ProxyAdapter, previous: Stored, next: Stored, force = false) {
  const before = activeProxy(previous.config)
  const after = activeProxy(next.config)
  const changed =
    force ||
    previous.config.activeId !== next.config.activeId ||
    JSON.stringify(before) !== JSON.stringify(after)
  if (!changed) {
    await adapter.save(next)
    return false
  }
  const control = await adapter.control()
  const reason = blockedReason(control)
  if (after && reason) throw new Error(reason)
  await adapter.apply(browserSettings(next.config, after))
  try {
    if (after && (await adapter.control()) !== 'controlled_by_this_extension')
      throw new Error('Could not take control. Check browser policies and other extensions.')
    await adapter.save(next)
  } catch (error) {
    try {
      await adapter.apply(
        control === 'controlled_by_this_extension' ? browserSettings(previous.config, before) : null,
      )
    } catch {
      throw new Error('Could not save or restore the previous proxy. Check your browser settings now.')
    }
    throw error
  }
  return true
}
