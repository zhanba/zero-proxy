import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

function button(page: Page, name: string) {
  if (name.startsWith('Switch to ')) return page.getByTitle(name, { exact: true })
  return page.getByRole('button', { name, exact: true })
}
function link(page: Page, name: string) {
  return page.getByRole('link', { name, exact: true })
}

test('create, edit, pin, duplicate, filter, switch and delete a proxy', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.profile-row')).toHaveCount(6)
  await button(page, 'New profile').click()
  await page.getByLabel('Profile name').fill('Work')
  await page.getByLabel('Default proxy protocol').selectOption('socks5')
  await page.getByLabel('Default proxy server address').fill('https://invalid')
  await button(page, 'Create profile').click()
  await expect(page.getByRole('alert')).toContainText('Enter a hostname')
  await page.getByLabel('Default proxy server address').fill('proxy.example.test')
  await page.getByLabel('Default proxy port').fill('10080')
  await button(page, 'Create profile').click()
  await expect(button(page, 'Switch to Work')).toContainText('SOCKS5 · proxy.example.test:10080')
  await button(page, 'More actions for Work').click()
  await button(page, 'Pin profile').click()
  await button(page, 'Switch to Work').click()
  await expect(page.locator('.current-title h2')).toHaveText('Work')
  await button(page, 'More actions for Work').click()
  await page
    .getByRole('region', { name: 'Profile list' })
    .getByRole('button', { name: 'Edit profile' })
    .click()
  await page.getByLabel('Profile name').fill('Work 2')
  await button(page, 'Save changes').click()
  await expect(page.locator('.current-title h2')).toHaveText('Work 2')
  await button(page, 'Grid view').click()
  await expect(button(page, 'Grid view')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(button(page, 'Grid view')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Switch to Work 2')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('/')
  await expect(page.getByLabel('Search profiles')).toBeFocused()
  await page.getByLabel('Search profiles').fill('10080')
  await expect(page.locator('.profile-row')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await button(page, 'More actions for Work 2').click()
  await button(page, 'Duplicate profile').click()
  await button(page, 'Create profile').click()
  await button(page, 'More actions for Work 2 copy').click()
  await button(page, 'Delete profile').click()
  await button(page, 'Confirm deletion').click()
  await expect(page.locator('.profile-row')).toHaveCount(7)
  await button(page, 'Switch profile').click()
  await button(page, 'Restore browser default').click()
  await expect(page.locator('.current-title h2')).toHaveText('No profile selected')
})

test('create an auto profile, reorder rules, load a list and trace results', async ({ page }) => {
  await page.goto('/')
  await button(page, 'New profile').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Auto Switch' }).click()
  await page.getByLabel('Profile name').fill('Daily')
  await button(page, 'Create and add rules').click()
  await expect(page.getByRole('heading', { name: 'Rules', exact: true })).toBeVisible()
  await button(page, 'Add rule').click()
  await page.getByLabel('Pattern').fill('example.test\nother.test')
  await page.getByRole('dialog').getByRole('button', { name: 'Add rule' }).click()
  await button(page, 'Move down example.test').click()
  await expect(page.locator('.rule-condition').first()).toContainText('other.test')
  await button(page, 'Edit other.test').click()
  await page.getByLabel('Route to').selectOption('socks')
  await button(page, 'Save changes').click()
  await button(page, 'Add list').click()
  await page.getByLabel('Format').selectOption('AutoProxy')
  await page.getByLabel('Rule text').fill('[AutoProxy 0.2.9]\n||rules.test\n@@||skip.rules.test')
  await expect(page.getByText('2 rules found')).toBeVisible()
  await button(page, 'Save list').click()
  await button(page, 'Test route').click()
  for (const [url, result, target] of [
    ['https://other.test/path', 'Rule 1', 'SOCKS5 127.0.0.1:1080'],
    ['www.rules.test', 'Rule list', 'PROXY 127.0.0.1:7890'],
    ['skip.rules.test', 'List exception', 'DIRECT'],
    ['localhost', 'The browser bypasses', 'DIRECT'],
  ] as const) {
    await page.getByLabel('Hostname or URL').fill(url)
    await button(page, 'Test route').click()
    await expect(page.locator('.test-results')).toContainText(result)
    await expect(page.locator('.test-results code')).toHaveText(target)
  }
  await button(page, 'Manage rules').click()
  await button(page, 'Delete other.test').click()
  await button(page, 'Confirm deletion').click()
  await expect(page.locator('.rule-condition')).toHaveCount(1)
})

test('web popup mirrors options and applies a host-specific rule', async ({ page, context }) => {
  await page.goto('/')
  const popup = await context.newPage()
  await popup.goto('/popup.html')
  await expect(popup.locator('.popup-site')).toContainText('Local proxy')
  await button(popup, 'Add site rule').click()
  await popup.getByLabel('Route this site to').selectOption('direct')
  await button(popup, 'Save rule').click()
  await expect(popup.locator('.popup-site')).toContainText('Direct')
  await expect(page.locator('.profile-row.active')).toContainText('7 rules')
  await button(popup, 'Switch to Local proxy').click()
  await expect(page.locator('.current-title h2')).toHaveText('Local proxy')
  await link(page, 'Settings').click()
  await button(page, 'Dark').click()
  await expect(popup.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByLabel('Startup profile').selectOption('socks')
  await page.getByRole('switch', { name: 'Reload active tab' }).click()
  await expect(page.getByRole('switch', { name: 'Reload active tab' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.reload()
  await expect(page.getByLabel('Startup profile')).toHaveValue('socks')
  await expect(page.getByRole('switch', { name: 'Reload active tab' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
})

test('exports a valid backup, previews a file before merging or replacing', async ({ page }) => {
  await page.goto('/#backup')
  const ready = page.waitForEvent('download')
  await button(page, 'Export backup').click()
  const file = await ready
  const path = await file.path()
  const backup = JSON.parse(await readFile(path, 'utf8'))
  expect(backup.app).toBe('ziglane')
  await button(page, 'Choose backup').click()
  const input = page.locator('input[type=file]')
  await input.setInputFiles({ name: 'bad.bak', mimeType: 'text/plain', buffer: Buffer.from('bad') })
  await expect(page.getByRole('alert')).toContainText('Could not read this file')
  await input.setInputFiles(path)
  await expect(page.getByRole('dialog')).toContainText('4 profiles')
  await button(page, 'Import profiles').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(/Save 8 custom profiles/)).toBeVisible()
  await button(page, 'Choose backup').click()
  await input.setInputFiles(path)
  await button(page, 'Replace all').click()
  await button(page, 'Confirm replacement').click()
  await link(page, 'Profiles').click()
  await expect(page.locator('.profile-row')).toHaveCount(6)
  await expect(page.locator('.current-title h2')).toHaveText('No profile selected')
})

test('small screens allow navigation without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  for (const name of ['Profiles', 'Rules', 'Route tester', 'Backups', 'Settings', 'Help']) {
    await button(page, 'Open navigation').click()
    await link(page, name).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(
      360,
    )
  }
})

test.describe('English interface', () => {
  test.use({ locale: 'fr-FR' })

  test('keeps English labels and long user names across the options and toolbar', async ({ page }) => {
    const name = `München-${'W'.repeat(40)}`
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
    await button(page, 'More actions for Local proxy').click()
    await button(page, 'Edit profile').click()
    await page.getByLabel('Profile name').fill(name)
    await button(page, 'Save changes').click()
    await button(page, `Switch to ${name}`).click()
    await expect(page.locator('.current-title h2')).toHaveText(name)
    await button(page, 'Grid view').click()
    for (const [url, heading] of [
      ['/#profiles', 'Profiles'],
      ['/#rules', 'Rules'],
      ['/#test', 'Route tester'],
      ['/#backup', 'Backups'],
      ['/#settings', 'Settings'],
      ['/#help', 'Help'],
      ['/privacy.html', 'Ziglane privacy policy'],
    ] as const) {
      await page.goto(url)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      for (const width of [320, 710, 711, 781, 901, 1111, 1280]) {
        await page.setViewportSize({ width, height: 740 })
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect.soft(overflow, `${url} at ${width}px`).toBeLessThanOrEqual(0)
      }
    }
    await page.setViewportSize({ width: 352, height: 600 })
    await page.goto('/popup.html')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
    await expect(page.locator('.popup-active h2')).toHaveText(name)
    await expect(button(page, `Switch to ${name}`)).toHaveAttribute('aria-pressed', 'true')
    await button(page, 'Add site rule').click()
    await expect(page.getByLabel('Route this site to')).toHaveValue('local')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(352)
  })
})

test('WCAG A/AA automated checks in light and dark themes', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    for (const url of [
      '/',
      '/#rules',
      '/#test',
      '/#backup',
      '/#settings',
      '/#help',
      '/popup.html',
      '/privacy.html',
    ]) {
      await page.goto(url)
      await page.locator('main,.popup').waitFor()
      await page.evaluate(() => document.fonts.ready)
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      const issues = result.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 4).map((n) => [n.target, n.failureSummary]),
      ])
      expect.soft(issues, `${colorScheme} ${url}`).toEqual([])
    }
  }
})

test('a stale edit cannot silently overwrite changes in another tab', async ({ page, context }) => {
  await page.goto('/')
  await button(page, 'More actions for Local proxy').click()
  await button(page, 'Edit profile').click()
  await page.getByLabel('Profile name').fill('older')
  const other = await context.newPage()
  await other.goto('/')
  await button(other, 'More actions for Local proxy').click()
  await button(other, 'Edit profile').click()
  await other.getByLabel('Profile name').fill('newer')
  await button(other, 'Save changes').click()
  await expect(button(other, 'Switch to newer')).toBeVisible()
  await button(page, 'Save changes').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'Another window changed your settings',
  )
  await button(page, 'Cancel').click()
  await expect(button(page, 'Switch to newer')).toBeVisible()
  await expect(button(page, 'Switch to older')).toHaveCount(0)
})

test('a failed manual HTTPS update keeps the saved rules and does not follow redirects', async ({
  page,
}) => {
  let reads = 0
  let redirected = false
  await page.route('https://list.example.test/**', async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' }
    if (route.request().url().endsWith('/redirect')) redirected = true
    reads++
    if (reads === 1)
      await route.fulfill({ headers, body: '[AutoProxy 0.2.9]\n||listed.test\n@@||skip.listed.test' })
    else if (reads === 2) await route.fulfill({ headers, body: '<!doctype html><body>Sign in</body>' })
    else
      await route.fulfill({
        status: 302,
        headers: { ...headers, Location: 'https://list.example.test/redirect' },
      })
  })
  await page.goto('/#rules')
  await button(page, 'Add list').click()
  await page.getByLabel('List URL').fill('https://list.example.test/rules')
  expect(reads).toBe(0)
  await button(page, 'Fetch').click()
  await expect(page.getByLabel('Format')).toHaveValue('AutoProxy')
  await expect(page.getByLabel('Rule text')).toHaveValue(/listed\.test/)
  await button(page, 'Save list').click()
  await button(page, 'Manage list').click()
  expect(reads).toBe(1)
  await page.getByLabel('Rule text').fill('||listed.test\n||unsaved.test')
  await button(page, 'Update').click()
  await expect(page.getByRole('alert')).toContainText('returned a web page')
  await expect(page.getByLabel('Rule text')).toHaveValue(/unsaved\.test/)
  await page.locator('input[type=file]').setInputFiles({
    name: 'empty.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('[SwitchyOmega Conditions]\n# no entries'),
  })
  await expect(page.getByRole('alert')).toContainText('No supported rules')
  await expect(page.getByLabel('Format')).toHaveValue('AutoProxy')
  await expect(page.getByLabel('Rule text')).toHaveValue(/unsaved\.test/)
  await button(page, 'Update').click()
  await expect(page.getByRole('alert')).toContainText('Could not fetch this list')
  expect(redirected).toBe(false)
  await expect(page.getByLabel('Rule text')).toHaveValue(/listed\.test/)
  await button(page, 'Cancel').click()
  await button(page, 'Test route').click()
  await page.getByLabel('Hostname or URL').fill('listed.test')
  await button(page, 'Test route').click()
  await expect(page.locator('.test-results')).toContainText('Rule list')
})

test('PAC editor reports syntax location and only saves valid scripts', async ({ page }) => {
  await page.goto('/')
  await button(page, 'New profile').click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('button', { name: 'PAC script' }).click()
  await modal.getByLabel('Profile name').fill('Office PAC')
  await button(page, 'Local script').click()
  await modal
    .getByRole('textbox', { name: 'PAC script' })
    .fill('function FindProxyForURL(url, host) {\n return (;\n}')
  await button(page, 'Create profile').click()
  await expect(modal.getByRole('alert')).toContainText('line 2')
  await modal
    .getByRole('textbox', { name: 'PAC script' })
    .fill('function FindProxyForURL() { return "DIRECT"; }')
  await button(page, 'Create profile').click()
  await expect(button(page, 'Switch to Office PAC')).toBeVisible()
})

test('keyboard navigation and editor labels on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await button(page, 'Switch profile').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.menu:popover-open button').first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('.current-title h2')).toHaveText('System')
  await button(page, 'New profile').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  for (const name of ['Proxy server', 'Auto Switch', 'PAC script']) {
    await dialog.getByRole('button', { name, exact: true }).click()
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect
      .soft(result.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]))
      .toEqual([])
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})
