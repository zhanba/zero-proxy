import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { zipSync } from 'fflate'

const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'))
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
if (manifest.version !== pkg.version) throw new Error('Manifest and package versions differ')
const files = {}
for (const path of await readdir('dist', { recursive: true, withFileTypes: true })) {
  if (!path.isFile() || path.name.startsWith('.')) continue
  const name = join(path.parentPath, path.name)
  files[relative('dist', name).replaceAll('\\', '/')] = await readFile(name)
}
const required = [
  'manifest.json',
  'privacy.html',
  manifest.options_ui.page,
  manifest.action.default_popup,
  manifest.background.service_worker,
  ...Object.values(manifest.icons),
  'Geist-OFL.txt',
  'IBM-Plex-Mono-OFL.txt',
  'THIRD-PARTY.md',
]
for (const name of required) {
  if (!files[name]?.length) throw new Error(`Missing package file ${name}`)
}
const dest = `artifacts/${pkg.name}-${pkg.version}.zip`
await mkdir('artifacts', { recursive: true })
// Recursive directory traversal can return sibling directories in any order.
const ordered = Object.fromEntries(
  Object.keys(files)
    .sort()
    .map((name) => [name, files[name]]),
)
await writeFile(dest, zipSync(ordered, { level: 9, mtime: new Date(1980, 0, 1) }))
console.log(dest)
