import { Resvg } from '@resvg/resvg-js'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const buildDir = path.join(root, 'build')
await mkdir(buildDir, { recursive: true })
const svg = await readFile(path.join(buildDir, 'icon.svg'), 'utf8')

function render(size) {
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: size }, background: 'rgba(0,0,0,0)' })
  return resvg.render().asPng()
}

const sizes = [16, 24, 32, 48, 64, 128, 256, 512]
const images = new Map()
for (const size of sizes) images.set(size, render(size))
await writeFile(path.join(buildDir, 'icon.png'), images.get(512))

// Windows ICO with PNG-compressed entries. Width/height byte 0 means 256.
const icoSizes = [16, 24, 32, 48, 64, 128, 256]
const entries = icoSizes.map((size) => ({ size, data: images.get(size) }))
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(entries.length, 4)
const directory = Buffer.alloc(16 * entries.length)
let offset = 6 + directory.length
entries.forEach((entry, index) => {
  const base = index * 16
  directory.writeUInt8(entry.size >= 256 ? 0 : entry.size, base + 0)
  directory.writeUInt8(entry.size >= 256 ? 0 : entry.size, base + 1)
  directory.writeUInt8(0, base + 2)
  directory.writeUInt8(0, base + 3)
  directory.writeUInt16LE(1, base + 4)
  directory.writeUInt16LE(32, base + 6)
  directory.writeUInt32LE(entry.data.length, base + 8)
  directory.writeUInt32LE(offset, base + 12)
  offset += entry.data.length
})
const ico = Buffer.concat([header, directory, ...entries.map((entry) => entry.data)])
await writeFile(path.join(buildDir, 'icon.ico'), ico)
console.log('icon.png 512x512,', 'icon.ico entries:', icoSizes.join(','), 'bytes:', ico.length)
