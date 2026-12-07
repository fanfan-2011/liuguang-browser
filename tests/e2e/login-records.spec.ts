import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(__dirname, '..', '..')
const electronExe = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')

let server: Server
let base = ''
let dataDirA = ''
let dataDirB = ''
let appA: ElectronApplication | undefined
let pageA: Page | undefined
let appB: ElectronApplication | undefined
let pageB: Page | undefined

function childEnv(dataDir: string): NodeJS.ProcessEnv {
  const copy: NodeJS.ProcessEnv = { ...process.env }
  delete copy.ELECTRON_RUN_AS_NODE
  copy.LIUGUANG_USER_DATA = dataDir
  copy.LIUGUANG_PORTABLE = '1'
  return copy
}

async function launch(dataDir: string): Promise<{ app: ElectronApplication; page: Page }> {
  const instance = await electron.launch({
    executablePath: electronExe,
    args: ['.'],
    cwd: root,
    env: childEnv(dataDir)
  })
  const first = await instance.firstWindow()
  await first.waitForSelector('.app-shell', { timeout: 45000 })
  return { app: instance, page: first }
}

async function guestPage(instance: ElectronApplication, prefix: string): Promise<Page> {
  await expect
    .poll(() => instance.windows().filter((candidate) => candidate.url().startsWith(prefix)).length, { timeout: 20000 })
    .toBeGreaterThan(0)
  return instance.windows().find((candidate) => candidate.url().startsWith(prefix))!
}

function htmlPage(title: string, body: string): string {
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + title +
    '</title><style>body{font-family:system-ui,sans-serif;padding:40px;line-height:1.7}</style></head><body>' + body + '</body></html>'
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

test.describe.serial('便携版登录记录', () => {
  test.beforeAll(async () => {
    dataDirA = await mkdtemp(join(tmpdir(), 'liuguang-login-a-'))
    dataDirB = await mkdtemp(join(tmpdir(), 'liuguang-login-b-'))
    server = createServer((req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
      if (pathname === '/set') {
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'set-cookie': 'auth=hello; Path=/; HttpOnly; SameSite=Lax'
        })
        res.end(htmlPage('登录设置页', '<h1 id="set-page">已设置登录 Cookie</h1>'))
        return
      }
      if (pathname === '/whoami') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('Cookie 检查', '<pre id="cookie">' + escapeHtml(req.headers.cookie ?? '') + '</pre>'))
        return
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(htmlPage('测试页', '<h1>测试页</h1>'))
    })
    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('测试服务器启动失败')
    base = 'http://127.0.0.1:' + address.port
  })

  test.afterAll(async () => {
    await appA?.close().catch(() => undefined)
    await appB?.close().catch(() => undefined)
    if (server) await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
    await rm(dataDirA, { recursive: true, force: true })
    await rm(dataDirB, { recursive: true, force: true })
  })

  test('便携版加密记录 Cookie，复制记录到新数据目录后恢复登录，并可按站点删除', async () => {
    const startedA = await launch(dataDirA)
    appA = startedA.app
    pageA = startedA.page

    await pageA.locator('.address-input').fill(base + '/set')
    await pageA.locator('.address-input').press('Enter')
    const guestA = await guestPage(appA, base + '/set')
    await expect(guestA.locator('#set-page')).toBeVisible()

    await expect
      .poll(() => pageA!.evaluate(async () => (await window.liuguang.loginRecords.status()).cookieCount), { timeout: 15000 })
      .toBeGreaterThan(0)

    const vaultPath = join(dataDirA, 'login-records.json')
    await expect.poll(async () => {
      try {
        const raw = await readFile(vaultPath, 'utf8')
        return JSON.parse(raw).payload?.data ? 1 : 0
      } catch {
        return 0
      }
    }, { timeout: 10000 }).toBe(1)

    const vault = JSON.parse(await readFile(vaultPath, 'utf8')) as { payload?: { data?: string } }
    expect(vault.payload?.data).toBeTruthy()
    expect(vault.payload?.data).not.toContain('auth=hello')

    await expect.poll(async () => {
      try {
        await stat(join(dataDirA, 'login-records.key'))
        return 1
      } catch {
        return 0
      }
    }, { timeout: 10000 }).toBe(1)

    await appA.close()
    appA = undefined

    for (const name of ['login-records.json', 'login-records.key']) {
      await writeFile(join(dataDirB, name), await readFile(join(dataDirA, name)))
    }

    const startedB = await launch(dataDirB)
    appB = startedB.app
    pageB = startedB.page

    await pageB.locator('.address-input').fill(base + '/whoami')
    await pageB.locator('.address-input').press('Enter')
    const guestB = await guestPage(appB, base + '/whoami')
    await expect(guestB.locator('#cookie')).toContainText('auth=hello')
    await expect
      .poll(() => pageB!.evaluate(async () => (await window.liuguang.loginRecords.status()).cookieCount), { timeout: 15000 })
      .toBeGreaterThan(0)

    await pageB.locator('.address-input').fill('dsh://internal/settings')
    await pageB.locator('.address-input').press('Enter')
    const loginCard = pageB.locator('.section-card').filter({ has: pageB.locator('#settings-login-records') })
    await expect(loginCard).toBeVisible()
    await expect(loginCard.locator('h2')).toHaveText('登录记录')
    const row = pageB.locator('.login-record-row').filter({ has: pageB.locator('.login-record-site', { hasText: '127.0.0.1' }) })
    await expect(row).toBeVisible()
    await expect(row.locator('.login-record-meta')).toContainText('Cookie')

    await row.locator('.text-button').click()
    await expect(pageB.locator('.modal-card')).toBeVisible()
    await expect(pageB.locator('.modal-card')).toContainText('当前浏览器里已登录的网站不会被退出')
    await pageB.locator('.modal-card .danger-button').click()
    await expect(pageB.locator('.login-record-row')).toHaveCount(0)
    expect(await pageB.evaluate(async () => await window.liuguang.loginRecords.list())).toEqual([])

    await pageB.locator('.address-input').fill(base + '/whoami')
    await pageB.locator('.address-input').press('Enter')
    const guestB2 = await guestPage(appB, base + '/whoami')
    await expect(guestB2.locator('#cookie')).toContainText('auth=hello')
  })
})
