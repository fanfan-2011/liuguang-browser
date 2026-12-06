import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const require = createRequire(import.meta.url)
const { path7za } = require('7zip-bin')
const asar = require('@electron/asar')
const run = promisify(execFile)
const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const version = pkg.version

async function sha256(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function describe(label, file) {
  try {
    const info = await stat(file)
    if (info.size < 1024) throw new Error('文件过小')
    const hash = await sha256(file)
    console.log(label.padEnd(12, ' ') + (info.size / 1024 / 1024).toFixed(1).padStart(8) + ' MB  ' + hash)
    return true
  } catch (error) {
    console.error('缺失: ' + file + ' (' + (error instanceof Error ? error.message : String(error)) + ')')
    return false
  }
}

let ok = true
console.log('流光浏览器 ' + version + ' 交付物校验')
console.log('大小         SHA-256')
ok = (await describe('安装包', join(root, 'release', `流光浏览器-${version}-安装包.exe`))) && ok
ok = (await describe('便携版', join(root, 'release', `流光浏览器-${version}-便携版.zip`))) && ok
ok = (await describe('解包程序', join(root, 'release', 'win-unpacked', '流光浏览器.exe'))) && ok

if (ok) {
  const zip = join(root, 'release', `流光浏览器-${version}-便携版.zip`)
  const { stdout } = await run(path7za, ['l', zip], { maxBuffer: 16 * 1024 * 1024 })
  const listing = stdout.replace(/\\/g, '/')
  if (!listing.includes('.portable')) {
    console.error('便携版 zip 缺少 .portable 标记')
    ok = false
  }
  if (!listing.includes('resources/app.asar')) {
    console.error('便携版 zip 缺少 resources/app.asar')
    ok = false
  }
}

if (ok) {
  const asarPath = join(root, 'release', 'win-unpacked', 'resources', 'app.asar')
  try {
    const entries = asar.listPackage(asarPath).map((entry) => entry.replace(/\\/g, '/'))
    if (!entries.some((entry) => entry.endsWith('/node_modules/fflate/package.json'))) {
      console.error('app.asar 缺少 fflate（扩展导入依赖）')
      ok = false
    }
  } catch (error) {
    console.error('无法读取 app.asar 文件清单: ' + (error instanceof Error ? error.message : String(error)))
    ok = false
  }
}

if (!ok) process.exit(1)
console.log('校验通过。')
