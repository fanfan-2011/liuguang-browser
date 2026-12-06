import type { PdfPrintPageMode, PdfPrintPaperSize } from './types'

export const PAPER_SIZES: Record<PdfPrintPaperSize, { width: number; height: number; label: string }> = {
  A4: { width: 210, height: 297, label: 'A4（210 × 297 毫米）' },
  A5: { width: 148, height: 210, label: 'A5（148 × 210 毫米）' },
  A3: { width: 297, height: 420, label: 'A3（297 × 420 毫米）' },
  Letter: { width: 215.9, height: 279.4, label: 'Letter（8.5 × 11 英寸）' },
  Legal: { width: 215.9, height: 355.6, label: 'Legal（8.5 × 14 英寸）' },
  Tabloid: { width: 279.4, height: 431.8, label: 'Tabloid（11 × 17 英寸）' }
}

export const PAGES_PER_SHEET_OPTIONS = [1, 2, 4, 6, 9, 16] as const

/** Parses Chrome-style page ranges such as "1-5、8、11-13". */
export function parsePageRangeInput(value: string, total: number): number[] {
  const max = Math.max(0, Math.floor(total))
  if (!value || max <= 0) return []
  const found = new Set<number>()
  for (const part of value.split(/[,，、;；\s]+/)) {
    if (!part) continue
    const match = /^(\d+)(?:\s*[-–—~]\s*(\d+))?$/.exec(part)
    if (!match) continue
    let start = Number(match[1])
    let end = match[2] ? Number(match[2]) : start
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue
    if (start > end) [start, end] = [end, start]
    start = Math.max(1, start)
    end = Math.min(max, end)
    for (let page = start; page <= end; page += 1) found.add(page)
  }
  return [...found].sort((left, right) => left - right)
}

export function resolvePrintPages(mode: PdfPrintPageMode, total: number, custom: string): number[] {
  const max = Math.max(0, Math.floor(total))
  if (max <= 0) return []
  if (mode === 'custom') return parsePageRangeInput(custom, max)
  const pages: number[] = []
  for (let page = 1; page <= max; page += 1) {
    if (mode === 'odd' && page % 2 === 0) continue
    if (mode === 'even' && page % 2 === 1) continue
    pages.push(page)
  }
  return pages
}

/** Collapses a page list into the contiguous ranges accepted by Chromium. */
export function collapsePageRanges(pages: number[]): { from: number; to: number }[] {
  const sorted = [...new Set(pages)].filter((page) => Number.isInteger(page) && page > 0).sort((left, right) => left - right)
  const ranges: { from: number; to: number }[] = []
  for (const page of sorted) {
    const last = ranges[ranges.length - 1]
    if (last && page === last.to + 1) last.to = page
    else ranges.push({ from: page, to: page })
  }
  return ranges
}

export function printSheetCount(pageCount: number, pagesPerSheet: number): number {
  const count = Math.max(0, Math.floor(pageCount))
  const perSheet = Math.max(1, Math.floor(pagesPerSheet) || 1)
  return Math.ceil(count / perSheet)
}

export function groupPagesForSheets(pages: number[], pagesPerSheet: number): number[][] {
  const perSheet = Math.max(1, Math.floor(pagesPerSheet) || 1)
  const sheets: number[][] = []
  for (let index = 0; index < pages.length; index += perSheet) {
    sheets.push(pages.slice(index, index + perSheet))
  }
  return sheets
}

export function paperDimensionsMm(size: PdfPrintPaperSize, landscape: boolean): { width: number; height: number } {
  const paper = PAPER_SIZES[size] ?? PAPER_SIZES.A4
  return landscape
    ? { width: paper.height, height: paper.width }
    : { width: paper.width, height: paper.height }
}
