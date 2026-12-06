export interface PdfInternalTarget {
  source: string
  title?: string
}

export function isPdfUrl(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    return /\.pdf$/i.test(url.pathname)
  } catch {
    return false
  }
}

export function isLocalPdfPath(value: string): boolean {
  const clean = value.trim().replace(/^"|"$/g, '')
  if (!clean) return false
  if (!/\.pdf$/i.test(clean)) return false
  if (/^[a-z]:[\\/]/i.test(clean)) return true
  return !/^(file|https?|data|blob|mailto):/i.test(clean)
}

export function buildPdfInternalUrl(source: string, title?: string): string {
  const params = new URLSearchParams()
  params.set('source', source)
  if (title) params.set('title', title)
  return 'dsh://internal/pdf?' + params.toString()
}

export function parsePdfInternalUrl(value: string): PdfInternalTarget | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'dsh:' || url.hostname !== 'internal') return null
    if (url.pathname.replace(/^\/+/, '').split('/')[0] !== 'pdf') return null
    const source = url.searchParams.get('source')
    if (!source) return null
    return { source, title: url.searchParams.get('title') || undefined }
  } catch {
    return null
  }
}

export function pdfFileName(source: string, fallback = '文档.pdf'): string {
  const clean = source.trim()
  if (/^[a-z]:[\\/]/i.test(clean)) {
    const parts = clean.split(/[\\/]/)
    return parts[parts.length - 1] || fallback
  }
  try {
    const url = new URL(source)
    const name = decodeURIComponent(url.pathname.split('/').pop() || '')
    return name || fallback
  } catch {
    const parts = source.split(/[\\/]/)
    return parts[parts.length - 1] || fallback
  }
}
