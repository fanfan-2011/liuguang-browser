import { _electron as electron } from '@playwright/test'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const root = process.cwd()
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const sample = join(root, 'test-results', 'installed-open.pdf')
await mkdir(join(root, 'test-results'), { recursive: true })
const pdf = await PDFDocument.create()
const font = await pdf.embedFont(StandardFonts.Helvetica)
const page = pdf.addPage([595, 842])
page.drawText('Installed association check', { x: 60, y: 760, size: 24, font, color: rgb(0.2, 0.3, 0.8) })
await writeFile(sample, await pdf.save())

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const userDataOverride = process.env.LIUGUANG_SMOKE_USER_DATA
if (userDataOverride) env.LIUGUANG_USER_DATA = userDataOverride
else delete env.LIUGUANG_USER_DATA
const app = await electron.launch({
  executablePath: 'D:\\浏览器\\install-test\\流光浏览器.exe',
  args: [sample],
  cwd: 'D:\\浏览器\\install-test',
  env
})
try {
  const win = await app.firstWindow()
  await win.waitForSelector('.app-shell', { timeout: 30000 })
  const info = await win.evaluate(() => window.liuguang.app.info())
  await win.waitForSelector('.pdf-shell', { timeout: 30000 })
  await win.waitForSelector('.pdf-page-canvas', { timeout: 30000 })
  await win.waitForFunction(() => {
    const canvas = document.querySelector('.pdf-page-canvas')
    if (!canvas || canvas.width < 10) return false
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245)) return true
    return false
  }, { timeout: 30000 })
  const state = await win.evaluate(() => ({
    input: document.querySelector('.address-input')?.value ?? '',
    activeTab: document.querySelector('.tab.is-active')?.textContent?.trim() ?? '',
    pages: document.querySelectorAll('.pdf-page').length
  }))
  console.log('INFO', JSON.stringify({ version: info.version, portable: info.portable, userData: info.userData }))
  console.log('INSTALLED_PDF', JSON.stringify(state))
  if (info.version !== pkg.version) throw new Error('版本不是 ' + pkg.version)
  if (info.portable) throw new Error('安装版不应为便携模式')
  if (!state.input.includes('installed-open.pdf')) throw new Error('PDF 地址不符：' + state.input)
  if (!state.activeTab.includes('installed-open.pdf')) throw new Error('PDF 标签未激活：' + state.activeTab)
  if (state.pages < 1) throw new Error('PDF 未渲染')
  console.log('安装版 PDF 关联启动冒烟通过')
} finally {
  await app.close().catch(() => undefined)
}
