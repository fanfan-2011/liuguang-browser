import { _electron as electron } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const executablePath = join(root, 'release', 'win-unpacked', '流光浏览器.exe')
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-login-shot-'))
const env = { ...process.env, LIUGUANG_USER_DATA: dataDir, LIUGUANG_PORTABLE: '1' }
delete env.ELECTRON_RUN_AS_NODE
let app
let server
try {
  server = createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      ...(pathname === '/set' ? { 'set-cookie': 'session=demo; Path=/; HttpOnly; SameSite=Lax' } : {})
    })
    res.end('<!doctype html><meta charset="utf-8"><title>演示网站</title><h1>登录成功</h1>')
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  const base = 'http://127.0.0.1:' + server.address().port

  app = await electron.launch({ executablePath, args: [], env })
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 60000 })
  await page.locator('.address-input').fill(base + '/set')
  await page.locator('.address-input').press('Enter')
  await page.waitForTimeout(2500)

  await page.locator('.address-input').fill('dsh://internal/settings')
  await page.locator('.address-input').press('Enter')
  const card = page.locator('.section-card').filter({ has: page.locator('#settings-login-records') })
  await card.waitFor({ state: 'visible', timeout: 20000 })
  await card.scrollIntoViewIfNeeded()
  await page.waitForTimeout(800)
  await mkdir(join(root, 'docs', 'screenshots'), { recursive: true })
  await page.screenshot({ path: join(root, 'docs', 'screenshots', 'login-records.png') })
  console.log('screenshot: docs/screenshots/login-records.png')
} finally {
  await app?.close().catch(() => undefined)
  if (server) await new Promise((close) => server.close(() => close()))
  await rm(dataDir, { recursive: true, force: true })
}
