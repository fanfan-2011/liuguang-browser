import { useMemo, useState } from 'react'
import {
  Bookmark,
  Check,
  Download,
  ExternalLink,
  Folder,
  FolderPlus,
  Globe,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type { BookmarkNode } from '@shared/types'
import { useBrowser } from '../browser/BrowserProvider'
import { EmptyState, PageHeader } from '../components/ui'

function sortNodes(nodes: BookmarkNode[]): BookmarkNode[] {
  return nodes.slice().sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'zh-CN'))
}

export function BookmarksPage() {
  const { bookmarks, activeTab, openUrl, updateSettings, confirm, toast } = useBrowser()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [newFolder, setNewFolder] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')

  const childrenOf = (parentId: string | null) => sortNodes(bookmarks.filter((node) => node.parentId === parentId))
  const currentFolder = selectedId ? bookmarks.find((node) => node.id === selectedId && node.type === 'folder') ?? null : null
  const visible = query.trim()
    ? bookmarks
        .filter((node) => node.type === 'url')
        .filter((node) => (node.title + ' ' + (node.url ?? '')).toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'))
    : childrenOf(currentFolder?.id ?? null)

  const folderPath = useMemo(() => {
    const path: BookmarkNode[] = []
    let cursor = currentFolder
    let guard = 0
    while (cursor && guard < 30) {
      path.unshift(cursor)
      cursor = bookmarks.find((node) => node.id === cursor?.parentId) ?? null
      guard += 1
    }
    return path
  }, [bookmarks, currentFolder])

  const refresh = async () => {
    try {
      await window.liuguang.bookmarks.list()
    } catch {
      // The onChanged event from main refreshes the list; ignore transient failures.
    }
  }

  const addCurrentPage = async () => {
    if (!activeTab || activeTab.kind !== 'web') {
      toast('当前标签页不是网页')
      return
    }
    try {
      await window.liuguang.bookmarks.create({
        type: 'url',
        title: activeTab.title || activeTab.url,
        url: activeTab.url,
        parentId: currentFolder?.id ?? null
      })
      await updateSettings({ bookmarksBarVisible: true })
      toast('已添加到收藏夹')
    } catch {
      toast('添加收藏失败')
    }
  }

  const createFolder = async () => {
    const name = (newFolder ?? '').trim()
    if (!name) {
      setNewFolder(null)
      return
    }
    try {
      const folder = await window.liuguang.bookmarks.create({ type: 'folder', title: name, parentId: currentFolder?.id ?? null })
      setNewFolder(null)
      setSelectedId(folder.id)
    } catch {
      toast('新建文件夹失败')
    }
  }

  const saveTitle = async (node: BookmarkNode) => {
    const title = editingTitle.trim()
    setEditingId(null)
    if (!title || title === node.title) return
    try {
      await window.liuguang.bookmarks.update(node.id, { title })
    } catch {
      toast('重命名失败')
    }
  }

  const remove = async (node: BookmarkNode) => {
    const ok = await confirm({
      title: '删除“' + node.title + '”',
      message: node.type === 'folder' ? '文件夹及其中的所有收藏都会被删除。' : '此收藏将被删除。',
      confirmLabel: '删除',
      danger: true
    })
    if (!ok) return
    try {
      await window.liuguang.bookmarks.remove(node.id)
      if (selectedId === node.id) setSelectedId(null)
    } catch {
      toast('删除失败')
    }
  }

  const importHtml = async () => {
    try {
      const result = await window.liuguang.bookmarks.importHtml()
      if (!result.cancelled) {
        await refresh()
        toast(result.imported > 0 ? '已导入 ' + result.imported + ' 个收藏' : '没有可导入的收藏')
      }
    } catch {
      toast('导入失败')
    }
  }

  const exportHtml = async () => {
    try {
      const result = await window.liuguang.bookmarks.exportHtml()
      if (!result.cancelled && result.path) toast('已导出到 ' + result.path)
    } catch {
      toast('导出失败')
    }
  }

  return (
    <div className="internal-page bookmarks-page">
      <div className="page-scroll">
        <PageHeader
          title="收藏夹"
          subtitle={bookmarks.length + ' 个收藏与文件夹'}
          icon={<Bookmark size={22} />}
          actions={
            <>
              <button type="button" className="secondary-button" onClick={() => void importHtml()}>
                <Upload size={14} /> 导入
              </button>
              <button type="button" className="secondary-button" onClick={() => void exportHtml()}>
                <Download size={14} /> 导出
              </button>
              <button type="button" className="primary-button" disabled={activeTab?.kind !== 'web'} onClick={() => void addCurrentPage()}>
                <Plus size={14} /> 收藏当前页
              </button>
            </>
          }
        />

        <div className="bookmarks-layout">
          <aside className="bookmarks-sidebar">
            <button
              type="button"
              className={'folder-row' + (selectedId === null ? ' is-active' : '')}
              onClick={() => setSelectedId(null)}
            >
              <Bookmark size={15} />
              <span>收藏夹栏</span>
              <small>{bookmarks.filter((node) => node.parentId === null && node.type === 'url').length}</small>
            </button>
            {childrenOf(null)
              .filter((node) => node.type === 'folder')
              .map((folder) => (
                <FolderBranch
                  key={folder.id}
                  folder={folder}
                  all={bookmarks}
                  depth={0}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                />
              ))}
            <button type="button" className="folder-row folder-add" onClick={() => setNewFolder('')}>
              <FolderPlus size={15} />
              <span>新建文件夹</span>
            </button>
          </aside>

          <div className="bookmarks-main">
            <div className="bookmarks-toolbar">
              <div className="bookmarks-breadcrumb">
                <button type="button" className="text-button" onClick={() => setSelectedId(null)}>收藏夹栏</button>
                {folderPath.map((folder) => (
                  <span key={folder.id}>
                    <span className="crumb-sep">/</span>
                    <button type="button" className="text-button" onClick={() => setSelectedId(folder.id)}>{folder.title}</button>
                  </span>
                ))}
              </div>
              <div className="search-row compact-search">
                <Search size={14} />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索收藏" aria-label="搜索收藏" />
                {query && <button type="button" className="icon-button tiny" aria-label="清除搜索" onClick={() => setQuery('')}><X size={13} /></button>}
              </div>
            </div>

            {newFolder !== null && (
              <div className="new-folder-row">
                <Folder size={15} />
                <input
                  autoFocus
                  value={newFolder}
                  onChange={(event) => setNewFolder(event.target.value)}
                  placeholder="文件夹名称"
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void createFolder()
                    if (event.key === 'Escape') setNewFolder(null)
                  }}
                />
                <button type="button" className="icon-button tiny" aria-label="创建" onClick={() => void createFolder()}><Check size={14} /></button>
                <button type="button" className="icon-button tiny" aria-label="取消" onClick={() => setNewFolder(null)}><X size={14} /></button>
              </div>
            )}

            {visible.length === 0 ? (
              <EmptyState
                icon={<Globe size={30} />}
                title={query ? '没有找到匹配的收藏' : '这里还是空的'}
                description={query ? '试试其他关键词。' : '点击右上角“收藏当前页”，把常去的网站收进来。'}
              />
            ) : (
              <div className="bookmark-grid">
                {visible.map((node) => (
                  <div key={node.id} className="bookmark-card">
                    <button
                      type="button"
                      className="bookmark-card-main"
                      onClick={() => {
                        if (node.type === 'folder') setSelectedId(node.id)
                        else if (node.url) openUrl(node.url)
                      }}
                      title={node.url ?? node.title}
                    >
                      <span className={'bookmark-card-icon' + (node.type === 'folder' ? ' is-folder' : '')}>
                        {node.type === 'folder' ? <Folder size={18} /> : <Globe size={17} />}
                      </span>
                      <span className="bookmark-card-text">
                        {editingId === node.id ? (
                          <input
                            autoFocus
                            className="inline-edit"
                            value={editingTitle}
                            onChange={(event) => setEditingTitle(event.target.value)}
                            onBlur={() => void saveTitle(node)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void saveTitle(node)
                              if (event.key === 'Escape') setEditingId(null)
                            }}
                            onClick={(event) => event.stopPropagation()}
                          />
                        ) : (
                          <strong>{node.title}</strong>
                        )}
                        <small>{node.type === 'folder' ? '文件夹' : node.url}</small>
                      </span>
                    </button>
                    <div className="bookmark-card-actions">
                      {node.type === 'url' && node.url && (
                        <button type="button" className="icon-button tiny" title="在新标签页打开" aria-label="在新标签页打开" onClick={() => openUrl(node.url!)}>
                          <ExternalLink size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-button tiny"
                        title="重命名"
                        aria-label="重命名"
                        onClick={() => { setEditingId(node.id); setEditingTitle(node.title) }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button type="button" className="icon-button tiny danger" title="删除" aria-label="删除" onClick={() => void remove(node)}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function FolderBranch({
  folder,
  all,
  depth,
  selectedId,
  onSelect
}: {
  folder: BookmarkNode
  all: BookmarkNode[]
  depth: number
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const children = all.filter((node) => node.parentId === folder.id)
  const folders = sortNodes(children.filter((node) => node.type === 'folder'))
  const count = children.filter((node) => node.type === 'url').length
  return (
    <div>
      <button
        type="button"
        className={'folder-row' + (selectedId === folder.id ? ' is-active' : '')}
        style={{ paddingLeft: 14 + depth * 14 }}
        onClick={() => onSelect(folder.id)}
      >
        <Folder size={15} />
        <span>{folder.title}</span>
        <small>{count}</small>
      </button>
      {folders.map((child) => (
        <FolderBranch key={child.id} folder={child} all={all} depth={depth + 1} selectedId={selectedId} onSelect={onSelect} />
      ))}
    </div>
  )
}
