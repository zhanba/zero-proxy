import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import sharp from 'sharp'

const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const name = `${pkg.name}-${pkg.version}.zip`
const bytes = await readFile(`artifacts/${name}`)
const archive = unzipSync(bytes)
const text = (path) => {
  assert.ok(archive[path]?.length, `Missing ${path}`)
  return new TextDecoder().decode(archive[path])
}
const manifest = JSON.parse(text('manifest.json'))
assert.equal(manifest.name, 'Ziglane Proxy Switcher')
assert.equal(manifest.version, pkg.version)
assert.equal(manifest.manifest_version, 3)
assert.ok(manifest.description.length <= 132)
assert.deepEqual(manifest.permissions, ['proxy', 'storage', 'activeTab'])
assert.deepEqual(manifest.optional_host_permissions, ['https://*/*'])
assert.equal(manifest.host_permissions, undefined)
assert.equal(manifest.content_scripts, undefined)
assert.equal(manifest.background.type, 'module')
assert.ok(text(manifest.background.service_worker))
assert.match(text('privacy.html'), /<h1>Ziglane privacy policy<\/h1>/)
assert.match(text('privacy.html'), /Limited Use/)
for (const [key, data] of Object.entries(archive)) {
  assert.match(
    key,
    /^(?:[a-zA-Z0-9_-]+\.(?:html|js|json|svg|txt|md)|assets\/[\w-]+\.(?:js|css|woff2)|icons\/\d+\.png)$/,
  )
  assert.ok((await readFile(`dist/${key}`)).equals(data), `${key} differs from the built file`)
  if (key.endsWith('.html')) {
    for (const [, asset] of text(key).matchAll(/<(?:script|link|img)\b[^>]*?(?:src|href)="([^"]+)"/gi)) {
      assert.ok(archive[asset.replace(/^\.\//, '')]?.length, `Missing or external resource ${asset}`)
    }
  }
  if (key.endsWith('.js')) assert.doesNotMatch(text(key), /\beval\s*\(|\bnew Function\s*\(/)
}
for (const [size, icon] of Object.entries(manifest.icons)) {
  const { width, height, hasAlpha, format } = await sharp(archive[icon]).metadata()
  assert.deepEqual([width, height, hasAlpha, format], [+size, +size, true, 'png'])
}
const icon = await sharp(archive[manifest.icons[128]])
  .ensureAlpha()
  .extractChannel('alpha')
  .raw()
  .toBuffer()
assert.ok(icon.some((alpha) => alpha > 0))
assert.ok(
  icon.every((alpha, i) => !alpha || (i % 128 >= 16 && i % 128 < 112 && i >= 16 * 128 && i < 112 * 128)),
)
if (process.argv.includes('--store')) {
  const hashes = new Set()
  for (const [file, width, height] of [
    ['overview', 1280, 800],
    ['rules', 1280, 800],
    ['route-tester', 1280, 800],
    ['backups', 1280, 800],
    ['dark', 1280, 800],
    ['promo', 440, 280],
    ['marquee', 1400, 560],
  ]) {
    const png = await readFile(`docs/${file}.png`)
    const metadata = await sharp(png).metadata()
    assert.deepEqual(
      [metadata.format, metadata.width, metadata.height, metadata.channels],
      ['png', width, height, 3],
      file,
    )
    hashes.add(createHash('sha256').update(png).digest('hex'))
  }
  assert.equal(hashes.size, 7)
  console.log('Verified five screenshots and both promotional images.')
}
const hash = createHash('sha256').update(bytes).digest('hex')
await writeFile(`artifacts/${name}.sha256`, `${hash}  ${name}\n`)
console.log(
  `${name} · ${Object.keys(archive).length} files · ${bytes.byteLength} bytes · SHA-256 ${hash}`,
)
