import { execFileSync } from 'node:child_process'
import { createHash, X509Certificate } from 'node:crypto'
import { createServer as httpServer } from 'node:http'
import { createServer as httpsServer } from 'node:https'
import { connect, type Server, type Socket, createServer as tcpServer } from 'node:net'
import { expect, type Page, test } from '@playwright/test'
import { initialConfig } from '../../src/core/defaults'
import type { Config } from '../../src/core/model'
import { testRoute } from '../../src/core/routing'
import { button, loadExtension, localServer, setting } from './fixtures'

async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('Expected a local TCP port')
  return addr.port
}

async function apply(options: Page, config: Config) {
  const result = await options.evaluate(async (config) => {
    const current = await chrome.runtime.sendMessage({ type: 'read' })
    return chrome.runtime.sendMessage({ type: 'save', revision: current.snapshot.revision, config })
  }, config)
  expect(result.ok, result.error).toBe(true)
}

// Test endpoint only. Acknowledge a SOCKS handshake and serve a fixed HTTP
// response locally, without opening an outbound connection.
async function socksEndpoint() {
  const clients = new Set<Socket>()
  const requests: string[] = []
  const server = tcpServer((socket) => {
    clients.add(socket)
    socket.once('close', () => clients.delete(socket))
    socket.once('error', () => socket.destroy())
    socket.setTimeout(4500, () => socket.destroy())
    let stage: 'hello' | 'connect' | 'http' = 'hello'
    let data = Buffer.alloc(0)
    let label = ''
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, typeof chunk === 'string' ? Buffer.from(chunk) : chunk])
      if (stage === 'hello' && data[0] === 5) {
        if (data.length < 2 + (data[1] ?? 1)) return
        socket.write(Buffer.from([5, 0]))
        stage = 'connect'
        data = Buffer.alloc(0)
        return
      }
      if (stage === 'hello' && data[0] === 4) {
        if (data.length < 9 || data.indexOf(0, 8) < 0) return
        label = 'SOCKS4'
        socket.write(Buffer.from([0, 90, 0, 0, 127, 0, 0, 1]))
      } else if (stage === 'connect' && data[0] === 5) {
        if (data.length < 7 + (data[4] ?? 0)) return
        if (data[3] !== 3) {
          socket.destroy()
          return
        }
        label = `SOCKS5 ${data.toString('ascii', 5, 5 + (data[4] ?? 0))}`
        socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]))
      } else if (stage === 'http') {
        if (!data.includes('\r\n\r\n')) return
        requests.push(label)
        socket.end(
          `HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\nContent-Length: ${label.length}\r\n\r\n${label}`,
        )
        return
      } else {
        socket.destroy()
        return
      }
      stage = 'http'
      data = Buffer.alloc(0)
    })
  })
  const port = await listen(server)
  return {
    port,
    requests,
    close() {
      server.close()
      for (const client of clients) client.destroy()
    },
  }
}

test('SOCKS4 and SOCKS5 both carry real HTTP requests in fixed and automatic profiles', async () => {
  const { context, options, errors } = await loadExtension()
  const proxy = await socksEndpoint()
  const origin = await localServer('original')
  const tab = await context.newPage()
  try {
    const config = initialConfig()
    const fixed = config.profiles.find((p) => p.type === 'fixed')
    const auto = config.profiles.find((p) => p.type === 'auto')
    if (!fixed || !auto) throw new Error('Missing profiles')
    auto.rules = [
      { id: 'transport', type: 'domain', pattern: 'ziglane.test', target: fixed.id, enabled: true },
    ]
    for (const scheme of ['socks4', 'socks5'] as const) {
      fixed.server = { scheme, host: '127.0.0.1', port: proxy.port }
      for (const profile of [fixed, auto]) {
        config.activeId = profile.id
        await apply(options, config)
        const host = `${scheme}-${profile.id}.ziglane.test`
        const url = `http://${host}:${origin.port}/test`
        const expected = scheme === 'socks4' ? 'SOCKS4' : `SOCKS5 ${host}`
        expect(testRoute(config, profile, url).directive).toBe(
          `${scheme === 'socks4' ? 'SOCKS' : 'SOCKS5'} 127.0.0.1:${proxy.port}`,
        )
        expect(await (await tab.goto(url, { timeout: 5000 }))?.text()).toBe(expected)
        expect(proxy.requests).toContain(expected)
      }
    }
    expect(errors).toEqual([])
  } finally {
    await context.close()
    origin.close()
    proxy.close()
  }
})

test('a browser-loaded PAC URL routes by host without granting access to the PAC site', async () => {
  const { context, options, popup, errors } = await loadExtension()
  const origin = await localServer('original')
  const proxy = await localServer('pac')
  let reads = 0
  const pac = httpServer((_req, res) => {
    reads++
    res.writeHead(200, {
      'Content-Type': 'application/x-ns-proxy-autoconfig',
      'Cache-Control': 'no-store',
    })
    res.end(
      `function FindProxyForURL(url,host) {return host === "route.ziglane.test" ? "PROXY 127.0.0.1:${proxy.port}" : "DIRECT";}`,
    )
  })
  const port = await listen(pac)
  try {
    const url = `http://127.0.0.1:${port}/profile.pac`
    await button(options, 'New profile').click()
    const dialog = options.getByRole('dialog')
    await dialog.getByRole('button', { name: 'PAC script', exact: true }).click()
    await dialog.getByLabel('Profile name').fill('Office PAC')
    await dialog.getByLabel('PAC URL').fill(url)
    await button(options, 'Create profile').click()
    await expect(dialog).toHaveCount(0)
    expect(reads).toBe(0)
    await button(popup, 'Switch to Office PAC').click()
    await expect(options.locator('.current-title h2')).toHaveText('Office PAC')
    expect((await setting(options)).value.pacScript).toMatchObject({ url, mandatory: true })
    const page = await context.newPage()
    for (const [host, body] of [
      ['route', 'pac:proxy'],
      ['other', 'original:origin'],
    ] as const) {
      expect(
        await (
          await page.goto(`http://${host}.ziglane.test:${origin.port}/test`, { timeout: 5000 })
        )?.text(),
      ).toBe(body)
    }
    expect(reads).toBeGreaterThan(0)
    expect(
      await options.evaluate(async () => (await chrome.permissions.getAll()).origins ?? []),
    ).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await context.close()
    pac.closeAllConnections()
    pac.close()
    proxy.close()
    origin.close()
  }
})
test('invalid remote PAC fails closed, then restores a pre-existing browser proxy', async () => {
  const previous = await localServer('previous')
  const { context, options, popup, errors } = await loadExtension('', undefined, {
    defaultProxyPort: previous.port,
  })
  const origin = await localServer('origin')
  const pac = httpServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/x-ns-proxy-autoconfig' })
    res.end('function BrokenPac() {')
  })
  const port = await listen(pac)
  try {
    const page = await context.newPage()
    const config = initialConfig()
    const profile = config.profiles.find((p) => p.type === 'pac')
    if (!profile) throw new Error('Missing PAC fixture')
    profile.source = 'url'
    profile.value = `http://127.0.0.1:${port}/broken.pac`
    config.activeId = profile.id
    const url = `http://recover.ziglane.test:${origin.port}/`
    expect(await (await page.goto(url))?.text()).toBe('previous:proxy')
    const defaultSettings = await setting(options)
    await apply(options, config)
    await expect(popup.locator('.popup-active h2')).toHaveText(profile.name)
    await expect(page.goto(url, { timeout: 6000 })).rejects.toThrow(
      /ERR_MANDATORY_PROXY_CONFIGURATION_FAILED/,
    )
    // A download or parse failure can block traffic without an onProxyError event.
    await expect(popup.getByText(/If sites stop loading/)).toBeVisible()
    await button(popup, 'Restore default').click()
    await expect
      .poll(async () => (await setting(options)).levelOfControl)
      .toBe('controllable_by_this_extension')
    await expect(popup.getByRole('alert')).toHaveCount(0)
    expect(await setting(options)).toEqual(defaultSettings)
    expect(await (await page.goto(url))?.text()).toBe('previous:proxy')
    expect(errors).toEqual([])
  } finally {
    await context.close()
    pac.closeAllConnections()
    pac.close()
    previous.close()
    origin.close()
  }
})

test('per-protocol overrides and HTTP path rules match the real route', async () => {
  const { context, options, errors } = await loadExtension()
  const fallback = await localServer('fallback')
  const http = await localServer('override')
  const origin = await localServer('original')
  try {
    const config = initialConfig()
    const fixed = config.profiles.find((p) => p.type === 'fixed')
    const auto = config.profiles.find((p) => p.type === 'auto')
    if (!fixed || !auto) throw new Error('Missing fixtures')
    fixed.server = { scheme: 'http', host: '127.0.0.1', port: fallback.port }
    fixed.http = { ...fixed.server, port: http.port }
    auto.rules = [
      {
        id: 'path',
        type: 'url',
        pattern: 'http://*.ziglane.test:*/docs/*',
        target: fixed.id,
        enabled: true,
      },
    ]
    const page = await context.newPage()
    for (const profile of [fixed, auto]) {
      config.activeId = profile.id
      await apply(options, config)
      for (const path of ['docs/file?q=1', 'other']) {
        const url = `http://${profile.id}.ziglane.test:${origin.port}/${path}`
        const route = testRoute(config, profile, url)
        const direct = profile.type === 'auto' && path === 'other'
        expect(route.directive).toBe(direct ? 'DIRECT' : `PROXY 127.0.0.1:${http.port}`)
        expect(await (await page.goto(url, { timeout: 5000 }))?.text()).toBe(
          direct ? 'original:origin' : 'override:proxy',
        )
      }
    }
    expect(errors).toEqual([])
  } finally {
    await context.close()
    fallback.close()
    origin.close()
    http.close()
  }
})
test('inline PAC supports Unicode comments, reports runtime errors and clears a stale warning on recovery', async () => {
  const { context, options, popup, errors } = await loadExtension()
  const origin = await localServer('healthy')
  try {
    const page = await context.newPage()
    const config = initialConfig()
    const profile = config.profiles.find((p) => p.type === 'pac')
    if (!profile) throw new Error('Missing PAC fixture')
    config.activeId = profile.id
    profile.value = '// München office\nfunction FindProxyForURL() { return "DIRECT" }'
    await apply(options, config)
    const script = (await setting(options)).value.pacScript?.data
    expect(script).not.toMatch(/[\u0080-\uffff]/)
    const read = await options.evaluate(() => chrome.runtime.sendMessage({ type: 'read' }))
    expect(read.snapshot.config.profiles.at(-1).value).toBe(profile.value)
    const url = `http://script.ziglane.test:${origin.port}/`
    expect(await (await page.goto(url))?.text()).toBe('healthy:origin')
    profile.value = 'function FindProxyForURL() { throw new Error("test error") }'
    await apply(options, config)
    await expect(page.goto(`${url}broken`, { timeout: 6000 })).rejects.toThrow(
      /ERR_MANDATORY_PROXY_CONFIGURATION_FAILED/,
    )
    await expect(popup.getByRole('alert')).toContainText('ERR_PAC_SCRIPT_FAILED')
    await button(popup, 'Restore default').click()
    await expect(popup.getByRole('alert')).toHaveCount(0)
    await expect
      .poll(async () => (await setting(options)).levelOfControl)
      .toBe('controllable_by_this_extension')
    expect(await (await page.goto(`${url}again`))?.text()).toBe('healthy:origin')
    expect(errors).toEqual([])
  } finally {
    await context.close()
    origin.close()
  }
})
function localCertificate() {
  // Keep the ephemeral key in the test process. Trust only this public key
  // in a disposable Chromium profile. Nothing is installed on the OS.
  const pem = execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=*.ziglane.test',
      '-keyout',
      '-',
      '-out',
      '-',
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  )
  const cert = pem.slice(pem.indexOf('-----BEGIN CERTIFICATE-----'))
  const spki = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })
  return { tls: { key: pem, cert }, certificatePin: createHash('sha256').update(spki).digest('base64') }
}

test('HTTPS proxy handles both requests and CONNECT tunnels, with secure paths hidden from PAC', async () => {
  const { tls, certificatePin } = localCertificate()
  const { context, options, errors } = await loadExtension('', undefined, { certificatePin })
  const origin = httpsServer(tls, (req, res) => {
    res.setHeader('Connection', 'close')
    res.end(`secure:${req.url}`)
  })
  const originPort = await listen(origin)
  const requests: string[] = []
  const proxy = httpsServer(tls, (req, res) => {
    res.setHeader('Connection', 'close')
    res.end(`proxy:${req.url}`)
  })
  proxy.on('connect', (req, client, head) => {
    // A local test fixture with a single hard-coded destination.
    if (req.url !== `secure.ziglane.test:${originPort}`) return client.destroy()
    requests.push(req.url)
    const server = connect(originPort, '127.0.0.1', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) server.write(head)
      server.pipe(client)
      client.pipe(server)
    })
    client.on('error', () => server.destroy())
    server.on('error', () => client.destroy())
    client.on('close', () => server.destroy())
    server.on('close', () => client.destroy())
  })
  const proxyPort = await listen(proxy)
  try {
    const config = initialConfig()
    const fixed = config.profiles.find((p) => p.type === 'fixed')
    const auto = config.profiles.find((p) => p.type === 'auto')
    if (!fixed || !auto) throw new Error('Missing proxy fixtures')
    const endpoint = { scheme: 'https', host: '127.0.0.1', port: proxyPort } as const
    fixed.server = endpoint
    auto.rules = [
      {
        id: 'private-path',
        type: 'url',
        pattern: 'https://*/private/*',
        target: 'direct',
        enabled: true,
      },
      { id: 'other', type: 'domain', pattern: 'ziglane.test', target: fixed.id, enabled: true },
    ]
    const tab = await context.newPage()
    for (const profile of [fixed, auto]) {
      config.activeId = profile.id
      await apply(options, config)
      const url = `https://secure.ziglane.test:${originPort}/private/${profile.id}?sensitive=1`
      const http = `http://plain.ziglane.test/${profile.id}`
      const predicted = testRoute(config, profile, url)
      expect(predicted.directive).toBe(`HTTPS 127.0.0.1:${proxyPort}`)
      expect(predicted.url).toBe(`https://secure.ziglane.test:${originPort}/`)
      expect(await (await tab.goto(http, { timeout: 6000 }))?.text()).toBe(`proxy:${http}`)
      const before = requests.length
      expect(await (await tab.goto(url, { timeout: 6000 }))?.text()).toBe(
        `secure:/private/${profile.id}?sensitive=1`,
      )
      expect(requests.length).toBeGreaterThan(before)
    }
    expect(errors).toEqual([])
  } finally {
    await context.close()
    proxy.closeAllConnections()
    proxy.close()
    origin.closeAllConnections()
    origin.close()
  }
})
test('list downloads honor a host-specific permission decision, omit credentials and keep the saved copy', async () => {
  const { tls, certificatePin } = localCertificate()
  const { context, options, errors } = await loadExtension('', undefined, { certificatePin })
  const calls: { path?: string; cookie?: string; referrer?: string }[] = []
  const host = 'lists.ziglane.test'
  const listServer = httpsServer(tls, (req, res) => {
    calls.push({ path: req.url, cookie: req.headers.cookie, referrer: req.headers.referer })
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' })
    res.end('example.com\n!status.example.com')
  })
  const port = await listen(listServer)
  try {
    const url = `https://${host}:${port}/routes.txt?source=fixture`
    await context.addCookies([
      { url, name: 'sample', value: 'not-for-the-list', secure: true, sameSite: 'None' },
    ])
    expect((await context.cookies(url)).length).toBe(1)
    // Headless Chromium has no controllable permission bubble. Stub only
    // that decision. The download below is a real HTTPS request with CORS.
    const prompts: string[][] = []
    await options.exposeFunction('decideSiteAccess', (data: chrome.permissions.Permissions) => {
      prompts.push(data.origins ?? [])
      return prompts.length === 2
    })
    await options.evaluate(() => {
      const decision = (window as unknown as { decideSiteAccess: typeof chrome.permissions.request })
        .decideSiteAccess
      chrome.permissions.request = decision
    })
    await options.getByRole('link', { name: 'Rules' }).click()
    await button(options, 'Add list').click()
    await options.getByLabel('List URL').fill(url)
    expect(prompts).toHaveLength(0)
    await button(options, 'Fetch').click()
    await expect(options.getByRole('alert')).toContainText('Site permission denied')
    expect(calls).toHaveLength(0)
    await button(options, 'Fetch').click()
    await expect(options.getByLabel('Rule text')).toHaveValue('example.com\n!status.example.com')
    expect(prompts).toEqual([[`https://${host}/*`], [`https://${host}/*`]])
    expect(calls).toEqual([
      { path: '/routes.txt?source=fixture', cookie: undefined, referrer: undefined },
    ])
    await button(options, 'Save list').click()
    await button(options, 'Manage list').click()
    await button(options, 'Update').click()
    await expect(options.getByRole('alert')).toContainText('Site permission denied')
    await expect(options.getByLabel('Rule text')).toHaveValue(/status\.example\.com/)
    await button(options, 'Cancel').click()
    await options.reload()
    await button(options, 'Manage list').click()
    await expect(options.getByLabel('Rule text')).toHaveValue(/status\.example\.com/)
    expect(calls).toHaveLength(1)
    expect(errors).toEqual([])
  } finally {
    await context.close()
    listServer.closeAllConnections()
    listServer.close()
  }
})
