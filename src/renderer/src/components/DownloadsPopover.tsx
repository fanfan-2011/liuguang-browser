import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Download,
  ExternalLink,
  FileDown,
  FolderOpen,
  MoreHorizontal,
  Search,
  Trash2,
  X
} from 'lucide-react'
import type { DownloadItemState } from '@shared/types'
import { formatBytes } from '@shared/format'
import { useBrowser } from '../browser/BrowserProvider'

function statusText(item: DownloadItemState): string {
  if (item.state === 'completed') return '已完成 · ' + formatBytes(item.totalBytes || item.receivedBytes)
  if (item.state === 'progressing') {
    if (item.paused) return '已暂停'
    if (item.totalBytes > 0) {
      const percent = Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))
      return percent + '% · ' + formatBytes(item.receivedBytes)
    }
    return formatBytes(item.receivedBytes)
  }
  if (item.state === 'cancelled') return '已取消'
  return item.error ? '下载失败 · ' + item.error : '下载失败'
}

export function DownloadsPopover({ onClose }: { onClose: () => void }) {
  const {
    downloads,
    refreshDownloads,
    openInternal,
    updateSettings,
    settings,
    confirm,
    toast
  } = useBrowser()
  const ref = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    void refreshDownloads()
  }, [refreshDownloads])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (moreOpen && moreRef.current && !moreRef.current.contains(event.target as Node)) {
        if (!target?.closest('[data-download-more-trigger]')) setMoreOpen(false)
      }
      if (ref.current && !ref.current.contains(event.target as Node) && !target?.closest('[data-download-trigger]')) {
        onClose()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (moreOpen) setMoreOpen(false)
      else onClose()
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
  }, [moreOpen, onClose])

  const listed = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const source = keyword ? downloads.filter((item) => item.filename.toLowerCase().includes(keyword)) : downloads
    return source.slice(0, 5)
  }, [downloads, query])

  const run = async (action: () => Promise<void>, errorMessage: string) => {
    try {
      await action()
      await refreshDownloads()
    } catch {
      toast(errorMessage)
    }
  }

  const openFolder = async () => {
    const dir = settings.downloadDir
    if (!dir) {
      toast('尚未设置下载文件夹')
      return
    }
    try {
      const error = await window.liuguang.app.openPath(dir)
      if (error) toast(error)
    } catch {
      toast('无法打开下载文件夹')
    }
  }

  const clearHistory = async () => {
    setMoreOpen(false)
    if (downloads.length === 0) {
      toast('没有可清除的记录')
      return
    }
    const ok = await confirm({
      title: '清除所有下载历史记录',
      message: '只会清除记录，已经下载到磁盘的文件不会被删除。',
      confirmLabel: '清除'
    })
    if (!ok) return
    await run(() => window.liuguang.downloads.clear(), '清除失败')
  }

  const deleteFile = async (item: DownloadItemState) => {
    const ok = await confirm({
      title: '删除文件',
      message: '将从磁盘删除“' + item.filename + '”，并把记录从下载列表中移除。',
      confirmLabel: '删除',
      danger: true
    })
    if (!ok) return
    await run(() => window.liuguang.downloads.deleteFile(item.id), '删除文件失败')
  }

  const hideButton = async () => {
    setMoreOpen(false)
    await updateSettings({ downloadsButtonVisible: false })
    toast('下载按钮已隐藏，可从菜单或 Ctrl+J 打开下载内容')
    onClose()
  }

  return (
    <div className="downloads-popover" ref={ref} role="dialog" aria-label="下载">
      <div className="downloads-popover-head">
        <div className="downloads-popover-title">下载</div>
        <div className="downloads-popover-actions">
          <button type="button" className="icon-button" title="打开下载文件夹" aria-label="打开下载文件夹" onClick={() => void openFolder()}>
            <FolderOpen size={16} />
          </button>
          <button
            type="button"
            className={'icon-button' + (searching ? ' is-active' : '')}
            title="搜索下载文件"
            aria-label="搜索下载文件"
            onClick={() => {
              setSearching((value) => !value)
              setQuery('')
            }}
          >
            <Search size={16} />
          </button>
          <div className="toolbar-menu-wrap">
            <button
              type="button"
              data-download-more-trigger
              className={'icon-button' + (moreOpen ? ' is-active' : '')}
              title="更多"
              aria-label="更多"
              onClick={() => setMoreOpen((value) => !value)}
            >
              <MoreHorizontal size={17} />
            </button>
            {moreOpen && (
              <div className="download-more-menu" ref={moreRef} role="menu">
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setMoreOpen(false)
                    openInternal('downloads')
                    onClose()
                  }}
                >
                  <span className="menu-item-icon"><ExternalLink size={15} /></span>
                  <span className="menu-item-label">打开下载页面</span>
                </button>
                <button type="button" className="menu-item" onClick={() => void clearHistory()}>
                  <span className="menu-item-icon"><Trash2 size={15} /></span>
                  <span className="menu-item-label">清除所有下载历史记录</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setMoreOpen(false)
                    openInternal('settings')
                    onClose()
                  }}
                >
                  <span className="menu-item-icon"><Download size={15} /></span>
                  <span className="menu-item-label">下载设置</span>
                </button>
                <div className="menu-separator" />
                <button type="button" className="menu-item" onClick={() => void hideButton()}>
                  <span className="menu-item-icon"><X size={15} /></span>
                  <span className="menu-item-label">在工具栏上隐藏下载按钮</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {searching && (
        <div className="downloads-popover-search">
          <Search size={14} />
          <input
            autoFocus
            value={query}
            placeholder="搜索下载文件"
            aria-label="搜索下载文件"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}

      <div className="downloads-popover-list">
        {listed.length === 0 ? (
          <div className="downloads-popover-empty">
            <div className="downloads-popover-empty-icon"><Download size={22} /></div>
            <div>{query ? '没有匹配的下载' : '暂无下载内容'}</div>
            <p>{query ? '试试其他关键词。' : '从网页下载的文件会显示在这里。'}</p>
          </div>
        ) : (
          listed.map((item) => {
            const completed = item.state === 'completed'
            const percent =
              item.totalBytes > 0 ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)) : 0
            return (
              <div className="downloads-popover-item" key={item.id}>
                <div className="downloads-popover-file-icon">
                  {completed ? <FileDown size={20} /> : <Download size={20} />}
                </div>
                <div className="downloads-popover-body">
                  <button
                    type="button"
                    className="downloads-popover-name"
                    title={item.filename}
                    disabled={!completed}
                    onClick={() => void run(() => window.liuguang.downloads.open(item.id), '无法打开文件')}
                  >
                    {item.filename}
                  </button>
                  <div className={'downloads-popover-status' + (item.state === 'interrupted' ? ' is-failed' : '')}>
                    {item.state === 'completed' && <Check size={12} />}
                    {statusText(item)}
                  </div>
                  {item.state === 'progressing' && (
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: (percent || 2) + '%' }} />
                    </div>
                  )}
                  {completed && (
                    <div className="downloads-popover-links">
                      <button type="button" onClick={() => void run(() => window.liuguang.downloads.open(item.id), '无法打开文件')}>
                        打开文件
                      </button>
                      <button type="button" onClick={() => void run(() => window.liuguang.downloads.show(item.id), '无法定位文件')}>
                        在文件夹中显示
                      </button>
                    </div>
                  )}
                </div>
                <div className="downloads-popover-item-actions">
                  {completed && (
                    <>
                      <button
                        type="button"
                        className="icon-button"
                        title="在文件夹中显示"
                        aria-label="在文件夹中显示"
                        onClick={() => void run(() => window.liuguang.downloads.show(item.id), '无法定位文件')}
                      >
                        <FolderOpen size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title="删除文件"
                        aria-label="删除文件"
                        onClick={() => void deleteFile(item)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                  {item.state === 'progressing' && !item.paused && (
                    <button
                      type="button"
                      className="icon-button"
                      title="暂停"
                      aria-label="暂停"
                      onClick={() => void run(() => window.liuguang.downloads.pause(item.id), '暂停失败')}
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="downloads-popover-foot">
        <button
          type="button"
          className="text-button"
          onClick={() => {
            openInternal('downloads')
            onClose()
          }}
        >
          查看全部下载
        </button>
        <span>{downloads.length > 5 ? '共 ' + downloads.length + ' 项' : ''}</span>
      </div>
    </div>
  )
}
