import type {
  AppInfo,
  BookmarkNode,
  DownloadItemState,
  ExtensionInfo,
  InternalRoute,
  PasswordVaultStatus,
  PasskeyRequestPayload,
  PdfOpenPayload,
  PermissionRequestPayload,
  QrRequest,
  Settings,
  TabSnapshot
} from '@shared/types'

export interface TabState extends TabSnapshot {
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  secure: boolean
  error?: string
  crashed?: boolean
  sourceLanguage?: string
  translated?: boolean
  translating?: boolean
}

export interface WebviewLike extends HTMLElement {
  getURL(): string
  getTitle(): string
  canGoBack(): boolean
  canGoForward(): boolean
  goBack(): void
  goForward(): void
  reload(): void
  stop(): void
  loadURL(url: string): Promise<void>
  getZoomFactor(): number
  setZoomFactor(factor: number): void
  findInPage(text: string, options?: { forward?: boolean; findNext?: boolean }): number
  stopFindInPage(action: 'clearSelection' | 'keepSelection' | 'activateSelection'): void
  openDevTools(): void
  closeDevTools(): void
  isDevToolsOpened(): boolean
  print(options?: Record<string, unknown>): void
  send(channel: string, ...args: unknown[]): void
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>
  getWebContentsId(): number
}

export interface FindState {
  open: boolean
  query: string
  active: number
  matches: number
}

export type VaultPromptMode = 'setup' | 'unlock'

export interface PasswordPromptData {
  origin: string
  url: string
  username: string
  password: string
  mode?: 'save' | 'update'
}

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

export interface ToastItem {
  id: number
  message: string
}

export interface BrowserContextValue {
  ready: boolean
  tabs: TabState[]
  activeId: string | null
  activeTab: TabState | null
  closedCount: number
  settings: Settings
  appInfo: AppInfo | null
  theme: 'light' | 'dark'
  bookmarks: BookmarkNode[]
  focusSignal: number
  toastList: ToastItem[]
  confirmState: (ConfirmOptions & { resolve: (value: boolean) => void }) | null
  passwordPrompt: PasswordPromptData | null
  vaultPrompt: VaultPromptMode | null
  vaultStatus: PasswordVaultStatus | null
  permissionPrompt: PermissionRequestPayload | null
  find: FindState
  qrRequest: QrRequest | null
  passkeyRequest: PasskeyRequestPayload | null
  newTab(): void
  openUrl(url: string, options?: { background?: boolean }): void
  openInternal(route: InternalRoute, forceNew?: boolean): void
  openPdf(payload: PdfOpenPayload): void
  navigate(input: string): void
  activateTab(id: string): void
  closeTab(id: string): void
  closeOtherTabs(id: string): void
  restoreClosed(): void
  moveTab(id: string, toIndex: number): void
  updateTab(id: string, patch: Partial<TabState>): void
  reload(): void
  stop(): void
  goBack(): void
  goForward(): void
  goHome(): void
  zoom(delta: number): void
  resetZoom(): void
  focusAddress(): void
  toggleBookmarksBar(): void
  toggleBookmark(): Promise<void>
  refreshBookmarks(): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<void>
  toast(message: string): void
  confirm(options: ConfirmOptions): Promise<boolean>
  resolveConfirm(value: boolean): void
  registerWebview(id: string, element: WebviewLike | null): void
  webviewFor(id: string): WebviewLike | undefined
  openFind(): void
  closeFind(): void
  findText(text: string, forward?: boolean): void
  setFindResult(tabId: string, active: number, matches: number): void
  handlePasswordCapture(payload: PasswordPromptData): void
  savePassword(): Promise<void>
  neverSavePassword(): Promise<void>
  dismissPasswordPrompt(): void
  openVaultPrompt(mode?: VaultPromptMode): Promise<void>
  closeVaultPrompt(): void
  refreshVaultStatus(): Promise<void>
  setupVault(password: string): Promise<void>
  unlockVault(password: string): Promise<void>
  lockVault(): Promise<void>
  respondPermission(allow: boolean, remember: boolean): Promise<void>
  openExternal(url: string): Promise<void>
  showQr(url: string, title?: string): void
  closeQr(): void
  respondPasskey(credentialId: string | null): Promise<void>
  chooseDirectory(title?: string): Promise<string | null>
  privacyClear(kind: 'history' | 'cookies' | 'cache' | 'all'): Promise<void>
  toggleFullscreen(): Promise<void>
  downloads: DownloadItemState[]
  refreshDownloads(): Promise<void>
  extensions: ExtensionInfo[]
  refreshExtensions(): Promise<void>
}