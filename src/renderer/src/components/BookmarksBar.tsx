import { useEffect, useRef, useState } from 'react'
import { Bookmark, ChevronDown, Folder, Globe } from 'lucide-react'
import type { BookmarkNode } from '@shared/types'
import { useBrowser } from '../browser/BrowserProvider'

function sortNodes(nodes: BookmarkNode[]): BookmarkNode[] {
  return nodes.slice().sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'zh-CN'))
}

function FolderEntry({
  node,
  childrenOf,
  depth,
  onNavigate
}: {
  node: BookmarkNode
  childrenOf: (parentId: string) => BookmarkNode[]
  depth: number
  onNavigate: () => void
}) {
  const { openUrl } = useBrowser()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onGuestPointerDown = () => setOpen(false)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    }
  }, [open])

  const children = childrenOf(node.id)
  return (
    <div ref={ref} className={'bookmark-folder' + (depth > 0 ? ' is-nested' : '')}>
      <button
        type="button"
        className="bookmark-folder-button"
        title={node.title}
        onClick={() => setOpen((value) => !value)}
      >
        <Folder size={14} className="bookmark-folder-icon" />
        <span>{node.title || '未命名文件夹'}</span>
        <ChevronDown size={12} className="bookmark-folder-chevron" />
      </button>
      {open && (
        <div className={'bookmark-folder-menu' + (depth > 0 ? ' nested' : '')} role="menu">
          {children.length === 0 ? (
            <div className="bookmark-empty-menu">此文件夹为空</div>
          ) : (
            children.map((child) =>
              child.type === 'folder' ? (
                <FolderEntry key={child.id} node={child} childrenOf={childrenOf} depth={depth + 1} onNavigate={onNavigate} />
              ) : (
                <button
                  key={child.id}
                  type="button"
                  className="bookmark-menu-item"
                  title={child.url}
                  onClick={() => {
                    if (child.url) openUrl(child.url)
                    setOpen(false)
                    onNavigate()
                  }}
                >
                  <Globe size={14} />
                  <span>{child.title || child.url}</span>
                </button>
              )
            )
          )}
        </div>
      )}
    </div>
  )
}

export function BookmarksBar() {
  const { bookmarks, openUrl, openInternal, toggleBookmarksBar } = useBrowser()
  const root = sortNodes(bookmarks.filter((node) => node.parentId === null))
  const childrenOf = (parentId: string) => sortNodes(bookmarks.filter((node) => node.parentId === parentId))
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    const onGuestPointerDown = () => setMenuOpen(false)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    }
  }, [menuOpen])

  return (
    <div className="bookmarks-bar">
      <div className="bookmarks-items">
        {root.length === 0 ? (
          <div className="bookmarks-empty">收藏的网页会显示在这里</div>
        ) : (
          root.map((node) =>
            node.type === 'folder' ? (
              <FolderEntry
                key={node.id}
                node={node}
                childrenOf={childrenOf}
                depth={0}
                onNavigate={() => setMenuOpen(false)}
              />
            ) : (
              <button
                key={node.id}
                type="button"
                className="bookmark-item"
                title={node.url}
                onClick={() => {
                  if (node.url) openUrl(node.url)
                }}
              >
                <Globe size={14} className="bookmark-item-icon" />
                <span>{node.title || node.url}</span>
              </button>
            )
          )
        )}
      </div>
      <div className="bookmarks-actions" ref={menuRef}>
        <button
          type="button"
          className="icon-button small"
          title="收藏夹管理"
          aria-label="收藏夹管理"
          onClick={() => setMenuOpen((value) => !value)}
        >
          <Bookmark size={14} />
        </button>
        {menuOpen && (
          <div className="bookmark-manage-menu" role="menu">
            <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); openInternal('bookmarks') }}>
              <Bookmark size={14} /> 管理收藏夹
            </button>
            <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); openInternal('bookmarks') }}>
              <Folder size={14} /> 新建收藏文件夹
            </button>
            <div className="menu-separator" />
            <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); toggleBookmarksBar() }}>
              <ChevronDown size={14} /> 隐藏收藏夹栏
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
