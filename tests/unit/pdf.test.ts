import { describe, expect, it } from 'vitest'
import { buildPdfInternalUrl, isLocalPdfPath, isPdfUrl, parsePdfInternalUrl, pdfFileName } from '../../src/shared/pdf'

describe('shared/pdf', () => {
  it('识别 http(s) PDF 地址', () => {
    expect(isPdfUrl('https://example.com/docs/report.pdf')).toBe(true)
    expect(isPdfUrl('https://example.com/docs/report.PDF?download=1')).toBe(true)
    expect(isPdfUrl('https://example.com/docs/report.pdf.html')).toBe(false)
    expect(isPdfUrl('file:///C:/docs/report.pdf')).toBe(false)
    expect(isPdfUrl('not a url')).toBe(false)
  })

  it('识别本地 PDF 路径', () => {
    expect(isLocalPdfPath('C:\\Users\\fanha\\Desktop\\报告.pdf')).toBe(true)
    expect(isLocalPdfPath('"D:\\浏览器\\sample.pdf"')).toBe(true)
    expect(isLocalPdfPath('https://example.com/a.pdf')).toBe(false)
    expect(isLocalPdfPath('C:\\Users\\fanha\\notes.txt')).toBe(false)
    expect(isLocalPdfPath('')).toBe(false)
  })

  it('构建并解析内部 PDF 地址', () => {
    const url = buildPdfInternalUrl('C:\\Users\\fanha\\学习资料.pdf', '学习资料')
    expect(url.startsWith('dsh://internal/pdf?')).toBe(true)
    expect(parsePdfInternalUrl(url)).toEqual({ source: 'C:\\Users\\fanha\\学习资料.pdf', title: '学习资料' })
  })

  it('拒绝非 PDF 内部地址', () => {
    expect(parsePdfInternalUrl('dsh://internal/settings')).toBeNull()
    expect(parsePdfInternalUrl('dsh://internal/pdf')).toBeNull()
    expect(parsePdfInternalUrl('https://example.com/a.pdf')).toBeNull()
    expect(parsePdfInternalUrl('dsh://internal/pdf?source=')).toBeNull()
  })

  it('从地址推断文件名', () => {
    expect(pdfFileName('https://example.com/docs/%E6%8A%A5%E5%91%8A.pdf')).toBe('报告.pdf')
    expect(pdfFileName('C:\\Users\\fanha\\Desktop\\sample.pdf')).toBe('sample.pdf')
    expect(pdfFileName('')).toBe('文档.pdf')
  })
})
