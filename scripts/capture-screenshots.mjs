import { _electron as electron } from 'playwright'
import { createServer } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const root = resolve(import.meta.dirname, '..')
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-shot-'))
const server = createServer((req, res) => {
  const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  if (pathname === '/english') {
    res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>English page</title><style>body{font-family:system-ui,sans-serif;max-width:680px;margin:60px auto;padding:0 24px;line-height:1.8;color:#20242b}h1{font-size:30px;margin-bottom:8px}p{color:#4b5563}</style></head><body><h1>A quiet morning in the city</h1><p>The streets are still cool, and the first light touches the windows above the shops.</p><p>People walk slowly, holding warm coffee, while bicycles pass without a sound.</p><p>Somewhere a bakery opens its door, and the smell of bread drifts into the square.</p></body></html>')
    return
  }
  if (pathname === '/login') {
    res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>登录</title><style>body{font-family:system-ui,sans-serif;max-width:420px;margin:70px auto;padding:0 24px;line-height:1.8}h1{font-size:28px}label{display:block;margin:12px 0}input{width:100%;box-sizing:border-box;padding:10px;font:inherit;margin-top:6px}button{padding:10px 18px;font:inherit;margin-top:8px}</style></head><body><h1>登录</h1><form id="login-form"><label>用户名<input id="username" name="username"></label><label>密码<input id="password" name="password" type="password"></label><button id="login-submit" type="submit">登录</button></form></body></html>')
    return
  }
  res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>示例</title></head><body><h1>示例</h1></body></html>')
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const port = server.address().port
const base = 'http://127.0.0.1:' + port
const childEnv = { ...process.env, LIUGUANG_USER_DATA: dataDir }
delete childEnv.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: join(root, 'node_modules', 'electron', 'dist', 'electron.exe'), args: ['.'], cwd: root, env: childEnv })
const page = await app.firstWindow()
await page.waitForSelector('.app-shell', { timeout: 45000 })
await page.waitForTimeout(1200)
await page.screenshot({ path: 'docs/screenshots/newtab.png' })

await page.locator('.toolbar-download-wrap button').click()
await page.waitForTimeout(350)
await page.screenshot({ path: 'docs/screenshots/downloads-popover.png' })
await page.keyboard.press('Escape')

await page.locator('.toolbar-menu-wrap button').click()
await page.getByRole('button', { name: '设置', exact: true }).click()
await page.waitForSelector('.settings-page')
await page.waitForTimeout(500)
await page.screenshot({ path: 'docs/screenshots/settings-light.png' })
await page.evaluate(() => window.liuguang.settings.update({ theme: 'dark' }))
await page.waitForTimeout(500)
await page.screenshot({ path: 'docs/screenshots/settings-dark.png' })
await page.evaluate(() => window.liuguang.settings.update({ theme: 'light' }))

await page.locator('.address-input').fill(base + '/english')
await page.locator('.address-input').press('Enter')
await page.waitForTimeout(1800)
await page.locator('.address-translate').click()
await page.waitForTimeout(4500)
await page.screenshot({ path: 'docs/screenshots/translate.png' })

await page.locator('.toolbar-menu-wrap button').click()
await page.getByRole('button', { name: '为此页面创建 QR 代码' }).click()
await page.waitForSelector('.qr-dialog canvas')
await page.waitForTimeout(400)
await page.screenshot({ path: 'docs/screenshots/qr-code.png' })
await page.mouse.click(10, 400)
await page.waitForTimeout(300)

const samplePdf = join(dataDir, 'sample.pdf')
const pdf = await PDFDocument.create()
const font = await pdf.embedFont(StandardFonts.Helvetica)
const pdfPage = pdf.addPage([595, 842])
pdfPage.drawText('Liuguang PDF reader', { x: 60, y: 760, size: 24, font })
pdfPage.drawText('This page is rendered by the built-in PDF.js viewer.', { x: 60, y: 720, size: 14, font })
pdfPage.drawText('Highlight, draw, add text, search, translate and print.', { x: 60, y: 690, size: 14, font })
await writeFile(samplePdf, await pdf.save())
await page.locator('.address-input').fill('dsh://internal/pdf?source=' + encodeURIComponent(samplePdf))
await page.locator('.address-input').press('Enter')
await page.waitForSelector('.pdf-page-canvas', { timeout: 30000 })
await page.waitForTimeout(1200)
await page.screenshot({ path: 'docs/screenshots/pdf-viewer.png' })

await page.evaluate(async (origin) => {
  await window.liuguang.passwords.save({ origin, username: 'fanhaoran01', password: 'example-pass-1', url: origin + '/login' })
  await window.liuguang.passwords.save({ origin, username: 'admin', password: 'example-pass-2', url: origin + '/login' })
}, base)
await page.locator('.address-input').fill(base + '/login')
await page.locator('.address-input').press('Enter')
await page.waitForTimeout(1800)
const guest = app.windows().find((candidate) => candidate.url().startsWith(base + '/login'))
if (guest) {
  await guest.locator('#lg-password-choices').waitFor({ state: 'visible', timeout: 15000 })
  await page.screenshot({ path: 'docs/screenshots/password-chooser.png' })
}
await app.close()
server.close()
await rm(dataDir, { recursive: true, force: true })
console.log('captured')
