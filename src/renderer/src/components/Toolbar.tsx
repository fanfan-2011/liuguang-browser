import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Download,
  EllipsisVertical,
  Home,
  Languages,
  LockKeyhole,
  Puzzle,
  RotateCw,
  ShieldAlert,
  Star,
  X
} from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'
import { IconButton } from './IconButton'
import { Logo } from './Logo'
import { MenuPopover } from './MenuPopover'
import { SitePopover } from './SitePopover'
import { DownloadsPopover } from './DownloadsPopover'
import { ExtensionsPopover } from './ExtensionsPopover'
import { ExtensionIcon } from './ExtensionIcon'
import { extensionError } from './extension-ui'
import { resolveTranslateTarget } from '@shared/translate'
import { parsePdfInternalUrl, pdfFileName } from '@shared/pdf'

export function Toolbar() {
  const {
    activeTab,
    activeId,
    bookmarks,
    focusSignal,
    navigate,
    goBack,
    goForward,
    goHome,
    reload,
    stop,
    openInternal,
    toggleBookmark,
    downloads,
    extensions,
    settings,
    appInfo,
    updateTab,
    webviewFor,
    toast
  } = useBrowser()
  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)
  const [siteOpen, setSiteOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [extensionsOpen, setExtensionsOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const web = activeTab?.kind === 'web' ? activeTab : null
  const pdfSource =
    activeTab?.kind === 'internal' && activeTab.route === 'pdf'
      ? parsePdfInternalUrl(activeTab.url)?.source ?? null
      : null
  const displayValue = activeTab
    ? activeTab.kind === 'internal'
      ? activeTab.route === 'newtab'
        ? ''
        : pdfSource
          ? pdfFileName(pdfSource)
          : 'dsh://internal/' + (activeTab.route ?? 'newtab')
      : activeTab.url
    : ''

  useEffect(() => {
    if (!focused) setValue(displayValue)
  }, [displayValue, focused])

  useEffect(() => {
    setSiteOpen(false)
    setMenuOpen(false)
    setDownloadOpen(false)
    setExtensionsOpen(false)
  }, [activeId])

  useEffect(() => {
    if (focusSignal === 0) return
    const timer = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 20)
    return () => window.clearTimeout(timer)
  }, [focusSignal])

  const bookmarked = Boolean(web && bookmarks.some((item) => item.type === 'url' && item.url === web.url))
  const activeDownloads = downloads.filter((item) => item.state === 'progressing' || item.state === 'interrupted').length
  const pinnedExtensions = extensions.filter((item) => item.enabled && item.pinned).slice(0, 5)
  const translateTarget = resolveTranslateTarget(settings.translateTarget, appInfo?.locale)
  const showTranslate = Boolean(web && (web.translated || settings.translateEnabled))

  const activateExtension = async (key: string) => {
    try {
      await window.liuguang.extensions.activate(key)
    } catch (error) {
      toast(extensionError(error))
    }
  }

  const toggleTranslate = () => {
    if (!web) return
    const target = webviewFor(web.id)
    if (!target) {
      toast('页面尚未准备好，请稍后再试')
      return
    }
    if (web.translated) {
      target.send('lg:translate-restore')
      updateTab(web.id, { translating: true })
      return
    }
    target.send('lg:translate-page', { target: translateTarget.code, targetName: translateTarget.name })
    updateTab(web.id, { translating: true })
  }

  return (
    <div className="toolbar">
      <div className="nav-buttons">
        <IconButton label="后退 (Alt+←)" onClick={goBack} disabled={!web || !web.canGoBack}>
          <ArrowLeft size={18} />
        </IconButton>
        <IconButton label="前进 (Alt+→)" onClick={goForward} disabled={!web || !web.canGoForward}>
          <ArrowRight size={18} />
        </IconButton>
        <IconButton label={activeTab?.loading ? '停止加载' : '刷新 (F5)'} onClick={activeTab?.loading ? stop : reload} disabled={!web}>
          {activeTab?.loading ? <X size={17} /> : <RotateCw size={17} />}
        </IconButton>
        <IconButton label="主页 (Alt+Home)" onClick={goHome}>
          <Home size={17} />
        </IconButton>
      </div>

      <div className="address-bar-wrap">
        <form
          className={'address-bar' + (focused ? ' is-focused' : '')}
          onSubmit={(event) => {
            event.preventDefault()
            if (!value.trim()) return
            navigate(value)
            setFocused(false)
            inputRef.current?.blur()
          }}
        >
          <button
            type="button"
            className="address-site-button"
            data-site-trigger
            title={activeTab?.kind === 'internal' ? '站点信息' : web?.secure ? '连接安全' : '站点信息'}
            aria-label="站点信息"
            disabled={!activeTab}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => setSiteOpen((open) => !open)}
          >
            {activeTab?.kind === 'internal' ? (
              <Logo size={17} />
            ) : web?.secure ? (
              <LockKeyhole size={15} />
            ) : (
              <ShieldAlert size={15} />
            )}
          </button>
          <input
            ref={inputRef}
            className="address-input"
            value={value}
            spellCheck={false}
            autoComplete="off"
            placeholder="搜索或输入网址"
            aria-label="地址栏"
            onChange={(event) => setValue(event.target.value)}
            onFocus={(event) => {
              setFocused(true)
              event.currentTarget.select()
            }}
            onBlur={() => {
              setFocused(false)
              setValue(displayValue)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setValue(displayValue)
                event.currentTarget.blur()
              }
            }}
          />
          {web && showTranslate && (
            <button
              type="button"
              className={'address-translate' + (web.translated ? ' is-active' : '') + (web.translating ? ' is-busy' : '')}
              title={web.translated ? '显示原文' : '翻译此页为 ' + translateTarget.name}
              aria-label={web.translated ? '显示原文' : '翻译此页'}
              disabled={web.translating}
              onClick={toggleTranslate}
            >
              <Languages size={15} />
            </button>
          )}
          {web && (
            <button
              type="button"
              className={'address-star' + (bookmarked ? ' is-active' : '')}
              title={bookmarked ? '取消收藏' : '添加到收藏夹'}
              aria-label={bookmarked ? '取消收藏' : '添加到收藏夹'}
              onClick={() => void toggleBookmark()}
            >
              <Star size={15} fill={bookmarked ? 'currentColor' : 'none'} />
            </button>
          )}
        </form>
        {siteOpen && activeTab && <SitePopover tab={activeTab} onClose={() => setSiteOpen(false)} />}
      </div>

      <div className="toolbar-actions">
        {pinnedExtensions.map((extension) => (
          <button
            key={extension.key}
            type="button"
            className="toolbar-extension-button"
            title={extension.name}
            aria-label={extension.name}
            onClick={() => void activateExtension(extension.key)}
          >
            <ExtensionIcon extension={extension} size={20} />
          </button>
        ))}
        <div className="toolbar-extension-wrap">
          <IconButton
            label="扩展 (Ctrl+Shift+E)"
            active={extensionsOpen}
            dataExtensionsTrigger
            onClick={() => {
              setExtensionsOpen((open) => !open)
              setDownloadOpen(false)
              setMenuOpen(false)
            }}
          >
            <Puzzle size={18} />
          </IconButton>
          {extensionsOpen && <ExtensionsPopover onClose={() => setExtensionsOpen(false)} />}
        </div>
        {settings.downloadsButtonVisible && (
          <div className="toolbar-download-wrap" data-download-trigger>
            <IconButton
              label="下载内容 (Ctrl+J)"
              active={downloadOpen}
              onClick={() => {
                setDownloadOpen((open) => !open)
                setMenuOpen(false)
                setExtensionsOpen(false)
              }}
              badge={activeDownloads || undefined}
            >
              <Download size={18} />
            </IconButton>
            {downloadOpen && <DownloadsPopover onClose={() => setDownloadOpen(false)} />}
          </div>
        )}
        <div className="toolbar-menu-wrap">
          <IconButton
            label="菜单"
            dataMenuTrigger
            onClick={() => {
              setMenuOpen((open) => !open)
              setDownloadOpen(false)
              setExtensionsOpen(false)
            }}
          >
            <EllipsisVertical size={18} />
          </IconButton>
          {menuOpen && <MenuPopover onClose={() => setMenuOpen(false)} />}
        </div>
      </div>
    </div>
  )
}
