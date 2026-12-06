import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const root = resolve(__dirname, '..', '..')
const electronExe = join(root, 'node_modules', 'electron', 'dist', 'electron.exe')

let server: Server
let base = ''
let dataDir = ''
let downloadDir = ''
let samplePdf = ''
let app: ElectronApplication
let page: Page

function childEnv(): NodeJS.ProcessEnv {
  const copy: NodeJS.ProcessEnv = { ...process.env }
  delete copy.ELECTRON_RUN_AS_NODE
  copy.LIUGUANG_USER_DATA = dataDir
  return copy
}

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const instance = await electron.launch({
    executablePath: electronExe,
    args: ['.'],
    cwd: root,
    env: childEnv()
  })
  const first = await instance.firstWindow()
  await first.waitForSelector('.app-shell', { timeout: 45000 })
  return { app: instance, page: first }
}

async function guestPage(url: string = base): Promise<Page> {
  await expect
    .poll(() => app.windows().filter((candidate) => candidate.url().startsWith(url)).length, { timeout: 20000 })
    .toBeGreaterThan(0)
  return app.windows().find((candidate) => candidate.url().startsWith(url))!
}

async function shortcut(keyCode: string, modifiers: string[] = ['control'], target: 'guest' | 'host' = 'host'): Promise<void> {
  await app.evaluate(({ BrowserWindow, webContents }, args) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.focus()
    const guest = webContents.getAllWebContents().find((item) => item.getType() === 'webview')
    const contents = args.target === 'guest' && guest ? guest : win.webContents
    contents.focus()
    contents.sendInputEvent({ type: 'keyDown', keyCode: args.keyCode, modifiers: args.modifiers as Array<'control' | 'shift' | 'alt' | 'meta'> })
    contents.sendInputEvent({ type: 'keyUp', keyCode: args.keyCode, modifiers: args.modifiers as Array<'control' | 'shift' | 'alt' | 'meta'> })
  }, { keyCode, modifiers, target })
}

async function navigate(url: string): Promise<Page> {
  await page.locator('.address-input').fill(url)
  await page.locator('.address-input').press('Enter')
  return guestPage(url)
}

function htmlPage(title: string, body: string, lang = 'zh-CN'): string {
  return '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><title>' + title +
    '</title><style>body{font-family:system-ui,sans-serif;padding:40px;line-height:1.7}' +
    'button,input{font:inherit;padding:6px 10px;margin:4px 0}</style></head><body>' + body + '</body></html>'
}

test.describe.serial('流光浏览器端到端', () => {
  test.beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'liuguang-e2e-'))
    downloadDir = join(dataDir, 'downloads')
    await mkdir(downloadDir, { recursive: true })
    samplePdf = join(dataDir, 'e2e-sample.pdf')
    const sample = await PDFDocument.create()
    const sampleFont = await sample.embedFont(StandardFonts.Helvetica)
    for (let index = 1; index <= 2; index += 1) {
      const samplePage = sample.addPage([595, 842])
      samplePage.drawText('Liuguang PDF page ' + index, { x: 60, y: 760, size: 24, font: sampleFont })
      samplePage.drawText('This is an English sentence for search checks.', { x: 60, y: 720, size: 14, font: sampleFont })
    }
    await writeFile(samplePdf, await sample.save())

    server = createServer(async (req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
      if (pathname === '/hello') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('流光测试页', '<h1>流光测试页</h1><p id="find-target">这里是 流光 测试内容，包含 流光 关键词。</p><a id="download-link" href="/download">下载测试文件</a>'))
        return
      }
      if (pathname === '/english') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('English page', '<h1>English page</h1><p>This page is written in English for translation checks.</p>', 'en'))
        return
      }
      if (pathname === '/second') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('第二个页面', '<h1>第二个页面</h1><p>用于标签页与历史测试。</p>'))
        return
      }
      if (pathname === '/login') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('登录页', '<h1>登录</h1><form id="login-form" method="post" action="/welcome"><label>用户名 <input id="username" name="username" autocomplete="username"></label><br><label>密码 <input id="password" name="password" type="password"></label><br><button id="login-submit" type="submit">登录</button></form>'))
        return
      }
      if (pathname === '/login-late') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('延迟登录页', `<h1>登录</h1><div id="mount"></div><script>setTimeout(() => { document.getElementById('mount').innerHTML = '<form id="late-form" method="post" action="/welcome"><label>用户名 <input id="username" name="username" autocomplete="username"></label><br><label>密码 <input id="password" name="password" type="password"></label><br><button id="login-submit" type="submit">登录</button></form>' }, 2500)</script>`))
        return
      }
      if (pathname === '/welcome') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('登录成功', '<h1>登录成功</h1>'))
        return
      }
      if (pathname === '/perm') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('权限测试', '<h1>权限测试</h1><button id="ask-notification">请求通知权限</button><p id="perm-result">未请求</p><script>document.getElementById("ask-notification").onclick=async()=>{const r=await Notification.requestPermission();document.getElementById("perm-result").textContent=r}</script>'))
        return
      }
      if (pathname === '/doc.pdf' || pathname === '/attachment.pdf') {
        const bytes = await readFile(samplePdf)
        res.writeHead(200, {
          'content-type': 'application/pdf',
          'content-length': String(bytes.length),
          ...(pathname === '/attachment.pdf' ? { 'content-disposition': 'attachment; filename="attachment-check.pdf"' } : {})
        })
        res.end(bytes)
        return
      }
      if (pathname === '/pdf-link') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(htmlPage('PDF 链接页', '<h1>PDF 链接页</h1><a id="open-pdf" href="/doc.pdf">打开 PDF</a>'))
        return
      }
      if (pathname === '/download') {
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-disposition': 'attachment; filename="liuguang-test.txt"',
          'content-length': '25'
        })
        res.end('hello from liuguang test\n')
        return
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(htmlPage('首页', '<h1>首页</h1>'))
    })
    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('测试服务器启动失败')
    base = 'http://127.0.0.1:' + address.port

    const started = await launch()
    app = started.app
    page = started.page
    page.on('pageerror', (error) => console.error('页面错误:', error.message))
  })

  test.afterAll(async () => {
    await app?.close()
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
    await rm(dataDir, { recursive: true, force: true })
  })

  test('启动并展示新标签页，地址栏可以打开网页', async () => {
    expect(await page.title()).toContain('流光浏览器')
    await expect(page.locator('.newtab')).toBeVisible()
    await expect(page.locator('.address-input')).toHaveValue('')

    const guest = await navigate(base + '/hello')
    await expect(page.locator('.tab.is-active .tab-title')).toHaveText('流光测试页')
    await expect(page.locator('.address-input')).toHaveValue(base + '/hello')
    await expect(guest.locator('h1')).toHaveText('流光测试页')
    expect(app.windows().length).toBe(2)
  })

  test('查找、新建标签、历史与关闭恢复', async () => {
    const guest = await guestPage()
    await guest.locator('#find-target').click()
    await shortcut('F', ['control'], 'guest')
    await expect(page.locator('.find-bar')).toBeVisible()
    await page.locator('.find-bar input').fill('流光')
    await expect(page.locator('.find-count')).toHaveText(/1\/[1-9]/)
    await page.locator('.find-bar input').press('Escape')
    await expect(page.locator('.find-bar')).toHaveCount(0)

    await page.locator('.new-tab-button').click()
    await expect(page.locator('.tab')).toHaveCount(2)
    await expect(page.locator('.address-input')).toHaveValue('')
    await page.locator('.address-input').fill(base + '/second')
    await page.locator('.address-input').press('Enter')
    await expect(page.locator('.tab.is-active .tab-title')).toHaveText('第二个页面')

    const history = await page.evaluate(() => window.liuguang.history.query({ q: '测试页' }))
    expect(history.items.length).toBeGreaterThan(0)
    const allHistory = await page.evaluate(() => window.liuguang.history.query({ limit: 200 }))
    expect(allHistory.items.some((item) => item.url === base + '/hello')).toBe(true)

    await page.locator('.tab.is-active .tab-close').click()
    await expect(page.locator('.tab')).toHaveCount(1)
    await shortcut('T', ['control', 'shift'], 'guest')
    await expect(page.locator('.tab')).toHaveCount(2)
  })

  test('收藏、设置页、主题与强调色', async () => {
    await page.locator('.address-input').fill(base + '/hello?bookmark=1')
    await page.locator('.address-input').press('Enter')
    await guestPage(base + '/hello?bookmark=1')
    await page.getByRole('button', { name: '添加到收藏夹' }).click()
    await expect
      .poll(async () => (await page.evaluate(() => window.liuguang.bookmarks.list())).length)
      .toBeGreaterThan(0)

    await shortcut(',', ['control'], 'host')
    await expect(page.locator('.settings-page')).toBeVisible()
    await page.getByRole('button', { name: '深色', exact: true }).click()
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
    await page.getByRole('button', { name: '浅色', exact: true }).click()
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light')
    await page.getByRole('button', { name: '海洋', exact: true }).click()
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()))
      .toBe('#0891b2')

    const settings = await page.evaluate(() => window.liuguang.settings.get())
    expect(settings.theme).toBe('light')
    expect(settings.accent).toBe('ocean')
  })

  test('网页始终显示翻译按钮，外语页面可以翻译', async () => {
    await page.evaluate(() => window.liuguang.settings.update({ translateTarget: 'zh-Hans', translateEnabled: true }))
    await navigate(base + '/english')
    const translateButton = page.locator('.address-translate')
    await expect(translateButton).toBeVisible({ timeout: 20000 })

    await navigate(base + '/hello?lang=zh')
    await expect(translateButton).toBeVisible({ timeout: 20000 })
    await expect(translateButton).toHaveAttribute('title', /中文（简体）|显示原文/)

    await translateButton.click()
    await expect
      .poll(() => translateButton.getAttribute('class'), { timeout: 30000 })
      .toContain('is-active')
  })

  test('PDF 阅读器支持预览、文字批注、搜索与保存', async () => {
    const before = (await stat(samplePdf)).size
    await page.locator('.address-input').fill('dsh://internal/pdf?source=' + encodeURIComponent(samplePdf))
    await page.locator('.address-input').press('Enter')
    await expect(page.locator('.pdf-shell')).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.pdf-page')).toHaveCount(2)

    const canvas = page.locator('.pdf-anno-canvas').first()
    const box = await canvas.boundingBox()
    expect(box).not.toBeNull()
    await page.locator('.pdf-tool-button[title="添加文字"]').click()
    await page.mouse.click(box!.x + 80, box!.y + 300)
    await page.locator('.pdf-text-input').fill('流光 PDF 批注')
    await page.locator('.pdf-text-input').press('Enter')
    await expect(page.locator('.pdf-text-note')).toContainText('流光 PDF 批注')

    await page.locator('.pdf-icon-button[title="保存"]').click()
    await expect(page.locator('.toast').filter({ hasText: '已保存批注' })).toBeVisible({ timeout: 30000 })
    expect((await stat(samplePdf)).size).toBeGreaterThan(before)

    await page.locator('.pdf-icon-button[title="搜索内容"]').click()
    await page.locator('.pdf-search-popover input').fill('English')
    await page.locator('.pdf-search-popover input').press('Enter')
    await expect(page.locator('.pdf-search-popover')).toContainText('找到 2 处结果', { timeout: 20000 })
    await page.locator('.pdf-search-popover .icon-button').click()

    await page.locator('.pdf-text-button', { hasText: '适应宽度' }).click()
    await page.locator('.pdf-icon-button[title="顺时针旋转"]').click()
    await expect(page.locator('.pdf-page').first()).toBeVisible()

    // Regression: a PDF opened by clicking a link must keep its source after the
    // webview unmounts and emits its final navigation/stop events.
    const linkPage = await navigate(base + '/pdf-link')
    await linkPage.locator('#open-pdf').click()
    await expect(page.locator('.pdf-shell .pdf-page-canvas').first()).toBeVisible({ timeout: 20000 })
    await expect(page.locator('.address-input')).toHaveValue('doc.pdf')

    await page.locator('.address-input').fill(base + '/attachment.pdf')
    await page.locator('.address-input').press('Enter')
    await expect(page.locator('.pdf-shell .pdf-page-canvas').first()).toBeVisible({ timeout: 20000 })
    await expect(page.locator('.address-input')).toHaveValue('attachment.pdf')
  })

  test('PDF 打印配置页支持预览、页码范围与更多设置', async () => {
    await page.locator('.address-input').fill('dsh://internal/pdf?source=' + encodeURIComponent(samplePdf))
    await page.locator('.address-input').press('Enter')
    await expect(page.locator('.pdf-shell')).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.pdf-page')).toHaveCount(2)

    await page.locator('.pdf-icon-button[title="打印"]').click()
    await expect(page.locator('.pdf-print-overlay')).toBeVisible()
    await expect(page.locator('.pdf-print-header')).toContainText('打印')
    await expect(page.locator('.pdf-print-header p')).toContainText('总数: 2 张纸', { timeout: 30000 })
    await expect(page.locator('.pdf-print-sheet')).toHaveCount(2)
    await expect(page.locator('.pdf-print-preview-head')).toContainText('2 页')

    await page.getByRole('radio', { name: '仅奇数页' }).check()
    await expect(page.locator('.pdf-print-header p')).toContainText('总数: 1 张纸')
    await expect(page.locator('.pdf-print-sheet')).toHaveCount(1)

    await page.getByRole('button', { name: '显示更多设置' }).click()
    await expect(page.locator('.pdf-print-more-body')).toContainText('纸张大小')
    await expect(page.locator('.pdf-print-more-body')).toContainText('每张纸打印的页数')

    await page.getByRole('button', { name: '取消', exact: true }).click()
    await expect(page.locator('.pdf-print-overlay')).toHaveCount(0)
  })

  test('工具栏菜单生成二维码、复制链接并下载图片', async () => {
    await page.evaluate((dir) => window.liuguang.settings.update({ downloadDir: dir, askDownloadPath: false }), downloadDir)
    const guest = await navigate(base + '/hello?qr=1')
    await page.locator('.toolbar-menu-wrap button').click()
    await page.getByRole('button', { name: '为此页面创建 QR 代码' }).click()
    await expect(page.locator('.qr-dialog')).toBeVisible()
    await expect(page.locator('.qr-dialog canvas')).toBeVisible()
    await expect(page.locator('.qr-sub')).toContainText('/hello?qr=1')

    await page.getByRole('button', { name: '复制链接' }).click()
    await expect(page.locator('.toast').last()).toContainText('链接已复制')

    await page.getByRole('button', { name: '下载图片' }).click()
    await expect.poll(async () => (await readdir(downloadDir)).includes('流光二维码.png'), { timeout: 20000 }).toBe(true)

    await page.mouse.click(10, 10)
    await expect(page.locator('.qr-dialog')).toHaveCount(0)
  })

  test('下载按钮打开独立下载弹窗并可以隐藏', async () => {
    await page.evaluate(() => window.liuguang.settings.update({ downloadsButtonVisible: true }))
    await page.locator('.toolbar-download-wrap button').click()
    await expect(page.locator('.downloads-popover')).toBeVisible()
    await expect(page.locator('.downloads-popover')).toContainText('查看全部下载')

    await page.locator('.downloads-popover-actions button[aria-label="更多"]').click()
    await expect(page.locator('.download-more-menu')).toBeVisible()
    await page.locator('.downloads-popover-title').click()
    await expect(page.locator('.download-more-menu')).toHaveCount(0)
    await expect(page.locator('.downloads-popover')).toBeVisible()

    await page.locator('.tab-strip').click({ position: { x: 6, y: 6 } })
    await expect(page.locator('.downloads-popover')).toHaveCount(0)

    await page.locator('.toolbar-download-wrap button').click()
    const guest = await guestPage()
    await guest.mouse.click(40, 220)
    await expect(page.locator('.downloads-popover')).toHaveCount(0)

    await page.locator('.toolbar-download-wrap button').click()
    await page.locator('.downloads-popover-actions button[aria-label="更多"]').click()
    await page.getByRole('button', { name: '在工具栏上隐藏下载按钮' }).click()
    await expect(page.locator('.toolbar-download-wrap')).toHaveCount(0)
    await expect(page.locator('.toolbar-menu-wrap')).toBeVisible()
    await page.evaluate(() => window.liuguang.settings.update({ downloadsButtonVisible: true }))
  })

  test('下载文件写入设置的下载目录', async () => {
    await page.evaluate((dir) => window.liuguang.settings.update({ downloadDir: dir }), downloadDir)
    const guest = await navigate(base + '/hello?download=1')
    await guest.locator('#download-link').click()
    await expect
      .poll(async () => {
        const items = await page.evaluate(() => window.liuguang.downloads.list())
        return items.find((item) => item.filename.includes('liuguang-test'))?.state
      }, { timeout: 30000 })
      .toBe('completed')

    const names = await readdir(downloadDir)
    expect(names).toContain('liuguang-test.txt')
    const content = await readFile(join(downloadDir, 'liuguang-test.txt'), 'utf8')
    expect(content).toContain('hello from liuguang')
  })

  test('登录表单抓取密码、加密保存并自动回填', async () => {
    const guest = await navigate(base + '/login')
    await guest.evaluate(() => {
      const username = document.querySelector('#username') as HTMLInputElement
      const password = document.querySelector('#password') as HTMLInputElement
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(username, 'alice')
      setter.call(password, 'Secr3t!pass')
      username.dispatchEvent(new Event('input', { bubbles: true }))
      password.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await guest.locator('#login-submit').click()

    await expect(page.locator('.password-prompt')).toBeVisible({ timeout: 20000 })
    await page.locator('.password-prompt').getByRole('button', { name: '保存', exact: true }).click()
    await expect
      .poll(async () => (await page.evaluate(() => window.liuguang.passwords.list())).length)
      .toBe(1)
    const saved = await page.evaluate(() => window.liuguang.passwords.list())
    expect(saved[0].username).toBe('alice')
    const revealed = await page.evaluate((id) => window.liuguang.passwords.reveal(id), saved[0].id)
    expect(revealed.password).toBe('Secr3t!pass')

    const again = await navigate(base + '/login?autofill=1')
    await expect(again.locator('#username')).toHaveValue('alice', { timeout: 20000 })
    await expect(again.locator('#password')).toHaveValue('Secr3t!pass')

    await page.locator('button[aria-label^="刷新"]').click()
    await expect(again.locator('#username')).toHaveValue('alice', { timeout: 20000 })
    await expect(again.locator('#password')).toHaveValue('Secr3t!pass')

    const update = await navigate(base + '/login?outside=1')
    await update.evaluate(() => {
      const username = document.querySelector('#username') as HTMLInputElement
      const password = document.querySelector('#password') as HTMLInputElement
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(username, 'alice')
      setter.call(password, 'Wrong!pass')
      username.dispatchEvent(new Event('input', { bubbles: true }))
      password.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await update.locator('#login-submit').click()
    await expect(page.locator('.password-prompt')).toBeVisible({ timeout: 20000 })
    await page.locator('.tab-strip').click({ position: { x: 6, y: 6 } })
    await expect(page.locator('.password-prompt')).toHaveCount(0)
    const unchanged = await page.evaluate((id) => window.liuguang.passwords.reveal(id), saved[0].id)
    expect(unchanged.password).toBe('Secr3t!pass')
  })

  test('登录表单延迟渲染时仍会自动回填，且不重复提示保存', async () => {
    const guest = await navigate(base + '/login-late')
    await expect(guest.locator('#username')).toHaveValue('alice', { timeout: 20000 })
    await expect(guest.locator('#password')).toHaveValue('Secr3t!pass')

    await guest.locator('#login-submit').click()
    await page.waitForTimeout(1500)
    await expect(page.locator('.password-prompt')).toHaveCount(0)
  })

  test('同一网站多个账号时弹出账号选择并填充', async () => {
    await page.evaluate(
      (origin) =>
        window.liuguang.passwords.save({
          origin,
          username: 'bob',
          password: 'Bob!pass',
          url: origin + '/login'
        }),
      base
    )

    const guest = await navigate(base + '/login?multi=1')
    await expect(guest.locator('#lg-password-choices .row')).toHaveCount(2, { timeout: 20000 })
    await expect(guest.locator('#lg-password-choices')).toContainText('alice')
    await expect(guest.locator('#lg-password-choices')).toContainText('bob')

    await guest.mouse.click(5, 5)
    await expect(guest.locator('#lg-password-choices')).toHaveCount(0)

    const again = await navigate(base + '/login?multi=2')
    await expect(again.locator('#lg-password-choices .row')).toHaveCount(2, { timeout: 20000 })
    await again.locator('#lg-password-choices .row', { hasText: 'bob' }).click()
    await expect(guest.locator('#username')).toHaveValue('bob')
    await expect(guest.locator('#password')).toHaveValue('Bob!pass')
    await guest.locator('#login-submit').click()
    await expect(page.locator('.password-prompt')).toHaveCount(0)
  })

  test('站点权限请求会先询问用户', async () => {
    const guest = await navigate(base + '/perm')
    await guest.locator('#ask-notification').click()
    await expect(page.locator('.permission-prompt')).toBeVisible({ timeout: 20000 })
    await expect(page.locator('.permission-prompt')).toContainText('通知')
    await page.locator('.tab-strip').click({ position: { x: 6, y: 6 } })
    await expect(page.locator('.permission-prompt')).toHaveCount(0)

    await guest.locator('#ask-notification').click()
    await expect(page.locator('.permission-prompt')).toBeVisible({ timeout: 20000 })
    await page.locator('.permission-prompt').getByRole('button', { name: '允许', exact: true }).click()
    await expect(guest.locator('#perm-result')).toHaveText('granted')
  })

  test('重启后恢复标签页', async () => {
    const tabCount = await page.locator('.tab').count()
    const title = await page.locator('.tab.is-active .tab-title').textContent()
    await page.waitForTimeout(1200)
    await app.close()

    const started = await launch()
    app = started.app
    page = started.page
    await expect(page.locator('.tab')).toHaveCount(tabCount)
    if (title) await expect(page.locator('.tab.is-active .tab-title')).toHaveText(title)
  })
})
