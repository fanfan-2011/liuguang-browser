import { _electron as electron } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = process.cwd()
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-qr-smoke-'))
const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>QR 测试页</title></head><body><h1 id="t">二维码测试</h1><p>右键这个页面。</p></body></html>')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
const base = 'http://127.0.0.1:' + address.port
const childEnv = { ...process.env, LIUGUANG_USER_DATA: dataDir }
delete childEnv.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  executablePath: join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
  args: ['.'], cwd: root, env: childEnv
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
await page.waitForSelector('.app-shell', { timeout: 45000 })
await page.locator('.address-input').fill(base)
await page.locator('.address-input').press('Enter')
await page.waitForTimeout(1800)
const guest = app.windows().find((candidate) => candidate.url().startsWith(base))
if (!guest) throw new Error('没有找到网页视图')

await app.evaluate(({ Menu }) => {
  globalThis.__lgMenus = []
  const original = Menu.prototype.popup
  Menu.prototype.popup = function patched(...args) {
    globalThis.__lgLastMenu = this
    globalThis.__lgMenus.push(this.items.map((item) => item.label))
    return original.apply(this, args)
  }
})
await guest.click('body', { button: 'right' })
await page.waitForTimeout(700)
console.log('MENU', JSON.stringify(await app.evaluate(() => globalThis.__lgMenus)))

const qrClicked = await app.evaluate(() => {
  const menu = globalThis.__lgLastMenu
  if (!menu) return 'no-menu'
  const item = menu.items.find((entry) => entry.label.includes('QR'))
  if (!item) return 'no-item:' + menu.items.map((entry) => entry.label).join(',')
  item.click()
  return 'clicked'
})
console.log('QR_CLICK', qrClicked)
await page.waitForSelector('.qr-dialog', { timeout: 10000 })
const qrInfo = await page.evaluate(() => ({
  title: document.querySelector('.qr-dialog')?.innerText?.slice(0, 120),
  canvas: Boolean(document.querySelector('.qr-dialog canvas')),
  width: document.querySelector('.qr-dialog canvas')?.width ?? 0
}))
console.log('QR_DIALOG', JSON.stringify(qrInfo))
await page.screenshot({ path: 'test-results/qr-smoke.png' })
await page.mouse.click(20, 400)
await page.waitForTimeout(300)
console.log('QR_CLOSED', await page.locator('.qr-dialog').count())
console.log('ERRORS', JSON.stringify(errors))
await app.close()
await new Promise((resolve) => server.close(resolve))
await rm(dataDir, { recursive: true, force: true })
