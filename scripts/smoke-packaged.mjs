import { _electron as electron } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const data = await mkdtemp(join(tmpdir(), 'liuguang-smoke-'))
const exe = join(root, 'release', 'win-unpacked', '流光浏览器.exe')
const { ELECTRON_RUN_AS_NODE: _runAsNode, ...baseEnv } = process.env
const app = await electron.launch({
  executablePath: exe,
  args: [],
  cwd: root,
  env: { ...baseEnv, LIUGUANG_USER_DATA: data }
})
const page = await app.firstWindow()
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text()) })
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
await page.waitForSelector('.app-shell', { timeout: 30000 })
const info = await page.evaluate(() => window.liuguang.app.info())
console.log('INFO', JSON.stringify(info))
console.log('TITLE', await page.title())
console.log('NEWTAB', await page.locator('.newtab').count(), 'SHELL', await page.locator('.app-shell').count())
console.log('WINDOWS', app.windows().length)
await page.screenshot({ path: join(root, 'artifacts', 'packaged-newtab.png') })
await page.locator('.address-input').fill('example.com')
await page.locator('.address-input').press('Enter')
await page.waitForTimeout(6000)
console.log('TITLE AFTER', await page.title())
console.log('URL VALUE', await page.locator('.address-input').inputValue())
console.log('TABS', await page.locator('.tab').count(), 'WINDOWS', app.windows().length)
await page.screenshot({ path: join(root, 'artifacts', 'packaged-example.png') })
await app.close()
await rm(data, { recursive: true, force: true })
console.log('SMOKE OK')
