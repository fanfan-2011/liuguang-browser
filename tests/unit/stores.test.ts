import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BookmarksStore } from '../../src/main/stores/bookmarks'
import { HistoryStore } from '../../src/main/stores/history'
import { SettingsStore } from '../../src/main/stores/settings'
import type { Settings } from '../../src/shared/types'

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'liuguang-store-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('SettingsStore', () => {
  it('sanitizes bad values and persists valid updates', async () => {
    const store = new SettingsStore(dir, 'D:/Downloads')
    expect(store.get().theme).toBe('system')

    const updated = store.update({
      theme: 'neon',
      accent: 'aurora',
      uiScale: 9,
      homepage: 'file:///C:/Windows',
      clearOnExit: { history: true }
    } as unknown as Partial<Settings>)
    expect(updated.theme).toBe('system')
    expect(updated.uiScale).toBe(1.25)
    expect(updated.homepage).toBe('dsh://internal/newtab')
    expect(updated.clearOnExit).toEqual({ history: true, cookies: false, cache: false })
    store.flush()

    const raw = JSON.parse(await readFile(join(dir, 'settings.json'), 'utf8')) as Settings
    expect(raw.clearOnExit.history).toBe(true)
    expect(raw.uiScale).toBe(1.25)
  })

  it('deduplicates never-save origins', () => {
    const store = new SettingsStore(dir, 'D:/Downloads')
    store.setNeverSave('https://a.example', true)
    store.setNeverSave('https://a.example', true)
    store.setNeverSave('https://b.example', true)
    expect(store.get().neverSavePasswords).toEqual(['https://a.example', 'https://b.example'])
    store.setNeverSave('https://a.example', false)
    expect(store.get().neverSavePasswords).toEqual(['https://b.example'])
  })
})

describe('BookmarksStore', () => {
  it('creates nested bookmarks and cascades deletes', () => {
    const store = new BookmarksStore(dir)
    const folder = store.create({ type: 'folder', title: '资料' })
    const child = store.create({ type: 'url', title: 'MDN', url: 'https://developer.mozilla.org', parentId: folder.id })
    const other = store.create({ type: 'url', title: 'Example', url: 'https://example.com' })
    expect(store.list().map((n) => n.id)).toContain(child.id)

    store.remove(folder.id)
    expect(store.data.map((n) => n.id)).toEqual([other.id])
  })

  it('prevents moving a folder into its descendant', () => {
    const store = new BookmarksStore(dir)
    const a = store.create({ type: 'folder', title: 'A' })
    const b = store.create({ type: 'folder', title: 'B' })
    store.update(a.id, { parentId: b.id })
    expect(() => store.update(b.id, { parentId: a.id })).toThrow('不能移动到子文件夹')
  })

  it('rejects empty url bookmarks', () => {
    const store = new BookmarksStore(dir)
    expect(() => store.create({ type: 'url', title: 'empty' })).toThrow('书签地址不能为空')
  })
})

describe('HistoryStore', () => {
  it('deduplicates urls and strips fragments', () => {
    const store = new HistoryStore(dir)
    const first = store.add({ url: 'https://example.com/page#section', title: 'One' })
    expect(first?.url).toBe('https://example.com/page')
    const second = store.add({ url: 'https://example.com/page', title: 'Two' })
    expect(second?.id).toBe(first?.id)
    expect(second?.visitCount).toBe(1)
    expect(second?.title).toBe('Two')

    store.data[0].lastVisit -= 5000
    const third = store.add({ url: 'https://example.com/page', title: 'Three' })
    expect(third?.visitCount).toBe(2)
    expect(store.query({ q: 'three' }).total).toBe(1)
  })

  it('ignores non-web urls and clears recent ranges', () => {
    const store = new HistoryStore(dir)
    expect(store.add({ url: 'dsh://internal/newtab', title: 'newtab' })).toBeNull()
    const recent = store.add({ url: 'https://recent.example', title: 'recent' })!
    const old = store.add({ url: 'https://old.example', title: 'old' })!
    old.lastVisit = Date.now() - 2 * 3600_000
    store.clear('hour')
    expect(store.data.map((e) => e.id)).toEqual([old.id])
    store.clear('all')
    expect(store.data).toHaveLength(0)
  })
})
