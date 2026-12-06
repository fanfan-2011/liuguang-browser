import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { CDPSession } from '@playwright/test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const root = resolve(__dirname, '..', '..')
const electronExe = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')

type Point = { x: number; y: number }

function childEnv(dataDir: string): NodeJS.ProcessEnv {
  const copy: NodeJS.ProcessEnv = { ...process.env }
  delete copy.ELECTRON_RUN_AS_NODE
  copy.LIUGUANG_USER_DATA = dataDir
  return copy
}

async function dispatch(cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]): Promise<void> {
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

async function tap(cdp: CDPSession, point: Point): Promise<void> {
  await dispatch(cdp, 'touchStart', [point])
  await dispatch(cdp, 'touchEnd', [])
}

async function drag(cdp: CDPSession, from: Point, to: Point, steps = 8): Promise<void> {
  await dispatch(cdp, 'touchStart', [from])
  for (let step = 1; step <= steps; step += 1) {
    await dispatch(cdp, 'touchMove', [{
      x: from.x + ((to.x - from.x) * step) / steps,
      y: from.y + ((to.y - from.y) * step) / steps
    }])
    await new Promise((resolveWait) => setTimeout(resolveWait, 16))
  }
  await dispatch(cdp, 'touchEnd', [])
}

test.describe.serial('触屏交互', () => {
  let dataDir = ''
  let samplePdf = ''
  let app: ElectronApplication
  let page: Page
  let cdp: CDPSession

  test.beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'liuguang-touch-'))
    await mkdir(join(dataDir, 'downloads'), { recursive: true })
    samplePdf = join(dataDir, 'touch-sample.pdf')
    const sample = await PDFDocument.create()
    const font = await sample.embedFont(StandardFonts.Helvetica)
    const samplePage = sample.addPage([595, 842])
    samplePage.drawText('Liuguang touch PDF', { x: 60, y: 760, size: 24, font })
    samplePage.drawText('Pinch to zoom, drag to pan.', { x: 60, y: 720, size: 14, font })
    await writeFile(samplePdf, await sample.save())

    app = await electron.launch({ executablePath: electronExe, args: ['.'], cwd: root, env: childEnv(dataDir) })
    page = await app.firstWindow()
    await page.waitForSelector('.app-shell', { timeout: 45000 })
    cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
  })

  test.afterAll(async () => {
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  })

  test('首次触摸启用触屏布局并放大命中区', async () => {
    await tap(cdp, { x: 24, y: 220 })
    await expect(page.locator('html')).toHaveClass(/touch-ui/, { timeout: 5000 })
    const button = await page.locator('.toolbar .icon-button').first().boundingBox()
    expect(button?.height ?? 0).toBeGreaterThanOrEqual(38)
    await expect(page.locator('.tab-close').first()).toBeVisible()
  })

  test('PDF 双指缩放与单指平移', async () => {
    await page.locator('.address-input').fill('dsh://internal/pdf?source=' + encodeURIComponent(samplePdf))
    await page.locator('.address-input').press('Enter')
    await expect(page.locator('.pdf-shell')).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.pdf-page')).toHaveCount(1)

    const scroll = page.locator('.pdf-scroll')
    const box = await scroll.boundingBox()
    expect(box).not.toBeNull()
    const cx = box!.x + box!.width / 2
    const cy = box!.y + box!.height / 2
    await dispatch(cdp, 'touchStart', [{ x: cx - 60, y: cy }, { x: cx + 60, y: cy }])
    for (let step = 1; step <= 8; step += 1) {
      const spread = 60 + step * 8
      await dispatch(cdp, 'touchMove', [{ x: cx - spread, y: cy }, { x: cx + spread, y: cy }])
      await new Promise((resolveWait) => setTimeout(resolveWait, 16))
    }
    await dispatch(cdp, 'touchEnd', [])
    await expect(page.locator('.pdf-zoom-label')).not.toHaveText('100%', { timeout: 5000 })
    const zoom = Number((await page.locator('.pdf-zoom-label').textContent())?.replace('%', ''))
    expect(zoom).toBeGreaterThan(150)
    expect(await scroll.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)

    await page.locator('.pdf-text-button', { hasText: '适应宽度' }).click()
    await scroll.evaluate((element) => { element.scrollTop = 0 })
    const box2 = await scroll.boundingBox()
    const start = { x: box2!.x + box2!.width / 2, y: box2!.y + box2!.height / 2 }
    await drag(cdp, start, { x: start.x, y: start.y - 120 }, 10)
    await expect.poll(() => scroll.evaluate((element) => element.scrollTop), { timeout: 5000 }).toBeGreaterThan(40)
  })

  test('标签长按菜单、触摸拖动排序与触摸关闭', async () => {
    await page.locator('.new-tab-button').click()
    await page.locator('.address-input').fill('dsh://internal/settings')
    await page.locator('.address-input').press('Enter')
    const tabs = page.locator('.tab')
    const tabCount = await tabs.count()
    expect(tabCount).toBeGreaterThanOrEqual(2)
    await expect(tabs.last()).toContainText('设置')

    const first = await tabs.first().boundingBox()
    expect(first).not.toBeNull()
    await dispatch(cdp, 'touchStart', [{ x: first!.x + first!.width / 2, y: first!.y + first!.height / 2 }])
    await page.waitForTimeout(650)
    await dispatch(cdp, 'touchEnd', [])
    await expect(page.locator('.context-menu')).toBeVisible()
    await tap(cdp, { x: 10, y: 300 })
    await expect(page.locator('.context-menu')).toHaveCount(0)

    const second = await tabs.last().boundingBox()
    expect(second).not.toBeNull()
    await drag(cdp,
      { x: second!.x + second!.width / 2, y: second!.y + second!.height / 2 },
      { x: first!.x + 20, y: first!.y + first!.height / 2 },
      12
    )
    await expect(tabs.first()).toContainText('设置', { timeout: 5000 })

    await page.waitForTimeout(500)
    const close = await tabs.first().locator('.tab-close').boundingBox()
    expect(close).not.toBeNull()
    await tap(cdp, { x: close!.x + close!.width / 2, y: close!.y + close!.height / 2 })
    await expect(tabs).toHaveCount(tabCount - 1, { timeout: 5000 })
  })
})
