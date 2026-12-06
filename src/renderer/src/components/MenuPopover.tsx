import { useEffect, useRef } from 'react'
import {
  Code2,
  Download,
  History,
  Info,
  KeyRound,
  LogOut,
  Maximize2,
  Plus,
  Printer,
  Puzzle,
  QrCode,
  Settings,
  Star,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'

function MenuRow({
  icon,
  label,
  hint,
  disabled,
  onClick
}: {
  icon: React.ReactNode
  label: string
  hint?: string
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <button type="button" className="menu-item" disabled={disabled} onClick={onClick}>
      <span className="menu-item-icon">{icon}</span>
      <span className="menu-item-label">{label}</span>
      {hint && <span className="menu-item-hint">{hint}</span>}
    </button>
  )
}

export function MenuPopover({ onClose }: { onClose: () => void }) {
  const {
    activeTab,
    newTab,
    openInternal,
    zoom,
    resetZoom,
    toggleFullscreen,
    webviewFor,
    showQr,
    appInfo
  } = useBrowser()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (ref.current && !ref.current.contains(event.target as Node) && !target?.closest('[data-menu-trigger]')) {
        onClose()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const onGuestPointerDown = () => onClose()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    }
  }, [onClose])

  const web = activeTab?.kind === 'web' ? activeTab : null
  const webview = web ? webviewFor(web.id) : undefined
  const zoomPercent = Math.round((activeTab?.zoom ?? 1) * 100)

  return (
    <div ref={ref} className="menu-popover" role="menu" aria-label="浏览器菜单">
      <div className="menu-zoom-row">
        <span className="menu-item-label">页面缩放</span>
        <div className="zoom-controls">
          <button type="button" className="zoom-button" onClick={() => zoom(-0.1)} disabled={!web} aria-label="缩小">
            <ZoomOut size={14} />
          </button>
          <button type="button" className="zoom-value" onClick={resetZoom} disabled={!web} title="恢复默认缩放">
            {zoomPercent}%
          </button>
          <button type="button" className="zoom-button" onClick={() => zoom(0.1)} disabled={!web} aria-label="放大">
            <ZoomIn size={14} />
          </button>
        </div>
      </div>
      <div className="menu-separator" />
      <MenuRow icon={<Plus size={16} />} label="新建标签页" hint="Ctrl+T" onClick={() => { newTab(); onClose() }} />
      <MenuRow icon={<History size={16} />} label="历史记录" hint="Ctrl+H" onClick={() => { openInternal('history'); onClose() }} />
      <MenuRow icon={<Download size={16} />} label="下载内容" hint="Ctrl+J" onClick={() => { openInternal('downloads'); onClose() }} />
      <MenuRow icon={<Star size={16} />} label="收藏夹" hint="Ctrl+Shift+O" onClick={() => { openInternal('bookmarks'); onClose() }} />
      <MenuRow icon={<KeyRound size={16} />} label="密码管理器" onClick={() => { openInternal('passwords'); onClose() }} />
      <MenuRow icon={<Puzzle size={16} />} label="扩展" hint="Ctrl+Shift+E" onClick={() => { openInternal('extensions'); onClose() }} />
      <MenuRow
        icon={<QrCode size={16} />}
        label="为此页面创建 QR 代码"
        disabled={!web}
        onClick={() => { if (web) showQr(web.url, web.title); onClose() }}
      />
      <div className="menu-separator" />
      <MenuRow
        icon={<Printer size={16} />}
        label="打印"
        hint="Ctrl+P"
        disabled={!web}
        onClick={() => { webview?.print(); onClose() }}
      />
      <MenuRow
        icon={<Code2 size={16} />}
        label={webview?.isDevToolsOpened() ? '关闭开发者工具' : '开发者工具'}
        hint="F12"
        disabled={!web}
        onClick={() => {
          if (!webview) return
          if (webview.isDevToolsOpened()) webview.closeDevTools()
          else webview.openDevTools()
          onClose()
        }}
      />
      <MenuRow
        icon={<Maximize2 size={16} />}
        label="全屏"
        hint="F11"
        onClick={() => { void toggleFullscreen(); onClose() }}
      />
      <div className="menu-separator" />
      <MenuRow icon={<Settings size={16} />} label="设置" hint="Ctrl+," onClick={() => { openInternal('settings'); onClose() }} />
      <MenuRow icon={<Info size={16} />} label="关于流光浏览器" onClick={() => { openInternal('about'); onClose() }} />
      <div className="menu-separator" />
      <MenuRow icon={<LogOut size={16} />} label="退出" onClick={() => { void window.liuguang.app.quit() }} />
      <div className="menu-footer">流光浏览器 {appInfo?.version ?? ''}</div>
    </div>
  )
}
