import { describe, expect, it } from 'vitest'
import {
  PAPER_SIZES,
  collapsePageRanges,
  groupPagesForSheets,
  paperDimensionsMm,
  parsePageRangeInput,
  printSheetCount,
  resolvePrintPages
} from '../../src/shared/print'

describe('shared/print', () => {
  it('解析 Chrome 风格页码范围', () => {
    expect(parsePageRangeInput('1-5,8,11-13', 20)).toEqual([1, 2, 3, 4, 5, 8, 11, 12, 13])
    expect(parsePageRangeInput('1-5、8、11-13', 20)).toEqual([1, 2, 3, 4, 5, 8, 11, 12, 13])
    expect(parsePageRangeInput(' 3 – 1 ， 2 ', 8)).toEqual([1, 2, 3])
    expect(parsePageRangeInput('9-12', 10)).toEqual([9, 10])
  })

  it('忽略无效或越界的页码', () => {
    expect(parsePageRangeInput('', 10)).toEqual([])
    expect(parsePageRangeInput('abc, 0, 12, 4-3', 10)).toEqual([3, 4])
    expect(parsePageRangeInput('7-9', 0)).toEqual([])
  })

  it('按全部、奇数、偶数、自定义解析页面', () => {
    expect(resolvePrintPages('all', 5, '')).toEqual([1, 2, 3, 4, 5])
    expect(resolvePrintPages('odd', 5, '')).toEqual([1, 3, 5])
    expect(resolvePrintPages('even', 5, '')).toEqual([2, 4])
    expect(resolvePrintPages('custom', 6, '2-4,6')).toEqual([2, 3, 4, 6])
    expect(resolvePrintPages('all', 0, '')).toEqual([])
  })

  it('折叠连续页码范围', () => {
    expect(collapsePageRanges([1, 2, 3, 5, 7, 8])).toEqual([
      { from: 1, to: 3 },
      { from: 5, to: 5 },
      { from: 7, to: 8 }
    ])
    expect(collapsePageRanges([3, 1, 2, 2])).toEqual([{ from: 1, to: 3 }])
  })

  it('计算每张纸的页数与分组', () => {
    expect(printSheetCount(5, 1)).toBe(5)
    expect(printSheetCount(5, 2)).toBe(3)
    expect(printSheetCount(0, 4)).toBe(0)
    expect(groupPagesForSheets([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(groupPagesForSheets([1, 2, 3, 4], 4)).toEqual([[1, 2, 3, 4]])
  })

  it('按纸张与方向换算毫米尺寸', () => {
    expect(paperDimensionsMm('A4', false)).toEqual({ width: 210, height: 297 })
    expect(paperDimensionsMm('A4', true)).toEqual({ width: 297, height: 210 })
    expect(paperDimensionsMm('Letter', false)).toEqual({ width: 215.9, height: 279.4 })
    expect(PAPER_SIZES.A4.label).toContain('A4')
  })
})
