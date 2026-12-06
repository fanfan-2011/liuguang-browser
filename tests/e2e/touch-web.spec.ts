import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import type { CDPSession } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(__dirname, '..', '..')
const electronExe = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')

type Point = { x: number; y: number }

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

test.describe('网页触屏缩放', () => {
  let app: ElectronApplication
  let server: Server
  let base = ''
  let dataDir = ''

  test.beforeAll(async () => {
    server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>缩放测试</title><style>body{font-family:system-ui;padding:40px} .wide{width:1600px;height:1200px;background:linear-gradient(135deg,#eef2ff,#fce7f3)}</style></head><body><h1>双指缩放测试</h1><p>Pinch to zoom this page.</p><div class="wide"></div></body></html>')
    })
    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()))
    const address = server.address()
    base = typeof address === 'object' && address ? 'http://127.0.0.1:' + address.port : ''
    dataDir = await mkdtemp(join(tmpdir(), 'liuguang-touch-web-'))
    await mkdir(join(dataDir, 'downloads'), { recursive: true })
    const childEnv: NodeJS.ProcessEnv = { ...process.env }
    delete childEnv.ELECTRON_RUN_AS_NODE
    childEnv.LIUGUANG_USER_DATA = dataDir
    app = await electron.launch({ executablePath: electronExe, args: ['.'], cwd: root, env: childEnv })
    const page = await app.firstWindow()
    await page.waitForSelector('.app-shell', { timeout: 45000 })
  })

  test.afterAll(async () => {
    await app.close()
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
    await rm(dataDir, { recursive: true, force: true })
  })

  test('网页支持双指缩放', async () => {
    const page = await app.firstWindow()
    await page.locator('.address-input').fill(base)
    await page.locator('.address-input').press('Enter')
    await expect
      .poll(() => app.windows().filter((candidate) => candidate.url().startsWith(base)).length, { timeout: 20000 })
      .toBeGreaterThan(0)
    const guest = app.windows().find((candidate) => candidate.url().startsWith(base))!
    await guest.waitForLoadState('domcontentloaded')
    await expect.poll(() => guest.evaluate(() => document.readyState), { timeout: 8000 }).toBe('complete')
    await page.waitForTimeout(200)
    const guestCdp = await page.context().newCDPSession(guest)
    await guestCdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
    const cx = 420
    const cy = 320
    await dispatch(guestCdp, 'touchStart', [{ x: cx - 50, y: cy }, { x: cx + 50, y: cy }])
    for (let step = 1; step <= 10; step += 1) {
      const spread = 50 + step * 10
      await dispatch(guestCdp, 'touchMove', [{ x: cx - spread, y: cy }, { x: cx + spread, y: cy }])
      await new Promise((resolveWait) => setTimeout(resolveWait, 16))
    }
    await dispatch(guestCdp, 'touchEnd', [])
    await expect
      .poll(
        () =>
          app.evaluate(
            ({ webContents }, prefix) =>
              webContents
                .getAllWebContents()
                .filter((contents) => contents.getType() === 'webview' && contents.getURL().startsWith(prefix))
                .map((contents) => contents.getZoomFactor())[0] ?? 0,
            base
          ),
        { timeout: 8000 }
      )
      .toBeGreaterThan(1.15)
  })
})
