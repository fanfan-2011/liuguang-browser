import { _electron as electron } from 'playwright'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const root = resolve(import.meta.dirname, '..')
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-touch-shot-'))
const childEnv = { ...process.env, LIUGUANG_USER_DATA: dataDir }
delete childEnv.ELECTRON_RUN_AS_NODE

const samplePdf = join(dataDir, 'touch-screenshot.pdf')
const pdf = await PDFDocument.create()
const font = await pdf.embedFont(StandardFonts.Helvetica)
const pdfPage = pdf.addPage([595, 842])
pdfPage.drawText('Liuguang touch PDF', { x: 60, y: 760, size: 24, font })
pdfPage.drawText('Pinch with two fingers to zoom.', { x: 60, y: 720, size: 14, font })
pdfPage.drawText('Drag with one finger to move the page.', { x: 60, y: 695, size: 14, font })
await writeFile(samplePdf, await pdf.save())

const app = await electron.launch({
  executablePath: join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
  args: ['.'],
  cwd: root,
  env: childEnv
})

async function dispatch(cdp, type, points) {
  await cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((point, index) => ({
      x: Math.round(point.x),
      y: Math.round(point.y),
      id: index,
      radiusX: 4,
      radiusY: 4,
      force: 1
    })),
    modifiers: 0
  })
}

try {
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 45000 })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
  await dispatch(cdp, 'touchStart', [{ x: 24, y: 220 }])
  await dispatch(cdp, 'touchEnd', [])
  await page.waitForSelector('html.touch-ui', { timeout: 5000 })
  await page.waitForTimeout(700)
  await page.screenshot({ path: 'docs/screenshots/touch-shell.png' })

  await page.locator('.address-input').fill('dsh://internal/pdf?source=' + encodeURIComponent(samplePdf))
  await page.locator('.address-input').press('Enter')
  await page.waitForSelector('.pdf-page', { timeout: 30000 })
  await page.waitForTimeout(900)

  const scroll = page.locator('.pdf-scroll')
  const box = await scroll.boundingBox()
  if (!box) throw new Error('PDF scroll area missing')
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await dispatch(cdp, 'touchStart', [{ x: cx - 60, y: cy }, { x: cx + 60, y: cy }])
  for (let step = 1; step <= 8; step += 1) {
    const spread = 60 + step * 8
    await dispatch(cdp, 'touchMove', [{ x: cx - spread, y: cy }, { x: cx + spread, y: cy }])
    await page.waitForTimeout(16)
  }
  await dispatch(cdp, 'touchEnd', [])
  await page.waitForTimeout(500)
  await scroll.evaluate((element) => { element.scrollLeft = 0; element.scrollTop = 0 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'docs/screenshots/pdf-touch.png' })
  console.log('captured')
} finally {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
}
