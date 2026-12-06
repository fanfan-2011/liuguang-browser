import { describe, expect, it } from 'vitest'
import { buildSearchUrl } from '@shared/search'
import { classifyInput, displayHost, isInternalUrl, isSecureUrl, stripHash } from '@shared/url'

describe('classifyInput', () => {
  it('returns null for empty input', () => {
    expect(classifyInput('   ', 'bing', '')).toBeNull()
  })

  it('opens bare domains with https', () => {
    expect(classifyInput('example.com', 'bing', '')).toMatchObject({
      kind: 'url',
      url: 'https://example.com'
    })
  })

  it('uses http for localhost and private addresses', () => {
    expect(classifyInput('localhost:5173/app', 'bing', '')).toMatchObject({
      kind: 'url',
      url: 'http://localhost:5173/app'
    })
    expect(classifyInput('192.168.1.8', 'bing', '')).toMatchObject({
      kind: 'url',
      url: 'http://192.168.1.8'
    })
  })

  it('keeps explicit http and https urls', () => {
    expect(classifyInput('https://example.com/a?b=1', 'bing', '')).toMatchObject({
      kind: 'url',
      url: 'https://example.com/a?b=1'
    })
  })

  it('searches normal words', () => {
    const result = classifyInput('流光 浏览器', 'bing', '')
    expect(result?.kind).toBe('search')
    expect(result?.query).toBe('流光 浏览器')
    expect(result?.url).toBe(buildSearchUrl('流光 浏览器', 'bing', ''))
  })

  it('supports custom search engines', () => {
    const result = classifyInput('hello world', 'custom', 'https://example.org/find?q=%s')
    expect(result?.url).toBe('https://example.org/find?q=hello%20world')
  })

  it('blocks dangerous schemes', () => {
    expect(classifyInput('javascript:alert(1)', 'bing', '')?.kind).toBe('blocked')
    expect(classifyInput('data:text/html,hi', 'bing', '')?.kind).toBe('blocked')
    expect(classifyInput('file:///C:/Windows', 'bing', '')?.kind).toBe('blocked')
    expect(classifyInput('chrome://settings', 'bing', '')?.kind).toBe('blocked')
  })

  it('maps internal urls and rejects unknown routes', () => {
    expect(classifyInput('dsh://internal/settings', 'bing', '')).toMatchObject({
      kind: 'internal',
      url: 'dsh://internal/settings'
    })
    expect(classifyInput('dsh://internal/unknown', 'bing', '')).toMatchObject({
      kind: 'internal',
      url: 'dsh://internal/newtab'
    })
    expect(classifyInput('dsh://newtab', 'bing', '')?.url).toBe('dsh://internal/newtab')
  })
})

describe('url helpers', () => {
  it('detects internal urls', () => {
    expect(isInternalUrl('dsh://internal/history')).toBe(true)
    expect(isInternalUrl('dsh://newtab')).toBe(true)
    expect(isInternalUrl('https://example.com')).toBe(false)
  })

  it('formats hosts and security', () => {
    expect(displayHost('https://example.com:8443/a')).toBe('example.com:8443')
    expect(displayHost('not a url')).toBe('not a url')
    expect(isSecureUrl('https://example.com')).toBe(true)
    expect(isSecureUrl('http://example.com')).toBe(false)
  })

  it('strips fragments for history keys', () => {
    expect(stripHash('https://example.com/a#top')).toBe('https://example.com/a')
  })
})
