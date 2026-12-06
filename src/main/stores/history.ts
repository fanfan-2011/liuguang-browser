import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { HistoryEntry, HistoryQuery, HistoryRange, HistoryResult } from '../../shared/types'
import { stripHash } from '../../shared/url'
import { JsonStore } from './json-store'

const MAX_ENTRIES = 5000

export class HistoryStore extends JsonStore<HistoryEntry[]> {
  constructor(userData: string) {
    super(join(userData, 'history.json'), () => [])
  }

  add(input: { url: string; title: string }): HistoryEntry | null {
    const url = stripHash(input.url)
    if (!/^https?:\/\//i.test(url)) return null
    const now = Date.now()
    const existing = this.data.find((entry) => entry.url === url)
    if (existing) {
      if (now - existing.lastVisit < 2000) {
        if (input.title && input.title !== existing.title) {
          existing.title = input.title
          this.scheduleSave()
        }
        return existing
      }
      existing.lastVisit = now
      existing.visitCount += 1
      if (input.title) existing.title = input.title
      this.scheduleSave()
      return existing
    }
    const entry: HistoryEntry = {
      id: randomUUID(),
      url,
      title: input.title || url,
      firstVisit: now,
      lastVisit: now,
      visitCount: 1
    }
    this.data = [entry, ...this.data]
    if (this.data.length > MAX_ENTRIES) {
      this.data.sort((a, b) => b.lastVisit - a.lastVisit)
      this.data = this.data.slice(0, MAX_ENTRIES)
    }
    this.scheduleSave()
    return entry
  }

  query(query: HistoryQuery = {}): HistoryResult {
    const q = (query.q || '').trim().toLowerCase()
    const limit = Math.min(200, Math.max(1, query.limit ?? 50))
    const offset = Math.max(0, query.offset ?? 0)
    const sorted = this.data.slice().sort((a, b) => b.lastVisit - a.lastVisit)
    const filtered = q
      ? sorted.filter((e) => e.url.toLowerCase().includes(q) || e.title.toLowerCase().includes(q))
      : sorted
    return { items: filtered.slice(offset, offset + limit), total: filtered.length }
  }

  remove(id: string): void {
    this.data = this.data.filter((entry) => entry.id !== id)
    this.scheduleSave()
  }

  clear(range: HistoryRange): void {
    if (range === 'all') {
      this.data = []
    } else {
      const span = range === 'hour' ? 3600_000 : range === 'day' ? 86400_000 : 7 * 86400_000
      const cutoff = Date.now() - span
      this.data = this.data.filter((entry) => entry.lastVisit < cutoff)
    }
    this.scheduleSave()
  }
}
