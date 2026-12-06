import { useEffect, useRef } from 'react'
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'
import type { TabState, WebviewLike } from '../browser/types'
import { safeOrigin, stripHash } from '@shared/url'
import { resolveTranslateTarget, translateLanguageName } from '@shared/translate'
import { isPdfUrl, pdfFileName } from '@shared/pdf'

interface DidFailLoadEvent extends Event {
  errorCode: number
  errorDescription: string
  validatedURL: string
  isMainFrame: boolean
}

interface DidNavigateEvent extends Event {
  url: string
  isMainFrame: boolean
}

interface PageTitleEvent extends Event {
  title: string
}

interface FaviconEvent extends Event {
  favicons: string[]
}

interface RenderGoneEvent extends Event {
  reason: string
}

interface IpcMessageEvent extends Event {
  channel: string
  args: unknown[]
}

interface FoundInPageEvent extends Event {
  result: {
    activeMatchOrdinal: number
    matches: number
    selectionArea?: unknown
    finalUpdate?: boolean
  }
}

interface ZoomChangedEvent extends Event {
  zoomDirection: 'in' | 'out'
}

export function WebviewPane({ tab, active }: { tab: TabState; active: boolean }) {
  const {
    appInfo,
    settings,
    registerWebview,
    updateTab,
    setFindResult,
    handlePasswordCapture,
    toast,
    openInternal,
    openVaultPrompt,
    openPdf
  } = useBrowser()
  const hostRef = useRef<HTMLDivElement>(null)
  const webviewRef = useRef<WebviewLike | null>(null)
  const zoomRef = useRef(tab.zoom)
  const settingsRef = useRef(settings)
  const lastAutofillUrl = useRef('')
  const autofillInFlight = useRef(false)
  const vaultPromptedRef = useRef(false)
  const passwordMatches = useRef<{ id: string; username: string }[]>([])
  const lastPageInfoKey = useRef('')
  const lastDetectKey = useRef('')
  const partialToastRef = useRef('')
  const mountedRef = useRef(true)
  const domReadyRef = useRef(false)

  zoomRef.current = tab.zoom
  settingsRef.current = settings

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      domReadyRef.current = false
    }
  }, [])

  useEffect(() => {
    const host = hostRef.current
    const preload = appInfo?.contentPreloadUrl
    if (!host || !preload) return

    domReadyRef.current = false
    const webview = document.createElement('webview') as WebviewLike
    webview.className = 'webview'
    webview.setAttribute('preload', preload)
    webview.setAttribute('partition', 'persist:main')
    webview.setAttribute('allowpopups', '')
    webview.setAttribute('webpreferences', 'contextIsolation=yes, nodeIntegration=no, sandbox=yes')
    webview.setAttribute('src', tab.url)
    host.appendChild(webview)
    webviewRef.current = webview
    registerWebview(tab.id, webview)

    const addHistory = (url: string) => {
      if (!/^https?:/i.test(url)) return
      const clean = stripHash(url)
      const title = webview.getTitle() || clean
      void window.liuguang.history.add({ url: clean, title }).catch(() => undefined)
    }

    const sync = () => {
      if (!mountedRef.current) return
      const url = webview.getURL()
      if (!url || url === 'about:blank') return
      const title = webview.getTitle() || url
      updateTab(tab.id, {
        url,
        title,
        secure: url.startsWith('https:'),
        canGoBack: webview.canGoBack(),
        canGoForward: webview.canGoForward()
      })
    }

    const maybeAutofill = async () => {
      if (!settingsRef.current.autofillPasswords || autofillInFlight.current) return
      const url = webview.getURL()
      if (!/^https?:/i.test(url)) return
      if (lastAutofillUrl.current === url) return
      const origin = safeOrigin(url)
      if (!origin) return
      autofillInFlight.current = true
      try {
        const matches = await window.liuguang.passwords.match(origin)
        if (!mountedRef.current || matches.length === 0) return
        passwordMatches.current = matches.map((entry) => ({ id: entry.id, username: entry.username }))
        if (matches.length === 1) {
          const secret = await window.liuguang.passwords.reveal(matches[0].id)
          if (!mountedRef.current) return
          // 只有页面回填成功后才把当前 URL 标记为已处理；表单晚于页面加载渲染时，
          // guest 会发送 password-form-detected，再触发一次自动填充。
          webview.send('lg:password-fill', secret)
          return
        }
        webview.send('lg:password-choices', { choices: passwordMatches.current })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (message.includes('VAULT_LOCKED') || message.includes('VAULT_SETUP_REQUIRED')) {
          if (!vaultPromptedRef.current) {
            vaultPromptedRef.current = true
            void openVaultPrompt(message.includes('VAULT_SETUP_REQUIRED') ? 'setup' : 'unlock')
          }
        }
      } finally {
        autofillInFlight.current = false
      }
    }

    const onVaultUnlocked = () => {
      vaultPromptedRef.current = false
      lastAutofillUrl.current = ''
      autofillInFlight.current = false
      void maybeAutofill()
    }
    window.addEventListener('liuguang:vault-unlocked', onVaultUnlocked)

    const targetLanguage = () =>
      resolveTranslateTarget(settingsRef.current.translateTarget, appInfo?.locale)

    const handlePageInfo = (payload: { url?: string; language?: string; sample?: string } | undefined) => {
      if (!payload) return
      const current = webview.getURL()
      if (!current || stripHash(payload.url ?? '') !== stripHash(current)) return
      const source = String(payload.language ?? '').trim()
      const key = stripHash(current) + '|' + source
      if (lastPageInfoKey.current === key) return
      lastPageInfoKey.current = key
      if (source) {
        updateTab(tab.id, { sourceLanguage: source })
        return
      }
      if (!settingsRef.current.translateEnabled) return
      const sample = String(payload.sample ?? '').trim()
      if (sample.length < 30) return
      const detectKey = stripHash(current) + '|' + sample.slice(0, 80)
      if (lastDetectKey.current === detectKey) return
      lastDetectKey.current = detectKey
      const target = targetLanguage()
      void window.liuguang.translate
        .detect(sample, target.code)
        .then((result) => {
          if (mountedRef.current && result.language) updateTab(tab.id, { sourceLanguage: result.language })
        })
        .catch(() => undefined)
    }

    const onDomReady = () => {
      domReadyRef.current = true
      // 每次新文档（含同 URL 刷新）都重新允许自动填充；否则刷新后
      // lastAutofillUrl 仍等于当前 URL，表单出现时会被当成已处理。
      lastAutofillUrl.current = ''
      passwordMatches.current = []
      autofillInFlight.current = false
      webview.setZoomFactor(zoomRef.current)
      webview.send('lg:password-probe')
    }
    const onStart = () => {
      if (mountedRef.current) updateTab(tab.id, { loading: true })
    }
    const onStop = () => {
      if (!mountedRef.current) return
      updateTab(tab.id, { loading: false })
      sync()
    }
    const onNavigate = (event: Event) => {
      const detail = event as DidNavigateEvent
      if (detail.isMainFrame && settingsRef.current.pdfOpenInViewer && isPdfUrl(detail.url)) {
        openPdf({ source: detail.url, title: pdfFileName(detail.url), replaceActive: true })
        return
      }
      sync()
      if (detail.isMainFrame) {
        lastAutofillUrl.current = ''
        autofillInFlight.current = false
        passwordMatches.current = []
        lastPageInfoKey.current = ''
        lastDetectKey.current = ''
        partialToastRef.current = ''
        if (mountedRef.current) {
          updateTab(tab.id, {
            sourceLanguage: undefined,
            translated: false,
            translating: false
          })
        }
      }
    }
    const onInPage = (event: Event) => {
      const detail = event as DidNavigateEvent
      sync()
      if (detail.isMainFrame) {
        webview.send('lg:password-probe')
        window.setTimeout(() => {
          if (mountedRef.current) addHistory(webview.getURL())
        }, 400)
      }
    }
    const onTitle = (event: Event) => {
      const title = (event as PageTitleEvent).title
      if (title && mountedRef.current) updateTab(tab.id, { title })
    }
    const onFavicon = (event: Event) => {
      const favicons = (event as FaviconEvent).favicons
      if (favicons?.length && mountedRef.current) updateTab(tab.id, { favicon: favicons[0] })
    }
    const onFail = (event: Event) => {
      const detail = event as DidFailLoadEvent
      if (detail.errorCode === -3 || !detail.isMainFrame) return
      if (!mountedRef.current) return
      updateTab(tab.id, {
        loading: false,
        error: detail.errorDescription || '页面加载失败'
      })
    }
    const onGone = () => {
      if (mountedRef.current) updateTab(tab.id, { crashed: true, loading: false })
    }
    const onIpc = (event: Event) => {
      const detail = event as IpcMessageEvent
      if (detail.channel === 'lg:page-pointerdown') {
        window.dispatchEvent(new CustomEvent('liuguang:guest-pointerdown'))
        return
      }
      if (detail.channel === 'lg:pinch-zoom') {
        const payload = detail.args?.[0] as { ratio?: number } | undefined
        const ratio = payload?.ratio
        if (!ratio || !Number.isFinite(ratio) || ratio <= 0) return
        const current = webview.getZoomFactor()
        const factor = Math.min(3, Math.max(0.25, Math.round(current * ratio * 100) / 100))
        if (Math.abs(factor - current) < 0.005) return
        webview.setZoomFactor(factor)
        updateTab(tab.id, { zoom: factor })
        return
      }
      if (detail.channel === 'lg:password-captured') {
        const payload = detail.args?.[0] as { url?: string; username?: string; password?: string } | undefined
        if (payload?.username && payload?.password) {
          const url = payload.url || webview.getURL()
          handlePasswordCapture({
            origin: safeOrigin(url),
            url,
            username: payload.username,
            password: payload.password
          })
        }
        return
      }
      if (detail.channel === 'lg:password-form-detected') {
        void maybeAutofill()
        return
      }
      if (detail.channel === 'lg:password-fill-result') {
        const payload = detail.args?.[0] as { filled?: boolean; shown?: boolean; url?: string } | undefined
        if (!payload?.filled && !payload?.shown) return
        const current = webview.getURL()
        if (payload.url && stripHash(payload.url) !== stripHash(current)) return
        lastAutofillUrl.current = current
        return
      }
      if (detail.channel === 'lg:password-choice') {
        const payload = detail.args?.[0] as { id?: string } | undefined
        const choice = payload?.id ? passwordMatches.current.find((entry) => entry.id === payload.id) : undefined
        if (!choice) return
        void window.liuguang.passwords
          .reveal(choice.id)
          .then((secret) => {
            if (mountedRef.current) webview.send('lg:password-fill', { ...secret, force: true })
          })
          .catch((error: unknown) => {
            const message = error instanceof Error ? error.message : String(error)
            if (message.includes('VAULT_LOCKED')) void openVaultPrompt('unlock')
            else toast('无法读取保存的密码')
          })
        return
      }
      if (detail.channel === 'lg:password-open-manager') {
        openInternal('passwords')
        return
      }
      if (detail.channel === 'lg:translate-page-info') {
        handlePageInfo(detail.args?.[0] as { url?: string; language?: string; sample?: string } | undefined)
        return
      }
      if (detail.channel === 'lg:translate-batch') {
        const payload = detail.args?.[0] as { id?: string; texts?: unknown; target?: string } | undefined
        if (!payload?.id || !Array.isArray(payload.texts)) return
        const target = String(payload.target || targetLanguage().code)
        const texts = payload.texts.map((item) => String(item ?? ''))
        void window.liuguang.translate
          .texts(texts, target)
          .then((result) => {
            if (mountedRef.current) {
              webview.send('lg:translate-result', { id: payload.id, translations: result.translations })
            }
          })
          .catch((error: unknown) => {
            if (mountedRef.current) {
              webview.send('lg:translate-result', {
                id: payload.id,
                error: error instanceof Error ? error.message : '翻译失败，请稍后重试'
              })
            }
          })
        return
      }
      if (detail.channel === 'lg:translate-state') {
        const payload = detail.args?.[0] as
          | { translating?: boolean; translated?: boolean; error?: string; partial?: boolean; success?: boolean; target?: string }
          | undefined
        if (!payload) return
        updateTab(tab.id, {
          translating: Boolean(payload.translating),
          translated: Boolean(payload.translated)
        })
        if (payload.error) {
          toast(payload.error)
          return
        }
        if (payload.success) {
          toast('已翻译为' + translateLanguageName(payload.target || targetLanguage().code))
        }
        if (payload.partial && partialToastRef.current !== tab.id) {
          partialToastRef.current = tab.id
          toast('页面内容较多，已翻译可见部分')
        }
      }
    }
    const onFound = (event: Event) => {
      const detail = event as FoundInPageEvent
      const result = detail.result
      if (result) setFindResult(tab.id, result.activeMatchOrdinal || 0, result.matches || 0)
    }
    const onZoom = (event: Event) => {
      const direction = (event as ZoomChangedEvent).zoomDirection
      const factor = Math.min(3, Math.max(0.25, Math.round((webview.getZoomFactor() + (direction === 'in' ? 0.1 : -0.1)) * 100) / 100))
      webview.setZoomFactor(factor)
      updateTab(tab.id, { zoom: factor })
    }
    const onFinish = () => {
      sync()
      addHistory(webview.getURL())
      void maybeAutofill()
      webview.send('lg:password-probe')
      if (mountedRef.current) updateTab(tab.id, { loading: false, error: undefined })
    }

    webview.addEventListener('dom-ready', onDomReady)
    webview.addEventListener('did-start-loading', onStart)
    webview.addEventListener('did-stop-loading', onStop)
    webview.addEventListener('did-navigate', onNavigate)
    webview.addEventListener('did-navigate-in-page', onInPage)
    webview.addEventListener('page-title-updated', onTitle)
    webview.addEventListener('page-favicon-updated', onFavicon)
    webview.addEventListener('did-fail-load', onFail)
    webview.addEventListener('render-process-gone', onGone)
    webview.addEventListener('ipc-message', onIpc)
    webview.addEventListener('found-in-page', onFound)
    webview.addEventListener('zoom-changed', onZoom)
    webview.addEventListener('did-finish-load', onFinish)

    return () => {
      mountedRef.current = false
      webview.removeEventListener('dom-ready', onDomReady)
      webview.removeEventListener('did-start-loading', onStart)
      webview.removeEventListener('did-stop-loading', onStop)
      webview.removeEventListener('did-navigate', onNavigate)
      webview.removeEventListener('did-navigate-in-page', onInPage)
      webview.removeEventListener('page-title-updated', onTitle)
      webview.removeEventListener('page-favicon-updated', onFavicon)
      webview.removeEventListener('did-fail-load', onFail)
      webview.removeEventListener('render-process-gone', onGone)
      webview.removeEventListener('ipc-message', onIpc)
      webview.removeEventListener('found-in-page', onFound)
      webview.removeEventListener('zoom-changed', onZoom)
      webview.removeEventListener('did-finish-load', onFinish)
      window.removeEventListener('liuguang:vault-unlocked', onVaultUnlocked)
      registerWebview(tab.id, null)
      webview.remove()
      webviewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appInfo?.contentPreloadUrl, tab.id])

  useEffect(() => {
    if (domReadyRef.current) webviewRef.current?.setZoomFactor(tab.zoom)
  }, [tab.zoom])

  return (
    <div className={'webview-host' + (active ? ' is-active' : '')}>
      <div ref={hostRef} className="webview-container" />
      {tab.error && (
        <div className="webview-error">
          <div className="webview-error-icon">
            <AlertTriangle size={30} />
          </div>
          <h2>无法访问此网站</h2>
          <p>{tab.error}</p>
          <p className="webview-error-url">{tab.url}</p>
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              updateTab(tab.id, { error: undefined, loading: true })
              webviewRef.current?.reload()
            }}
          >
            <RefreshCw size={15} /> 重新加载
          </button>
        </div>
      )}
      {tab.crashed && (
        <div className="webview-error">
          <div className="webview-error-icon">
            <ShieldAlert size={30} />
          </div>
          <h2>页面无响应</h2>
          <p>这个标签页的渲染进程已经停止。你可以重新加载它。</p>
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              updateTab(tab.id, { crashed: false, loading: true })
              webviewRef.current?.reload()
            }}
          >
            <RefreshCw size={15} /> 重新加载
          </button>
        </div>
      )}
    </div>
  )
}
