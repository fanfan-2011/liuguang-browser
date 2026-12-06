import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Clock, Globe, Search, Trash2, X } from 'lucide-react'
import type { HistoryEntry, HistoryRange } from '@shared/types'
import { dayLabel, formatTime } from '@shared/format'
import { useBrowser } from '../browser/BrowserProvider'
import { EmptyState, PageHeader } from '../components/ui'

const PAGE_SIZE = 60

export function HistoryPage() {
  const { navigate, confirm, toast } = useBrowser()
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<HistoryEntry[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [range, setRange] = useState<HistoryRange>('day')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await window.liuguang.history.query({
        q: query.trim() || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE
      })
      setItems(result.items)
      setTotal(result.total)
    } catch {
      toast('读取历史记录失败')
    } finally {
      setLoading(false)
    }
  }, [query, page, toast])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 180)
    return () => window.clearTimeout(timer)
  }, [load])

  const grouped = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>()
    for (const item of items) {
      const label = dayLabel(item.lastVisit)
      const list = map.get(label) ?? []
      list.push(item)
      map.set(label, list)
    }
    return [...map.entries()]
  }, [items])

  const removeOne = async (id: string) => {
    try {
      await window.liuguang.history.remove(id)
      await load()
    } catch {
      toast('删除失败')
    }
  }

  const clearHistory = async () => {
    const labels: Record<HistoryRange, string> = { hour: '最近一小时', day: '今天', week: '最近一周', all: '全部' }
    const ok = await confirm({
      title: '清除' + labels[range] + '的历史记录',
      message: '清除后无法恢复，收藏夹不受影响。',
      confirmLabel: '清除',
      danger: true
    })
    if (!ok) return
    try {
      await window.liuguang.history.clear(range)
      setPage(0)
      await load()
      toast('历史记录已清除')
    } catch {
      toast('清除失败')
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="internal-page history-page">
      <div className="page-scroll">
        <PageHeader
          title="历史记录"
          subtitle={total > 0 ? '共 ' + total + ' 条记录' : '你访问过的网页会出现在这里'}
          icon={<Clock size={22} />}
          actions={
            <>
              <select className="select compact" value={range} onChange={(event) => setRange(event.target.value as HistoryRange)}>
                <option value="hour">最近一小时</option>
                <option value="day">今天</option>
                <option value="week">最近一周</option>
                <option value="all">全部</option>
              </select>
              <button type="button" className="secondary-button" onClick={() => void clearHistory()}>
                <Trash2 size={14} /> 清除记录
              </button>
            </>
          }
        />

        <div className="search-row">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(0) }}
            placeholder="搜索历史记录"
            aria-label="搜索历史记录"
          />
          {query && (
            <button type="button" className="icon-button tiny" aria-label="清除搜索" onClick={() => { setQuery(''); setPage(0) }}>
              <X size={14} />
            </button>
          )}
        </div>

        {loading && items.length === 0 ? (
          <div className="page-loading">正在读取历史记录…</div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Clock size={30} />}
            title={query ? '没有找到匹配的记录' : '还没有历史记录'}
            description={query ? '试试其他关键词。' : '浏览网页后，这里会按时间显示访问记录。'}
          />
        ) : (
          <div className="history-list">
            {grouped.map(([label, entries]) => (
              <section key={label} className="history-group">
                <h2 className="history-day">{label}</h2>
                {entries.map((item) => (
                  <div key={item.id} className="history-row">
                    <button type="button" className="history-main" onClick={() => navigate(item.url)} title={item.url}>
                      <span className="history-favicon"><Globe size={15} /></span>
                      <span className="history-title">{item.title || item.url}</span>
                      <span className="history-url">{item.url}</span>
                      <span className="history-time">{formatTime(item.lastVisit)}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-button tiny history-remove"
                      aria-label="从历史记录中移除"
                      title="从历史记录中移除"
                      onClick={() => void removeOne(item.id)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}

        {pages > 1 && (
          <div className="pagination">
            <button type="button" className="secondary-button compact" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>
              <ChevronLeft size={14} /> 上一页
            </button>
            <span>第 {page + 1} / {pages} 页</span>
            <button type="button" className="secondary-button compact" disabled={page + 1 >= pages} onClick={() => setPage((value) => value + 1)}>
              下一页 <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
