import { _electron as electron } from '@playwright/test'
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const zip = join(root, 'release', `流光浏览器-${pkg.version}-便携版.zip`)
await stat(zip)

const require = createRequire(import.meta.url)
const { path7za } = require('7zip-bin')
const run = promisify(execFile)
const temp = await mkdtemp(join(tmpdir(), 'liuguang-portable-zip-'))
let app
try {
  await run(path7za, ['x', '-y', zip, '-o' + temp], { maxBuffer: 32 * 1024 * 1024 })
  const folders = (await readdir(temp, { withFileTypes: true })).filter((entry) => entry.isDirectory())
  if (folders.length !== 1) throw new Error('便携 zip 顶层目录数量异常：' + folders.length)
  const dir = join(temp, folders[0].name)
  await stat(join(dir, '.portable'))
  await stat(join(dir, '流光浏览器.exe'))

  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ executablePath: join(dir, '流光浏览器.exe'), args: [], cwd: dir, env })
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 30000 })
  const info = await page.evaluate(() => window.liuguang.app.info())
  console.log('INFO', JSON.stringify({ version: info.version, portable: info.portable, userData: info.userData }))
  console.log('PORTABLE', info.portable, 'DATA_IN_DIR', info.userData.startsWith(join(dir, 'Data')))
  await page.screenshot({ path: join(root, 'artifacts', 'portable-zip-newtab.png') })
  if (info.version !== pkg.version) throw new Error('版本不是 ' + pkg.version + '：' + info.version)
  if (!info.portable) throw new Error('便携模式未生效')
  if (!info.userData.startsWith(join(dir, 'Data'))) throw new Error('数据目录不在便携目录：' + info.userData)
  console.log('便携 zip 冒烟通过')
} finally {
  if (app) await app.close().catch(() => undefined)
  await rm(temp, { recursive: true, force: true })
}
