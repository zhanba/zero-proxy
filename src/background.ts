/// <reference lib="webworker" />

import { findProfile, type Profile } from './core/model'
import {
  blockedReason,
  commit,
  type ProxyAdapter,
  parseStored,
  prepareSave,
  type Request,
  type Response,
  type Snapshot,
  siteToolsKey,
  storageKey,
} from './platform/state'

declare const self: ServiceWorkerGlobalScope

// On an in-place update, a new options tab can open before the old worker
// releases its clients. Activate the matching worker without waiting for that tab to close.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))

const adapter: ProxyAdapter = {
  async control() {
    return (await chrome.proxy.settings.get({ incognito: false })).levelOfControl
  },
  apply(value) {
    return value
      ? chrome.proxy.settings.set({ value, scope: 'regular' })
      : chrome.proxy.settings.clear({ scope: 'regular' })
  },
  save(value) {
    return chrome.storage.local.set({ [storageKey]: value })
  },
}

async function readStored() {
  return parseStored((await chrome.storage.local.get(storageKey))[storageKey])
}

async function snapshot(): Promise<Snapshot> {
  const [local, control, { lastError }] = await Promise.all([
    chrome.storage.local.get([storageKey, siteToolsKey]),
    adapter.control(),
    chrome.storage.session.get('lastError'),
  ])
  return {
    ...parseStored(local[storageKey]),
    siteTools: local[siteToolsKey] === true,
    control,
    error: typeof lastError === 'string' ? lastError : undefined,
  }
}

function badge(profile: Profile) {
  if (profile.type === 'fixed')
    return profile.server?.scheme.toUpperCase().replace('SOCKS', 'S') ?? 'MIX'
  return { direct: 'DIR', system: 'SYS', auto: 'AUTO', pac: 'PAC' }[profile.type]
}

async function updateAction(state: Snapshot) {
  const profile = findProfile(state.config, state.config.activeId)
  const hasControl = state.control === 'controlled_by_this_extension'
  const issue =
    blockedReason(state.control) ||
    state.error ||
    (profile && !hasControl ? 'The browser has control of the proxy' : '')
  const label = issue ? '!' : profile ? badge(profile) : ''
  await Promise.all([
    chrome.action.setBadgeText({ text: state.config.preferences.badge ? label : '' }),
    chrome.action.setBadgeBackgroundColor({ color: issue ? '#d94d37' : '#2b2b28' }),
    chrome.action.setTitle({ title: `Ziglane · ${issue || profile?.name || 'Browser default'}` }),
  ])
}

async function handle(message: Request): Promise<Snapshot> {
  if (message.type === 'read') return snapshot()
  if (message.type === 'siteTools') {
    await chrome.storage.local.set({ [siteToolsKey]: message.enabled === true })
    return snapshot()
  }
  if (message.type === 'save') {
    const previous = await readStored()
    const next = prepareSave(previous, message)
    const changed = await commit(adapter, previous, next, message.force)
    if (changed) await chrome.storage.session.remove('lastError')
  }
  if (message.type === 'dismiss') await chrome.storage.session.remove('lastError')
  const state = await snapshot()
  await updateAction(state).catch(console.error)
  return state
}

// A popup and multiple options tabs can send writes concurrently. Serialize all
// events that read or mutate configuration, even across service worker wakeups.
let pending = Promise.resolve()
function enqueue<T>(task: () => Promise<T>) {
  const result = pending.then(task)
  pending = result.then(
    () => {},
    () => {},
  )
  return result
}

chrome.runtime.onMessage.addListener(
  (message: Request, sender, respond: (response: Response) => void) => {
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(''))) return
    enqueue(() => handle(message)).then(
      (state) => respond({ ok: true, snapshot: state }),
      (error) => respond({ ok: false, error: String(error.message ?? error) }),
    )
    return true
  },
)

function refreshAction() {
  enqueue(async () => updateAction(await snapshot())).catch(console.error)
}
chrome.proxy.settings.onChange.addListener(refreshAction)
// An unpacked extension can be loaded after the browser's onStartup event.
// storage.session survives worker suspension but starts empty after a new
// browser session or extension reload. Never reselect a profile on every wake.
function initializeSession() {
  enqueue(async () => {
    const { initialized } = await chrome.storage.session.get('initialized')
    if (initialized) return
    const { config, revision, control } = await snapshot()
    const activeId = config.preferences.startup ?? config.activeId
    if (
      activeId &&
      !blockedReason(control) &&
      (config.activeId !== activeId || control !== 'controlled_by_this_extension')
    ) {
      await handle({ type: 'save', revision, config: { ...config, activeId }, force: true })
    } else {
      await updateAction(await snapshot())
    }
    await chrome.storage.session.set({ initialized: true })
  }).catch(async (error) => {
    await chrome.storage.session.set({ initialized: true, lastError: String(error.message ?? error) })
    refreshAction()
  })
}
chrome.runtime.onInstalled.addListener(initializeSession)
chrome.runtime.onStartup.addListener(initializeSession)
initializeSession()
chrome.proxy.onProxyError.addListener(({ error }) => {
  enqueue(async () => {
    if ((await adapter.control()) !== 'controlled_by_this_extension') return
    await chrome.storage.session.set({
      lastError: `The browser reported ${error}. Check your proxy service or PAC script.`,
    })
    await updateAction(await snapshot())
  }).catch(console.error)
})
