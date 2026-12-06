import { _electron as electron } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync } from 'fflate'

const exe = 'D:\\浏览器\\install-test\\流光浏览器.exe'
const fixture = 'D:\\浏览器\\tests\\fixtures\\sample-extension'
const work = mkdtempSync(join(tmpdir(), 'liuguang-ext-smoke-'))
const dataDir = join(work, 'data')
const zipPath = join(work, 'sample-extension.zip')
const zipEntries = {}
for (const name of readdirSync(fixture)) {
  zipEntries['wrapped/' + name] = new Uint8Array(readFileSync(join(fixture, name)))
}
writeFileSync(zipPath, Buffer.from(zipSync(zipEntries)))

const server = createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  response.end('<!doctype html><html><head><title>扩展冒烟</title></head><body><h1>extension smoke</h1></body></html>')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const env = { ...process.env, LIUGUANG_USER_DATA: dataDir }
delete env.ELECTRON_RUN_AS_NODE

const app = await electron.launch({ executablePath: exe, args: [], cwd: 'D:\\浏览器\\install-test', env })
try {
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 30000 })
  await app.evaluate(({ dialog }, zip) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [zip] })
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
  }, zipPath)

  const result = await page.evaluate(() => window.liuguang.extensions.importArchive())
  if (result.canceled) throw new Error('扩展导入被取消')
  const key = result.info?.key
  if (!key) throw new Error('扩展 key 缺失')
  const list = await page.evaluate(() => window.liuguang.extensions.list())
  const installed = list.find((item) => item.key === key)
  if (!installed || !installed.enabled || installed.source !== 'zip') {
    throw new Error('扩展记录不符合预期：' + JSON.stringify(installed))
  }
  console.log('扩展导入成功：' + installed.name + ' / ' + installed.version + ' / ' + installed.source)

  await page.locator('.address-input').fill('http://127.0.0.1:' + port + '/')
  await page.locator('.address-input').press('Enter')
  await page.waitForTimeout(1500)
  const marker = await app.evaluate(async ({ webContents }) => {
    const guest = webContents.getAllWebContents().find((contents) => contents.getType() === 'webview')
    if (!guest) return null
    return guest.executeJavaScript('document.documentElement.getAttribute("data-liuguang-test-ext")')
  })
  if (marker !== 'on') throw new Error('内容脚本未注入，标记为：' + String(marker))
  console.log('扩展内容脚本注入通过')

  await page.evaluate((target) => window.liuguang.extensions.setEnabled(target, false), key)
  await page.waitForTimeout(1200)
  await app.evaluate(async ({ webContents }) => {
    const guest = webContents.getAllWebContents().find((contents) => contents.getType() === 'webview')
    if (guest) guest.reload()
  })
  await page.waitForTimeout(1800)
  const afterDisable = await app.evaluate(async ({ webContents }) => {
    const guest = webContents.getAllWebContents().find((contents) => contents.getType() === 'webview')
    if (!guest) return null
    return guest.executeJavaScript('document.documentElement.getAttribute("data-liuguang-test-ext")')
  })
  if (afterDisable === 'on') throw new Error('扩展停用后仍在注入')
  console.log('扩展停用通过')
  console.log('安装版扩展冒烟通过')
} finally {
  await app.close().catch(() => undefined)
  server.close()
  rmSync(work, { recursive: true, force: true })
}
