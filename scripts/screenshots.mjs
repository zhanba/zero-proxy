import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { device } from './device.mjs'

const extension = resolve(process.env.EXTENSION_DIR || 'dist')
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
    '--disable-background-networking',
    '--no-proxy-server',
  ],
  viewport: { width: 1280, height: 800 },
  locale: 'en-US',
  colorScheme: 'light',
  reducedMotion: 'reduce',
})

async function capture(target, name, width, height) {
  const png = await target.screenshot({ animations: 'disabled' })
  const { data, info } = await sharp(png).removeAlpha().png().toBuffer({ resolveWithObject: true })
  if (info.width !== width || (height && info.height !== height) || info.channels !== 3)
    throw new Error(`Unexpected dimensions or channels for ${name}`)
  await writeFile(`docs/${name}.png`, data)
  console.log(`${name}   ${info.width} × ${info.height}`)
}

// The promo tiles are artwork. Store screenshots below are unframed live views.
async function promo(page, name, width, height) {
  const large = width > 500
  const font = await readFile(
    'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
  )
  const logo = await readFile('public/mark.svg', 'utf8')
  await page.setViewportSize({ width, height })
  await page.setContent(`<!doctype html><html lang="en"><head><style>
  @font-face{font-family:Geist;src:url(data:font/woff2;base64,${font.toString('base64')})}
  body{margin:0;overflow:hidden;background:#ff5b1d;color:#271910}
  main{height:100vh;position:relative;overflow:hidden}
  .traces{position:absolute;inset:0;width:100%;height:100%}
  .device{position:absolute;overflow:visible;width:${large ? '68%' : '112%'};right:${large ? '0' : '-6%'};top:50%;transform:translateY(-50%)}
  .mark{position:absolute;left:8.5%;top:50%;transform:translateY(-50%);width:21%}
  .mark svg{fill:#fff9e9;display:block}
  </style></head><body><main>
  <svg class="traces" viewBox="0 0 1400 560" preserveAspectRatio="xMidYMid slice" fill="none">
    <defs><pattern id="dots" x="0" y="0" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.8" fill="#6f2b10" opacity=".34"/></pattern></defs>
    <rect width="1400" height="560" fill="url(#dots)"/>
    <path d="M-40 40H453Q500 40 540 0L610 -70M-80 508H402Q440 508 467 481L977 -29M1140 610L1480 270" stroke="#872809" stroke-width="3" opacity=".46"/>
    <path d="M-40 79H470Q516 79 561 34L658 -63M-80 544H405Q460 544 496 508L1030 -26M1196 610L1520 286" stroke="#ffb47d" stroke-width="3"/>
    <g fill="#fff4d9"><path d="M45 41h8v8h-8zM1347 41h8v8h-8zM45 509h8v8h-8zM1347 509h8v8h-8z"/></g>
  </svg>
  ${large ? `<div class="mark">${logo}</div>` : ''}
  ${device('auto', large ? 'L4 159 Q-3 156 -8 163 L-18 176 Q-26 186 -45 186 H-200' : undefined)}</main></body></html>`)
  await page.evaluate(() => document.fonts.ready)
  await capture(page, name, width, height)
}

try {
  await mkdir('docs', { recursive: true })
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const base = `chrome-extension://${new URL(worker.url()).host}`
  const page = await context.newPage()
  await page.goto(`${base}/index.html`)
  await page.locator('.current-title').waitFor()
  // Use the public extension message path in a disposable profile, with synthetic rules.
  await page.evaluate(async () => {
    const {
      snapshot: { config, revision },
    } = await chrome.runtime.sendMessage({ type: 'read' })
    const auto = config.profiles.find((profile) => profile.type === 'auto')
    const proxy = config.profiles.find((profile) => profile.id === 'local')
    const socks = config.profiles.find((profile) => profile.id === 'socks')
    const pac = config.profiles.find((profile) => profile.type === 'pac')
    socks.name = 'Development'
    proxy.color = 'orange'
    auto.color = 'blue'
    pac.name = 'Office PAC'
    pac.value =
      'function FindProxyForURL(url, host) {\n  if (dnsDomainIs(host, ".example.org")) return "PROXY 127.0.0.1:7890";\n  return "DIRECT";\n}'
    auto.rules = [
      ['host', 'status.example.com', 'direct'],
      ['domain', 'example.com', proxy.id],
      ['host', '*.dev.example.org', socks.id],
      ['domain', 'example.net', socks.id],
      ['cidr', '192.168.0.0/16', 'direct'],
      ['domain', 'localhost', 'direct'],
    ].map(([type, pattern, target], i) => ({ id: `demo-${i}`, type, pattern, target, enabled: true }))
    config.activeId = auto.id
    const response = await chrome.runtime.sendMessage({ type: 'save', config, revision })
    if (!response.ok) throw new Error(response.error)
  })
  await page.getByRole('heading', { name: 'Auto Switch', exact: true }).first().waitFor()
  const shot = async (name, hash, selector, height = 800) => {
    await page.goto(`${base}/index.html#${hash}`)
    await page.locator(selector).first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    if (await page.getByText('Web preview', { exact: true }).count())
      throw new Error('These images must come from the extension.')
    await page.mouse.move(0, 0)
    await capture(page, name, page.viewportSize().width, height)
  }
  await shot('overview', 'profiles', '.current-title')
  await shot('rules', 'rules', '.rule-condition')
  await page.goto(`${base}/index.html#test`)
  await page.getByLabel('Hostname or URL').fill('https://docs.example.com')
  await page.getByRole('button', { name: 'Test route', exact: true }).click()
  await shot('route-tester', 'test', '.test-results')
  await shot('backups', 'backup', 'main[data-page="backup"]')
  await page.goto(`${base}/index.html#profiles`)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.getByRole('button', { name: 'Grid view' }).click()
  await page
    .getByRole('button', { name: 'Grid view' })
    .and(page.locator('[aria-pressed=true]'))
    .waitFor()
  await shot('dark', 'profiles', '.current-title')
  await page.getByRole('button', { name: 'List view' }).click()
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('mobile', 'profiles', '.current-title', 844)
  await page.goto(`${base}/popup.html`)
  await page.locator('.popup-active h2').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await capture(page.locator('.popup'), 'popup', 352)
  const art = await context.newPage()
  await promo(art, 'promo', 440, 280)
  await promo(art, 'marquee', 1400, 560)
} finally {
  await context.close()
}
