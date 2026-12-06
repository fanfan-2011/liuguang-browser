import { _electron as electron } from '@playwright/test'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

const root = process.cwd()
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-pdf-smoke-'))
const sample = join(dataDir, 'sample.pdf')

const pdf = await PDFDocument.create()
const font = await pdf.embedFont(StandardFonts.Helvetica)
for (let index = 1; index <= 2; index += 1) {
  const page = pdf.addPage([595, 842])
  page.drawText('Liuguang PDF page ' + index, { x: 60, y: 760, size: 24, font, color: rgb(0.2, 0.3, 0.8) })
  page.drawText('This is an English sentence for translation and search checks.', { x: 60, y: 720, size: 14, font })
}
await pdf.save().then((bytes) => import('node:fs/promises').then((fs) => fs.writeFile(sample, bytes)))

const app = await electron.launch({
  executablePath: join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
  args: ['.'],
  cwd: root,
  env: { ...process.env, LIUGUANG_USER_DATA: dataDir, ELECTRON_RUN_AS_NODE: undefined }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()) })
await page.waitForSelector('.app-shell', { timeout: 45000 })

const url = 'dsh://internal/pdf?source=' + encodeURIComponent(sample)
await page.locator('.address-input').fill(url)
await page.locator('.address-input').press('Enter')
await page.waitForSelector('.pdf-shell', { timeout: 30000 })
await page.waitForSelector('.pdf-page-canvas', { timeout: 30000 })
await page.waitForFunction(() => {
  const canvas = document.querySelector('.pdf-page-canvas')
  if (!canvas || canvas.width < 10) return false
  const ctx = canvas.getContext('2d')
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245)) return true
  return false
}, { timeout: 30000 })
const info = await page.evaluate(() => ({
  pages: document.querySelectorAll('.pdf-page').length,
  toolbar: Boolean(document.querySelector('.pdf-toolbar')),
  title: document.querySelector('.pdf-address')?.textContent ?? ''
}))
console.log('PDF_VIEW', JSON.stringify(info))

// 画一笔并保存回原文件
const canvas = page.locator('.pdf-anno-canvas').first()
const box = await canvas.boundingBox()
if (!box) throw new Error('缺少批注画布')
await page.locator('.pdf-tool-button[title="绘制"]').click()
await page.locator('.pdf-tool-button[title="绘制"]').click()
await page.mouse.move(box.x + 40, box.y + 80)
await page.mouse.down()
await page.mouse.move(box.x + 200, box.y + 160, { steps: 12 })
await page.mouse.up()
await page.waitForTimeout(500)
const ink = await page.evaluate(() => {
  const canvas = document.querySelector('.pdf-anno-canvas')
  const ctx = canvas.getContext('2d')
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  let count = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count += 1
  return { count, width: canvas.width, height: canvas.height, dirty: document.querySelector('.pdf-dirty')?.textContent ?? '' }
})
console.log('PDF_INK', JSON.stringify(ink))
await page.screenshot({ path: 'test-results/pdf-smoke.png' })

// 文字批注与缩放/旋转
await page.locator('.pdf-tool-button[title="添加文字"]').click()
await page.mouse.click(box.x + 80, box.y + 300)
await page.locator('.pdf-text-input').fill('Liuguang 文字批注')
await page.locator('.pdf-text-input').press('Enter')
await page.waitForTimeout(300)
console.log('PDF_TEXT', JSON.stringify({ notes: await page.locator('.pdf-text-note').allTextContents() }))
const zoomBefore = await page.locator('.pdf-page').first().evaluate((element) => element.getBoundingClientRect().width)
await page.locator('.pdf-icon-button[title="放大"]').click()
await page.locator('.pdf-icon-button[title="放大"]').click()
const zoomAfter = await page.locator('.pdf-page').first().evaluate((element) => element.getBoundingClientRect().width)
await page.locator('.pdf-text-button', { hasText: '适应宽度' }).click()
await page.locator('.pdf-icon-button[title="顺时针旋转"]').click()
const rotated = await page.locator('.pdf-page').first().evaluate((element) => element.getBoundingClientRect().width)
console.log('PDF_VIEW_ACTIONS', JSON.stringify({ zoomBefore, zoomAfter, rotated }))
const before = (await stat(sample)).size
await page.locator('.pdf-icon-button[title="保存"]').click()
await page.waitForTimeout(2500)
const after = (await stat(sample)).size
const toast = await page.locator('.toast').allTextContents()
console.log('PDF_SAVE', JSON.stringify({ before, after, toast }))

// 搜索和文档属性
await page.locator('.pdf-icon-button[title="搜索内容"]').click()
await page.locator('.pdf-search-popover input').fill('English')
await page.locator('.pdf-search-popover input').press('Enter')
await page.waitForTimeout(1000)
console.log('PDF_SEARCH', await page.locator('.pdf-search-popover').innerText())
await page.locator('.pdf-search-popover .icon-button').click()
await page.locator('.pdf-icon-button[title="设置"]').click()
await page.locator('.pdf-menu-item', { hasText: '查看文档属性' }).click()
await page.waitForTimeout(500)
console.log('PDF_PROPS', (await page.locator('.pdf-props').innerText()).replace(/\n/g, ' | '))

console.log('PDF_ERRORS', JSON.stringify(errors.slice(0, 20)))
await app.close()
await rm(dataDir, { recursive: true, force: true })