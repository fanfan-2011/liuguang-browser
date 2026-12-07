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
  PdfPrintInput,
  PdfPrinter,
  PdfPrintResult,
  PdfSaveInput,
  PdfSaveResult,
  PermissionRequestPayload,
  QrRequest,
  PdfOpenPayload,
  SessionState,
  Settings,
  SiteInfo,
  TabSnapshot,
  TranslateDetectResult,
  TranslateTextResult
} from './types'

export type Unsubscribe = () => void

export interface LiuguangApi {
  app: {
    info(): Promise<AppInfo>
    startupUrls(): Promise<string[]>
    openExternal(url: string): Promise<void>
    showItem(path: string): Promise<void>
    openPath(path: string): Promise<string>
    quit(): Promise<void>
    writeClipboard(text: string): Promise<void>
    readClipboard(): Promise<string>
    saveQrImage(dataUrl: string): Promise<string>
    chooseDirectory(title?: string): Promise<string | null>
    openSettingsPage(page: 'defaultapps' | 'signinoptions'): Promise<void>
  }
  window: {
    getState(): Promise<{ maximized: boolean; fullscreen: boolean }>
    toggleMaximize(): Promise<void>
    minimize(): Promise<void>
    close(): Promise<void>
    toggleFullscreen(): Promise<void>
    onStateChanged(cb: (state: { maximized: boolean; fullscreen: boolean }) => void): Unsubscribe
  }
  settings: {
    get(): Promise<Settings>
    update(patch: Partial<Settings>): Promise<Settings>
    onChanged(cb: (settings: Settings) => void): Unsubscribe
  }
  bookmarks: {
    list(): Promise<BookmarkNode[]>
    create(input: BookmarkInput): Promise<BookmarkNode>
    update(id: string, patch: BookmarkPatch): Promise<BookmarkNode>
    remove(id: string): Promise<void>
    reorder(items: { id: string; parentId: string | null; order: number }[]): Promise<void>
    importHtml(): Promise<{ imported: number; cancelled: boolean }>
    exportHtml(): Promise<{ path?: string; cancelled: boolean }>
    onChanged(cb: (items: BookmarkNode[]) => void): Unsubscribe
  }
  history: {
    query(query?: HistoryQuery): Promise<HistoryResult>
    add(input: { url: string; title: string }): Promise<void>
    remove(id: string): Promise<void>
    clear(range: HistoryRange): Promise<void>
    onChanged(cb: () => void): Unsubscribe
  }
  downloads: {
    list(): Promise<DownloadItemState[]>
    pause(id: string): Promise<void>
    resume(id: string): Promise<void>
    cancel(id: string): Promise<void>
    open(id: string): Promise<void>
    show(id: string): Promise<void>
    remove(id: string): Promise<void>
    deleteFile(id: string): Promise<void>
    clear(): Promise<void>
    onChanged(cb: (event: DownloadEvent) => void): Unsubscribe
  }
  loginRecords: {
    status(): Promise<LoginRecordStatus>
    list(): Promise<LoginRecordSite[]>
    remove(site: string): Promise<LoginRecordStatus>
    clear(): Promise<LoginRecordStatus>
  }
  passwords: {
    list(): Promise<PasswordPublic[]>
    match(origin: string): Promise<PasswordPublic[]>
    save(input: PasswordInput): Promise<PasswordPublic>
    remove(id: string): Promise<void>
    reveal(id: string): Promise<{ username: string; password: string }>
    copy(id: string, field: 'username' | 'password'): Promise<void>
    setNeverSave(origin: string, never: boolean): Promise<void>
    vaultStatus(): Promise<PasswordVaultStatus>
    setupVault(password: string): Promise<PasswordVaultStatus>
    unlockVault(password: string): Promise<PasswordVaultStatus>
    lockVault(): Promise<PasswordVaultStatus>
    onChanged(cb: () => void): Unsubscribe
  }
  extensions: {
    list(): Promise<ExtensionInfo[]>
    importArchive(): Promise<ExtensionImportResult>
    importFolder(): Promise<ExtensionImportResult>
    setEnabled(key: string, enabled: boolean): Promise<ExtensionInfo[]>
    setPinned(key: string, pinned: boolean): Promise<ExtensionInfo[]>
    setShortcut(key: string, accelerator: string): Promise<ExtensionInfo[]>
    remove(key: string): Promise<ExtensionInfo[]>
    activate(key: string): Promise<void>
    openOptions(key: string): Promise<void>
    reveal(key: string): Promise<void>
    openFolder(): Promise<void>
    setDeveloperMode(enabled: boolean): Promise<ExtensionInfo[]>
    getDeveloperMode(): Promise<boolean>
    onChanged(cb: (items: ExtensionInfo[]) => void): Unsubscribe
  }
  site: {
    info(url: string): Promise<SiteInfo>
    clearData(origin: string): Promise<void>
    setPermission(origin: string, permission: string, setting: 'allow' | 'block'): Promise<void>
    onPermissionRequest(cb: (payload: PermissionRequestPayload) => void): Unsubscribe
    respondPermission(requestId: string, allow: boolean, remember: boolean): Promise<void>
  }
  translate: {
    texts(texts: string[], target: string): Promise<TranslateTextResult>
    detect(text: string, target: string): Promise<TranslateDetectResult>
  }
  pdf: {
    load(source: string): Promise<PdfLoadResult>
    save(input: PdfSaveInput): Promise<PdfSaveResult | null>
    printers(): Promise<PdfPrinter[]>
    print(input: PdfPrintInput): Promise<PdfPrintResult>
  }
  passkey: {
    respond(requestId: string, credentialId: string | null): Promise<void>
  }
  privacy: {
    clear(kind: 'history' | 'cookies' | 'cache' | 'all'): Promise<void>
  }
  session: {
    save(state: { tabs: TabSnapshot[]; activeId: string | null; closed: TabSnapshot[] }): Promise<void>
    load(): Promise<SessionState | null>
    clear(): Promise<void>
  }
  events: {
    onCommand(cb: (command: BrowserCommand) => void): Unsubscribe
    onOpenUrl(cb: (url: string) => void): Unsubscribe
    onToast(cb: (message: string) => void): Unsubscribe
    onTheme(cb: (theme: { effective: 'light' | 'dark'; systemDark: boolean }) => void): Unsubscribe
    onShowQr(cb: (payload: QrRequest) => void): Unsubscribe
    onOpenPdf(cb: (payload: PdfOpenPayload) => void): Unsubscribe
    onPasskeyRequest(cb: (payload: PasskeyRequestPayload) => void): Unsubscribe
  }
}

declare global {
  interface Window {
    liuguang: LiuguangApi
  }
}
