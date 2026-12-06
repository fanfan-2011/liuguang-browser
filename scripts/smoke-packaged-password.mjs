// 打包版密码保存/回填冒烟：启动 release/win-unpacked，使用本地登录表单与隔离数据目录。
// 用法：node scripts/smoke-packaged-password.mjs
import { _electron as electron } from 'playwright'
import http from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = "D:\\浏览器"
const exe = join(root, 'release', 'win-unpacked', '流光浏览器.exe')

const server = http.createServer((req, res) => {
  if (req.url.startsWith('/login')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><html><body><form method="get" action="/welcome"><label>账号<input name="username" autocomplete="username"></label><label>密码<input name="password" type="password" autocomplete="current-password"></label><button type="submit">登录</button></form></body></html>')
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end('<!doctype html><html><body><h1>welcome</h1></body></html>')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const loginUrl = 'http://127.0.0.1:' + port + '/login'
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-packaged-pw-'))
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
env.LIUGUANG_USER_DATA = dataDir

let app
try {
  app = await electron.launch({ executablePath: exe, env })
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 60000 })
  const address = page.locator('.address-input')
  await address.click()
  await address.fill(loginUrl)
  await address.press('Enter')
  let guest
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    guest = app.windows().find((w) => w.url().startsWith(loginUrl))
    if (guest) break
    await new Promise((r) => setTimeout(r, 200))
  }
  if (!guest) throw new Error('guest /login window not found')
  await guest.waitForLoadState('domcontentloaded')
  await guest.evaluate(() => {
    const set = (el, value) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    set(document.querySelector('input[name="username"]'), 'packaged-user')
    set(document.querySelector('input[name="password"]'), 'packaged-secret-9')
    document.querySelector('form').requestSubmit()
  })
  await page.waitForSelector('.password-prompt', { timeout: 20000 })
  await page.locator('.password-prompt .primary-button').click()
  await page.waitForSelector('.password-prompt', { state: 'detached', timeout: 10000 })
  const saved = await page.evaluate(() => window.liuguang.passwords.list())
  console.log('saved entries:', JSON.stringify(saved.map((x) => ({ origin: x.origin, username: x.username }))))
  if (saved.length !== 1 || saved[0].username !== 'packaged-user') throw new Error('password was not saved')

  await address.click()
  await address.fill(loginUrl + '?again=1')
  await address.press('Enter')
  let guest2
  const deadline2 = Date.now() + 30000
  while (Date.now() < deadline2) {
    guest2 = app.windows().find((w) => w.url().includes('/login?again=1'))
    if (guest2) break
    await new Promise((r) => setTimeout(r, 200))
  }
  if (!guest2) throw new Error('guest /login?again=1 window not found')
  await guest2.waitForLoadState('domcontentloaded')
  await new Promise((r) => setTimeout(r, 2500))
  const filled = await guest2.evaluate(() => ({
    username: document.querySelector('input[name="username"]').value,
    password: document.querySelector('input[name="password"]').value,
  }))
  console.log('autofill:', JSON.stringify(filled))
  if (filled.username !== 'packaged-user' || filled.password !== 'packaged-secret-9') throw new Error('autofill failed')
  console.log('PACKAGED PASSWORD SMOKE OK')
} finally {
  if (app) await app.close().catch(() => {})
  await new Promise((r) => server.close(r))
  await rm(dataDir, { recursive: true, force: true }).catch(() => {})
}
