import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  session,
  shell,
  type ContextMenuParams,
  type MenuItemConstructorOptions,
  type Session,
  type WebContents,
  type WebContentsPrintOptions
} from 'electron'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { accessSync, constants as fsConstants, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { APP_ID, APP_NAME, INTERNAL_TITLES, IPC, type InternalRoute } from '../shared/constants'
import { buildSearchUrl } from '../shared/search'
import { resolveTheme } from '../shared/theme'
import { resolveTranslateTarget } from '../shared/translate'
import type {
  AppInfo,
  BookmarkInput,
  BookmarkPatch,
  BrowserCommand,
  DownloadEvent,
  HistoryQuery,
  HistoryRange,
  PasswordInput,
  PasskeyRequestPayload,
  PdfLoadResult,
  PdfOpenPayload,
  PdfPrinter,
  PdfPrintInput,
  PdfPrintOptions,
  PdfPrintResult,
  PdfSaveInput,
  PdfSaveResult,
  PermissionRequestPayload,
  SessionState,
  Settings,
  SiteInfo,
  TabSnapshot
} from '../shared/types'
import { isInternalUrl } from '../shared/url'
import { buildPdfInternalUrl, isLocalPdfPath, isPdfUrl, parsePdfInternalUrl, pdfFileName } from '../shared/pdf'
import { BookmarksStore } from './stores/bookmarks'
import { DownloadsStore } from './stores/downloads'
import { HistoryStore } from './stores/history'
import { LoginRecordsStore } from './stores/login-records'
import { PasswordsStore } from './stores/passwords'
import { PermissionsStore } from './stores/permissions'
import { SessionStore } from './stores/session'
import { SettingsStore } from './stores/settings'
import { parseBookmarksHtml, bookmarksToHtml } from './services/bookmark-html'
import { DownloadManager } from './services/downloads'
import { PermissionManager } from './services/permissions'
import { TranslateService } from './services/translate'
import { WindowStateKeeper } from './window-state'
import { ExtensionManager } from './extensions/manager'
import { ExtensionStore } from './extensions/store'

interface Stores {
  settings: SettingsStore
  bookmarks: BookmarksStore
  history: HistoryStore
  downloads: DownloadsStore
  passwords: PasswordsStore
  loginRecords: LoginRecordsStore
  permissions: PermissionsStore
  session: SessionStore
  extensions: ExtensionStore
}

const isDev = !app.isPackaged
const chromeVersion = process.versions.chrome
const chromeUserAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`
const contentPreloadPath = join(__dirname, '../preload/content.js')
const contentPreloadUrl = pathToFileURL(contentPreloadPath).href
const translateService = new TranslateService()

let win: BrowserWindow | null = null
let stores: Stores | null = null
let downloadManager: DownloadManager | null = null
let permissionManager: PermissionManager | null = null
let extensionManager: ExtensionManager | null = null
let ses: Session | null = null
let windowState: WindowStateKeeper | null = null
const pendingUrls: string[] = []
let rendererReady = false
let quitPrepared = false
let quitPreparing = false

function prepareDataDirectory(): { portable: boolean; dir: string; error?: string } {
  const override = process.env.LIUGUANG_USER_DATA
  if (override && override.trim()) {
    const dir = resolve(override.trim())
    mkdirSync(dir, { recursive: true })
    app.setPath('userData', dir)
    return { portable: process.env.LIUGUANG_PORTABLE === '1', dir }
  }
  let portable = false
  let portableError = ''
  const exeDir = dirname(app.getPath('exe'))
  const portableCandidate = join(exeDir, 'Data')
  if (app.isPackaged && existsSync(join(exeDir, '.portable'))) {
    try {
      mkdirSync(portableCandidate, { recursive: true })
      const probe = join(portableCandidate, '.write-test')
      writeFileSync(probe, 'ok')
      unlinkSync(probe)
      portable = true
    } catch (error) {
      portableError =
        '便携版数据目录不可写：' +
        portableCandidate +
        '\n请把整个程序文件夹移到有写入权限的位置（例如 D 盘或桌面），或删除 .portable 标记改用安装版。\n' +
        (error instanceof Error ? error.message : String(error))
    }
  }
  const dir = portable ? portableCandidate : join(app.getPath('appData'), isDev ? '流光浏览器 Dev' : '流光浏览器')
  if (!portableError) mkdirSync(dir, { recursive: true })
  app.setPath('userData', dir)
  return { portable, dir, error: portableError || undefined }
}

const dataLocation = prepareDataDirectory()
app.setName(APP_NAME)
app.setAppUserModelId(APP_ID)
app.commandLine.appendSwitch('force-color-profile', 'srgb')

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

function extractUrls(argv: string[]): string[] {
  return argv.filter((arg) => isHttpUrl(arg))
}

function extractLaunchTargets(argv: string[]): string[] {
  const targets: string[] = []
  for (const arg of argv) {
    if (isHttpUrl(arg)) {
      targets.push(arg)
      continue
    }
    if (/^file:\/\//i.test(arg)) {
      try {
        const path = fileURLToPath(arg)
        if (isLocalPdfPath(path)) targets.push(buildPdfInternalUrl(path))
      } catch {
        // ignore malformed file URLs
      }
      continue
    }
    if (isLocalPdfPath(arg)) targets.push(buildPdfInternalUrl(resolve(arg)))
  }
  return targets
}

function sendToChrome(channel: string, ...args: unknown[]): void {
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
  win.webContents.send(channel, ...args)
}

function sendCommand(command: BrowserCommand): void {
  sendToChrome(IPC.command, command)
}

function queueOpenUrl(url: string): void {
  if (!isHttpUrl(url)) return
  if (rendererReady) sendToChrome(IPC.openUrl, url)
  else pendingUrls.push(url)
}

function queueOpenPdf(payload: PdfOpenPayload): void {
  if (!payload.source) return
  if (rendererReady) sendToChrome(IPC.openPdf, payload)
  else pendingUrls.push(buildPdfInternalUrl(payload.source, payload.title))
}

function stateOfWindow(): { maximized: boolean; fullscreen: boolean } {
  return { maximized: Boolean(win?.isMaximized()), fullscreen: Boolean(win?.isFullScreen()) }
}

function applyTheme(): void {
  if (!stores || !win || win.isDestroyed()) return
  const settings = stores.settings.get()
  const systemDark = nativeTheme.shouldUseDarkColors
  const effective = resolveTheme(settings.theme, systemDark)
  try {
    win.setTitleBarOverlay({
      color: '#00000000',
      symbolColor: effective === 'dark' ? '#e8eaed' : '#1f2328',
      height: 40
    })
  } catch {
    // titleBarOverlay may be unavailable; the renderer still themes itself
  }
  win.setBackgroundColor(effective === 'dark' ? '#17181b' : '#f5f6f8')
  sendToChrome(IPC.themeChanged, { effective, systemDark })
}

function broadcastSettings(): void {
  if (!stores) return
  sendToChrome(IPC.settingsChanged, stores.settings.get())
}

function broadcastBookmarks(): void {
  if (!stores) return
  sendToChrome(IPC.bookmarksChanged, stores.bookmarks.list())
}

function broadcastHistory(): void {
  sendToChrome(IPC.historyChanged)
}

function broadcastPasswords(): void {
  sendToChrome(IPC.passwordsChanged)
}

function sendDownloadEvent(event: DownloadEvent): void {
  sendToChrome(IPC.downloadsChanged, event)
}

function assertTrusted(event: Electron.IpcMainInvokeEvent): void {
  if (!win || win.isDestroyed() || event.sender.id !== win.webContents.id) {
    throw new Error('未授权的调用来源')
  }
}

function handleChannel(channel: string, handler: (...args: any[]) => unknown): void {
  ipcMain.handle(channel, (event, ...args: any[]) => {
    assertTrusted(event)
    return handler(...args)
  })
}

function shortcutCommand(input: Electron.Input): BrowserCommand | null {
  if (input.type !== 'keyDown') return null
  const key = input.key
  const lower = key.toLowerCase()
  const mod = input.control || input.meta
  if (input.alt && key === 'ArrowLeft') return 'back'
  if (input.alt && key === 'ArrowRight') return 'forward'
  if (input.alt && key === 'Home') return 'home'
  if (key === 'F5') return 'reload'
  if (key === 'F11') return 'fullscreen'
  if (key === 'F12') return 'devtools'
  if (!mod) return null
  if (lower === 'e' && input.shift) return 'open-extensions'
  if (lower === 't' && input.shift) return 'restore-tab'
  if (lower === 't') return 'new-tab'
  if (lower === 'w') return 'close-tab'
  if (lower === 'l') return 'focus-address'
  if (lower === 'r') return 'reload'
  if (lower === 'f') return 'find'
  if (lower === 'p') return 'print'
  if (lower === 'h') return 'open-history'
  if (lower === 'j') return 'open-downloads'
  if (lower === 'b' && input.shift) return 'toggle-bookmarks-bar'
  if (lower === 'o' && input.shift) return 'open-bookmarks'
  if (lower === ',') return 'open-settings'
  if (key === '0') return 'zoom-reset'
  if (key === '+' || key === '=') return 'zoom-in'
  if (key === '-') return 'zoom-out'
  if (key === 'Tab') return input.shift ? 'prev-tab' : 'next-tab'
  if (/^[1-9]$/.test(key)) return `tab-${key}` as BrowserCommand
  return null
}

async function savePageAs(contents: WebContents): Promise<void> {
  if (!win) return
  const rawTitle = (contents.getTitle() || '网页').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  const title = (rawTitle || '网页').slice(0, 80)
  const result = await dialog.showSaveDialog(win, {
    title: '网页另存为',
    defaultPath: join(app.getPath('downloads'), `${title}.html`),
    filters: [
      { name: '网页，全部', extensions: ['html'] },
      { name: '网页，仅 HTML', extensions: ['htm'] }
    ]
  })
  if (result.canceled || !result.filePath) return
  try {
    await contents.savePage(result.filePath, 'HTMLComplete')
  } catch (error) {
    dialog.showErrorBox('保存网页失败', String(error))
  }
}

function showGuestContextMenu(contents: WebContents, params: ContextMenuParams): void {
  const template: MenuItemConstructorOptions[] = []
  const settings = stores?.settings.get()
  if (params.linkURL && isHttpUrl(params.linkURL)) {
    template.push(
      {
        label: '在新标签页中打开链接',
        click: () => sendToChrome(IPC.openUrl, params.linkURL)
      },
      {
        label: '复制链接地址',
        click: () => clipboard.writeText(params.linkURL)
      },
      {
        label: '为此链接创建 QR 代码',
        click: () => sendToChrome(IPC.showQr, { url: params.linkURL, title: params.linkText || undefined })
      },
      { type: 'separator' }
    )
  }
  if (params.mediaType === 'image' && params.srcURL) {
    template.push(
      {
        label: '在新标签页中打开图片',
        click: () => sendToChrome(IPC.openUrl, params.srcURL)
      },
      {
        label: '图片另存为…',
        click: () => contents.downloadURL(params.srcURL)
      },
      {
        label: '复制图片',
        click: () => contents.copyImageAt(params.x, params.y)
      },
      { type: 'separator' }
    )
  }
  const translateTarget = resolveTranslateTarget(settings?.translateTarget, app.getLocale())
  if (params.selectionText.trim()) {
    const text = params.selectionText.trim()
    template.push(
      { label: '复制', role: 'copy' },
      {
        label: `搜索“${text.length > 18 ? text.slice(0, 18) + '…' : text}”`,
        click: () => {
          if (!settings) return
          sendToChrome(IPC.openUrl, buildSearchUrl(text, settings.searchEngine, settings.customSearchUrl))
        }
      },
      {
        label: `将所选内容转换为 ${translateTarget.name}`,
        click: () =>
          contents.send('lg:translate-selection', {
            text,
            target: translateTarget.code,
            targetName: translateTarget.name
          })
      },
      { type: 'separator' }
    )
  }
  if (params.isEditable) {
    template.push(
      { label: '撤销', role: 'undo', enabled: params.editFlags.canUndo },
      { label: '重做', role: 'redo', enabled: params.editFlags.canRedo },
      { type: 'separator' },
      { label: '剪切', role: 'cut', enabled: params.editFlags.canCut },
      { label: '复制', role: 'copy', enabled: params.editFlags.canCopy },
      { label: '粘贴', role: 'paste', enabled: params.editFlags.canPaste },
      { label: '全选', role: 'selectAll', enabled: params.editFlags.canSelectAll }
    )
  } else if (!params.selectionText.trim()) {
    template.push(
      { label: '返回', accelerator: 'Alt+Left', enabled: contents.canGoBack(), click: () => contents.goBack() },
      { label: '前进', accelerator: 'Alt+Right', enabled: contents.canGoForward(), click: () => contents.goForward() },
      { label: '刷新', accelerator: 'CmdOrCtrl+R', click: () => contents.reload() },
      { type: 'separator' },
      { label: '网页另存为…', accelerator: 'CmdOrCtrl+S', click: () => void savePageAs(contents) },
      { label: '打印…', accelerator: 'CmdOrCtrl+P', click: () => contents.print() },
      { type: 'separator' },
      {
        label: '为此页面创建 QR 代码',
        click: () => sendToChrome(IPC.showQr, { url: contents.getURL(), title: contents.getTitle() })
      },
      {
        label: `翻译为 ${translateTarget.name}`,
        click: () =>
          contents.send('lg:translate-page', {
            target: translateTarget.code,
            targetName: translateTarget.name
          })
      },
      { type: 'separator' },
      { label: '全选', role: 'selectAll' }
    )
  }
  template.push(
    { type: 'separator' },
    {
      label: '检查元素',
      click: () => {
        contents.inspectElement(params.x, params.y)
      }
    }
  )
  Menu.buildFromTemplate(template).popup({ window: win ?? undefined })
}

function configureSession(target: Session): void {
  target.setUserAgent(chromeUserAgent, 'zh-CN,zh;q=0.9,en;q=0.8')
  try {
    target.setSpellCheckerLanguages(['zh-CN', 'en-US'])
  } catch {
    // language dictionaries may be unavailable
  }
}

function pdfViewerEnabled(): boolean {
  return stores ? stores.settings.get().pdfOpenInViewer : true
}

function openPdfInViewer(url: string): boolean {
  if (!pdfViewerEnabled() || !isPdfUrl(url)) return false
  sendToChrome(IPC.openPdf, { source: url, title: pdfFileName(url), replaceActive: true })
  return true
}

function attachGuestGuards(contents: WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (openPdfInViewer(url)) return { action: 'deny' }
    if (isHttpUrl(url)) sendToChrome(IPC.openUrl, url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    if (openPdfInViewer(url)) {
      event.preventDefault()
      return
    }
    if (/^(https?|blob|data|about):/i.test(url)) return
    event.preventDefault()
    if (/^(mailto|tel):/i.test(url)) void shell.openExternal(url)
  })
  contents.on('will-redirect', (event, url) => {
    if (openPdfInViewer(url)) {
      event.preventDefault()
      return
    }
    if (/^https?:/i.test(url)) return
    if (/^(mailto|tel):/i.test(url)) {
      event.preventDefault()
      void shell.openExternal(url)
    }
  })
  contents.on('will-prevent-unload', (event) => {
    event.preventDefault()
  })
  contents.on('before-input-event', (event, input) => {
    const command = shortcutCommand(input)
    if (command) {
      event.preventDefault()
      sendCommand(command)
      return
    }
    if (extensionManager?.handleInput(input)) event.preventDefault()
  })
  contents.on('context-menu', (_event, params) => showGuestContextMenu(contents, params))
}

function createWindow(): void {
  if (!stores) return
  const state = windowState?.get() ?? { width: 1280, height: 820, maximized: false }
  win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#f5f6f8',
    title: APP_NAME,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: '#1f2328',
      height: 40
    },
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/chrome.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: true,
      backgroundThrottling: false
    }
  })
  win.setMenuBarVisibility(false)
  windowState?.attach(win)

  win.once('ready-to-show', () => {
    if (!win) return
    if (state.maximized) win.maximize()
    win.show()
  })

  win.on('maximize', () => sendToChrome(IPC.windowStateChanged, stateOfWindow()))
  win.on('unmaximize', () => sendToChrome(IPC.windowStateChanged, stateOfWindow()))
  win.on('enter-full-screen', () => sendToChrome(IPC.windowStateChanged, stateOfWindow()))
  win.on('leave-full-screen', () => sendToChrome(IPC.windowStateChanged, stateOfWindow()))
  win.on('closed', () => {
    win = null
  })

  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    if (!isHttpUrl(params.src)) {
      event.preventDefault()
      return
    }
    webPreferences.preload = contentPreloadPath
    webPreferences.nodeIntegration = false
    webPreferences.nodeIntegrationInSubFrames = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.webSecurity = true
    webPreferences.allowRunningInsecureContent = false
    webPreferences.partition = 'persist:main'
  })

  win.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    const allowed = url.startsWith('file://') || (devUrl ? url.startsWith(devUrl) : false)
    if (!allowed) event.preventDefault()
  })
  win.webContents.on('before-input-event', (event, input) => {
    const command = shortcutCommand(input)
    if (command) {
      event.preventDefault()
      sendCommand(command)
      return
    }
    if (extensionManager?.handleInput(input)) event.preventDefault()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) queueOpenUrl(url)
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  applyTheme()
}

const MAX_PDF_BYTES = 300 * 1024 * 1024
const pendingPasskeys = new Map<string, { callback: (credentialId?: string) => void; timer: NodeJS.Timeout }>()

function safePdfName(name: string): string {
  const base = basename(name || '文档.pdf').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return base.toLowerCase().endsWith('.pdf') ? base : `${base || '文档'}.pdf`
}

async function loadPdfSource(source: string): Promise<PdfLoadResult> {
  if (typeof source !== 'string' || !source) throw new Error('无效的 PDF 地址')
  if (isHttpUrl(source)) {
    if (!ses) throw new Error('浏览器会话尚未就绪')
    const response = await ses.fetch(source, { credentials: 'include' })
    if (!response.ok) throw new Error(`无法打开 PDF（HTTP ${response.status}）`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > MAX_PDF_BYTES) throw new Error('PDF 文件过大（超过 300 MB）')
    return {
      bytes,
      fileName: pdfFileName(source),
      size: bytes.byteLength,
      contentType: response.headers.get('content-type') || 'application/pdf'
    }
  }
  const filePath = /^file:\/\//i.test(source) ? fileURLToPath(source) : source
  if (extname(filePath).toLowerCase() !== '.pdf') throw new Error('不支持的文件类型')
  const info = statSync(filePath)
  if (info.size > MAX_PDF_BYTES) throw new Error('PDF 文件过大（超过 300 MB）')
  const bytes = new Uint8Array(await readFile(filePath))
  return {
    bytes,
    fileName: basename(filePath),
    size: bytes.byteLength,
    contentType: 'application/pdf',
    localPath: filePath
  }
}

async function savePdfFile(input: PdfSaveInput): Promise<PdfSaveResult | null> {
  if (!input || !(input.bytes instanceof Uint8Array)) throw new Error('无效的 PDF 数据')
  if (!input.saveAs && input.source && !isHttpUrl(input.source)) {
    const filePath = /^file:\/\//i.test(input.source) ? fileURLToPath(input.source) : input.source
    await writeFile(filePath, input.bytes)
    return { path: filePath }
  }
  if (!win) return null
  const result = await dialog.showSaveDialog(win, {
    title: input.saveAs ? 'PDF 另存为' : '保存 PDF',
    defaultPath: join(app.getPath('downloads'), safePdfName(input.fileName)),
    filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
  })
  if (result.canceled || !result.filePath) return null
  await writeFile(result.filePath, input.bytes)
  return { path: result.filePath }
}

function attachPasskeyHandler(target: Session): void {
  target.on('select-webauthn-account', (_event, details, callback) => {
    const accounts = details.accounts ?? []
    if (accounts.length === 0) {
      callback()
      return
    }
    const requestId = randomUUID()
    const timer = setTimeout(() => {
      if (pendingPasskeys.delete(requestId)) callback()
    }, 90_000)
    pendingPasskeys.set(requestId, { callback, timer })
    sendToChrome(IPC.passkeyRequest, {
      requestId,
      rpId: details.relyingPartyId,
      accounts: accounts.map((account) => ({
        credentialId: account.credentialId,
        name: account.name,
        displayName: account.displayName,
        userHandle: account.userHandle
      }))
    } satisfies PasskeyRequestPayload)
  })
}

function normalizePrintOptions(input: PdfPrintOptions | undefined): PdfPrintOptions {
  const source = input && typeof input === 'object' ? input : ({} as Partial<PdfPrintOptions>)
  const clampNumber = (value: unknown, minimum: number, maximum: number, fallback: number): number => {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return fallback
    return Math.min(maximum, Math.max(minimum, Math.round(numeric)))
  }
  const paperSizes: PdfPrintOptions['paperSize'][] = ['A4', 'A3', 'A5', 'Letter', 'Legal', 'Tabloid']
  const pagesPerSheet = [1, 2, 4, 6, 9, 16].includes(Number(source.pagesPerSheet))
    ? Number(source.pagesPerSheet)
    : 1
  const duplexMode: PdfPrintOptions['duplexMode'] =
    source.duplexMode === 'shortEdge' || source.duplexMode === 'longEdge' ? source.duplexMode : 'simplex'
  const scaleMode: PdfPrintOptions['scaleMode'] =
    source.scaleMode === 'actual' || source.scaleMode === 'custom' ? source.scaleMode : 'fit'
  return {
    printer: typeof source.printer === 'string' ? source.printer.slice(0, 512) : '',
    copies: clampNumber(source.copies, 1, 99, 1),
    color: source.color === 'monochrome' ? 'monochrome' : 'color',
    landscape: Boolean(source.landscape),
    duplexMode,
    paperSize: paperSizes.includes(source.paperSize as PdfPrintOptions['paperSize'])
      ? (source.paperSize as PdfPrintOptions['paperSize'])
      : 'A4',
    pagesPerSheet,
    scaleMode,
    scale: clampNumber(source.scale, 10, 400, 100),
    systemDialog: Boolean(source.systemDialog)
  }
}

function readWindowsDefaultPrinter(): Promise<string> {
  if (process.platform !== 'win32') return Promise.resolve('')
  return new Promise((resolveDefault) => {
    execFile(
      'reg.exe',
      ['query', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows', '/v', 'Device'],
      { windowsHide: true, timeout: 2000 },
      (error, stdout) => {
        if (error) {
          resolveDefault('')
          return
        }
        const match = /Device\s+REG_SZ\s+(.+)/.exec(String(stdout))
        if (!match) {
          resolveDefault('')
          return
        }
        const parts = match[1].trim().split(',')
        resolveDefault(parts.length >= 3 ? parts.slice(0, -2).join(',').trim() : '')
      }
    )
  })
}

async function listPdfPrinters(): Promise<PdfPrinter[]> {
  if (!win || win.isDestroyed()) return []
  const [printers, systemDefault] = await Promise.all([
    win.webContents.getPrintersAsync(),
    readWindowsDefaultPrinter()
  ])
  return printers.map((printer) => ({
    name: printer.name,
    displayName: printer.displayName || printer.name,
    isDefault:
      (systemDefault !== '' && (printer.name === systemDefault || printer.displayName === systemDefault)) ||
      Object.entries(printer.options || {}).some(
        ([key, value]) => /default/i.test(key) && /^(true|1|yes)$/i.test(String(value))
      )
  }))
}

async function printPdfHtml(input: PdfPrintInput): Promise<PdfPrintResult> {
  if (!input || typeof input.html !== 'string' || !input.html) throw new Error('无效的打印内容')
  if (input.html.length > 120 * 1024 * 1024) throw new Error('打印内容过大')
  const options = normalizePrintOptions(input.options)
  const file = join(app.getPath('temp'), `liuguang-print-${randomUUID()}.html`)
  await writeFile(file, input.html, 'utf8')
  const printer = new BrowserWindow({
    show: false,
    width: 1000,
    height: 1300,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  try {
    await printer.loadFile(file)
    await printer.webContents.executeJavaScript(
      `Promise.all(Array.from(document.images).map((image) => image.complete ? true : new Promise((resolve) => { image.onload = () => resolve(true); image.onerror = () => resolve(true) }))).then(() => true)`
    )
    const printOptions: WebContentsPrintOptions = {
      silent: !options.systemDialog,
      printBackground: true,
      margins: { marginType: 'none' },
      collate: true,
      copies: options.copies,
      color: options.color === 'color',
      landscape: options.landscape,
      pageSize: options.paperSize,
      pagesPerSheet: options.pagesPerSheet,
      duplexMode: options.duplexMode
    }
    if (options.printer) printOptions.deviceName = options.printer
    return await new Promise<PdfPrintResult>((resolve) => {
      let settled = false
      const finish = (result: PdfPrintResult): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(result)
      }
      const timer = setTimeout(() => finish({ success: false, message: '打印超时，请重试' }), 5 * 60 * 1000)
      printer.webContents.print(printOptions, (success, failureReason) => {
        if (success) {
          finish({ success: true })
          return
        }
        if (/cancel/i.test(failureReason)) {
          finish({ success: false, canceled: true })
          return
        }
        finish({ success: false, message: failureReason || '打印失败' })
      })
    })
  } finally {
    setTimeout(() => {
      if (!printer.isDestroyed()) printer.close()
      try {
        unlinkSync(file)
      } catch {
        // temp file may already be gone
      }
    }, 800)
  }
}

function registerIpc(): void {
  if (!stores || !ses) return
  const currentSession = ses
  const settingsStore = stores.settings
  const bookmarkStore = stores.bookmarks
  const historyStore = stores.history
  const downloadStore = stores.downloads
  const passwordStore = stores.passwords
  const loginRecordStore = stores.loginRecords
  const permissionStore = stores.permissions
  const sessionStore = stores.session

  handleChannel(IPC.appInfo, (): AppInfo => {
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      chromium: process.versions.chrome,
      node: process.versions.node,
      platform: process.platform,
      userData: app.getPath('userData'),
      locale: app.getLocale(),
      portable: dataLocation.portable,
      contentPreloadUrl,
      downloads: settingsStore.get().downloadDir,
      capabilities: {
        passkey: process.platform === 'win32' || process.platform === 'darwin',
        pdfViewer: true,
        platformAuthenticator: process.platform === 'win32',
        extensions: true
      }
    }
  })
  handleChannel(IPC.appStartupUrls, () => {
    rendererReady = true
    return pendingUrls.splice(0, pendingUrls.length)
  })
  handleChannel(IPC.appOpenExternal, async (url: string) => {
    if (!/^(https?:|mailto:)/i.test(url)) throw new Error('不支持的外部链接')
    await shell.openExternal(url)
  })
  handleChannel(IPC.appOpenSettingsPage, async (page: 'defaultapps' | 'signinoptions') => {
    const uri = page === 'signinoptions' ? 'ms-settings:signinoptions' : 'ms-settings:defaultapps'
    await shell.openExternal(uri)
  })
  handleChannel(IPC.appShowItem, (path: string) => {
    if (typeof path === 'string' && path) shell.showItemInFolder(path)
  })
  handleChannel(IPC.appOpenPath, (path: string) => {
    if (typeof path !== 'string' || !path) return ''
    return shell.openPath(path)
  })
  handleChannel(IPC.appQuit, () => {
    app.quit()
  })
  handleChannel(IPC.appWriteClipboard, (text: string) => {
    clipboard.writeText(String(text ?? ''))
  })
  handleChannel(IPC.appReadClipboard, () => clipboard.readText())
  handleChannel(IPC.appSaveQrImage, (dataUrl: string) => {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''))
    if (!match) throw new Error('二维码图片数据无效')
    const dir = settingsStore.get().downloadDir
    mkdirSync(dir, { recursive: true })
    let target = join(dir, '流光二维码.png')
    for (let index = 1; existsSync(target) && index < 1000; index += 1) {
      target = join(dir, `流光二维码 (${index}).png`)
    }
    writeFileSync(target, Buffer.from(match[1], 'base64'))
    return target
  })
  handleChannel(IPC.appChooseDirectory, async (title?: string) => {
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      title: typeof title === 'string' && title ? title : '选择文件夹',
      properties: ['openDirectory', 'createDirectory']
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })
  handleChannel(IPC.privacyClear, async (kind: 'history' | 'cookies' | 'cache' | 'all') => {
    if (!stores || !ses) return
    if (kind === 'history' || kind === 'all') {
      stores.history.clear('all')
      broadcastHistory()
    }
    if (kind === 'cookies' || kind === 'all') {
      await ses.clearStorageData({ storages: ['cookies'] })
      await stores.loginRecords.clear()
    }
    if (kind === 'cache' || kind === 'all') {
      await ses.clearCache()
    }
  })

  handleChannel(IPC.windowState, () => stateOfWindow())
  handleChannel(IPC.windowToggleMaximize, () => {
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  handleChannel(IPC.windowMinimize, () => win?.minimize())
  handleChannel(IPC.windowClose, () => win?.close())
  handleChannel(IPC.windowToggleFullscreen, () => {
    if (!win) return
    win.setFullScreen(!win.isFullScreen())
  })

  handleChannel(IPC.extensionsList, () => extensionManager?.list() ?? [])
  handleChannel(IPC.extensionsImportArchive, async () => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.importArchive()
  })
  handleChannel(IPC.extensionsImportFolder, async () => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.importFolder()
  })
  handleChannel(IPC.extensionsSetEnabled, async (key: string, enabled: boolean) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.setEnabled(key, Boolean(enabled))
  })
  handleChannel(IPC.extensionsSetPinned, (key: string, pinned: boolean) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.setPinned(key, Boolean(pinned))
  })
  handleChannel(IPC.extensionsSetShortcut, (key: string, accelerator: string) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.setShortcut(key, accelerator)
  })
  handleChannel(IPC.extensionsRemove, async (key: string) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.remove(key)
  })
  handleChannel(IPC.extensionsActivate, async (key: string) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.activate(key)
  })
  handleChannel(IPC.extensionsOpenOptions, (key: string) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.openOptions(key)
  })
  handleChannel(IPC.extensionsReveal, (key: string) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.reveal(key)
  })
  handleChannel(IPC.extensionsOpenFolder, async () => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.openFolder()
  })
  handleChannel(IPC.extensionsSetDeveloperMode, async (enabled: boolean) => {
    if (!extensionManager) throw new Error('扩展系统尚未准备好')
    return extensionManager.setDeveloperMode(Boolean(enabled))
  })
  handleChannel(IPC.extensionsGetDeveloperMode, () => extensionManager?.developerMode() ?? false)

  handleChannel(IPC.loginRecordsStatus, () => loginRecordStore.status())
  handleChannel(IPC.loginRecordsList, () => loginRecordStore.list())
  handleChannel(IPC.loginRecordsRemove, (site: string) => loginRecordStore.removeSite(String(site ?? '')))
  handleChannel(IPC.loginRecordsClear, () => loginRecordStore.clear())

  handleChannel(IPC.settingsGet, () => settingsStore.get())
  handleChannel(IPC.settingsUpdate, async (patch: Partial<Settings>) => {
    if (!patch || typeof patch !== 'object') throw new Error('无效的设置')
    if (typeof patch.downloadDir === 'string') {
      const dir = patch.downloadDir.trim()
      if (!dir) throw new Error('下载目录不能为空')
      try {
        mkdirSync(dir, { recursive: true })
        accessSync(dir, fsConstants.W_OK)
      } catch {
        throw new Error('下载目录不可写')
      }
      patch = { ...patch, downloadDir: dir }
    }
    const wasLoginRecordsEnabled = settingsStore.get().loginRecordsEnabled
    const next = settingsStore.update(patch)
    if (patch.loginRecordsEnabled !== undefined && next.loginRecordsEnabled !== wasLoginRecordsEnabled) {
      await loginRecordStore.setEnabled(next.loginRecordsEnabled, currentSession)
    }
    applyTheme()
    broadcastSettings()
    return next
  })

  handleChannel(IPC.bookmarksList, () => bookmarkStore.list())
  handleChannel(IPC.bookmarksCreate, (input: BookmarkInput) => {
    const node = bookmarkStore.create(input)
    broadcastBookmarks()
    return node
  })
  handleChannel(IPC.bookmarksUpdate, (id: string, patch: BookmarkPatch) => {
    const node = bookmarkStore.update(id, patch)
    broadcastBookmarks()
    return node
  })
  handleChannel(IPC.bookmarksRemove, (id: string) => {
    bookmarkStore.remove(id)
    broadcastBookmarks()
  })
  handleChannel(IPC.bookmarksReorder, (items: { id: string; parentId: string | null; order: number }[]) => {
    bookmarkStore.reorder(items)
    broadcastBookmarks()
  })
  handleChannel(IPC.bookmarksImport, async () => {
    if (!win) return { imported: 0, cancelled: true }
    const result = await dialog.showOpenDialog(win, {
      title: '导入书签',
      properties: ['openFile'],
      filters: [{ name: '书签 HTML', extensions: ['html', 'htm'] }]
    })
    if (result.canceled || result.filePaths.length === 0) return { imported: 0, cancelled: true }
    const html = readFileSync(result.filePaths[0], 'utf8')
    const tree = parseBookmarksHtml(html)
    const imported = bookmarkStore.addImported(tree)
    broadcastBookmarks()
    return { imported, cancelled: false }
  })
  handleChannel(IPC.bookmarksExport, async () => {
    if (!win) return { cancelled: true }
    const result = await dialog.showSaveDialog(win, {
      title: '导出书签',
      defaultPath: '流光浏览器-书签.html',
      filters: [{ name: '书签 HTML', extensions: ['html'] }]
    })
    if (result.canceled || !result.filePath) return { cancelled: true }
    writeFileSync(result.filePath, bookmarksToHtml(bookmarkStore.list()), 'utf8')
    return { path: result.filePath, cancelled: false }
  })

  handleChannel(IPC.historyQuery, (query?: HistoryQuery) => historyStore.query(query ?? {}))
  handleChannel(IPC.historyAdd, (input: { url: string; title: string }) => {
    const entry = historyStore.add(input)
    if (entry) broadcastHistory()
  })
  handleChannel(IPC.historyRemove, (id: string) => {
    historyStore.remove(id)
    broadcastHistory()
  })
  handleChannel(IPC.historyClear, (range: HistoryRange) => {
    historyStore.clear(range)
    broadcastHistory()
  })

  handleChannel(IPC.downloadsList, () => downloadStore.list())
  handleChannel(IPC.downloadsPause, (id: string) => downloadManager?.pause(id))
  handleChannel(IPC.downloadsResume, (id: string) => downloadManager?.resume(id))
  handleChannel(IPC.downloadsCancel, (id: string) => downloadManager?.cancel(id))
  handleChannel(IPC.downloadsOpen, (id: string) => downloadManager?.open(id))
  handleChannel(IPC.downloadsShow, (id: string) => downloadManager?.show(id))
  handleChannel(IPC.downloadsRemove, (id: string) => downloadManager?.remove(id))
  handleChannel(IPC.downloadsDelete, (id: string) => downloadManager?.deleteFile(id))
  handleChannel(IPC.downloadsClear, () => downloadManager?.clear())

  handleChannel(IPC.translateTexts, (texts: string[], target: string) => translateService.translateTexts(texts, target))
  handleChannel(IPC.translateDetect, (text: string, target: string) => translateService.detect(text, target))

  handleChannel(IPC.pdfLoad, (source: string) => loadPdfSource(source))
  handleChannel(IPC.pdfSave, (input: PdfSaveInput) => savePdfFile(input))
  handleChannel(IPC.pdfPrinters, () => listPdfPrinters())
  handleChannel(IPC.pdfPrint, (input: PdfPrintInput) => printPdfHtml(input))
  handleChannel(IPC.passkeyRespond, (requestId: string, credentialId: string | null) => {
    const pending = pendingPasskeys.get(requestId)
    if (!pending) return
    clearTimeout(pending.timer)
    pendingPasskeys.delete(requestId)
    pending.callback(typeof credentialId === 'string' && credentialId ? credentialId : undefined)
  })

  handleChannel(IPC.passwordsList, () => passwordStore.list())
  handleChannel(IPC.passwordsMatch, (origin: string) => passwordStore.match(origin))
  handleChannel(IPC.passwordsSave, (input: PasswordInput) => {
    const saved = passwordStore.addCredential(input)
    broadcastPasswords()
    return saved
  })
  handleChannel(IPC.passwordsRemove, (id: string) => {
    passwordStore.remove(id)
    broadcastPasswords()
  })
  handleChannel(IPC.passwordsReveal, (id: string) => passwordStore.reveal(id))
  handleChannel(IPC.passwordsCopy, async (id: string, field: 'username' | 'password') => {
    const { username, password } = passwordStore.reveal(id)
    const value = field === 'password' ? password : username
    await clipboard.writeText(value)
    if (field === 'password') {
      setTimeout(() => {
        void clipboard.readText().then((current) => {
          if (current === value) clipboard.clear()
        })
      }, 30_000)
    }
  })
  handleChannel(IPC.passwordsSetNever, (origin: string, never: boolean) => {
    settingsStore.setNeverSave(origin, Boolean(never))
    broadcastSettings()
  })
  handleChannel(IPC.passwordsVaultStatus, () => passwordStore.status())
  handleChannel(IPC.passwordsVaultSetup, (password: string) => {
    const status = passwordStore.setupVault(password)
    broadcastPasswords()
    return status
  })
  handleChannel(IPC.passwordsVaultUnlock, (password: string) => {
    const status = passwordStore.unlockVault(password)
    broadcastPasswords()
    return status
  })
  handleChannel(IPC.passwordsVaultLock, () => {
    const status = passwordStore.lockVault()
    broadcastPasswords()
    return status
  })

  handleChannel(IPC.siteInfo, async (url: string): Promise<SiteInfo> => {
    if (isInternalUrl(url)) {
      return {
        url,
        origin: 'dsh://internal',
        host: APP_NAME,
        protocol: 'dsh',
        secure: true,
        internal: true,
        cookieCount: 0,
        permissions: []
      }
    }
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      throw new Error('无效的站点地址')
    }
    if (!/^https?:$/.test(parsed.protocol)) throw new Error('不支持的站点协议')
    const origin = parsed.origin
    let cookieCount = 0
    try {
      cookieCount = (await ses!.cookies.get({ url })).length
    } catch {
      cookieCount = 0
    }
    const known = ['media', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'pointerLock', 'fullscreen', 'openExternal']
    return {
      url,
      origin,
      host: parsed.host,
      protocol: parsed.protocol.replace(':', ''),
      secure: parsed.protocol === 'https:',
      internal: false,
      cookieCount,
      permissions: known.map((permission) => ({
        permission,
        setting: permissionStore.get(origin, permission) ?? 'ask'
      }))
    }
  })
  handleChannel(IPC.siteClearData, async (origin: string) => {
    if (!ses || !/^https?:\/\//i.test(origin)) throw new Error('无效的站点地址')
    await ses.clearStorageData({
      origin,
      storages: [
        'cookies',
        'localstorage',
        'indexdb',
        'cachestorage',
        'serviceworkers',
        'shadercache',
        'filesystem'
      ]
    })
  })
  handleChannel(IPC.siteSetPermission, (origin: string, permission: string, setting: 'allow' | 'block') => {
    if (!/^https?:\/\//i.test(origin)) throw new Error('无效的站点地址')
    if (setting !== 'allow' && setting !== 'block') throw new Error('无效的权限设置')
    permissionStore.set(origin, permission, setting)
  })
  handleChannel(IPC.siteRespondPermission, (requestId: string, allow: boolean, remember: boolean) => {
    permissionManager?.respond(requestId, Boolean(allow), Boolean(remember))
  })

  handleChannel(IPC.sessionSave, (state: Omit<SessionState, 'savedAt'>) => {
    sessionStore.saveState(state)
  })
  handleChannel(IPC.sessionLoad, () => sessionStore.loadState())
  handleChannel(IPC.sessionClear, () => sessionStore.clear())
}

function flushStores(): void {
  if (!stores) return
  stores.settings.flush()
  stores.bookmarks.flush()
  stores.history.flush()
  stores.downloads.flush()
  stores.passwords.flush()
  stores.loginRecords.flush()
  stores.permissions.flush()
  stores.session.flush()
  stores.extensions.flush()
}

async function performClearOnExit(): Promise<void> {
  if (!stores || !ses) return
  const clear = stores.settings.get().clearOnExit
  if (clear.history) stores.history.clear('all')
  if (clear.cookies) {
    await ses.clearStorageData({ storages: ['cookies'] })
    await stores.loginRecords.clear()
  }
  if (clear.cache) {
    await ses.clearCache()
  }
}

function canWriteDirectory(dir: string): boolean {
  try {
    accessSync(dir, fsConstants.W_OK)
    return true
  } catch {
    return false
  }
}

async function bootstrap(): Promise<void> {
  if (win) return
  if (dataLocation.error) {
    dialog.showErrorBox('无法使用便携数据目录', dataLocation.error)
    app.quit()
    return
  }
  const settings = new SettingsStore(dataLocation.dir, app.getPath('downloads'))
  const configuredDownloadDir = settings.get().downloadDir
  if (configuredDownloadDir && (!existsSync(configuredDownloadDir) || !canWriteDirectory(configuredDownloadDir))) {
    settings.update({ downloadDir: '' })
  }
  stores = {
    settings,
    bookmarks: new BookmarksStore(dataLocation.dir),
    history: new HistoryStore(dataLocation.dir),
    downloads: new DownloadsStore(dataLocation.dir),
    passwords: new PasswordsStore(dataLocation.dir, dataLocation.portable),
    loginRecords: new LoginRecordsStore(
      dataLocation.dir,
      dataLocation.portable,
      settings.get().loginRecordsEnabled
    ),
    permissions: new PermissionsStore(dataLocation.dir),
    session: new SessionStore(dataLocation.dir),
    extensions: new ExtensionStore(dataLocation.dir)
  }
  ses = session.fromPartition('persist:main')
  configureSession(ses)
  attachPasskeyHandler(ses)
  try {
    await stores.loginRecords.restore(ses)
    await stores.loginRecords.attach(ses)
  } catch (error) {
    console.error('登录记录初始化失败', error)
  }
  windowState = new WindowStateKeeper(dataLocation.dir)

  ses.webRequest.onBeforeRequest((details, callback) => {
    if (details.resourceType === 'mainFrame' && pdfViewerEnabled() && isPdfUrl(details.url) && openPdfInViewer(details.url)) {
      callback({ cancel: true })
      return
    }
    callback({})
  })
  downloadManager = new DownloadManager(stores.downloads, () => stores!.settings.get(), sendDownloadEvent, (url, filename) => {
    queueOpenPdf({ source: url, title: filename, replaceActive: false })
  })
  downloadManager.attach(ses)
  permissionManager = new PermissionManager(ses, stores.permissions, (payload: PermissionRequestPayload) => {
    sendToChrome(IPC.sitePermissionRequest, payload)
  })
  permissionManager.attach()

  extensionManager = new ExtensionManager({
    session: ses,
    store: stores.extensions,
    dataDir: dataLocation.dir,
    getWindow: () => win,
    send: sendToChrome,
    sendCommand
  })
  try {
    await extensionManager.init()
  } catch (error) {
    console.error('扩展初始化失败', error)
  }

  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return
    attachGuestGuards(contents)
  })

  nativeTheme.on('updated', () => applyTheme())
  Menu.setApplicationMenu(null)
  registerIpc()
  createWindow()
  pendingUrls.push(...extractLaunchTargets(process.argv))
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    for (const target of extractLaunchTargets(argv)) {
      const pdf = parsePdfInternalUrl(target)
      if (pdf) queueOpenPdf({ ...pdf, replaceActive: true })
      else queueOpenUrl(target)
    }
  })

  app.on('before-quit', (event) => {
    if (quitPrepared) return
    const clear = stores?.settings.get().clearOnExit
    const needsClear = Boolean(clear && (clear.history || clear.cookies || clear.cache))
    if (!needsClear) {
      quitPrepared = true
      flushStores()
      return
    }
    event.preventDefault()
    if (quitPreparing) return
    quitPreparing = true
    void (async () => {
      try {
        await performClearOnExit()
      } catch (error) {
        console.error('清理浏览数据失败', error)
      } finally {
        flushStores()
        quitPrepared = true
        app.quit()
      }
    })()
  })

  app.on('will-quit', () => {
    permissionManager?.dispose()
    extensionManager?.dispose()
    stores?.loginRecords.dispose()
    flushStores()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('activate', () => {
    if (!win) createWindow()
  })

  app.whenReady().then(bootstrap).catch((error) => {
    console.error('启动失败', error)
    dialog.showErrorBox('流光浏览器启动失败', String(error))
    app.quit()
  })
}

process.on('uncaughtException', (error) => {
  console.error('uncaughtException', error)
})

export type { InternalRoute, TabSnapshot, DownloadEvent }
