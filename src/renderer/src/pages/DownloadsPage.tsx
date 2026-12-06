import { useEffect, useMemo, useState } from 'react'
import { Download, ExternalLink, FileDown, FolderOpen, Pause, Play, RotateCw, Trash2, X } from 'lucide-react'
import type { DownloadItemState } from '@shared/types'
import { formatBytes, formatDate } from '@shared/format'
import { useBrowser } from '../browser/BrowserProvider'
import { EmptyState, PageHeader, Segmented } from '../components/ui'

type Filter = 'all' | 'progressing' | 'completed' | 'interrupted'

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function DownloadsPage() {
  const { downloads, refreshDownloads, confirm, toast, settings } = useBrowser()
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    void refreshDownloads()
  }, [refreshDownloads])

  const counts = useMemo(() => ({
    progressing: downloads.filter((item) => item.state === 'progressing' || item.state === 'interrupted').length,
    completed: downloads.filter((item) => item.state === 'completed').length
  }), [downloads])

  const filtered = downloads.filter((item) => {
    if (filter === 'all') return true
    if (filter === 'progressing') return item.state === 'progressing' || item.state === 'interrupted'
    return item.state === filter
  })

  const run = async (action: () => Promise<void>, errorMessage: string) => {
    try {
      await action()
      await refreshDownloads()
    } catch {
      toast(errorMessage)
    }
  }

  const clearFinished = async () => {
    if (!downloads.some((item) => item.state !== 'progressing')) {
      toast('没有可清除的记录')
      return
    }
    const ok = await confirm({
      title: '清除下载记录',
      message: '只会清除记录，已经下载到磁盘的文件不会被删除。',
      confirmLabel: '清除'
    })
    if (!ok) return
    await run(() => window.liuguang.downloads.clear(), '清除失败')
  }

  const openFolder = async () => {
    const dir = settings.downloadDir
    if (!dir) return
    try {
      const error = await window.liuguang.app.openPath(dir)
      if (error) toast(error)
    } catch {
      toast('无法打开下载文件夹')
    }
  }

  return (
    <div className="internal-page downloads-page">
      <div className="page-scroll">
        <PageHeader
          title="下载内容"
          subtitle={counts.progressing > 0 ? counts.progressing + ' 个下载正在进行' : '查看与管理下载的文件'}
          icon={<Download size={22} />}
          actions={
            <>
              <button type="button" className="secondary-button" onClick={() => void openFolder()}>
                <FolderOpen size={14} /> 下载文件夹
              </button>
              <button type="button" className="secondary-button" onClick={() => void clearFinished()}>
                <Trash2 size={14} /> 清除记录
              </button>
            </>
          }
        />

        <div className="filter-tabs">
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: '全部' },
              { value: 'progressing', label: '进行中' },
              { value: 'completed', label: '已完成' },
              { value: 'interrupted', label: '失败' }
            ]}
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<FileDown size={30} />}
            title={filter === 'all' ? '暂无下载内容' : '没有符合筛选条件的下载'}
            description="从网页下载的文件会显示在这里。"
          />
        ) : (
          <div className="download-list">
            {filtered.map((item) => (
              <DownloadRow
                key={item.id}
                item={item}
                onPause={() => void run(() => window.liuguang.downloads.pause(item.id), '暂停失败')}
                onResume={() => void run(() => window.liuguang.downloads.resume(item.id), '继续下载失败')}
                onCancel={() => void run(() => window.liuguang.downloads.cancel(item.id), '取消下载失败')}
                onOpen={() => void run(() => window.liuguang.downloads.open(item.id), '无法打开文件')}
                onShow={() => void run(() => window.liuguang.downloads.show(item.id), '无法在文件夹中显示')}
                onRemove={() => void run(() => window.liuguang.downloads.remove(item.id), '移除记录失败')}
                onRetry={() => toast('请回到原网页重新下载')}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function DownloadRow({
  item,
  onPause,
  onResume,
  onCancel,
  onOpen,
  onShow,
  onRemove,
  onRetry
}: {
  item: DownloadItemState
  onPause: () => void
  onResume: () => void
  onCancel: () => void
  onOpen: () => void
  onShow: () => void
  onRemove: () => void
  onRetry: () => void
}) {
  const done = item.state === 'completed'
  const failed = item.state === 'interrupted' || item.state === 'cancelled'
  const percent = item.totalBytes > 0 ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)) : 0
  const status = item.state === 'progressing'
    ? (item.paused ? '已暂停' : percent + '% · ' + formatBytes(item.receivedBytes) + ' / ' + formatBytes(item.totalBytes))
    : item.state === 'completed'
      ? formatBytes(item.totalBytes || item.receivedBytes) + ' · ' + formatDate(item.endedAt ?? item.startedAt)
      : item.state === 'cancelled'
        ? '已取消'
        : '下载失败' + (item.error ? ' · ' + item.error : '')

  return (
    <div className="download-row">
      <div className="download-icon"><FileDown size={20} /></div>
      <div className="download-body">
        <div className="download-name" title={item.filename}>{item.filename}</div>
        <div className="download-meta">
          <span>{hostOf(item.url)}</span>
          <span className={failed ? 'download-failed' : done ? 'download-done' : ''}>{status}</span>
        </div>
        {item.state === 'progressing' && (
          <div className="progress-track">
            <div className="progress-fill" style={{ width: (percent || 2) + '%' }} />
          </div>
        )}
        <div className="download-path" title={item.savePath}>{item.savePath}</div>
      </div>
      <div className="download-actions">
        {item.state === 'progressing' && (
          item.paused ? (
            <button type="button" className="icon-button" title="继续" aria-label="继续" onClick={onResume}><Play size={15} /></button>
          ) : (
            <button type="button" className="icon-button" title="暂停" aria-label="暂停" onClick={onPause}><Pause size={15} /></button>
          )
        )}
        {item.state === 'progressing' && (
          <button type="button" className="icon-button" title="取消" aria-label="取消" onClick={onCancel}><X size={15} /></button>
        )}
        {done && (
          <>
            <button type="button" className="icon-button" title="打开文件" aria-label="打开文件" onClick={onOpen}><ExternalLink size={15} /></button>
            <button type="button" className="icon-button" title="在文件夹中显示" aria-label="在文件夹中显示" onClick={onShow}><FolderOpen size={15} /></button>
          </>
        )}
        {failed && (
          <button type="button" className="icon-button" title="重新下载" aria-label="重新下载" onClick={onRetry}><RotateCw size={15} /></button>
        )}
        {!done && item.state !== 'progressing' && (
          <button type="button" className="icon-button" title="移除记录" aria-label="移除记录" onClick={onRemove}><Trash2 size={15} /></button>
        )}
        {done && (
          <button type="button" className="icon-button" title="移除记录" aria-label="移除记录" onClick={onRemove}><Trash2 size={15} /></button>
        )}
      </div>
    </div>
  )
}
