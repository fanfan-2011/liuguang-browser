import { contextBridge, ipcRenderer } from 'electron'
import type { LiuguangApi, Unsubscribe } from '../shared/api'
import type {
  AppInfo,
  BookmarkInput,
  BookmarkNode,
  BookmarkPatch,
  BrowserCommand,
  DownloadEvent,
  DownloadItemState,
  ExtensionImportResult,
  ExtensionInfo,
  HistoryQuery,
  HistoryRange,
  HistoryResult,
  LoginRecordSite,
  LoginRecordStatus,
  PasswordInput,
  PasswordPublic,
  PasswordVaultStatus,
  PasskeyRequestPayload,
  PdfLoadResult,
  PdfOpenPayload,
  PdfPrintInput,
  PdfPrinter,
  PdfPrintResult,
  PdfSaveInput,
  PdfSaveResult,
  PermissionRequestPayload,
  QrRequest,
  SessionState,
  Settings,
  SiteInfo,
  TabSnapshot,
  TranslateDetectResult,
  TranslateTextResult
} from '../shared/types'
import { IPC } from '../shared/constants'

function on<T extends unknown[]>(channel: string, callback: (...args: T) => void): Unsubscribe {
  const listener = (_event: Electron.IpcRendererEvent, ...args: unknown[]): void => {
    callback(...(args as T))
  }
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: LiuguangApi = {
  app: {
    info: () => ipcRenderer.invoke(IPC.appInfo) as Promise<AppInfo>,
    startupUrls: () => ipcRenderer.invoke(IPC.appStartupUrls) as Promise<string[]>,
    openExternal: (url: string) => ipcRenderer.invoke(IPC.appOpenExternal, url) as Promise<void>,
    showItem: (path: string) => ipcRenderer.invoke(IPC.appShowItem, path) as Promise<void>,
    openPath: (path: string) => ipcRenderer.invoke(IPC.appOpenPath, path) as Promise<string>,
    quit: () => ipcRenderer.invoke(IPC.appQuit) as Promise<void>,
    writeClipboard: (text: string) => ipcRenderer.invoke(IPC.appWriteClipboard, text) as Promise<void>,
    readClipboard: () => ipcRenderer.invoke(IPC.appReadClipboard) as Promise<string>,
    saveQrImage: (dataUrl: string) => ipcRenderer.invoke(IPC.appSaveQrImage, dataUrl) as Promise<string>,
    chooseDirectory: (title?: string) => ipcRenderer.invoke(IPC.appChooseDirectory, title) as Promise<string | null>,
    openSettingsPage: (page: 'defaultapps' | 'signinoptions') =>
      ipcRenderer.invoke(IPC.appOpenSettingsPage, page) as Promise<void>
  },
  window: {
    getState: () => ipcRenderer.invoke(IPC.windowState) as Promise<{ maximized: boolean; fullscreen: boolean }>,
    toggleMaximize: () => ipcRenderer.invoke(IPC.windowToggleMaximize) as Promise<void>,
    minimize: () => ipcRenderer.invoke(IPC.windowMinimize) as Promise<void>,
    close: () => ipcRenderer.invoke(IPC.windowClose) as Promise<void>,
    toggleFullscreen: () => ipcRenderer.invoke(IPC.windowToggleFullscreen) as Promise<void>,
    onStateChanged: (cb) => on<[{ maximized: boolean; fullscreen: boolean }]>(IPC.windowStateChanged, cb)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet) as Promise<Settings>,
    update: (patch: Partial<Settings>) => ipcRenderer.invoke(IPC.settingsUpdate, patch) as Promise<Settings>,
    onChanged: (cb) => on<[Settings]>(IPC.settingsChanged, cb)
  },
  bookmarks: {
    list: () => ipcRenderer.invoke(IPC.bookmarksList) as Promise<BookmarkNode[]>,
    create: (input: BookmarkInput) => ipcRenderer.invoke(IPC.bookmarksCreate, input) as Promise<BookmarkNode>,
    update: (id: string, patch: BookmarkPatch) => ipcRenderer.invoke(IPC.bookmarksUpdate, id, patch) as Promise<BookmarkNode>,
    remove: (id: string) => ipcRenderer.invoke(IPC.bookmarksRemove, id) as Promise<void>,
    reorder: (items: { id: string; parentId: string | null; order: number }[]) =>
      ipcRenderer.invoke(IPC.bookmarksReorder, items) as Promise<void>,
    importHtml: () => ipcRenderer.invoke(IPC.bookmarksImport) as Promise<{ imported: number; cancelled: boolean }>,
    exportHtml: () => ipcRenderer.invoke(IPC.bookmarksExport) as Promise<{ path?: string; cancelled: boolean }>,
    onChanged: (cb) => on<[BookmarkNode[]]>(IPC.bookmarksChanged, cb)
  },
  history: {
    query: (query?: HistoryQuery) => ipcRenderer.invoke(IPC.historyQuery, query) as Promise<HistoryResult>,
    add: (input: { url: string; title: string }) => ipcRenderer.invoke(IPC.historyAdd, input) as Promise<void>,
    remove: (id: string) => ipcRenderer.invoke(IPC.historyRemove, id) as Promise<void>,
    clear: (range: HistoryRange) => ipcRenderer.invoke(IPC.historyClear, range) as Promise<void>,
    onChanged: (cb) => on<[]>(IPC.historyChanged, cb)
  },
  downloads: {
    list: () => ipcRenderer.invoke(IPC.downloadsList) as Promise<DownloadItemState[]>,
    pause: (id: string) => ipcRenderer.invoke(IPC.downloadsPause, id) as Promise<void>,
    resume: (id: string) => ipcRenderer.invoke(IPC.downloadsResume, id) as Promise<void>,
    cancel: (id: string) => ipcRenderer.invoke(IPC.downloadsCancel, id) as Promise<void>,
    open: (id: string) => ipcRenderer.invoke(IPC.downloadsOpen, id) as Promise<void>,
    show: (id: string) => ipcRenderer.invoke(IPC.downloadsShow, id) as Promise<void>,
    remove: (id: string) => ipcRenderer.invoke(IPC.downloadsRemove, id) as Promise<void>,
    deleteFile: (id: string) => ipcRenderer.invoke(IPC.downloadsDelete, id) as Promise<void>,
    clear: () => ipcRenderer.invoke(IPC.downloadsClear) as Promise<void>,
    onChanged: (cb) => on<[DownloadEvent]>(IPC.downloadsChanged, cb)
  },
  loginRecords: {
    status: () => ipcRenderer.invoke(IPC.loginRecordsStatus) as Promise<LoginRecordStatus>,
    list: () => ipcRenderer.invoke(IPC.loginRecordsList) as Promise<LoginRecordSite[]>,
    remove: (site: string) => ipcRenderer.invoke(IPC.loginRecordsRemove, site) as Promise<LoginRecordStatus>,
    clear: () => ipcRenderer.invoke(IPC.loginRecordsClear) as Promise<LoginRecordStatus>
  },
  passwords: {
    list: () => ipcRenderer.invoke(IPC.passwordsList) as Promise<PasswordPublic[]>,
    match: (origin: string) => ipcRenderer.invoke(IPC.passwordsMatch, origin) as Promise<PasswordPublic[]>,
    save: (input: PasswordInput) => ipcRenderer.invoke(IPC.passwordsSave, input) as Promise<PasswordPublic>,
    remove: (id: string) => ipcRenderer.invoke(IPC.passwordsRemove, id) as Promise<void>,
    reveal: (id: string) => ipcRenderer.invoke(IPC.passwordsReveal, id) as Promise<{ username: string; password: string }>,
    copy: (id: string, field: 'username' | 'password') => ipcRenderer.invoke(IPC.passwordsCopy, id, field) as Promise<void>,
    setNeverSave: (origin: string, never: boolean) =>
      ipcRenderer.invoke(IPC.passwordsSetNever, origin, never) as Promise<void>,
    vaultStatus: () => ipcRenderer.invoke(IPC.passwordsVaultStatus) as Promise<PasswordVaultStatus>,
    setupVault: (password: string) =>
      ipcRenderer.invoke(IPC.passwordsVaultSetup, password) as Promise<PasswordVaultStatus>,
    unlockVault: (password: string) =>
      ipcRenderer.invoke(IPC.passwordsVaultUnlock, password) as Promise<PasswordVaultStatus>,
    lockVault: () => ipcRenderer.invoke(IPC.passwordsVaultLock) as Promise<PasswordVaultStatus>,
    onChanged: (cb) => on<[]>(IPC.passwordsChanged, cb)
  },
  extensions: {
    list: () => ipcRenderer.invoke(IPC.extensionsList) as Promise<ExtensionInfo[]>,
    importArchive: () => ipcRenderer.invoke(IPC.extensionsImportArchive) as Promise<ExtensionImportResult>,
    importFolder: () => ipcRenderer.invoke(IPC.extensionsImportFolder) as Promise<ExtensionImportResult>,
    setEnabled: (key: string, enabled: boolean) =>
      ipcRenderer.invoke(IPC.extensionsSetEnabled, key, enabled) as Promise<ExtensionInfo[]>,
    setPinned: (key: string, pinned: boolean) =>
      ipcRenderer.invoke(IPC.extensionsSetPinned, key, pinned) as Promise<ExtensionInfo[]>,
    setShortcut: (key: string, accelerator: string) =>
      ipcRenderer.invoke(IPC.extensionsSetShortcut, key, accelerator) as Promise<ExtensionInfo[]>,
    remove: (key: string) => ipcRenderer.invoke(IPC.extensionsRemove, key) as Promise<ExtensionInfo[]>,
    activate: (key: string) => ipcRenderer.invoke(IPC.extensionsActivate, key) as Promise<void>,
    openOptions: (key: string) => ipcRenderer.invoke(IPC.extensionsOpenOptions, key) as Promise<void>,
    reveal: (key: string) => ipcRenderer.invoke(IPC.extensionsReveal, key) as Promise<void>,
    openFolder: () => ipcRenderer.invoke(IPC.extensionsOpenFolder) as Promise<void>,
    setDeveloperMode: (enabled: boolean) =>
      ipcRenderer.invoke(IPC.extensionsSetDeveloperMode, enabled) as Promise<ExtensionInfo[]>,
    getDeveloperMode: () => ipcRenderer.invoke(IPC.extensionsGetDeveloperMode) as Promise<boolean>,
    onChanged: (cb) => on<[ExtensionInfo[]]>(IPC.extensionsChanged, cb)
  },
  site: {
    info: (url: string) => ipcRenderer.invoke(IPC.siteInfo, url) as Promise<SiteInfo>,
    clearData: (origin: string) => ipcRenderer.invoke(IPC.siteClearData, origin) as Promise<void>,
    setPermission: (origin: string, permission: string, setting: 'allow' | 'block') =>
      ipcRenderer.invoke(IPC.siteSetPermission, origin, permission, setting) as Promise<void>,
    onPermissionRequest: (cb) => on<[PermissionRequestPayload]>(IPC.sitePermissionRequest, cb),
    respondPermission: (requestId: string, allow: boolean, remember: boolean) =>
      ipcRenderer.invoke(IPC.siteRespondPermission, requestId, allow, remember) as Promise<void>
  },
  translate: {
    texts: (texts: string[], target: string) =>
      ipcRenderer.invoke(IPC.translateTexts, texts, target) as Promise<TranslateTextResult>,
    detect: (text: string, target: string) =>
      ipcRenderer.invoke(IPC.translateDetect, text, target) as Promise<TranslateDetectResult>
  },
  pdf: {
    load: (source: string) => ipcRenderer.invoke(IPC.pdfLoad, source) as Promise<PdfLoadResult>,
    save: (input: PdfSaveInput) => ipcRenderer.invoke(IPC.pdfSave, input) as Promise<PdfSaveResult | null>,
    printers: () => ipcRenderer.invoke(IPC.pdfPrinters) as Promise<PdfPrinter[]>,
    print: (input: PdfPrintInput) => ipcRenderer.invoke(IPC.pdfPrint, input) as Promise<PdfPrintResult>
  },
  passkey: {
    respond: (requestId: string, credentialId: string | null) =>
      ipcRenderer.invoke(IPC.passkeyRespond, requestId, credentialId) as Promise<void>
  },
  privacy: {
    clear: (kind: 'history' | 'cookies' | 'cache' | 'all') => ipcRenderer.invoke(IPC.privacyClear, kind) as Promise<void>
  },
  session: {
    save: (state: { tabs: TabSnapshot[]; activeId: string | null; closed: TabSnapshot[] }) =>
      ipcRenderer.invoke(IPC.sessionSave, state) as Promise<void>,
    load: () => ipcRenderer.invoke(IPC.sessionLoad) as Promise<SessionState | null>,
    clear: () => ipcRenderer.invoke(IPC.sessionClear) as Promise<void>
  },
  events: {
    onCommand: (cb: (command: BrowserCommand) => void) => on<[BrowserCommand]>(IPC.command, cb),
    onOpenUrl: (cb: (url: string) => void) => on<[string]>(IPC.openUrl, cb),
    onToast: (cb: (message: string) => void) => on<[string]>(IPC.toast, cb),
    onTheme: (cb) => on<[{ effective: 'light' | 'dark'; systemDark: boolean }]>(IPC.themeChanged, cb),
    onShowQr: (cb) => on<[QrRequest]>(IPC.showQr, cb),
    onOpenPdf: (cb) => on<[PdfOpenPayload]>(IPC.openPdf, cb),
    onPasskeyRequest: (cb) => on<[PasskeyRequestPayload]>(IPC.passkeyRequest, cb)
  }
}

contextBridge.exposeInMainWorld('liuguang', api)