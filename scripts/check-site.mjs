import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, expect } from '@playwright/test'

const origin = new URL(process.env.SITE_ORIGIN || 'http://127.0.0.1:5488').origin
const browser = await chromium.launch({ channel: 'chromium', args: ['--no-proxy-server'] })
try {
  const context = await browser.newContext({ baseURL: origin, locale: 'en-US', reducedMotion: 'reduce' })
  const page = await context.newPage()
  const issues = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) issues.push(`External request ${request.url()}`)
  })
  page.on('pageerror', (error) => issues.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400 && !response.url().endsWith('/missing-page'))
      issues.push([response.url(), response.status()])
  })
  await mkdir('.cache', { recursive: true })
  for (const path of ['/', '/switchyomega-alternative', '/privacy', '/support', '/missing-page']) {
    const response = await page.goto(path)
    assert.equal(response.status(), path === '/missing-page' ? 404 : 200)
    if (response.status() === 200) {
      assert.match(response.headers()['content-security-policy'] ?? '', /default-src 'none'/)
      assert.equal(response.headers()['referrer-policy'], 'no-referrer')
    }
    await page.evaluate(() => document.fonts.ready)
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('body')).not.toContainText('{{')
    if (path === '/privacy')
      await expect(page.getByRole('heading', { name: 'Limited use' })).toBeVisible()
    for (const width of [1440, 1024, 820, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      assert.ok(overflow <= 0, `${path} exceeds ${width}px by ${overflow}px`)
      if (path === '/switchyomega-alternative' && [1440, 390, 320].includes(width)) {
        await page.screenshot({ path: `.cache/guide-${width}.png` })
        for (const [host, result] of [
          ['status.example.com', 'Exact host → Direct'],
          ['example.org', 'Direct (fallback)'],
          ['docs.example.com', 'Domain match → Local proxy'],
        ]) {
          await page.getByText(host, { exact: true }).click()
          await expect(page.locator('.route > span:visible')).toContainText(result)
          await expect(page.locator('.drawing svg:visible')).toHaveCount(1)
        }
        await expect(page.locator('.primary')).toHaveAttribute(
          'href',
          /^https:\/\/chromewebstore\.google\.com\/detail\//,
        )
        await expect(page.locator('header .out')).toHaveAttribute(
          'href',
          'https://github.com/zhanba/ziglane',
        )
      }
      if (path === '/' && (width === 1440 || width === 390)) {
        await page.screenshot({ path: `.cache/site-${width}.png` })
        await page.getByRole('link', { name: 'Take a tour' }).click()
        await expect(page.locator('.showcase figure:visible')).toBeInViewport()
        await page.locator('.showcase img:visible').evaluate((img) => img.decode())
        await page.screenshot({ path: `.cache/tour-${width}.png` })
        await page.evaluate(() => window.scrollTo(0, 0))
      }
      if (width === 1440 || width === 390) {
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        for (const violation of results.violations)
          issues.push([path, width, violation.id, violation.nodes.map((node) => node.target)])
      }
    }
    console.log(response.status(), path, await page.title())
  }
  await page.goto('/')
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 860 })
    for (const [id, route] of [
      ['fixed', '127.0.0.1:7890'],
      ['direct', 'Direct'],
      ['auto', 'Local proxy'],
    ]) {
      await page.locator(`label[for="${id}"]`).click()
      await expect(page.locator('.route > span:visible')).toContainText(route)
      await expect(page.locator(`.drawing .${id} svg`)).toBeVisible()
      await expect(page.locator('.drawing svg:visible')).toHaveCount(1)
    }
    for (const screen of ['rules', 'route-tester', 'backups', 'dark', 'overview']) {
      await page.locator(`label[for="screen-${screen}"]`).click()
      const shot = page.locator('figure:visible img')
      await expect(shot).toHaveAttribute('src', `/${screen}.png`)
      await shot.scrollIntoViewIfNeeded()
      await expect.poll(() => shot.evaluate((el) => el.naturalWidth)).toBe(1280)
      await expect(page.locator('.showcase .detail:visible')).toHaveCount(1)
    }
  }
  await page.locator('.migration-link').click()
  await expect(page).toHaveURL(`${origin}/switchyomega-alternative`)
  await page.locator('header').getByText('Support').click()
  await expect(page.locator('h1')).toHaveText('Ziglane support')
  await page.locator('footer').getByText('Privacy policy').click()
  await expect(page.locator('h1')).toHaveText('Ziglane privacy policy')
  await page.getByRole('link', { name: 'Ziglane home' }).click()
  await expect(page).toHaveURL(`${origin}/`)
  assert.deepEqual(issues, [])
  console.log(
    'Navigation, sample routes, screenshots, responsive layout and automated accessibility checks passed.',
  )
} finally {
  await browser.close()
}
