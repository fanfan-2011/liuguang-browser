import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { zipSync } from 'fflate'

const root = resolve(__dirname, '..', '..')
const electronExe = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')
const fixture = join(root, 'tests', 'fixtures', 'sample-extension')

let app: ElectronApplication
let page: Page
let dataDir: string
let server: Server
let base = ''
let zipFile = ''

async function launch() {
  const instance = await electron.launch({
    executablePath: electronExe,
    args: ['.'],
    cwd: root,
    env: { ...process.env, LIUGUANG_USER_DATA: dataDir, ELECTRON_RUN_AS_NODE: undefined } as NodeJS.ProcessEnv
  })
  const first = await instance.firstWindow()
  await first.waitForSelector('.app-shell', { timeout: 45000 })
  return { instance, first }
}

async function openExtensions() {
  await app.evaluate(({ BrowserWindow, webContents }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.focus()
    win.webContents.focus()
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'E', modifiers: ['control', 'shift'] })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'E', modifiers: ['control', 'shift'] })
  })
  await expect(page.locator('.extensions-page')).toBeVisible()
}

test.describe.serial('扩展功能', () => {
  test.beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'liuguang-ext-e2e-'))
    const entries: Record<string, Uint8Array> = {}
    for (const name of await readdir(fixture)) {
      entries['wrapped/' + name] = new Uint8Array(await readFile(join(fixture, name)))
    }
    zipFile = join(dataDir, 'sample-extension.zip')
    await writeFile(zipFile, Buffer.from(zipSync(entries)))
    server = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>扩展测试页</title></head><body><h1>扩展测试页</h1></body></html>')
    })
    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('server address unavailable')
    base = 'http://127.0.0.1:' + address.port + '/'
    const launched = await launch()
    app = launched.instance
    page = launched.first
    await app.evaluate(({ dialog }, folder) => {
      const target = dialog as unknown as Record<string, unknown>
      target.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      target.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
    }, fixture)
  })

  test.afterAll(async () => {
    await app?.close()
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
    await rm(dataDir, { recursive: true, force: true })
  })

  test('扩展管理页、导入、内容脚本与弹出页', async () => {
    await openExtensions()
    await expect(page.locator('.extensions-page')).toContainText('还没有安装扩展')

    await page.getByRole('switch', { name: '开发者模式' }).click()
    await page.getByRole('button', { name: '加载已解压' }).click()

    const card = page.locator('.extension-card').filter({ hasText: '流光测试扩展' })
    await expect(card).toBeVisible({ timeout: 20000 })
    await expect(card).toContainText('v1.0.0')
    await card.getByRole('button', { name: '详细信息' }).click()
    await expect(card).toContainText('此扩展可以读取和更改你访问的所有网站上的数据。')
    await expect(card.getByRole('switch', { name: '流光测试扩展 启用' })).toHaveAttribute('aria-checked', 'true')

    await page.locator('.address-input').fill(base)
    await page.locator('.address-input').press('Enter')
    await expect.poll(() => app.windows().filter((candidate) => candidate.url().startsWith(base)).length, { timeout: 20000 }).toBeGreaterThan(0)
    const guest = app.windows().find((candidate) => candidate.url().startsWith(base))!
    await expect.poll(() => guest.evaluate(() => document.documentElement.getAttribute('data-liuguang-test-ext'))).toBe('on')

    await openExtensions()
    const popupPromise = app.waitForEvent('window')
    await page.locator('.extension-card').filter({ hasText: '流光测试扩展' }).getByRole('button', { name: '打开' }).click()
    const popup = await popupPromise
    await popup.waitForLoadState('domcontentloaded')
    expect(popup.url()).toContain('chrome-extension://')
    expect(popup.url()).toContain('popup.html')
    await expect(popup.locator('body')).toHaveAttribute('data-runtime', 'ok')
    await popup.close()

    await page.getByRole('button', { name: '键盘快捷方式' }).click()
    const shortcutCard = page.locator('.shortcut-card').filter({ hasText: '流光测试扩展' })
    await expect(shortcutCard).toContainText('Ctrl+Shift+Y')
    await expect(shortcutCard).toContainText('内核暂不支持')

    const recorder = shortcutCard.locator('.shortcut-recorder')
    await recorder.click()
    await page.keyboard.press('Control+Alt+Y')
    await expect(recorder).toContainText('Ctrl+Alt+Y')
    const stored = await page.evaluate(() => window.liuguang.extensions.list())
    expect(stored[0]?.shortcut).toBe('Ctrl+Alt+Y')

    const shortcutPopupPromise = app.waitForEvent('window')
    await app.evaluate(({ webContents }, url) => {
      const target = webContents.getAllWebContents().find((item) => item.getURL().startsWith(url))
      if (!target) throw new Error('未找到网页 webContents')
      target.focus()
      target.sendInputEvent({ type: 'keyDown', keyCode: 'Y', modifiers: ['control', 'alt'] })
      target.sendInputEvent({ type: 'keyUp', keyCode: 'Y', modifiers: ['control', 'alt'] })
    }, base)
    const shortcutPopup = await shortcutPopupPromise
    await shortcutPopup.waitForLoadState('domcontentloaded')
    expect(shortcutPopup.url()).toContain('popup.html')
    await shortcutPopup.close()

    await page.bringToFront()
    await page.getByRole('button', { name: '我的扩展' }).click()
    await app.evaluate(({ dialog }, file) => {
      const target = dialog as unknown as Record<string, unknown>
      target.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, zipFile)
    await page.getByRole('button', { name: '导入扩展' }).first().click()
    await expect(page.locator('.toast').filter({ hasText: '扩展已更新' })).toBeVisible({ timeout: 20000 })
    const afterZip = await page.evaluate(() => window.liuguang.extensions.list())
    expect(afterZip[0]?.source).toBe('zip')
    await page.locator('.extension-card').filter({ hasText: '流光测试扩展' }).getByRole('switch', { name: '流光测试扩展 启用' }).click()
    await expect(card.getByRole('switch', { name: '流光测试扩展 启用' })).toHaveAttribute('aria-checked', 'false')
  })
})