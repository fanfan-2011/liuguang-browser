import { describe, expect, it } from 'vitest'
import { bookmarksToHtml, parseBookmarksHtml } from '../../src/main/services/bookmark-html'

const SAMPLE = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>开发</H3>
  <DL><p>
    <DT><A HREF="https://developer.mozilla.org/">MDN &amp; Docs</A>
    <DT><A HREF="javascript:alert(1)">bad</A>
    <DT><H3>工具</H3>
    <DL><p>
      <DT><A HREF="https://github.com/">GitHub</A>
    </DL><p>
  </DL><p>
  <DT><A HREF="https://example.com/">Example</A>
</DL><p>`

describe('bookmark html', () => {
  it('parses folders and ignores unsafe urls', () => {
    const tree = parseBookmarksHtml(SAMPLE)
    expect(tree).toHaveLength(2)
    expect(tree[0].title).toBe('开发')
    expect(tree[0].children?.[0]).toMatchObject({
      title: 'MDN & Docs',
      url: 'https://developer.mozilla.org/'
    })
    expect(tree[0].children?.[1].children?.[0].url).toBe('https://github.com/')
    expect(tree[1]).toMatchObject({ title: 'Example', url: 'https://example.com/' })
    expect(JSON.stringify(tree)).not.toContain('javascript:')
  })

  it('exports a Netscape bookmark file and round trips', () => {
    const html = bookmarksToHtml([
      {
        title: '文件夹',
        children: [{ title: 'A & B', url: 'https://example.com/?a=1&b=2' }]
      }
    ])
    expect(html).toContain('<!DOCTYPE NETSCAPE-Bookmark-file-1>')
    expect(html).toContain('A &amp; B')
    expect(html).toContain('&amp;b=2')
    const parsed = parseBookmarksHtml(html)
    expect(parsed[0].children?.[0].url).toBe('https://example.com/?a=1&b=2')
  })
})
