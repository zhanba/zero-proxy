import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { initialConfig } from '../../src/core/defaults'
import { siteToolsKey, storageKey } from '../../src/platform/state'

import { button, extensionDir, loadExtension, localServer, setting } from './fixtures'

test('the packaged privacy policy opens offline and matches the public document', async () => {
  const { context, options, errors } = await loadExtension()
  try {
    const external: string[] = []
    await context.route(/^https?:/, (route) => {
      external.push(route.request().url())
      return route.abort()
    })
    await options.getByRole('link', { name: 'Settings' }).click()
    const pageOpened = context.waitForEvent('page')
    await options.getByRole('link', { name: 'Privacy policy', exact: true }).first().click()
    const privacy = await pageOpened
    await expect(privacy).toHaveURL(new URL('privacy.html', options.url()).href)
    const text = (await readFile('PRIVACY.md', 'utf8'))
      .trim()
      .replace(/^##? /gm, '')
      .replace(/\[([^\]]+)]\(https:\/\/[^)]+\)/g, '$1')
    await expect(privacy.locator('main')).toHaveText(`Ziglane settings ${text}`)
    await privacy.getByRole('link', { name: 'Ziglane settings' }).click()
    await expect(privacy.getByRole('heading', { level: 1 })).toHaveText('Settings')
    expect(external).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})

test('MV3 popup, options, real HTTP and PAC routing stay in sync', async () => {
  const { context, options, popup, errors } = await loadExtension()
  const origin = await localServer('local')
  const proxy = await localServer('routed')
  const tab = await context.newPage()
  const visit = async (host: string) => {
    const res = await tab.goto(`http://${host}.ziglane.test:${origin.port}/${Date.now()}`, {
      timeout: 6000,
    })
    return res?.text()
  }
  try {
    await expect(options.locator('.current-title h2')).toHaveText('No profile selected')
    expect((await setting(options)).levelOfControl).toBe('controllable_by_this_extension')
    await button(options, 'More actions for Local proxy').click()
    await button(options, 'Edit profile').click()
    await options.getByLabel('Default proxy port').fill(String(proxy.port))
    await options.getByLabel('Bypass proxy for').fill('bypass.ziglane.test')
    await button(options, 'Save changes').click()
    await expect(options.getByRole('dialog')).toHaveCount(0)
    expect((await setting(options)).levelOfControl).toBe('controllable_by_this_extension')

    await button(popup, 'Switch to Local proxy').click()
    await expect(options.locator('.current-title h2')).toHaveText('Local proxy')
    expect((await setting(options)).value).toMatchObject({
      mode: 'fixed_servers',
      rules: {
        singleProxy: { host: '127.0.0.1', port: proxy.port },
        bypassList: ['bypass.ziglane.test'],
      },
    })
    expect(await visit('app')).toBe('routed:proxy')
    expect(await visit('bypass')).toBe('local:origin')

    await button(options, 'Switch to Direct').click()
    await expect(button(popup, 'Switch to Direct')).toHaveAttribute('aria-pressed', 'true')
    expect((await setting(popup)).value.mode).toBe('direct')
    expect(await visit('app')).toBe('local:origin')
    await options.getByRole('link', { name: 'Rules' }).click()
    await button(options, 'Add rule').click()
    await options.getByLabel('Pattern').fill('app.ziglane.test\nbypass.ziglane.test')
    await options.getByRole('dialog').getByRole('button', { name: 'Add rule' }).click()
    await expect(options.getByRole('dialog')).toHaveCount(0)
    await button(options, 'Activate profile').click()
    await expect(button(popup, 'Switch to Auto Switch')).toHaveAttribute('aria-pressed', 'true')
    const auto = await setting(options)
    expect(auto.value.mode).toBe('pac_script')
    expect(auto.value.pacScript?.data).toContain('FindProxyForURL')
    expect(auto.value.pacScript?.mandatory).toBe(true)
    expect(await visit('app')).toBe('routed:proxy')
    expect(await visit('other')).toBe('local:origin')
    expect(await visit('bypass')).toBe('local:origin')
    await options.getByRole('switch', { name: 'Enable rule app.ziglane.test' }).click()
    await expect(options.getByRole('switch', { name: 'Enable rule app.ziglane.test' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
    expect(await visit('app')).toBe('local:origin')

    await button(popup, 'Switch to System').click()
    await expect(button(popup, 'Switch to System')).toHaveAttribute('aria-pressed', 'true')
    expect((await setting(options)).value.mode).toBe('system')
    await options.reload()
    await button(options, 'Switch profile · System').click()
    await expect(options.getByRole('button', { name: 'System', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await button(popup, 'Restore default').click()
    await expect
      .poll(async () => (await setting(options)).levelOfControl)
      .toBe('controllable_by_this_extension')
    expect(errors).toEqual([])
  } finally {
    await context.close()
    proxy.close()
    origin.close()
  }
})

test('an unpacked upgrade replaces the cached worker and preserves settings', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'ziglane-upgrade-'))
  const dir = resolve(root, 'extension')
  const profile = resolve(root, 'browser')
  try {
    // Simulate 0.1's stable worker URL. The old worker cannot handle new UI messages.
    await cp(extensionDir, dir, { recursive: true })
    const manifestPath = resolve(dir, 'manifest.json')
    const oldManifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    oldManifest.version = '0.1.0'
    oldManifest.background.service_worker = 'background.js'
    await writeFile(manifestPath, JSON.stringify(oldManifest))
    await writeFile(
      resolve(dir, 'background.js'),
      "chrome.runtime.onMessage.addListener((_, sender, reply) => reply({ ok: false, error: 'Old worker' }))",
    )
    const first = await loadExtension(profile, dir)
    const config = initialConfig(true)
    const legacy = {
      ...config,
      version: 1,
      activeId: null,
      profiles: config.profiles.map((p) =>
        p.id === 'auto' ? { ...p, name: '\u81ea\u52a8\u5207\u6362' } : p,
      ),
    }
    try {
      await expect(first.options.getByText('Old worker')).toBeVisible()
      await first.options.evaluate((entries) => chrome.storage.local.set(entries), {
        [storageKey]: { revision: 3, config: legacy },
      })
    } finally {
      await first.context.close()
    }
    await cp(extensionDir, dir, { recursive: true })
    const upgraded = await loadExtension(profile, dir)
    try {
      await expect(button(upgraded.popup, 'Switch to Auto Switch')).toBeVisible()
      await button(upgraded.options, 'Switch to Auto Switch').click()
      await expect(upgraded.popup.locator('.popup-active h2')).toHaveText('Auto Switch')
      const saved = await upgraded.options.evaluate(
        async (key) => (await chrome.storage.local.get(key))[key],
        storageKey,
      )
      expect(saved).toEqual({ revision: 4, config })
      expect(upgraded.errors).toEqual([])
    } finally {
      await upgraded.context.close()
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('restart restores explicit startup choice and a stopped worker can handle the next click', async () => {
  const dir = await mkdtemp(resolve(tmpdir(), 'ziglane-e2e-'))
  try {
    const first = await loadExtension(dir)
    try {
      await button(first.popup, 'Switch to Direct').click()
      await expect(first.options.locator('.current-title h2')).toHaveText('Direct')
      await first.options.getByRole('link', { name: 'Settings' }).click()
      await first.options.getByLabel('Startup profile').selectOption('system')
      await expect(first.options.getByLabel('Startup profile')).toHaveValue('system')
      expect((await setting(first.options)).value.mode).toBe('direct')
    } finally {
      await first.context.close()
    }
    const second = await loadExtension(dir)
    try {
      await expect(second.options.locator('.current-title h2')).toHaveText('System')
      expect((await setting(second.options)).value.mode).toBe('system')
      await button(second.popup, 'Switch to Direct').click()
      await expect(second.options.locator('.current-title h2')).toHaveText('Direct')
      const session = await second.context.newCDPSession(second.options)
      await session.send('ServiceWorker.enable')
      await session.send('ServiceWorker.stopAllWorkers')
      await session.detach()
      await second.options.reload()
      await expect(second.options.locator('.current-title h2')).toHaveText('Direct')
      await button(second.popup, 'Switch to System').click()
      await expect(second.options.locator('.current-title h2')).toHaveText('System')
      expect((await setting(second.options)).value.mode).toBe('system')
      expect(second.errors).toEqual([])
    } finally {
      await second.context.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('inline PAC and pasted domain lists route real requests, without any optional host permission', async () => {
  const { context, popup, options, errors } = await loadExtension()
  const proxy = await localServer('pac')
  const target = await localServer('direct')
  try {
    const page = await context.newPage()
    const url = `http://a.ziglane.test:${target.port}/`
    await button(options, 'More actions for Sample PAC').click()
    await button(options, 'Edit profile').click()
    await options
      .getByRole('textbox', { name: 'PAC script' })
      .fill(`function FindProxyForURL(url,host){return "PROXY 127.0.0.1:${proxy.port}";}`)
    await button(options, 'Save changes').click()
    await expect(options.getByRole('dialog')).toHaveCount(0)
    await button(popup, 'Switch to Sample PAC').click()
    await expect(options.locator('.current-title h2')).toHaveText('Sample PAC')
    expect(await (await page.goto(url))?.text()).toBe('pac:proxy')

    await button(options, 'More actions for Local proxy').click()
    await options
      .getByRole('region', { name: 'Profile list' })
      .getByRole('button', { name: 'Edit profile' })
      .click()
    await options.getByLabel('Default proxy port').fill(String(proxy.port))
    await button(options, 'Save changes').click()
    await options.getByRole('link', { name: 'Rules' }).click()
    await button(options, 'Add list').click()
    await options.getByLabel('Rule text').fill('ziglane.test\n!direct.ziglane.test')
    await button(options, 'Save list').click()
    await button(options, 'Activate profile').click()
    await expect(button(popup, 'Switch to Auto Switch')).toHaveAttribute('aria-pressed', 'true')
    expect(await (await page.goto(`${url}match`))?.text()).toBe('pac:proxy')
    const exception = `http://direct.ziglane.test:${target.port}/`
    expect(await (await page.goto(exception))?.text()).toBe('direct:origin')
    expect((await popup.evaluate(() => chrome.permissions.getAll())).origins ?? []).toHaveLength(0)
    expect(errors).toEqual([])
  } finally {
    await context.close()
    proxy.close()
    target.close()
  }
})

test('a release with no startup selection survives the next cold start', async () => {
  const dir = await mkdtemp(resolve(tmpdir(), 'ziglane-release-'))
  try {
    const first = await loadExtension(dir)
    try {
      await button(first.popup, 'Switch to Direct').click()
      await expect(first.options.locator('.current-title h2')).toHaveText('Direct')
    } finally {
      await first.context.close()
    }
    const second = await loadExtension(dir)
    try {
      await expect(second.options.locator('.current-title h2')).toHaveText('Direct')
      expect((await setting(second.options)).value.mode).toBe('direct')
      await button(second.popup, 'Restore default').click()
      await expect(second.options.locator('.current-title h2')).toHaveText('No profile selected')
    } finally {
      await second.context.close()
    }
    const third = await loadExtension(dir)
    try {
      await expect(third.options.locator('.current-title h2')).toHaveText('No profile selected')
      expect((await setting(third.options)).levelOfControl).toBe('controllable_by_this_extension')
    } finally {
      await third.context.close()
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('site tools require consent before querying tabs, support revocation and stay out of backups', async () => {
  const { context, options, popup, errors } = await loadExtension()
  try {
    await popup.addInitScript(() => {
      const query = chrome.tabs.query
      chrome.tabs.query = new Proxy(query, {
        apply(target, self, args) {
          document.documentElement.dataset.queried = 'yes'
          return Reflect.apply(target, self, args)
        },
      })
    })
    await popup.reload()
    await button(popup, 'Site tools').click()
    await button(popup, 'Not now').click()
    await button(popup, 'Switch to Direct').click()
    await expect(options.locator('.current-title h2')).toHaveText('Direct')
    expect(await popup.locator('html').getAttribute('data-queried')).toBeNull()
    await button(popup, 'Site tools').click()
    await button(popup, 'Enable site tools').click()
    await expect(popup.locator('html')).toHaveAttribute('data-queried', 'yes')
    await options.getByRole('link', { name: 'Settings' }).click()
    const toggle = options.getByRole('switch', { name: 'Site tools' })
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    const local = await options.evaluate(() => chrome.storage.local.get())
    expect(local[siteToolsKey]).toBe(true)
    expect(JSON.stringify(local[storageKey])).not.toContain('siteTools')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await popup.reload()
    await expect(button(popup, 'Site tools')).toBeVisible()
    expect(await popup.locator('html').getAttribute('data-queried')).toBeNull()
    await button(popup, 'Restore default').click()
    await expect
      .poll(async () => (await setting(popup)).levelOfControl)
      .toBe('controllable_by_this_extension')
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})

test('toolbar action receives activeTab on click, opens at full width and adds a working site rule', async () => {
  const { context, options, popup, errors } = await loadExtension()
  const proxy = await localServer('site')
  const origin = await localServer('target')
  try {
    await button(options, 'More actions for Local proxy').click()
    await button(options, 'Edit profile').click()
    await options.getByLabel('Default proxy port').fill(String(proxy.port))
    await button(options, 'Save changes').click()
    await button(popup, 'Switch to Direct').click()
    await expect(options.locator('.current-title h2')).toHaveText('Direct')
    const page = await context.newPage()
    const url = `http://current.ziglane.test:${origin.port}/`
    expect(await (await page.goto(url))?.text()).toBe('target:origin')
    const activeURL = () =>
      options.evaluate(
        async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.url,
      )
    expect(await activeURL()).toBeUndefined()

    const browser = context.browser()
    if (!browser) throw new Error('Expected Chromium browser')
    const cdp = await browser.newBrowserCDPSession()
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] })
    const target = targetInfos.find((t) => t.url === url)
    if (!target) throw new Error('Missing active browser tab')
    await cdp.send('Extensions.triggerAction', {
      id: new URL(options.url()).hostname,
      targetId: target.targetId,
    })
    expect(await activeURL()).toBe(url)

    // Browser action windows are not normal Playwright pages. The options
    // page can observe its own extension's actual popup via getViews.
    await expect
      .poll(() =>
        options.evaluate(() => {
          const view = chrome.extension.getViews({ type: 'popup' })[0]
          return [
            view?.innerWidth,
            view?.document.querySelector('.popup-site'),
            view?.document.querySelector('footer .link')?.textContent.trim(),
          ]
        }),
      )
      .toEqual([352, null, 'Site tools'])
    const clickPopup = async (name: string) => {
      const clicked = await options.evaluate((name) => {
        const popup = chrome.extension.getViews({ type: 'popup' })[0]
        const button = Array.from(popup?.document.querySelectorAll('button') ?? []).find(
          (el) => el.textContent.trim() === name,
        )
        button?.click()
        return !!button
      }, name)
      expect(clicked).toBe(true)
    }
    await clickPopup('Site tools')
    const popupText = () =>
      options.evaluate(() => chrome.extension.getViews({ type: 'popup' })[0]?.document.body.textContent)
    await expect.poll(popupText).toContain('Enable site tools')
    await clickPopup('Enable site tools')
    await expect.poll(popupText).toContain('current.ziglane.test')
    await clickPopup('Add site rule')
    await expect
      .poll(() =>
        options.evaluate(
          () => chrome.extension.getViews({ type: 'popup' })[0]?.document.body.textContent,
        ),
      )
      .toContain('Save and activate')
    await clickPopup('Save and activate')
    await expect(options.locator('.current-title h2')).toHaveText('Auto Switch')
    expect(await (await page.goto(`${url}test`))?.text()).toBe('site:proxy')
    expect(await (await page.goto(`http://other.ziglane.test:${origin.port}/`))?.text()).toBe(
      'target:origin',
    )
    expect(await activeURL()).toBeUndefined()
    expect(errors).toEqual([])
  } finally {
    await context.close()
    proxy.close()
    origin.close()
  }
})

test('a legacy .bak merges without takeover and honors the imported list, exceptions and rule order', async () => {
  const { context, options, popup, errors } = await loadExtension()
  const proxy = await localServer('legacy')
  const origin = await localServer('target')
  try {
    const legacy = {
      schemaVersion: 2,
      '+Local proxy': {
        profileType: 'FixedProfile',
        name: 'Local proxy',
        fallbackProxy: { scheme: 'http', host: '127.0.0.1', port: proxy.port },
        bypassList: [{ conditionType: 'BypassCondition', pattern: 'bypass.ziglane.test' }],
      },
      '+Migrated rules': {
        profileType: 'SwitchProfile',
        name: 'Migrated rules',
        defaultProfileName: '__ruleListOf_Migrated rules',
        rules: [
          {
            condition: { conditionType: 'HostWildcardCondition', pattern: 'direct.ziglane.test' },
            profileName: 'direct',
          },
          {
            condition: { conditionType: 'HostWildcardCondition', pattern: '*.special.ziglane.test' },
            profileName: 'Local proxy',
          },
          {
            condition: { conditionType: 'UrlRegexCondition', pattern: '^https://unsupported' },
            profileName: 'direct',
          },
        ],
      },
      '+__ruleListOf_Migrated rules': {
        profileType: 'RuleListProfile',
        defaultProfileName: 'direct',
        matchProfileName: 'Local proxy',
        format: 'AutoProxy',
        ruleList: '[AutoProxy 0.2.9]\n||ziglane.test\n@@||except.ziglane.test\n@@||special.ziglane.test',
      },
    }
    await button(options, 'Import').click()
    await options.locator('input[type=file]').setInputFiles({
      name: 'OmegaOptions.bak',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(Buffer.from(JSON.stringify(legacy)).toString('base64')),
    })
    await expect(options.getByRole('dialog')).toContainText('Skipped rule 3')
    await expect(options.getByRole('dialog')).toContainText('2 profiles · 2 rules')
    await button(options, 'Import profiles').click()
    await expect(options.getByRole('dialog')).toHaveCount(0)
    await expect(button(popup, 'Switch to Local proxy (2)')).toBeAttached()
    expect((await setting(options)).levelOfControl).toBe('controllable_by_this_extension')
    await button(popup, 'Switch to Migrated rules').click()
    await expect(options.locator('.current-title h2')).toHaveText('Migrated rules')
    const page = await context.newPage()
    for (const [host, answer] of [
      ['app', 'legacy:proxy'],
      ['direct', 'target:origin'],
      ['except', 'target:origin'],
      ['special', 'legacy:proxy'],
      ['bypass', 'target:origin'],
    ]) {
      expect(await (await page.goto(`http://${host}.ziglane.test:${origin.port}/`))?.text(), host).toBe(
        answer,
      )
    }
    expect(errors).toEqual([])
  } finally {
    await context.close()
    proxy.close()
    origin.close()
  }
})
