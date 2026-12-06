import { useState } from 'react'
import { ArrowRight, Bookmark, Clock, Globe, Search, Settings, Sparkles, Star } from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'
import { greeting } from '@shared/format'
import { engineName } from '@shared/search'
import { Logo } from '../components/Logo'

const QUICK_LINKS = [
  { title: '必应', url: 'https://www.bing.com', color: '#2584d8' },
  { title: '百度', url: 'https://www.baidu.com', color: '#2b6bd6' },
  { title: '哔哩哔哩', url: 'https://www.bilibili.com', color: '#fb7299' },
  { title: '知乎', url: 'https://www.zhihu.com', color: '#1772f6' },
  { title: 'GitHub', url: 'https://github.com', color: '#24292f' },
  { title: '淘宝', url: 'https://www.taobao.com', color: '#ff5000' }
]

export function NewTabPage() {
  const { settings, bookmarks, navigate, openUrl, openInternal } = useBrowser()
  const [query, setQuery] = useState('')
  const date = new Date()
  const dateText = date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日'
  const bookmarkLinks = bookmarks
    .filter((item) => item.type === 'url' && item.parentId === null && item.url)
    .sort((a, b) => a.order - b.order)
    .slice(0, 8)

  return (
    <div className="newtab">
      <div className="newtab-glow newtab-glow-one" />
      <div className="newtab-glow newtab-glow-two" />
      <div className="newtab-content">
        <div className="newtab-heading">
          <div className="newtab-brand">
            <Logo size={56} filled />
            <div>
              <div className="newtab-eyebrow">{dateText}</div>
              <h1>{greeting()}，欢迎回来</h1>
            </div>
          </div>
          <div className="newtab-brand-sub">流光浏览器 · 简洁、快速，属于你的浏览空间</div>
        </div>

        <form
          className="newtab-search"
          onSubmit={(event) => {
            event.preventDefault()
            if (query.trim()) navigate(query)
          }}
        >
          <Search size={21} className="newtab-search-icon" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={'使用 ' + engineName(settings.searchEngine, settings.customSearchUrl) + ' 搜索，或输入网址'}
            aria-label="搜索或输入网址"
          />
          <button type="submit" className="newtab-search-button" aria-label="搜索">
            <ArrowRight size={19} />
          </button>
        </form>

        <div className="quick-links">
          {QUICK_LINKS.map((link) => (
            <button key={link.title} type="button" className="quick-link" onClick={() => openUrl(link.url)}>
              <span className="quick-link-icon" style={{ background: link.color }}>
                {link.title.slice(0, 1)}
              </span>
              <span>{link.title}</span>
            </button>
          ))}
        </div>

        <div className="newtab-columns">
          <section className="newtab-panel">
            <div className="newtab-panel-head">
              <div className="newtab-panel-title">
                <Star size={16} /> 收藏夹
              </div>
              <button type="button" className="text-button" onClick={() => openInternal('bookmarks')}>
                管理 <ArrowRight size={13} />
              </button>
            </div>
            {bookmarkLinks.length === 0 ? (
              <div className="newtab-empty">
                <Bookmark size={22} />
                <span>点击地址栏右侧的星标，收藏你常去的网站</span>
              </div>
            ) : (
              <div className="newtab-bookmarks">
                {bookmarkLinks.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="newtab-bookmark"
                    title={item.url}
                    onClick={() => item.url && openUrl(item.url)}
                  >
                    <span className="newtab-bookmark-icon"><Globe size={15} /></span>
                    <span className="newtab-bookmark-text">
                      <strong>{item.title}</strong>
                      <small>{item.url}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="newtab-panel newtab-tips">
            <div className="newtab-panel-head">
              <div className="newtab-panel-title">
                <Sparkles size={16} /> 小提示
              </div>
            </div>
            <div className="tip-row">
              <kbd>Ctrl</kbd><kbd>L</kbd><span>快速选中地址栏</span>
            </div>
            <div className="tip-row">
              <kbd>Ctrl</kbd><kbd>T</kbd><span>打开新标签页</span>
            </div>
            <div className="tip-row">
              <kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>T</kbd><span>恢复刚关闭的标签页</span>
            </div>
            <div className="newtab-shortcuts">
              <button type="button" className="ghost-button" onClick={() => openInternal('history')}>
                <Clock size={14} /> 历史记录
              </button>
              <button type="button" className="ghost-button" onClick={() => openInternal('settings')}>
                <Settings size={14} /> 设置
              </button>
            </div>
          </section>
        </div>

        <div className="newtab-foot">
          {settings.searchEngine === 'bing' ? '默认使用必应搜索' : '搜索服务可在设置中更改'} · 所有数据保存在本机
        </div>
      </div>
    </div>
  )
}
