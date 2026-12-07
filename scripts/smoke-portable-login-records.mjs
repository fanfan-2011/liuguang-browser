import { _electron as electron } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const executablePath = join(root, 'release', 'win-unpacked', '流光浏览器.exe')

function envFor(dataDir) {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  env.LIUGUANG_USER_DATA = dataDir
  env.LIUGUANG_PORTABLE = '1'
  return env
}

async function launch(dataDir) {
  const app = await electron.launch({ executablePath, args: [], env: envFor(dataDir) })
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 60000 })
  return { app, page }
}

async function openGuest(app, page, url) {
  await page.locator('.address-input').fill(url)
  await page.locator('.address-input').press('Enter')
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    const guest = app.windows().find((candidate) => candidate.url().startsWith(url))
    if (guest) return guest
    await new Promise((resolveWait) => setTimeout(resolveWait, 250))
  }
  throw new Error('页面未打开：' + url)
}

const dirA = await mkdtemp(join(tmpdir(), 'liuguang-packaged-login-a-'))
const dirB = await mkdtemp(join(tmpdir(), 'liuguang-packaged-login-b-'))
let appA
let appB
let server

try {
  server = createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    if (pathname === '/set') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'set-cookie': 'packaged=yes; Path=/; HttpOnly; SameSite=Lax'
      })
      res.end('<!doctype html><meta charset="utf-8"><h1 id="set">ok</h1>')
      return
    }
    if (pathname === '/whoami') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><meta charset="utf-8"><pre id="cookie">' + (req.headers.cookie ?? '') + '</pre>')
      return
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    res.end('<!doctype html><meta charset="utf-8"><h1>test</h1>')
  })
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('测试服务器启动失败')
  const base = 'http://127.0.0.1:' + address.port

  const startedA = await launch(dirA)
  appA = startedA.app
  const guestA = await openGuest(appA, startedA.page, base + '/set')
  await guestA.waitForSelector('#set', { timeout: 30000 })

  const deadline = Date.now() + 15000
  let count = 0
  while (Date.now() < deadline) {
    count = await startedA.page.evaluate(async () => (await window.liuguang.loginRecords.status()).cookieCount)
    if (count > 0) break
    await new Promise((resolveWait) => setTimeout(resolveWait, 300))
  }
  if (count < 1) throw new Error('打包版没有记录 Cookie')
  console.log('打包版已记录 Cookie：' + count)

  const vaultPath = join(dirA, 'login-records.json')
  const keyPath = join(dirA, 'login-records.key')
  const vaultDeadline = Date.now() + 10000
  while (Date.now() < vaultDeadline) {
    try {
      await stat(vaultPath)
      await stat(keyPath)
      break
    } catch {
      await new Promise((resolveWait) => setTimeout(resolveWait, 200))
    }
  }
  const vault = JSON.parse(await readFile(vaultPath, 'utf8'))
  if (!vault.payload?.data) throw new Error('登录记录密文不存在')
  if (vault.payload.data.includes('packaged=yes')) throw new Error('登录记录中出现了 Cookie 明文')
  console.log('登录记录已加密落盘：' + vaultPath)

  await appA.close()
  appA = undefined

  for (const name of ['login-records.json', 'login-records.key']) {
    await writeFile(join(dirB, name), await readFile(join(dirA, name)))
  }

  const startedB = await launch(dirB)
  appB = startedB.app
  const guestB = await openGuest(appB, startedB.page, base + '/whoami')
  const cookie = await guestB.locator('#cookie').textContent()
  if (!cookie?.includes('packaged=yes')) throw new Error('新数据目录没有恢复登录 Cookie：' + cookie)
  console.log('新数据目录已恢复登录 Cookie：' + cookie.trim())

  await startedB.page.locator('.address-input').fill('dsh://internal/settings')
  await startedB.page.locator('.address-input').press('Enter')
  const loginCard = startedB.page.locator('.section-card').filter({ has: startedB.page.locator('#settings-login-records') })
  await loginCard.waitFor({ state: 'visible', timeout: 20000 })
  if ((await loginCard.locator('h2').textContent()) !== '登录记录') throw new Error('设置页登录记录区域标题不正确')
  console.log('设置页登录记录区域已渲染')
} finally {
  await appA?.close().catch(() => undefined)
  await appB?.close().catch(() => undefined)
  if (server) await new Promise((resolveClose) => server.close(() => resolveClose()))
  await rm(dirA, { recursive: true, force: true })
  await rm(dirB, { recursive: true, force: true })
}
