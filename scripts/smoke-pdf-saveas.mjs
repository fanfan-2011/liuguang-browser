import { _electron as electron } from '@playwright/test'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const root = process.cwd()
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-saveas-smoke-'))
const sample = join(dataDir, 'sample.pdf')
const target = join(dataDir, 'annotated-copy.pdf')
const pdf = await PDFDocument.create()
const font = await pdf.embedFont(StandardFonts.Helvetica)
const page = pdf.addPage([595, 842])
page.drawText('Save as annotation check', { x: 60, y: 760, size: 24, font })
await writeFile(sample, await pdf.save())

const childEnv = { ...process.env, LIUGUANG_USER_DATA: dataDir }
delete childEnv.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath: join(root, 'node_modules/electron/dist/electron.exe'), args: ['.'], cwd: root, env: childEnv })
const ui = await app.firstWindow()
const errors = []
ui.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
ui.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()) })
await ui.waitForSelector('.app-shell', { timeout: 45000 })

await app.evaluate(({ dialog }, path) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
}, target)

await ui.locator('.address-input').fill('dsh://internal/pdf?source=' + encodeURIComponent(sample))
await ui.locator('.address-input').press('Enter')
await ui.waitForSelector('.pdf-page-canvas', { timeout: 30000 })
await ui.waitForTimeout(800)
const canvas = ui.locator('.pdf-anno-canvas').first()
const box = await canvas.boundingBox()
if (!box) throw new Error('缺少批注画布')
await ui.locator('.pdf-tool-button[title="绘制"]').click()
await ui.locator('.pdf-tool-button[title="绘制"]').click()
await ui.mouse.move(box.x + 60, box.y + 100)
await ui.mouse.down()
await ui.mouse.move(box.x + 240, box.y + 180, { steps: 10 })
await ui.mouse.up()
await ui.locator('.pdf-icon-button[title="另存为"]').click()
await ui.waitForTimeout(1500)
const toast = await ui.locator('.toast').allTextContents()
const before = (await stat(sample)).size
const after = (await stat(target)).size
const header = (await readFile(target)).subarray(0, 5).toString('latin1')
console.log('SAVE_AS', JSON.stringify({ toast, sampleBytes: before, targetBytes: after, header }))
if (!toast.some((text) => text.includes('已另存为'))) throw new Error('未显示另存为成功提示')
if (after <= before || header !== '%PDF-') throw new Error('另存为文件无效')
console.log('ERRORS', JSON.stringify(errors))
await app.close()
await rm(dataDir, { recursive: true, force: true })
