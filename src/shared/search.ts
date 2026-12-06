import type { SearchEngine, SearchEngineId } from './types'

export const SEARCH_ENGINES: SearchEngine[] = [
  { id: 'bing', name: '必应 Bing', url: 'https://www.bing.com/search?q=%s' },
  { id: 'baidu', name: '百度', url: 'https://www.baidu.com/s?wd=%s' },
  { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=%s' },
  { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' }
]

export function engineTemplate(id: SearchEngineId, custom: string): string {
  if (id === 'custom') return custom.trim()
  return SEARCH_ENGINES.find((e) => e.id === id)?.url ?? SEARCH_ENGINES[0].url
}

export function buildSearchUrl(query: string, id: SearchEngineId, custom: string): string {
  const q = query.trim()
  const encoded = encodeURIComponent(q)
  const template = engineTemplate(id, custom)
  if (!template.includes('%s')) return 'https://www.bing.com/search?q=' + encoded
  return template.replace('%s', encoded)
}

export function engineName(id: SearchEngineId, custom: string): string {
  if (id === 'custom') return '自定义'
  return SEARCH_ENGINES.find((e) => e.id === id)?.name ?? '必应 Bing'
}
