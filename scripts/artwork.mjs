import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

const icon = await readFile('public/mark.svg')
for (const size of [16, 32, 48, 128]) {
  const drawing = sharp(icon, { density: 384 }).resize(size === 128 ? 96 : size)
  if (size === 128) drawing.extend({ top: 16, bottom: 16, left: 16, right: 16, background: '#00000000' })
  await drawing.png().toFile(`public/icons/${size}.png`)
}
