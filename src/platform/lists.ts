import { listLimit, listUrl } from '../core/lists'
import { isExtension } from './client'

export async function downloadList(input: string) {
  const url = listUrl(input)
  if (!url) throw new Error('Enter an HTTPS URL without a username, password or fragment.')
  if (isExtension) {
    const granted = await chrome.permissions.request({ origins: [`https://${url.hostname}/*`] })
    if (!granted) throw new Error('Site permission denied. You can paste the list here instead.')
  }
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  }).catch(() => {
    throw new Error(
      'Could not fetch this list. Check your connection and permissions, or paste the text.',
    )
  })
  if (!response.ok || !response.body)
    throw new Error(`Could not fetch this list (HTTP ${response.status}).`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > listLimit) throw new Error('Rule lists can be up to 1 MB.')
      text += decoder.decode(value, { stream: true })
    }
    return text + decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
}
