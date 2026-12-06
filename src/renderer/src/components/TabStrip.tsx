import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import {
  Download,
  Copy,
  Globe,
  History,
  Info,
  KeyRound,
  Plus,
  RotateCcw,
  Settings,
  X
} from 'lucide-react'
import type { TabState } from '../browser/types'
import { useBrowser } from '../browser/BrowserProvider'
import { isTouchCapable } from '../lib/touch'
import { shouldStartPan } from '../lib/pdf-gesture'

const INTERNAL_ICONS: Record<string, typeof Globe> = {
  settings: Settings,
  history: History,
  downloads: Download,
  bookmarks: Globe,
  passwords: KeyRound,
  about: Info,
  newtab: Globe
}

function TabIcon({ tab }: { tab: TabState }) {
  if (tab.favicon) {
    return <img className="tab-favicon" src={tab.favicon} alt="" draggable={false} onError={(event) => { event.currentTarget.style.display = 'none' }} />
  }
  const Icon = tab.kind === 'internal' ? INTERNAL_ICONS[tab.route ?? 'newtab'] ?? Globe : Globe
  return <Icon className="tab-favicon tab-favicon-fallback" size={14} />
}

function TabItem({
  tab,
  active,
  index,
  touchUi,
  touchDragging,
  touchDropBefore,
  onContextMenu,
  onDropTab
}: {
  tab: TabState
  active: boolean
  index: number
  touchUi: boolean
  touchDragging: boolean
  touchDropBefore: boolean
  onContextMenu: (event: ReactMouseEvent, tab: TabState) => void
  onDropTab: (draggedId: string, index: number) => void
}) {
  const { activateTab, closeTab } = useBrowser()
  const [dragging, setDragging] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  return (
    <div
      className={
        'tab' +
        (active ? ' is-active' : '') +
        (dragging ? ' is-dragging' : '') +
        (dragOver ? ' is-drag-over' : '') +
        (touchDragging ? ' is-touch-dragging' : '') +
        (touchDropBefore ? ' is-touch-drop' : '')
      }
      role="tab"
      aria-selected={active}
      title={tab.title + (tab.kind === 'web' ? '\n' + tab.url : '')}
      draggable={!touchUi}
      data-tab-id={tab.id}
      onClick={() => activateTab(tab.id)}
      onAuxClick={(event) => {
        if (event.button === 1) {
          event.preventDefault()
          closeTab(tab.id)
        }
      }}
      onContextMenu={(event) => onContextMenu(event, tab)}
      onDragStart={(event) => {
        if (touchUi) {
          event.preventDefault()
          return
        }
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', tab.id)
        setDragging(true)
      }}
      onDragEnd={() => {
        setDragging(false)
        setDragOver(false)
      }}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setDragOver(false)
        const id = event.dataTransfer.getData('text/plain')
        if (id && id !== tab.id) onDropTab(id, index)
      }}
    >
      {tab.loading ? (
        <span className="tab-spinner" aria-hidden="true" />
      ) : (
        <TabIcon tab={tab} />
      )}
      <span className="tab-title">{tab.title || '新标签页'}</span>
      {tab.crashed && <span className="tab-crash-dot" title="页面无响应" />}
      <button
        type="button"
        className="tab-close"
        aria-label="关闭标签页"
        title="关闭标签页"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          closeTab(tab.id)
        }}
      >
        <X size={13} />
      </button>
    </div>
  )
}

interface TouchSession {
  pointerId: number
  tab: TabState
  fromIndex: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  dragging: boolean
  longPress: boolean
  timer: number | null
}

export function TabStrip() {
  const { tabs, activeId, newTab, moveTab, closeTab, closeOtherTabs, restoreClosed, closedCount } = useBrowser()
  const [menu, setMenu] = useState<{ x: number; y: number; tab: TabState } | null>(null)
  const [touchDragId, setTouchDragId] = useState<string | null>(null)
  const [touchDropIndex, setTouchDropIndex] = useState<number | null>(null)
  const [touchActive, setTouchActive] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const touchRef = useRef<TouchSession | null>(null)
  const suppressClickRef = useRef(false)
  const touchUiRef = useRef(false)
  touchUiRef.current = isTouchCapable()

  useEffect(() => {
    if (!menu) return
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null)
    }
    const onGuestPointerDown = () => setMenu(null)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    }
  }, [menu])

  useEffect(() => () => {
    const touch = touchRef.current
    if (touch?.timer !== null && touch?.timer !== undefined) window.clearTimeout(touch.timer)
  }, [])

  const openContextMenuAt = (x: number, y: number, tab: TabState) => {
    const width = 220
    const height = 160
    setMenu({
      x: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
      tab
    })
  }

  const openContextMenu = (event: ReactMouseEvent, tab: TabState) => {
    event.preventDefault()
    event.stopPropagation()
    openContextMenuAt(event.clientX, event.clientY, tab)
  }

  const clearLongPress = () => {
    const session = touchRef.current
    if (session?.timer != null) {
      window.clearTimeout(session.timer)
      session.timer = null
    }
  }

  const resetTouch = () => {
    clearLongPress()
    touchRef.current = null
    setTouchDragId(null)
    setTouchDropIndex(null)
  }

  const dropIndexAt = (container: HTMLElement, clientX: number): number => {
    const elements = Array.from(container.querySelectorAll<HTMLElement>('.tab'))
    for (let index = 0; index < elements.length; index += 1) {
      const rect = elements[index].getBoundingClientRect()
      if (clientX < rect.left + rect.width / 2) return index
    }
    return elements.length
  }

  const commitTouchDrop = (session: TouchSession, toIndex: number) => {
    let target = toIndex
    if (session.fromIndex < target) target -= 1
    if (target !== session.fromIndex) moveTab(session.tab.id, target)
  }

  const onTabsPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch' || event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('.tab-close')) return
    const element = target.closest<HTMLElement>('.tab')
    if (!element) return
    const tab = tabs.find((item) => item.id === element.dataset.tabId)
    if (!tab) return
    setTouchActive(true)
    const fromIndex = tabs.indexOf(tab)
    clearLongPress()
    suppressClickRef.current = false
    const session: TouchSession = {
      pointerId: event.pointerId,
      tab,
      fromIndex,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      dragging: false,
      longPress: false,
      timer: null
    }
    session.timer = window.setTimeout(() => {
      const current = touchRef.current
      if (!current || current.pointerId !== session.pointerId || current.dragging) return
      current.longPress = true
      suppressClickRef.current = true
      openContextMenuAt(current.lastX, current.lastY, current.tab)
    }, 500)
    touchRef.current = session
  }

  const onTabsPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = touchRef.current
    if (!session || session.pointerId !== event.pointerId) return
    session.lastX = event.clientX
    session.lastY = event.clientY
    if (session.longPress) return
    if (!session.dragging) {
      if (!shouldStartPan(event.clientX - session.startX, event.clientY - session.startY, 10)) return
      clearLongPress()
      session.dragging = true
      suppressClickRef.current = true
      setTouchDragId(session.tab.id)
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // Pointer capture is best-effort; the tabs container still receives bubbling moves.
      }
    }
    event.preventDefault()
    setTouchDropIndex(dropIndexAt(event.currentTarget, event.clientX))
  }

  const onTabsPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = touchRef.current
    if (!session || session.pointerId !== event.pointerId) return
    clearLongPress()
    if (session.dragging) {
      commitTouchDrop(session, touchDropIndex ?? dropIndexAt(event.currentTarget, event.clientX))
      suppressClickRef.current = true
      window.setTimeout(() => { suppressClickRef.current = false }, 350)
    } else if (session.longPress) {
      suppressClickRef.current = true
      window.setTimeout(() => { suppressClickRef.current = false }, 350)
    }
    resetTouch()
  }

  const onTabsPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    const session = touchRef.current
    if (!session || session.pointerId !== event.pointerId) return
    resetTouch()
  }

  const onTabsClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return
    suppressClickRef.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  const copyAddress = async () => {
    if (!menu) return
    try {
      await window.liuguang.app.writeClipboard(menu.tab.url)
    } catch {
      // ignore
    }
    setMenu(null)
  }

  return (
    <div className="tab-strip" role="tablist" aria-label="标签页">
      <div
        className="tabs"
        onPointerDown={onTabsPointerDown}
        onPointerMove={onTabsPointerMove}
        onPointerUp={onTabsPointerUp}
        onPointerCancel={onTabsPointerCancel}
        onClickCapture={onTabsClickCapture}
      >
        {tabs.map((tab, index) => (
          <TabItem
            key={tab.id}
            tab={tab}
            index={index}
            active={tab.id === activeId}
            touchUi={touchUiRef.current || touchActive}
            touchDragging={touchDragId === tab.id}
            touchDropBefore={touchDropIndex === index && touchDragId !== tab.id}
            onContextMenu={openContextMenu}
            onDropTab={(id, toIndex) => moveTab(id, toIndex)}
          />
        ))}
        <div
          className="tab-drop-tail"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            const id = event.dataTransfer.getData('text/plain')
            if (id) moveTab(id, tabs.length - 1)
          }}
        />
      </div>
      <button type="button" className="new-tab-button" onClick={newTab} aria-label="新建标签页" title="新建标签页 (Ctrl+T)">
        <Plus size={17} />
      </button>
      <div className="tab-strip-spacer" />
      <div className="tab-strip-drag-area" />

      {menu && (
        <div ref={menuRef} className="context-menu" style={{ left: menu.x, top: menu.y }} role="menu">
          <button type="button" className="menu-item" onClick={() => { closeTab(menu.tab.id); setMenu(null) }}>
            <X size={14} /> 关闭标签页
          </button>
          <button type="button" className="menu-item" onClick={() => { closeOtherTabs(menu.tab.id); setMenu(null) }}>
            <Copy size={14} /> 关闭其他标签页
          </button>
          <button
            type="button"
            className="menu-item"
            disabled={closedCount === 0}
            onClick={() => { restoreClosed(); setMenu(null) }}
          >
            <RotateCcw size={14} /> 重新打开关闭的标签页
          </button>
          <div className="menu-separator" />
          <button type="button" className="menu-item" onClick={() => void copyAddress()}>
            <Copy size={14} /> 复制标签页地址
          </button>
        </div>
      )}
    </div>
  )
}
