import { join } from 'node:path'
import type { SessionState, TabSnapshot } from '../../shared/types'
import { JsonStore } from './json-store'

function sanitizeTab(tab: TabSnapshot): TabSnapshot | null {
  if (!tab || typeof tab.id !== 'string') return null
  const kind = tab.kind === 'internal' ? 'internal' : 'web'
  const url = typeof tab.url === 'string' ? tab.url.slice(0, 4000) : ''
  if (kind === 'web' && !/^https?:\/\//i.test(url)) return null
  if (kind === 'internal' && !/^dsh:\/\/internal\/[a-z]+$/i.test(url)) return null
  return {
    id: tab.id.slice(0, 80),
    kind,
    route: kind === 'internal' ? tab.route?.slice(0, 40) : undefined,
    url,
    title: (tab.title || '').slice(0, 300),
    favicon: tab.favicon?.slice(0, 4000),
    zoom: Number.isFinite(tab.zoom) ? Math.min(3, Math.max(0.25, tab.zoom)) : 1
  }
}

export class SessionStore extends JsonStore<SessionState | null> {
  constructor(userData: string) {
    super(join(userData, 'session.json'), () => null)
  }

  saveState(state: Omit<SessionState, 'savedAt'>): void {
    const tabs = state.tabs.map(sanitizeTab).filter((tab): tab is TabSnapshot => Boolean(tab)).slice(0, 30)
    const activeId = tabs.some((tab) => tab.id === state.activeId) ? state.activeId : tabs[0]?.id ?? null
    const closed = state.closed.map(sanitizeTab).filter((tab): tab is TabSnapshot => Boolean(tab)).slice(0, 20)
    this.data = { tabs, activeId, closed, savedAt: Date.now() }
    this.scheduleSave(500)
  }

  loadState(): SessionState | null {
    if (!this.data || !Array.isArray(this.data.tabs) || this.data.tabs.length === 0) return null
    return this.data
  }

  clear(): void {
    this.data = null
    this.flush()
  }
}
