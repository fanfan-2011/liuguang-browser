import { _electron as electron } from '@playwright/test'
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dir = await mkdtemp(join(tmpdir(), 'liuguang-portable-'))
const { ELECTRON_RUN_AS_NODE: _runAsNode, ...baseEnv } = process.env
console.log('复制便携版到', dir)
await cp(join(root, 'release', 'win-unpacked'), dir, { recursive: true })
await writeFile(join(dir, '.portable'), '')

const exe = join(dir, '流光浏览器.exe')
const app = await electron.launch({
  executablePath: exe,
  args: [],
  cwd: dir,
  env: baseEnv
})
const page = await app.firstWindow()
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
await page.waitForSelector('.app-shell', { timeout: 30000 })
const info = await page.evaluate(() => window.liuguang.app.info())
console.log('INFO', JSON.stringify(info))
console.log('PORTABLE', info.portable, 'DATA_IN_DIR', info.userData.startsWith(join(dir, 'Data')))
await page.screenshot({ path: join(root, 'artifacts', 'portable-newtab.png') })
await app.close()
await rm(dir, { recursive: true, force: true })
if (!info.portable) {
  console.error('便携模式未生效')
  process.exit(1)
}
console.log('PORTABLE OK')
