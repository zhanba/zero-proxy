import {
  parseStored,
  prepareSave,
  type Request,
  type Response,
  type Snapshot,
  siteToolsKey,
  storageKey,
} from './state'

export const isExtension = location.protocol === 'chrome-extension:'
const previewKey = `${storageKey}.preview`

async function previewRequest(message: Request): Promise<Snapshot> {
  let stored = parseStored(JSON.parse(localStorage.getItem(previewKey) ?? 'null'), true)
  if (message.type === 'save') {
    stored = prepareSave(stored, message)
    localStorage.setItem(previewKey, JSON.stringify(stored))
  }
  if (message.type === 'siteTools') localStorage.setItem(siteToolsKey, String(message.enabled))
  // The preview uses an example URL. It never queries real tabs.
  return { ...stored, control: 'preview', siteTools: localStorage.getItem(siteToolsKey) !== 'false' }
}

export async function request(message: Request): Promise<Snapshot> {
  if (!isExtension) {
    return navigator.locks
      ? navigator.locks.request(previewKey, () => previewRequest(message))
      : previewRequest(message)
  }
  const response = await chrome.runtime.sendMessage<Request, Response>(message)
  if (!response?.ok)
    throw new Error(response?.error || 'The extension did not respond. Reopen this page.')
  return response.snapshot
}

export function subscribe(refresh: () => void) {
  if (isExtension) {
    chrome.storage.onChanged.addListener(refresh)
    chrome.proxy.settings.onChange.addListener(refresh)
    return () => {
      chrome.storage.onChanged.removeListener(refresh)
      chrome.proxy.settings.onChange.removeListener(refresh)
    }
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === previewKey || event.key === siteToolsKey || event.key === null) refresh()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

export function openOptions(hash = '') {
  if (isExtension) {
    if (!hash) return chrome.runtime.openOptionsPage()
    return chrome.tabs.create({ url: chrome.runtime.getURL(`index.html#${hash}`) })
  }
  window.open(`./index.html#${hash}`, '_blank', 'noopener')
}

export async function activeTab() {
  if (!isExtension) return { id: undefined, url: 'https://github.com/' }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.url && /^https?:\/\//.test(tab.url)) {
    const url = new URL(tab.url)
    url.username = ''
    url.password = ''
    url.hash = ''
    if (url.protocol === 'https:') {
      url.search = ''
      url.pathname = '/'
    }
    return { id: tab.id, url: url.href }
  }
}
