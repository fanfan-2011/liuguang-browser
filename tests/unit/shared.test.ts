import { describe, expect, it } from 'vitest'
import { formatBytes, truncate } from '@shared/format'
import { SEARCH_ENGINES, buildSearchUrl, engineName } from '@shared/search'
import { ACCENTS, resolveTheme } from '@shared/theme'

describe('format', () => {
  it('formats byte counts', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1024 * 1024 * 1.5)).toBe('1.5 MB')
    expect(formatBytes(1024 * 1024 * 1024 * 3)).toBe('3.0 GB')
  })

  it('truncates long text', () => {
    expect(truncate('abcdef', 4)).toBe('abc…')
    expect(truncate('abc', 4)).toBe('abc')
  })
})

describe('search engines', () => {
  it('encodes queries', () => {
    expect(buildSearchUrl('a b&c', 'bing', '')).toContain('a%20b%26c')
    expect(buildSearchUrl('x', 'baidu', '')).toContain('wd=x')
    expect(buildSearchUrl('x', 'google', '')).toContain('q=x')
    expect(buildSearchUrl('x', 'duckduckgo', '')).toContain('q=x')
  })

  it('falls back to bing for bad custom urls', () => {
    expect(buildSearchUrl('x', 'custom', 'https://example.org/?q=')).toBe(SEARCH_ENGINES[0].url.replace('%s', 'x'))
  })

  it('names engines', () => {
    expect(engineName('bing', '')).toBe('必应 Bing')
    expect(engineName('baidu', '')).toBe('百度')
    expect(engineName('custom', '')).toBe('自定义')
  })
})

describe('theme', () => {
  it('resolves system theme', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('honours explicit theme', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('exposes accents', () => {
    expect(ACCENTS.map((item) => item.id)).toEqual(['aurora', 'ocean', 'forest', 'sunset', 'rose'])
  })
})
