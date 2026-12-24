import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { chromium, type Page } from '@playwright/test'

export const extensionDir = resolve(process.env.EXTENSION_DIR ?? 'dist')

export async function localServer(label: string) {
  const server = createServer((req, res) => {
    const isProxy = /^http:\/\//.test(req.url ?? '')
    res.writeHead(200, {
      'Content-Type': 'text/plain',
      'Cache-Control': 'no-store',
      Connection: 'close',
    })
    res.end(label + (isProxy ? ':proxy' : ':origin'))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Failed to start local server')
  return {
    port: address.port,
    close() {
      server.closeAllConnections()
      server.close()
    },
  }
}

export async function loadExtension(
  userDataDir = '',
  dir = extensionDir,
  browser: { defaultProxyPort?: number; certificatePin?: string } = {},
) {
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    colorScheme: 'light',
    locale: 'en-US',
    viewport: { width: 1366, height: 850 },
    args: [
      `--disable-extensions-except=${dir}`,
      `--load-extension=${dir}`,
      '--disable-background-networking',
      // Keep tests independent of the developer's system proxy.
      browser.defaultProxyPort
        ? `--proxy-server=http://127.0.0.1:${browser.defaultProxyPort}`
        : '--no-proxy-server',
      ...(browser.certificatePin
        ? [`--ignore-certificate-errors-spki-list=${browser.certificatePin}`]
        : []),
      '--host-resolver-rules=MAP *.ziglane.test 127.0.0.1',
    ],
  })
  try {
    const worker =
      context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 8000 }))
    const base = `chrome-extension://${new URL(worker.url()).host}`
    const options = await context.newPage()
    const popup = await context.newPage()
    const errors: string[] = []
    for (const p of [options, popup]) p.on('pageerror', (err) => errors.push(err.message))
    await options.goto(`${base}/index.html`)
    await popup.goto(`${base}/popup.html`)
    return { context, options, popup, errors }
  } catch (e) {
    await context.close()
    throw e
  }
}

export function button(page: Page, name: string) {
  if (name.startsWith('Switch to ')) return page.getByTitle(name, { exact: true })
  return page.getByRole('button', { name, exact: true })
}

export function setting(page: Page) {
  return page.evaluate(() => chrome.proxy.settings.get({ incognito: false }))
}
