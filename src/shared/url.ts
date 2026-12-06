import { buildSearchUrl } from './search'
import type { SearchEngineId } from './types'

export type InputKind = 'url' | 'search' | 'internal' | 'blocked'

export interface ClassifiedInput {
  kind: InputKind
  url: string
  query?: string
}

const INTERNAL_PREFIXES = [
  'dsh://internal/newtab',
  'dsh://internal/settings',
  'dsh://internal/history',
  'dsh://internal/downloads',
  'dsh://internal/bookmarks',
  'dsh://internal/passwords',
  'dsh://internal/about',
  'dsh://internal/pdf'
]

const PRIVATE_HOST =
  /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i

export function isInternalUrl(value: string): boolean {
  const v = value.trim().toLowerCase()
  return v === 'dsh://newtab' || v.startsWith('dsh://internal/')
}

export function isWebUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function classifyInput(
  input: string,
  engine: SearchEngineId,
  customSearchUrl: string
): ClassifiedInput | null {
  const raw = input.trim()
  if (!raw) return null

  const lower = raw.toLowerCase()
  if (isInternalUrl(raw)) {
    const route = lower === 'dsh://newtab' ? 'newtab' : lower.replace('dsh://internal/', '').split(/[/?#]/)[0]
    const allowed = ['newtab', 'settings', 'history', 'downloads', 'bookmarks', 'passwords', 'about', 'pdf']
    if (route === 'pdf' && /[?&]source=/.test(raw)) return { kind: 'internal', url: raw }
    if (allowed.includes(route)) return { kind: 'internal', url: 'dsh://internal/' + route }
    return { kind: 'internal', url: 'dsh://internal/newtab' }
  }

  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('file:') || lower.startsWith('blob:')) {
    return { kind: 'blocked', url: raw }
  }

  if (/^https?:\/\//i.test(raw)) return { kind: 'url', url: raw }

  // host:port/path (localhost:5173, example.com:8080) is a URL, not a scheme.
  const hostWithPort = /^(localhost|\[[0-9a-f:]+\]|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9-]+(?:\.[a-z0-9-]+)+):\d+(?:[/?#]|$)/i
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !hostWithPort.test(raw)) {
    return { kind: 'blocked', url: raw }
  }

  if (/\s/.test(raw)) {
    return { kind: 'search', url: buildSearchUrl(raw, engine, customSearchUrl), query: raw }
  }

  if (INTERNAL_PREFIXES.some((p) => lower.startsWith(p))) return { kind: 'internal', url: raw }

  const looksLikeHost =
    /^[^\s/?#]+\.[^\s/?#]+/.test(raw) ||
    /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(raw) ||
    /^localhost(:\d+)?(\/.*)?$/i.test(raw) ||
    /^\[[0-9a-f:]+\](:\d+)?(\/.*)?$/i.test(raw)

  if (looksLikeHost) {
    const hostPart = raw.split(/[/?#]/)[0]
    const hostname = hostPart.replace(/^\[/, '').replace(/\](:\d+)?$/, '').replace(/:\d+$/, '')
    const scheme = PRIVATE_HOST.test(hostname) || hostname.endsWith('.local') ? 'http' : 'https'
    return { kind: 'url', url: scheme + '://' + raw }
  }

  return { kind: 'search', url: buildSearchUrl(raw, engine, customSearchUrl), query: raw }
}

export function safeOrigin(value: string): string {
  try {
    return new URL(value).origin
  } catch {
    return ''
  }
}

export function displayHost(value: string): string {
  try {
    return new URL(value).host
  } catch {
    return value
  }
}

export function isSecureUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export function stripHash(value: string): string {
  try {
    const u = new URL(value)
    u.hash = ''
    return u.toString()
  } catch {
    return value
  }
}
