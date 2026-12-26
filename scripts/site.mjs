import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { device } from './device.mjs'
import { documentBody } from './documents.ts'

const dest = 'artifacts/site'
const origin = 'https://ziglane.ryannz.com'
const github = 'https://github.com/zhanba/ziglane'
const read = (file) => readFile(file, 'utf8')
const { version } = JSON.parse(await read('package.json'))
const store =
  process.env.CHROME_STORE_URL ||
  'https://chromewebstore.google.com/detail/fedeogocmohgfcjeaeajmlkfidlbgeie'
if (!/^https:\/\/chromewebstore\.google\.com\/detail\/(?:[a-z0-9-]+\/)?[a-p]{32}$/.test(store))
  throw new Error('Use the published Chrome Web Store detail URL.')

const screens = [
  [
    'overview',
    'Profiles',
    'Pin your most-used profiles and switch from the toolbar. Pick Direct or System at any time.',
    'A list of profiles with Auto Switch selected.',
  ],
  [
    'rules',
    'Auto Switch',
    'Send example.com through your proxy and keep status.example.com direct. The first matching rule wins.',
    'An exact host rule takes priority over a domain rule.',
  ],
  [
    'route-tester',
    'Route tester',
    'See which rule would handle a URL without visiting it. Tests run on your device.',
    'A local test maps docs.example.com to Local proxy using the second rule.',
  ],
  [
    'backups',
    'Backups',
    'Save a copy of your settings or preview a ZeroOmega backup. Review skipped entries before you import.',
    'Export to JSON or choose a backup to import.',
  ],
  [
    'dark',
    'Dark mode',
    'Use light or dark mode, or follow your system setting. Choose a list or a grid for your profiles.',
    'Six profiles in a dark grid layout.',
  ],
]
const shell = await read('site/shell.html')
function fill(template, fields) {
  return template.replace(/\{\{([a-z]+)}}/g, (_, key) => {
    if (!Object.hasOwn(fields, key)) throw new Error(`Unknown template field ${key}`)
    return fields[key]
  })
}
const outputs = new Set()
await mkdir(dest, { recursive: true })
async function emit(name, body) {
  outputs.add(name)
  await writeFile(join(dest, name), body)
}
async function page(name, title, description, body) {
  const canonical = `${origin}/${name === 'index' ? '' : name}`
  await emit(
    `${name}.html`,
    fill(shell, { title, description, canonical, origin, github, body, version }),
  )
}
const home = fill(await read('site/home.html'), {
  auto: device('auto'),
  direct: device('direct'),
  fixed: device('fixed'),
  install: store,
  action: 'Add to Chrome',
  screens: screens
    .map(
      ([id, title, description, alt], i) => `
    <input type="radio" name="screen" id="screen-${id}" ${i === 0 ? 'checked' : ''}/>
    <label for="screen-${id}"><strong><small>0${i + 1}</small>${title}</strong><span class="detail">${description}</span></label>
    <figure><a href="/${id}.png" aria-label="Full-size ${title} screenshot"><img src="/${id}.png" alt="${alt}" width="1280" height="800" loading="lazy" /></a></figure>`,
    )
    .join('\n'),
})
await page(
  'index',
  'Ziglane · Proxy Switcher for Chrome',
  'Switch between your own proxies, route sites by rule, and test routing decisions locally in Chrome.',
  home,
)
const migration = 'switchyomega-alternative'
await page(
  migration,
  'SwitchyOmega alternative for Chrome · Migrate to Ziglane',
  'Move from SwitchyOmega or ZeroOmega to Ziglane. Preview a backup, check compatibility and test proxy rules locally before switching.',
  fill(await read('site/migration.html'), {
    github,
    install: store,
    auto: device('auto'),
    direct: device('direct'),
  }),
)
await page(
  'privacy',
  'Privacy policy · Ziglane',
  'How Ziglane handles your profiles, site tools, proxy settings, rule lists and backups.',
  `<article class="article">${documentBody('PRIVACY')}</article>`,
)
await page(
  'support',
  'Support · Ziglane',
  'Set up your first proxy, check a site rule, migrate from ZeroOmega and restore browser defaults.',
  `<article class="article">${documentBody('SUPPORT')}</article>`,
)
await page(
  '404',
  'Page not found · Ziglane',
  'This page could not be found.',
  '<article class="article"><h1>Page not found</h1><p><a href="/">Go to Ziglane</a> or <a href="/support">get help</a>.</p></article>',
)
await emit('site.css', `${await read('src/ui/article.css')}\n${await read('site/site.css')}`)
await emit('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`)
await emit(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', migration, 'support', 'privacy'].map((page) => `<url><loc>${origin}/${page}</loc></url>`).join('\n')}\n</urlset>\n`,
)
const copies = [
  ['public/mark.svg'],
  ['public/Geist-OFL.txt'],
  ['public/IBM-Plex-Mono-OFL.txt'],
  ['site/_headers'],
  ['node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', 'geist.woff2'],
  ['node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2', 'plex.woff2'],
  ['docs/marquee.png', 'share.png'],
  ...screens.map(([id]) => [`docs/${id}.png`]),
]
for (const [file, name = basename(file)] of copies) {
  await copyFile(file, join(dest, name))
  outputs.add(name)
}
// Do not publish stale files that were placed in this folder by another task.
for (const name of await readdir(dest)) {
  if (!outputs.has(name)) throw new Error(`Unexpected site file: ${name}`)
}
console.log(`Built ${outputs.size} public files in ${dest}`)
