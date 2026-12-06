import { _electron as electron } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const root = process.cwd()
const temp = await mkdtemp(join(tmpdir(), 'liuguang-pdfurl-'))
const pdf = await PDFDocument.create()
const page = pdf.addPage([595, 842])
const font = await pdf.embedFont(StandardFonts.Helvetica)
page.drawText('PDF URL route', { x: 60, y: 760, size: 24, font })
const bytes = Buffer.from(await pdf.save())
const server = createServer((req, res) => {
  if (req.url?.startsWith('/attachment')) {
    res.writeHead(200, {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="attachment-check.pdf"',
      'content-length': bytes.length
    })
    res.end(bytes)
    return
  }
  if (req.url?.startsWith('/doc.pdf')) {
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': bytes.length })
    res.end(bytes)
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end('<!doctype html><html><body><a id="pdf-link" href="/doc.pdf">pdf</a><a id="attachment-link" href="/attachment">attachment</a></body></html>')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const base = 'http://127.0.0.1:' + port
const childEnv = { ...process.env, LIUGUANG_USER_DATA: temp }
delete childEnv.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: join(root, 'node_modules/electron/dist/electron.exe'), args: ['.'], cwd: root, env: childEnv })
const ui = await app.firstWindow()
const errors = []
ui.on('console', (message) => console.log('UI_CONSOLE', message.type(), message.text()))
ui.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
ui.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()) })
await ui.waitForSelector('.app-shell', { timeout: 45000 })

// 地址栏直接打开 PDF URL
await ui.locator('.address-input').fill(base + '/doc.pdf')
await ui.locator('.address-input').press('Enter')
await ui.waitForSelector('.pdf-shell .pdf-page-canvas', { timeout: 30000 })
console.log('ADDRESS_PDF', JSON.stringify({
  address: await ui.locator('.address-input').inputValue(),
  tab: await ui.locator('.tab.is-active').innerText().catch(() => ''),
  pages: await ui.locator('.pdf-page').count()
}))

// 再打开普通页面并点击链接，验证用户点击路径
await ui.locator('.address-input').fill(base + '/')
await ui.locator('.address-input').press('Enter')
await ui.waitForTimeout(800)
const guest = app.windows().find((candidate) => candidate.url().startsWith(base) && !candidate.url().endsWith('.pdf'))
if (!guest) throw new Error('没有网页视图')
console.log('GUESTS', JSON.stringify(app.windows().map((candidate) => candidate.url())))
await guest.waitForSelector('#pdf-link')
await guest.click('#pdf-link')
try {
  await ui.waitForSelector('.pdf-shell .pdf-page-canvas', { timeout: 15000 })
} catch (error) {
  console.log('LINK_FAIL_STATE', JSON.stringify({
    address: await ui.locator('.address-input').inputValue(),
    tabs: await ui.locator('.tab').allTextContents(),
    pdfShells: await ui.locator('.pdf-shell').count(),
    urls: app.windows().map((candidate) => candidate.url())
  }))
  await ui.screenshot({ path: 'test-results/pdf-link-fail.png' })
  await guest.screenshot({ path: 'test-results/pdf-link-guest.png' })
  throw error
}
console.log('LINK_PDF', JSON.stringify({ pages: await ui.locator('.pdf-page').count() }))
// Content-Disposition 附件形式的 PDF 也应进入内部阅读器
await ui.locator('.address-input').fill(base + '/')
await ui.locator('.address-input').press('Enter')
await ui.waitForTimeout(800)
const guest2 = app.windows().find((candidate) => candidate.url().startsWith(base + '/') && !candidate.url().includes('doc.pdf') && !candidate.url().includes('attachment'))
if (!guest2) throw new Error('没有网页视图（附件）')
await guest2.click('#attachment-link')
await ui.waitForSelector('.pdf-shell .pdf-page-canvas', { timeout: 30000 })
console.log('ATTACHMENT_PDF', JSON.stringify({
  address: await ui.locator('.address-input').inputValue(),
  tab: await ui.locator('.tab.is-active').innerText().catch(() => ''),
  pages: await ui.locator('.pdf-page').count()
}))
console.log('ERRORS', JSON.stringify(errors))
await app.close()
await new Promise((resolve) => server.close(resolve))
await rm(temp, { recursive: true, force: true })