import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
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
  SessionState,
  Settings,
  TabSnapshot
} from '@shared/types'
import { INTERNAL_ROUTES, INTERNAL_TITLES } from '@shared/constants'
import { classifyInput, displayHost, isInternalUrl, isSecureUrl, isWebUrl, safeOrigin } from '@shared/url'
import { buildPdfInternalUrl, isPdfUrl, parsePdfInternalUrl, pdfFileName } from '@shared/pdf'
import { resolveTheme, ACCENTS } from '@shared/theme'
import type {
  BrowserContextValue,
  ConfirmOptions,
  FindState,
  PasswordPromptData,
  TabState,
  ToastItem,
  VaultPromptMode,
  WebviewLike
} from './types'

const DEFAULT_SETTINGS: Settings = {
  schemaVersion: 1,
  theme: 'system',
  accent: 'aurora',
  searchEngine: 'bing',
  customSearchUrl: 'https://www.bing.com/search?q=%s',
  homepage: 'dsh://internal/newtab',
  startup: 'restore',
  bookmarksBarVisible: true,
  downloadDir: '',
  askDownloadPath: false,
  savePasswords: true,
  autofillPasswords: true,
  clearOnExit: { history: false, cookies: false, cache: false },
  neverSavePasswords: [],
  uiScale: 1,
  translateEnabled: true,
  translateTarget: 'auto',
  downloadsButtonVisible: true,
  pdfOpenInViewer: true,
  loginRecordsEnabled: true
}

const BrowserContext = createContext<BrowserContextValue | null>(null)

let seed = 0
function nextId(prefix: string): string {
  seed += 1
  return prefix + '-' + Date.now().toString(36) + '-' + seed
}

function validZoom(value: number | undefined): number {
  if (!value || !Number.isFinite(value)) return 1
  return Math.min(3, Math.max(0.25, value))
}

function makeWebTab(url: string, title?: string): TabState {
  return {
    id: nextId('tab'),
    kind: 'web',
    url,
    title: title || displayHost(url) || url,
    zoom: 1,
    loading: true,
    canGoBack: false,
    canGoForward: false,
    secure: isSecureUrl(url)
  }
}

function makeInternalTab(route: InternalRoute, url?: string, title?: string): TabState {
  return {
    id: nextId('tab'),
    kind: 'internal',
    route,
    url: url || 'dsh://internal/' + route,
    title: title || INTERNAL_TITLES[route],
    zoom: 1,
    loading: false,
    canGoBack: false,
    canGoForward: false,
    secure: true
  }
}

function routeOf(url: string): InternalRoute {
  if (!url.startsWith('dsh://')) return 'newtab'
  const raw = url === 'dsh://newtab' ? 'newtab' : url.replace('dsh://internal/', '').split(/[/?#]/)[0]
  return INTERNAL_ROUTES.includes(raw as InternalRoute) ? (raw as InternalRoute) : 'newtab'
}

function toSnapshot(tab: TabState): TabSnapshot {
  return {
    id: tab.id,
    kind: tab.kind,
    route: tab.route,
    url: tab.url,
    title: tab.title,
    favicon: tab.favicon,
    zoom: tab.zoom
  }
}

function fromSnapshot(snapshot: TabSnapshot): TabState | null {
  if (snapshot.kind === 'web' && isWebUrl(snapshot.url)) {
    const tab = makeWebTab(snapshot.url, snapshot.title)
    return {
      ...tab,
      id: snapshot.id,
      favicon: snapshot.favicon,
      zoom: validZoom(snapshot.zoom),
      secure: isSecureUrl(snapshot.url)
    }
  }
  if (snapshot.kind === 'internal') {
    const route = INTERNAL_ROUTES.includes(snapshot.route as InternalRoute)
      ? (snapshot.route as InternalRoute)
      : 'newtab'
    const url = route === 'pdf' && parsePdfInternalUrl(snapshot.url) ? snapshot.url : undefined
    return {
      ...makeInternalTab(route, url, snapshot.title),
      id: snapshot.id,
      title: snapshot.title || INTERNAL_TITLES[route]
    }
  }
  return null
}

function clampZoom(value: number): number {
  return Math.min(3, Math.max(0.25, Math.round(value * 100) / 100))
}

export function BrowserProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [ready, setReady] = useState(false)
  const [tabs, setTabs] = useState<TabState[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [closed, setClosed] = useState<TabSnapshot[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [bookmarks, setBookmarks] = useState<BookmarkNode[]>([])
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [focusSignal, setFocusSignal] = useState(0)
  const [toastList, setToastList] = useState<ToastItem[]>([])
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & { resolve: (value: boolean) => void }) | null>(null)
  const [passwordPrompt, setPasswordPrompt] = useState<PasswordPromptData | null>(null)
  const [vaultPrompt, setVaultPrompt] = useState<VaultPromptMode | null>(null)
  const [vaultStatus, setVaultStatus] = useState<PasswordVaultStatus | null>(null)
  const pendingCaptureRef = useRef<PasswordPromptData | null>(null)
  const captureHandlerRef = useRef<(payload: PasswordPromptData) => void>(() => undefined)
  const [permissionQueue, setPermissionQueue] = useState<PermissionRequestPayload[]>([])
  const [find, setFind] = useState<FindState>({ open: false, query: '', active: 0, matches: 0 })
  const [downloads, setDownloads] = useState<DownloadItemState[]>([])
  const [extensions, setExtensions] = useState<ExtensionInfo[]>([])
  const [qrRequest, setQrRequest] = useState<QrRequest | null>(null)
  const [passkeyRequest, setPasskeyRequest] = useState<PasskeyRequestPayload | null>(null)

  const webviews = useRef(new Map<string, WebviewLike>())
  const tabsRef = useRef<TabState[]>([])
  const activeIdRef = useRef<string | null>(null)
  const closedRef = useRef<TabSnapshot[]>([])
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS)
  const bookmarksRef = useRef<BookmarkNode[]>([])
  const hydrated = useRef(false)
  const saveTimer = useRef<number | undefined>(undefined)
  const toastSeed = useRef(0)
  const quitSaveHandler = useRef<(() => void) | null>(null)

  tabsRef.current = tabs
  activeIdRef.current = activeId
  closedRef.current = closed
  settingsRef.current = settings
  bookmarksRef.current = bookmarks

  const activeTab = useMemo(() => tabs.find((tab) => tab.id === activeId) ?? null, [tabs, activeId])

  const toast = useCallback((message: string) => {
    toastSeed.current += 1
    const id = toastSeed.current
    setToastList((list) => [...list.slice(-2), { id, message }])
    window.setTimeout(() => {
      setToastList((list) => list.filter((item) => item.id !== id))
    }, 3400)
  }, [])

  const updateTab = useCallback((id: string, patch: Partial<TabState>) => {
    setTabs((list) =>
      list.map((tab) => {
        if (tab.id !== id) return tab
        // A webview that is being replaced by an internal PDF tab can emit a final
        // navigate/stop event after the replacement. Never let that stale web URL
        // overwrite the internal viewer's own url/title.
        if (tab.kind === 'internal' && tab.route === 'pdf' && patch.url && !patch.url.startsWith('dsh://')) return tab
        return { ...tab, ...patch }
      })
    )
  }, [])

  const patchActive = useCallback((patch: Partial<TabState>) => {
    const id = activeIdRef.current
    if (id) updateTab(id, patch)
  }, [updateTab])

  const refreshBookmarks = useCallback(async () => {
    try {
      setBookmarks(await window.liuguang.bookmarks.list())
    } catch {
      // keep the previous list
    }
  }, [])

  const refreshDownloads = useCallback(async () => {
    try {
      setDownloads(await window.liuguang.downloads.list())
    } catch {
      // ignore
    }
  }, [])

  const refreshExtensions = useCallback(async () => {
    try {
      setExtensions(await window.liuguang.extensions.list())
    } catch {
      // keep the previous list
    }
  }, [])

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    try {
      const next = await window.liuguang.settings.update(patch)
      setSettings(next)
    } catch (error) {
      toast(error instanceof Error ? error.message : '设置保存失败')
    }
  }, [toast])

  const toggleBookmarksBar = useCallback(() => {
    void updateSettings({ bookmarksBarVisible: !settingsRef.current.bookmarksBarVisible })
  }, [updateSettings])

  const focusAddress = useCallback(() => {
    setFocusSignal((value) => value + 1)
  }, [])

  const openInternal = useCallback((route: InternalRoute, forceNew = false) => {
    if (route !== 'newtab' && !forceNew) {
      const existing = tabsRef.current.find((tab) => tab.kind === 'internal' && tab.route === route)
      if (existing) {
        setActiveId(existing.id)
        return
      }
    }
    const tab = makeInternalTab(route)
    const next = [...tabsRef.current, tab]
    setTabs(next)
    setActiveId(tab.id)
  }, [])

  const openPdf = useCallback((payload: PdfOpenPayload) => {
    if (!payload.source) return
    const url = buildPdfInternalUrl(payload.source, payload.title)
    const title = payload.title || pdfFileName(payload.source)
    const list = tabsRef.current
    const target = payload.replaceActive ? list.find((tab) => tab.id === activeIdRef.current) : undefined
    if (target) {
      const replacement: TabState = { ...makeInternalTab('pdf', url, title), id: target.id }
      setTabs((current) => current.map((tab) => (tab.id === target.id ? replacement : tab)))
      setActiveId(target.id)
      return
    }
    const tab = makeInternalTab('pdf', url, title)
    setTabs([...list, tab])
    setActiveId(tab.id)
  }, [])

  const openUrl = useCallback((url: string, options?: { background?: boolean }) => {
    if (isInternalUrl(url)) {
      const pdf = parsePdfInternalUrl(url)
      if (pdf && routeOf(url) === 'pdf') {
        openPdf({ ...pdf, replaceActive: false })
        return
      }
      openInternal(routeOf(url))
      return
    }
    if (!isWebUrl(url)) {
      toast('仅支持打开 http 或 https 网页')
      return
    }
    if (settingsRef.current.pdfOpenInViewer && isPdfUrl(url)) {
      openPdf({ source: url, title: pdfFileName(url), replaceActive: false })
      return
    }
    const tab = makeWebTab(url)
    const next = [...tabsRef.current, tab]
    setTabs(next)
    if (!options?.background) setActiveId(tab.id)
  }, [openInternal, openPdf, toast])

  const newTab = useCallback(() => {
    openInternal('newtab', true)
    window.setTimeout(focusAddress, 40)
  }, [focusAddress, openInternal])

  const openExternal = useCallback(async (url: string) => {
    try {
      await window.liuguang.app.openExternal(url)
    } catch {
      toast('无法用系统默认程序打开')
    }
  }, [toast])

  const showQr = useCallback((url: string, title?: string) => setQrRequest({ url, title }), [])
  const closeQr = useCallback(() => setQrRequest(null), [])

  const respondPasskey = useCallback(async (credentialId: string | null) => {
    const request = passkeyRequest
    setPasskeyRequest(null)
    if (!request) return
    try {
      await window.liuguang.passkey.respond(request.requestId, credentialId)
    } catch {
      // the page will fall back to its own error handling
    }
  }, [passkeyRequest])

  const navigateActive = useCallback((url: string) => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active) {
      openUrl(url)
      return
    }
    if (settingsRef.current.pdfOpenInViewer && isPdfUrl(url)) {
      openPdf({ source: url, title: pdfFileName(url), replaceActive: true })
      return
    }
    if (active.kind === 'internal') {
      const converted: TabState = {
        ...makeWebTab(url),
        id: active.id
      }
      setTabs((list) => list.map((tab) => (tab.id === active.id ? converted : tab)))
      return
    }
    updateTab(active.id, {
      url,
      title: displayHost(url) || url,
      loading: true,
      error: undefined,
      crashed: false,
      secure: isSecureUrl(url)
    })
    const webview = webviews.current.get(active.id)
    if (webview) {
      void webview.loadURL(url).catch(() => {
        updateTab(active.id, { loading: false, error: '无法加载该页面' })
      })
    }
  }, [openUrl, updateTab])

  const navigate = useCallback((input: string) => {
    const current = settingsRef.current
    const result = classifyInput(input, current.searchEngine, current.customSearchUrl)
    if (!result) return
    if (result.kind === 'blocked') {
      toast('出于安全考虑，已拦截该地址')
      return
    }
    if (result.kind === 'internal') {
      const pdf = parsePdfInternalUrl(result.url)
      if (pdf && routeOf(result.url) === 'pdf') {
        openPdf({ ...pdf, replaceActive: true })
        return
      }
      openInternal(routeOf(result.url), routeOf(result.url) === 'newtab')
      return
    }
    navigateActive(result.url)
  }, [navigateActive, openInternal, openPdf, toast])

  const activateTab = useCallback((id: string) => {
    setActiveId(id)
    window.setTimeout(() => webviews.current.get(id)?.focus(), 0)
  }, [])

  const closeTab = useCallback((id: string) => {
    const list = tabsRef.current
    const index = list.findIndex((tab) => tab.id === id)
    if (index < 0) return
    const closing = list[index]
    setClosed((previous) => [...previous, toSnapshot(closing)].slice(-20))
    const next = list.filter((tab) => tab.id !== id)
    if (next.length === 0) {
      const blank = makeInternalTab('newtab')
      setTabs([blank])
      setActiveId(blank.id)
      return
    }
    setTabs(next)
    if (activeIdRef.current === id) {
      const nextIndex = Math.min(index, next.length - 1)
      setActiveId(next[nextIndex].id)
    }
  }, [])

  const closeOtherTabs = useCallback((id: string) => {
    const target = tabsRef.current.find((tab) => tab.id === id)
    if (!target) return
    const others = tabsRef.current.filter((tab) => tab.id !== id)
    if (others.length) {
      setClosed((previous) => [...previous, ...others.map(toSnapshot)].slice(-20))
    }
    setTabs([target])
    setActiveId(target.id)
  }, [])

  const restoreClosed = useCallback(() => {
    const snapshot = closedRef.current[closedRef.current.length - 1]
    if (!snapshot) {
      toast('没有可恢复的标签页')
      return
    }
    setClosed((previous) => previous.slice(0, -1))
    const tab = fromSnapshot(snapshot)
    if (!tab) return
    setTabs((list) => [...list, tab])
    setActiveId(tab.id)
  }, [toast])

  const moveTab = useCallback((id: string, toIndex: number) => {
    setTabs((list) => {
      const from = list.findIndex((tab) => tab.id === id)
      if (from < 0) return list
      const next = list.slice()
      const [tab] = next.splice(from, 1)
      next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, tab)
      return next
    })
  }, [])

  const reload = useCallback(() => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    webviews.current.get(active.id)?.reload()
  }, [])

  const stop = useCallback(() => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    webviews.current.get(active.id)?.stop()
    updateTab(active.id, { loading: false })
  }, [updateTab])

  const goBack = useCallback(() => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    const webview = webviews.current.get(active.id)
    if (webview?.canGoBack()) webview.goBack()
  }, [])

  const goForward = useCallback(() => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    const webview = webviews.current.get(active.id)
    if (webview?.canGoForward()) webview.goForward()
  }, [])

  const goHome = useCallback(() => {
    navigate(settingsRef.current.homepage)
  }, [navigate])

  const zoom = useCallback((delta: number) => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    const webview = webviews.current.get(active.id)
    const current = webview?.getZoomFactor() ?? active.zoom
    const next = clampZoom(current + delta)
    webview?.setZoomFactor(next)
    updateTab(active.id, { zoom: next })
  }, [updateTab])

  const resetZoom = useCallback(() => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    webviews.current.get(active.id)?.setZoomFactor(1)
    updateTab(active.id, { zoom: 1 })
  }, [updateTab])

  const openFind = useCallback(() => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    setFind((state) => ({ ...state, open: true }))
  }, [])

  const closeFind = useCallback(() => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (active?.kind === 'web') {
      webviews.current.get(active.id)?.stopFindInPage('clearSelection')
    }
    setFind({ open: false, query: '', active: 0, matches: 0 })
  }, [])

  const findText = useCallback((text: string, forward = true) => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') return
    const webview = webviews.current.get(active.id)
    setFind((state) => ({ ...state, query: text }))
    if (!webview) return
    if (!text) {
      webview.stopFindInPage('clearSelection')
      setFind((state) => ({ ...state, active: 0, matches: 0 }))
      return
    }
    webview.findInPage(text, { forward, findNext: true })
  }, [])

  const setFindResult = useCallback((tabId: string, active: number, matches: number) => {
    if (tabId !== activeIdRef.current) return
    setFind((state) => ({ ...state, active, matches }))
  }, [])

  const registerWebview = useCallback((id: string, element: WebviewLike | null) => {
    if (element) webviews.current.set(id, element)
    else webviews.current.delete(id)
  }, [])

  const webviewFor = useCallback((id: string) => webviews.current.get(id), [])

  const toggleBookmark = useCallback(async () => {
    const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
    if (!active || active.kind !== 'web') {
      toast('只有网页可以添加到收藏夹')
      return
    }
    const existing = bookmarksRef.current.find((item) => item.type === 'url' && item.url === active.url)
    try {
      if (existing) {
        await window.liuguang.bookmarks.remove(existing.id)
        toast('已从收藏夹移除')
      } else {
        await window.liuguang.bookmarks.create({
          type: 'url',
          title: active.title || active.url,
          url: active.url,
          parentId: null
        })
        toast('已添加到收藏夹')
      }
    } catch {
      toast('收藏操作失败')
    }
  }, [toast])

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState((previous) => {
        previous?.resolve(false)
        return { ...options, resolve }
      })
    })
  }, [])

  const resolveConfirm = useCallback((value: boolean) => {
    setConfirmState((previous) => {
      previous?.resolve(value)
      return null
    })
  }, [])

  const chooseDirectory = useCallback(async (title?: string) => {
    try {
      return await window.liuguang.app.chooseDirectory(title)
    } catch {
      return null
    }
  }, [])

  const privacyClear = useCallback(async (kind: 'history' | 'cookies' | 'cache' | 'all') => {
    try {
      await window.liuguang.privacy.clear(kind)
      toast('清理完成')
    } catch {
      toast('清理失败')
    }
  }, [toast])

  const toggleFullscreen = useCallback(async () => {
    try {
      await window.liuguang.window.toggleFullscreen()
    } catch {
      // ignore
    }
  }, [])

  const refreshVaultStatus = useCallback(async () => {
    try {
      setVaultStatus(await window.liuguang.passwords.vaultStatus())
    } catch {
      // vault status is optional
    }
  }, [])

  const openVaultPrompt = useCallback(async (mode?: VaultPromptMode) => {
    try {
      const status = await window.liuguang.passwords.vaultStatus()
      setVaultStatus(status)
      if (status.mode !== 'portable') return
      setVaultPrompt(mode ?? (status.hasVault ? 'unlock' : 'setup'))
    } catch {
      toast('无法读取密码库状态')
    }
  }, [toast])

  const closeVaultPrompt = useCallback(() => {
    pendingCaptureRef.current = null
    setVaultPrompt(null)
  }, [])

  const setupVault = useCallback(async (password: string) => {
    const status = await window.liuguang.passwords.setupVault(password)
    setVaultStatus(status)
    setVaultPrompt(null)
    toast('主密码已设置，便携版密码库已解锁')
    window.dispatchEvent(new CustomEvent('liuguang:vault-unlocked'))
    const pending = pendingCaptureRef.current
    if (pending) {
      pendingCaptureRef.current = null
      window.setTimeout(() => captureHandlerRef.current(pending), 0)
    }
    const prompt = passwordPrompt
    if (prompt) {
      try {
        await window.liuguang.passwords.save({
          origin: prompt.origin,
          username: prompt.username,
          password: prompt.password,
          url: prompt.url
        })
        setPasswordPrompt(null)
        toast(prompt.mode === 'update' ? '密码已更新' : '密码已保存')
      } catch {
        // keep the save prompt so the user can retry
      }
    }
  }, [passwordPrompt, toast])

  const unlockVault = useCallback(async (password: string) => {
    const status = await window.liuguang.passwords.unlockVault(password)
    setVaultStatus(status)
    setVaultPrompt(null)
    toast('密码库已解锁')
    window.dispatchEvent(new CustomEvent('liuguang:vault-unlocked'))
    const pending = pendingCaptureRef.current
    if (pending) {
      pendingCaptureRef.current = null
      window.setTimeout(() => captureHandlerRef.current(pending), 0)
    }
  }, [toast])

  const lockVault = useCallback(async () => {
    try {
      setVaultStatus(await window.liuguang.passwords.lockVault())
      toast('密码库已锁定')
    } catch {
      toast('锁定密码库失败')
    }
  }, [toast])

  const handlePasswordCapture = useCallback(async (payload: PasswordPromptData) => {
    const current = settingsRef.current
    if (!current.savePasswords) return
    const origin = safeOrigin(payload.url)
    const username = payload.username.trim()
    if (!origin || !username || !payload.password) return
    if (current.neverSavePasswords.includes(origin)) return
    let mode: 'save' | 'update' = 'save'
    try {
      const matches = await window.liuguang.passwords.match(origin)
      const existing = matches.find((entry) => entry.username === username)
      if (existing) {
        const secret = await window.liuguang.passwords.reveal(existing.id)
        if (secret.password === payload.password) return
        mode = 'update'
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.includes('VAULT_LOCKED') || message.includes('VAULT_SETUP_REQUIRED')) {
        pendingCaptureRef.current = payload
        void openVaultPrompt(message.includes('VAULT_SETUP_REQUIRED') ? 'setup' : 'unlock')
        return
      }
      mode = 'save'
    }
    setPasswordPrompt((previous) => previous ?? {
      origin,
      url: payload.url,
      username,
      password: payload.password,
      mode
    })
  }, [openVaultPrompt])

  captureHandlerRef.current = handlePasswordCapture

  const savePassword = useCallback(async () => {
    const prompt = passwordPrompt
    if (!prompt) return
    try {
      await window.liuguang.passwords.save({
        origin: prompt.origin,
        username: prompt.username,
        password: prompt.password,
        url: prompt.url
      })
      setPasswordPrompt(null)
      toast(prompt.mode === 'update' ? '密码已更新' : '密码已保存')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.includes('VAULT_SETUP_REQUIRED')) {
        void openVaultPrompt('setup')
        return
      }
      if (message.includes('VAULT_LOCKED')) {
        void openVaultPrompt('unlock')
        return
      }
      toast(message.includes('无效') || message.includes('为空') ? message : '保存密码失败')
    }
  }, [openVaultPrompt, passwordPrompt, toast])

  const neverSavePassword = useCallback(async () => {
    const prompt = passwordPrompt
    if (!prompt) return
    try {
      await window.liuguang.passwords.setNeverSave(prompt.origin, true)
      setPasswordPrompt(null)
      toast('以后不会再提示保存此网站的密码')
    } catch {
      toast('操作失败')
    }
  }, [passwordPrompt, toast])

  const dismissPasswordPrompt = useCallback(() => setPasswordPrompt(null), [])

  const respondPermission = useCallback(async (allow: boolean, remember: boolean) => {
    const current = permissionQueue[0]
    if (!current) return
    setPermissionQueue((queue) => queue.filter((item) => item.requestId !== current.requestId))
    try {
      await window.liuguang.site.respondPermission(current.requestId, allow, remember)
    } catch {
      // request might have timed out
    }
  }, [permissionQueue])

  // Restore settings, session and tabs.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const [info, initialSettings, session, startupUrls, vault] = await Promise.all([
          window.liuguang.app.info(),
          window.liuguang.settings.get(),
          window.liuguang.session.load(),
          window.liuguang.app.startupUrls(),
          window.liuguang.passwords.vaultStatus()
        ])
        if (cancelled) return
        setAppInfo(info)
        setSettings(initialSettings)
        setVaultStatus(vault)
        if (vault.mode === 'portable' && vault.hasVault && !vault.unlocked) setVaultPrompt('unlock')

        let nextTabs: TabState[] = []
        let nextActive: string | null = null
        if (initialSettings.startup === 'restore' && session) {
          nextTabs = session.tabs.map(fromSnapshot).filter((tab): tab is TabState => Boolean(tab))
          if (nextTabs.length) {
            nextActive = nextTabs.some((tab) => tab.id === session.activeId) ? session.activeId : nextTabs[0].id
          }
        }
        if (!nextTabs.length) {
          const blank = makeInternalTab('newtab')
          nextTabs = [blank]
          nextActive = blank.id
        }

        const launchTabs = startupUrls
          .map((url) => {
            const pdf = isInternalUrl(url) ? parsePdfInternalUrl(url) : null
            if (pdf) return makeInternalTab('pdf', url, pdf.title || pdfFileName(pdf.source))
            return isWebUrl(url) ? makeWebTab(url) : null
          })
          .filter((tab): tab is TabState => Boolean(tab))
        if (launchTabs.length) {
          const onlyBlank =
            nextTabs.length === 1 && nextTabs[0].kind === 'internal' && nextTabs[0].route === 'newtab'
          if (onlyBlank) {
            nextTabs = launchTabs
            nextActive = nextTabs[0].id
          } else {
            nextTabs = [...nextTabs, ...launchTabs]
            nextActive = launchTabs[0].id
          }
        }

        setTabs(nextTabs)
        setActiveId(nextActive)
        setClosed((session?.closed ?? []).filter((snapshot) => snapshot.kind === 'web' || snapshot.kind === 'internal').slice(-20))
        hydrated.current = true
        setReady(true)
        if (nextTabs.length === 1 && nextTabs[0].kind === 'internal' && nextTabs[0].route === 'newtab' && !launchTabs.length) {
          window.setTimeout(() => setFocusSignal((value) => value + 1), 120)
        }
      } catch (error) {
        console.error('初始化失败', error)
        if (cancelled) return
        const blank = makeInternalTab('newtab')
        setTabs([blank])
        setActiveId(blank.id)
        setReady(true)
        toast('部分数据加载失败，已使用默认设置')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [toast])

  // Theme + accent.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => setTheme(resolveTheme(settingsRef.current.theme, media.matches))
    apply()
    media.addEventListener('change', apply)
    const unsubscribe = window.liuguang.events.onTheme((payload) => setTheme(payload.effective))
    return () => {
      media.removeEventListener('change', apply)
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const accent = ACCENTS.find((item) => item.id === settings.accent)?.color ?? ACCENTS[0].color
    document.documentElement.style.setProperty('--accent', accent)
  }, [theme, settings.accent])

  useEffect(() => {
    document.title = activeTab ? activeTab.title + ' - 流光浏览器' : '流光浏览器'
  }, [activeTab])

  useEffect(() => {
    if (!tabs.length) return
    if (!tabs.some((tab) => tab.id === activeId)) setActiveId(tabs[0].id)
  }, [tabs, activeId])

  // Subscribe to settings, bookmarks, downloads and permission requests.
  useEffect(() => {
    const offSettings = window.liuguang.settings.onChanged(setSettings)
    const offBookmarks = window.liuguang.bookmarks.onChanged(setBookmarks)
    const offExtensions = window.liuguang.extensions.onChanged(setExtensions)
    const offPermission = window.liuguang.site.onPermissionRequest((payload) => {
      setPermissionQueue((queue) => [...queue, payload])
    })
    const offDownloads = window.liuguang.downloads.onChanged((event) => {
      if (event.type === 'clear') {
        setDownloads([])
      } else if (event.type === 'remove' && event.id) {
        setDownloads((list) => list.filter((item) => item.id !== event.id))
      } else if (event.type === 'upsert' && event.item) {
        setDownloads((list) => {
          const index = list.findIndex((item) => item.id === event.item?.id)
          if (index < 0) return [event.item as DownloadItemState, ...list]
          const next = list.slice()
          next[index] = event.item as DownloadItemState
          return next
        })
      }
    })
    return () => {
      offSettings()
      offBookmarks()
      offExtensions()
      offPermission()
      offDownloads()
    }
  }, [])

  useEffect(() => {
    void refreshBookmarks()
    void refreshDownloads()
    void refreshExtensions()
  }, [refreshBookmarks, refreshDownloads, refreshExtensions])

  // Persist the session with a short debounce.
  useEffect(() => {
    if (!ready || !hydrated.current) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      void window.liuguang.session.save({
        tabs: tabs.map(toSnapshot),
        activeId,
        closed: closed.slice(-20)
      })
    }, 500)
    return () => window.clearTimeout(saveTimer.current)
  }, [tabs, activeId, closed, ready])

  useEffect(() => {
    quitSaveHandler.current = () => {
      void window.liuguang.session.save({
        tabs: tabsRef.current.map(toSnapshot),
        activeId: activeIdRef.current,
        closed: closedRef.current.slice(-20)
      })
    }
    const handler = () => quitSaveHandler.current?.()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  // Browser commands coming from shortcuts, menus and the context menu.
  useEffect(() => {
    const offCommand = window.liuguang.events.onCommand((command) => {
      switch (command) {
        case 'new-tab':
          newTab()
          break
        case 'close-tab':
          if (activeIdRef.current) closeTab(activeIdRef.current)
          break
        case 'restore-tab':
          restoreClosed()
          break
        case 'focus-address':
          focusAddress()
          break
        case 'reload':
          reload()
          break
        case 'stop':
          stop()
          break
        case 'back':
          goBack()
          break
        case 'forward':
          goForward()
          break
        case 'home':
          goHome()
          break
        case 'find':
          openFind()
          break
        case 'zoom-in':
          zoom(0.1)
          break
        case 'zoom-out':
          zoom(-0.1)
          break
        case 'zoom-reset':
          resetZoom()
          break
        case 'print':
          {
            const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
            if (active?.kind === 'web') webviews.current.get(active.id)?.print()
          }
          break
        case 'devtools':
          {
            const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
            if (active?.kind === 'web') {
              const webview = webviews.current.get(active.id)
              if (webview) {
                if (webview.isDevToolsOpened()) webview.closeDevTools()
                else webview.openDevTools()
              }
            }
          }
          break
        case 'open-settings':
          openInternal('settings')
          break
        case 'open-history':
          openInternal('history')
          break
        case 'open-downloads':
          openInternal('downloads')
          break
        case 'open-bookmarks':
          openInternal('bookmarks')
          break
        case 'open-passwords':
          openInternal('passwords')
          break
        case 'open-extensions':
          openInternal('extensions')
          break
        case 'toggle-bookmarks-bar':
          toggleBookmarksBar()
          break
        case 'fullscreen':
          void window.liuguang.window.toggleFullscreen()
          break
        case 'next-tab':
          {
            const list = tabsRef.current
            const index = list.findIndex((tab) => tab.id === activeIdRef.current)
            if (list.length > 1) activateTab(list[(index + 1) % list.length].id)
          }
          break
        case 'prev-tab':
          {
            const list = tabsRef.current
            const index = list.findIndex((tab) => tab.id === activeIdRef.current)
            if (list.length > 1) activateTab(list[(index - 1 + list.length) % list.length].id)
          }
          break
        default:
          if (command.startsWith('tab-')) {
            const index = Number(command.slice(4)) - 1
            const tab = tabsRef.current[index]
            if (tab) activateTab(tab.id)
          }
      }
    })
    const offOpenUrl = window.liuguang.events.onOpenUrl((url) => openUrl(url))
    const offToast = window.liuguang.events.onToast((message) => toast(message))
    const offShowQr = window.liuguang.events.onShowQr((payload) => setQrRequest(payload))
    const offOpenPdf = window.liuguang.events.onOpenPdf((payload) => openPdf(payload))
    const offPasskey = window.liuguang.events.onPasskeyRequest((payload) => setPasskeyRequest(payload))
    return () => {
      offCommand()
      offOpenUrl()
      offToast()
      offShowQr()
      offOpenPdf()
      offPasskey()
    }
  }, [
    activateTab,
    closeTab,
    focusAddress,
    goBack,
    goForward,
    goHome,
    newTab,
    openFind,
    openInternal,
    openPdf,
    openUrl,
    reload,
    resetZoom,
    restoreClosed,
    stop,
    toast,
    toggleBookmarksBar,
    zoom
  ])

  const value: BrowserContextValue = {
    ready,
    tabs,
    activeId,
    activeTab,
    closedCount: closed.length,
    settings,
    appInfo,
    theme,
    bookmarks,
    focusSignal,
    toastList,
    confirmState,
    passwordPrompt,
    vaultPrompt,
    vaultStatus,
    permissionPrompt: permissionQueue[0] ?? null,
    find,
    qrRequest,
    passkeyRequest,
    newTab,
    openUrl,
    openInternal,
    openPdf,
    navigate,
    activateTab,
    closeTab,
    closeOtherTabs,
    restoreClosed,
    moveTab,
    updateTab,
    reload,
    stop,
    goBack,
    goForward,
    goHome,
    zoom,
    resetZoom,
    focusAddress,
    toggleBookmarksBar,
    toggleBookmark,
    refreshBookmarks,
    updateSettings,
    toast,
    confirm,
    resolveConfirm,
    registerWebview,
    webviewFor,
    openFind,
    closeFind,
    findText,
    setFindResult,
    handlePasswordCapture,
    savePassword,
    neverSavePassword,
    dismissPasswordPrompt,
    openVaultPrompt,
    closeVaultPrompt,
    refreshVaultStatus,
    setupVault,
    unlockVault,
    lockVault,
    respondPermission,
    openExternal,
    showQr,
    closeQr,
    respondPasskey,
    chooseDirectory,
    privacyClear,
    toggleFullscreen,
    downloads,
    refreshDownloads,
    extensions,
    refreshExtensions
  }

  return <BrowserContext.Provider value={value}>{children}</BrowserContext.Provider>
}

export function useBrowser(): BrowserContextValue {
  const context = useContext(BrowserContext)
  if (!context) throw new Error('useBrowser must be used inside BrowserProvider')
  return context
}
