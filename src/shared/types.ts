import type { InternalRoute } from './constants'

export type { InternalRoute }

export type ThemeSetting = 'system' | 'light' | 'dark'
export type Accent = 'aurora' | 'ocean' | 'forest' | 'sunset' | 'rose'
export type SearchEngineId = 'bing' | 'baidu' | 'google' | 'duckduckgo' | 'custom'
export type StartupMode = 'newtab' | 'restore'
export type PermissionSetting = 'allow' | 'block'
export type DownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted'

export interface ClearOnExitSettings {
  history: boolean
  cookies: boolean
  cache: boolean
}

export interface Settings {
  schemaVersion: 1
  theme: ThemeSetting
  accent: Accent
  searchEngine: SearchEngineId
  customSearchUrl: string
  homepage: string
  startup: StartupMode
  bookmarksBarVisible: boolean
  downloadDir: string
  askDownloadPath: boolean
  savePasswords: boolean
  autofillPasswords: boolean
  clearOnExit: ClearOnExitSettings
  neverSavePasswords: string[]
  uiScale: number
  translateEnabled: boolean
  translateTarget: string
  downloadsButtonVisible: boolean
  pdfOpenInViewer: boolean
  loginRecordsEnabled: boolean
}

export interface BookmarkNode {
  id: string
  type: 'url' | 'folder'
  title: string
  url?: string
  parentId: string | null
  order: number
  createdAt: number
  updatedAt: number
}

export interface HistoryEntry {
  id: string
  url: string
  title: string
  firstVisit: number
  lastVisit: number
  visitCount: number
}

export interface DownloadItemState {
  id: string
  url: string
  filename: string
  savePath: string
  state: DownloadState
  totalBytes: number
  receivedBytes: number
  startedAt: number
  endedAt?: number
  paused: boolean
  canResume: boolean
  mimeType: string
  error?: string
}

export interface PasswordInput {
  origin: string
  username: string
  password: string
  url?: string
}

export interface PermissionEntry {
  origin: string
  permission: string
  setting: PermissionSetting
  updatedAt: number
}

export interface PasswordPublic {
  id: string
  origin: string
  username: string
  createdAt: number
  updatedAt: number
}

export interface PasswordVaultStatus {
  mode: 'portable' | 'system'
  hasVault: boolean
  unlocked: boolean
  legacyCount: number
  storagePath: string
}

export interface LoginRecordSite {
  site: string
  cookieCount: number
  sessionCount: number
  updatedAt: number
}

export interface LoginRecordStatus {
  portable: boolean
  enabled: boolean
  siteCount: number
  cookieCount: number
  sessionCount: number
  updatedAt: number
  storagePath: string
  lastError: string | null
}

export interface SiteInfo {
  url: string
  origin: string
  host: string
  protocol: string
  secure: boolean
  internal: boolean
  cookieCount: number
  permissions: { permission: string; setting: PermissionSetting | 'ask' }[]
}

export interface TabSnapshot {
  id: string
  kind: 'web' | 'internal'
  route?: string
  url: string
  title: string
  favicon?: string
  zoom: number
}

export interface SessionState {
  tabs: TabSnapshot[]
  activeId: string | null
  closed: TabSnapshot[]
  savedAt: number
}

export interface SearchEngine {
  id: SearchEngineId
  name: string
  url: string
}

export interface AppInfo {
  version: string
  electron: string
  chromium: string
  node: string
  platform: string
  userData: string
  portable: boolean
  contentPreloadUrl: string
  downloads: string
  locale: string
  capabilities: AppCapabilities
}

export interface AppCapabilities {
  passkey: boolean
  pdfViewer: boolean
  platformAuthenticator: boolean
  extensions: boolean
}

export type ExtensionSource = 'folder' | 'zip' | 'crx'

export interface ExtensionCommandInfo {
  id: string
  label: string
  accelerator: string
  supported: boolean
}

export interface ExtensionShortcutInfo {
  command: 'activate'
  label: string
  accelerator: string
  scope: 'browser'
}

export interface ExtensionInfo {
  key: string
  id: string
  name: string
  version: string
  description: string
  manifestVersion: number
  iconDataUrl: string
  enabled: boolean
  pinned: boolean
  source: ExtensionSource
  path: string
  installedAt: number
  updatedAt: number
  permissions: string[]
  hostPermissions: string[]
  homepageUrl: string
  popupPath: string
  optionsPath: string
  hasPopup: boolean
  hasOptions: boolean
  commands: ExtensionCommandInfo[]
  shortcut: string
  error: string
}

export interface ExtensionImportResult {
  canceled: boolean
  info?: ExtensionInfo
  replaced?: boolean
}

export interface PermissionRequestPayload {
  requestId: string
  origin: string
  host: string
  permission: string
}

export type BrowserCommand =
  | 'new-tab'
  | 'close-tab'
  | 'restore-tab'
  | 'focus-address'
  | 'reload'
  | 'stop'
  | 'back'
  | 'forward'
  | 'home'
  | 'find'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'print'
  | 'devtools'
  | 'open-settings'
  | 'open-history'
  | 'open-downloads'
  | 'open-bookmarks'
  | 'open-passwords'
  | 'open-extensions'
  | 'toggle-bookmarks-bar'
  | 'fullscreen'
  | 'next-tab'
  | 'prev-tab'
  | 'tab-1'
  | 'tab-2'
  | 'tab-3'
  | 'tab-4'
  | 'tab-5'
  | 'tab-6'
  | 'tab-7'
  | 'tab-8'
  | 'tab-9'

export interface DownloadEvent {
  type: 'upsert' | 'remove' | 'clear'
  item?: DownloadItemState
  id?: string
}

export interface TranslateTextResult {
  translations: string[]
  detectedLanguage?: string
}

export interface TranslateDetectResult {
  language: string
  confidence?: number
}

export interface QrRequest {
  url: string
  title?: string
}

export interface PdfOpenPayload {
  source: string
  title?: string
  replaceActive?: boolean
}

export interface PdfLoadResult {
  bytes: Uint8Array
  fileName: string
  size: number
  contentType: string
  localPath?: string
}

export interface PdfSaveInput {
  source: string
  bytes: Uint8Array
  fileName: string
  saveAs: boolean
}

export interface PdfSaveResult {
  path: string
}

export type PdfPrintPaperSize = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal' | 'Tabloid'
export type PdfPrintPageMode = 'all' | 'odd' | 'even' | 'custom'
export type PdfPrintColor = 'color' | 'monochrome'
export type PdfPrintDuplex = 'simplex' | 'shortEdge' | 'longEdge'
export type PdfPrintScaleMode = 'fit' | 'actual' | 'custom'

export interface PdfPrinter {
  name: string
  displayName: string
  isDefault: boolean
}

export interface PdfPrintOptions {
  printer: string
  copies: number
  color: PdfPrintColor
  landscape: boolean
  duplexMode: PdfPrintDuplex
  paperSize: PdfPrintPaperSize
  pagesPerSheet: number
  scaleMode: PdfPrintScaleMode
  scale: number
  systemDialog: boolean
}

export interface PdfPrintInput {
  html: string
  options: PdfPrintOptions
}

export interface PdfPrintResult {
  success: boolean
  canceled?: boolean
  message?: string
}

export interface PasskeyAccountPublic {
  credentialId: string
  name?: string
  displayName?: string
  userHandle?: string
}

export interface PasskeyRequestPayload {
  requestId: string
  rpId: string
  accounts: PasskeyAccountPublic[]
}

export type SettingsPageId = 'defaultapps' | 'signinoptions'

export type HistoryRange = 'hour' | 'day' | 'week' | 'all'

export interface HistoryQuery {
  q?: string
  limit?: number
  offset?: number
}

export interface HistoryResult {
  items: HistoryEntry[]
  total: number
}

export interface BookmarkInput {
  type: 'url' | 'folder'
  title: string
  url?: string
  parentId: string | null
}

export interface BookmarkPatch {
  title?: string
  url?: string
  parentId?: string | null
  order?: number
}
