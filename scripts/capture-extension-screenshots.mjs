import { _electron as electron } from 'playwright'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const fixture = join(root, 'tests', 'fixtures', 'sample-extension')
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-ext-shot-'))
const childEnv = { ...process.env, LIUGUANG_USER_DATA: dataDir }
delete childEnv.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: join(root, 'node_modules', 'electron', 'dist', 'electron.exe'), args: ['.'], cwd: root, env: childEnv })
try {
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 45000 })
  await app.evaluate(({ dialog }, folder) => {
    const target = dialog
    target.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    target.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
  }, fixture)
  const openExtensions = async () => {
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.focus()
      win.webContents.focus()
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'E', modifiers: ['control', 'shift'] })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'E', modifiers: ['control', 'shift'] })
    })
    await page.waitForSelector('.extensions-page')
  }
  await openExtensions()
  await page.getByRole('switch', { name: '开发者模式' }).click()
  await page.getByRole('button', { name: '加载已解压' }).click()
  await page.locator('.extension-card').filter({ hasText: '流光测试扩展' }).waitFor({ timeout: 20000 })
  await page.locator('.toast').first().waitFor({ state: 'detached', timeout: 10000 })
  await page.screenshot({ path: 'docs/screenshots/extensions.png' })
  await page.evaluate(() => window.liuguang.settings.update({ theme: 'dark' }))
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'docs/screenshots/extensions-dark.png' })
  await page.evaluate(() => window.liuguang.settings.update({ theme: 'light' }))
  await page.waitForTimeout(300)

  const list = await page.evaluate(() => window.liuguang.extensions.list())
  const key = list[0]?.key
  if (!key) throw new Error('extension missing')
  await page.evaluate((k) => window.liuguang.extensions.setPinned(k, true), key)
  await page.locator('.address-input').fill('dsh://internal/newtab')
  await page.locator('.address-input').press('Enter')
  await page.waitForTimeout(600)
  await page.locator('[data-extensions-trigger]').click()
  await page.locator('.extensions-popover').waitFor()
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'docs/screenshots/extensions-popover.png' })
  await page.keyboard.press('Escape')

  await openExtensions()
  await page.getByRole('button', { name: '键盘快捷方式' }).click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'docs/screenshots/extensions-shortcuts.png' })
  console.log('captured')
} finally {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
}
