export interface ImportedBookmark {
  title: string
  url?: string
  children?: ImportedBookmark[]
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
}

function cleanText(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim()
}

export function parseBookmarksHtml(html: string): ImportedBookmark[] {
  const root: ImportedBookmark[] = []
  const stack: ImportedBookmark[][] = [root]
  let pendingFolder: ImportedBookmark | null = null
  const token = /<DL[^>]*>|<\/DL>|<H3[^>]*>([\s\S]*?)<\/H3>|<A[^>]*?HREF\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/A>/gi
  let match: RegExpExecArray | null
  while ((match = token.exec(html)) !== null) {
    const raw = match[0]
    if (/^<DL/i.test(raw)) {
      const list: ImportedBookmark[] = pendingFolder ? (pendingFolder.children ??= []) : stack[stack.length - 1]
      stack.push(list)
      pendingFolder = null
      continue
    }
    if (/^<\/DL/i.test(raw)) {
      if (stack.length > 1) stack.pop()
      pendingFolder = null
      continue
    }
    if (match[1] !== undefined) {
      const folder: ImportedBookmark = { title: cleanText(match[1]) || '文件夹', children: [] }
      stack[stack.length - 1].push(folder)
      pendingFolder = folder
      continue
    }
    const url = decodeEntities(match[2] || '').trim()
    if (!/^https?:\/\//i.test(url)) continue
    const title = cleanText(match[3] || '') || url
    stack[stack.length - 1].push({ title: title.slice(0, 200), url })
    pendingFolder = null
  }
  const prune = (items: ImportedBookmark[]): ImportedBookmark[] => {
    return items
      .map((item) => {
        if (item.url) return item
        const children = prune(item.children ?? [])
        return { title: item.title, children }
      })
      .filter((item) => Boolean(item.url) || (item.children && item.children.length > 0))
  }
  return prune(root)
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function bookmarksToHtml(nodes: { title: string; url?: string; children?: unknown[] }[], title = '流光浏览器收藏夹'): string {
  const lines: string[] = []
  const walk = (items: { title: string; url?: string; children?: unknown[] }[], indent: number): void => {
    const pad = '    '.repeat(indent)
    for (const item of items) {
      if (item.url) {
        lines.push(`${pad}<DT><A HREF="${escapeHtml(item.url)}">${escapeHtml(item.title)}</A>`)
      } else {
        lines.push(`${pad}<DT><H3>${escapeHtml(item.title)}</H3>`)
        lines.push(`${pad}<DL><p>`)
        walk((item.children ?? []) as { title: string; url?: string; children?: unknown[] }[], indent + 1)
        lines.push(`${pad}</DL><p>`)
      }
    }
  }
  walk(nodes, 1)
  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>' + escapeHtml(title) + '</H1>',
    '<DL><p>',
    ...lines,
    '</DL><p>',
    ''
  ].join('\n')
}
