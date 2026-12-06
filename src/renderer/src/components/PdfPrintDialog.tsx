import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Loader2, Printer, X } from 'lucide-react'
import type {
  PdfPrintColor,
  PdfPrintDuplex,
  PdfPrintOptions,
  PdfPrintPageMode,
  PdfPrintPaperSize,
  PdfPrintScaleMode,
  PdfPrinter
} from '@shared/types'
import {
  PAGES_PER_SHEET_OPTIONS,
  PAPER_SIZES,
  groupPagesForSheets,
  paperDimensionsMm,
  printSheetCount,
  resolvePrintPages
} from '@shared/print'

export interface PdfPrintPreviewPage {
  page: number
  dataUrl: string
  width: number
  height: number
}

export interface PdfPrintRequest {
  pages: number[]
  options: PdfPrintOptions
}

interface Props {
  open: boolean
  fileName: string
  totalPages: number
  previews: PdfPrintPreviewPage[]
  preparing: boolean
  prepareStatus: string
  printers: PdfPrinter[]
  printersError: string
  printing: boolean
  printStatus: string
  onClose: () => void
  onPrint: (request: PdfPrintRequest) => Promise<void> | void
}

const PAGE_MODES: { value: PdfPrintPageMode; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'odd', label: '仅奇数页' },
  { value: 'even', label: '仅偶数页' }
]

export function PdfPrintDialog({
  open,
  fileName,
  totalPages,
  previews,
  preparing,
  prepareStatus,
  printers,
  printersError,
  printing,
  printStatus,
  onClose,
  onPrint
}: Props): React.JSX.Element | null {
  const [printer, setPrinter] = useState('')
  const [copies, setCopies] = useState(1)
  const [landscape, setLandscape] = useState(false)
  const [pageMode, setPageMode] = useState<PdfPrintPageMode>('all')
  const [customPages, setCustomPages] = useState('')
  const [color, setColor] = useState<PdfPrintColor>('color')
  const [duplexMode, setDuplexMode] = useState<PdfPrintDuplex>('simplex')
  const [more, setMore] = useState(false)
  const [paperSize, setPaperSize] = useState<PdfPrintPaperSize>('A4')
  const [scaleMode, setScaleMode] = useState<PdfPrintScaleMode>('fit')
  const [scale, setScale] = useState(100)
  const [pagesPerSheet, setPagesPerSheet] = useState(1)
  const moreBodyRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!more) return
    const frame = requestAnimationFrame(() => {
      moreBodyRef.current?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [more])

  useEffect(() => {
    if (!open || printers.length === 0) return
    setPrinter((current) => {
      if (printers.some((item) => item.name === current)) return current
      return printers.find((item) => item.isDefault)?.name ?? printers[0].name
    })
  }, [open, printers])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !printing) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, printing, onClose])

  const pages = useMemo(
    () => resolvePrintPages(pageMode, totalPages, customPages),
    [pageMode, totalPages, customPages]
  )
  const sheets = useMemo(() => groupPagesForSheets(pages, pagesPerSheet), [pages, pagesPerSheet])
  const previewMap = useMemo(() => new Map(previews.map((item) => [item.page, item])), [previews])
  const sheetCount = printSheetCount(pages.length, pagesPerSheet)
  const paper = paperDimensionsMm(paperSize, landscape)
  const busy = printing || preparing
  const canPrint = pages.length > 0 && !busy

  if (!open) return null

  const runPrint = (systemDialog: boolean): void => {
    if (!canPrint) return
    void onPrint({
      pages,
      options: {
        printer,
        copies: Math.max(1, Math.min(99, Math.round(copies) || 1)),
        color,
        landscape,
        duplexMode,
        paperSize,
        pagesPerSheet,
        scaleMode,
        scale: Math.max(10, Math.min(400, Math.round(scale) || 100)),
        systemDialog
      }
    })
  }

  return (
    <div className="pdf-print-overlay" role="dialog" aria-modal="true" aria-label="打印">
      <div className="pdf-print-panel">
        <aside className="pdf-print-sidebar">
          <header className="pdf-print-header">
            <div>
              <h2>打印</h2>
              <p>{preparing ? prepareStatus || '正在准备打印预览…' : `总数: ${sheetCount} 张纸`}</p>
            </div>
            <button className="pdf-print-close" onClick={onClose} disabled={printing} title="关闭">
              <X size={17} />
            </button>
          </header>

          <div className="pdf-print-scroll">
            <label className="pdf-print-field">
              <span>打印机</span>
              <select value={printer} onChange={(event) => setPrinter(event.target.value)} disabled={printers.length === 0}>
                {printers.length === 0 && <option value="">系统默认打印机</option>}
                {printers.map((item) => (
                  <option key={item.name} value={item.name}>{item.displayName}</option>
                ))}
              </select>
              {printersError && <small className="pdf-print-hint">{printersError}</small>}
            </label>

            <label className="pdf-print-field">
              <span>份数</span>
              <input
                type="number"
                min={1}
                max={99}
                value={copies}
                onChange={(event) => setCopies(Number(event.target.value) || 1)}
              />
            </label>

            <div className="pdf-print-field">
              <span>布局</span>
              <div className="pdf-print-choices">
                <label className="pdf-print-choice">
                  <input type="radio" name="pdf-print-layout" checked={!landscape} onChange={() => setLandscape(false)} />
                  <span>纵向</span>
                </label>
                <label className="pdf-print-choice">
                  <input type="radio" name="pdf-print-layout" checked={landscape} onChange={() => setLandscape(true)} />
                  <span>横向</span>
                </label>
              </div>
            </div>

            <div className="pdf-print-field">
              <span>页面</span>
              <div className="pdf-print-choices">
                {PAGE_MODES.map((item) => (
                  <label className="pdf-print-choice" key={item.value}>
                    <input
                      type="radio"
                      name="pdf-print-pages"
                      checked={pageMode === item.value}
                      onChange={() => setPageMode(item.value)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
                <label className="pdf-print-choice">
                  <input
                    type="radio"
                    name="pdf-print-pages"
                    checked={pageMode === 'custom'}
                    onChange={() => setPageMode('custom')}
                  />
                  <input
                    className="pdf-print-range-input"
                    value={customPages}
                    onFocus={() => setPageMode('custom')}
                    onChange={(event) => {
                      setPageMode('custom')
                      setCustomPages(event.target.value)
                    }}
                    placeholder="例如 1-5、8、11-13"
                    aria-label="自定义页码"
                  />
                </label>
              </div>
              {pageMode === 'custom' && customPages.trim() !== '' && pages.length === 0 && (
                <small className="pdf-print-hint">没有有效的页码范围</small>
              )}
            </div>

            <label className="pdf-print-field">
              <span>颜色</span>
              <select value={color} onChange={(event) => setColor(event.target.value as PdfPrintColor)}>
                <option value="color">颜色</option>
                <option value="monochrome">黑白</option>
              </select>
            </label>

            <label className="pdf-print-field">
              <span>双面打印</span>
              <select value={duplexMode} onChange={(event) => setDuplexMode(event.target.value as PdfPrintDuplex)}>
                <option value="simplex">仅单面</option>
                <option value="longEdge">双面打印（长边翻转）</option>
                <option value="shortEdge">双面打印（短边翻转）</option>
              </select>
            </label>

            <button className="pdf-print-more" onClick={() => setMore((value) => !value)}>
              {more ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              {more ? '显示更少设置' : '显示更多设置'}
            </button>

            {more && (
              <div className="pdf-print-more-body" ref={moreBodyRef}>
                <label className="pdf-print-field">
                  <span>纸张大小</span>
                  <select value={paperSize} onChange={(event) => setPaperSize(event.target.value as PdfPrintPaperSize)}>
                    {(Object.keys(PAPER_SIZES) as PdfPrintPaperSize[]).map((value) => (
                      <option key={value} value={value}>{PAPER_SIZES[value].label}</option>
                    ))}
                  </select>
                </label>

                <div className="pdf-print-field">
                  <span>缩放(%)</span>
                  <div className="pdf-print-choices">
                    <label className="pdf-print-choice">
                      <input type="radio" name="pdf-print-scale" checked={scaleMode === 'fit'} onChange={() => setScaleMode('fit')} />
                      <span>调整为可打印区域大小</span>
                    </label>
                    <label className="pdf-print-choice">
                      <input type="radio" name="pdf-print-scale" checked={scaleMode === 'actual'} onChange={() => setScaleMode('actual')} />
                      <span>实际大小</span>
                    </label>
                    <label className="pdf-print-choice pdf-print-scale-custom">
                      <input type="radio" name="pdf-print-scale" checked={scaleMode === 'custom'} onChange={() => setScaleMode('custom')} />
                      <input
                        type="number"
                        min={10}
                        max={400}
                        value={scale}
                        onFocus={() => setScaleMode('custom')}
                        onChange={(event) => {
                          setScaleMode('custom')
                          setScale(Number(event.target.value) || 100)
                        }}
                        aria-label="自定义缩放比例"
                      />
                      <span>%</span>
                    </label>
                  </div>
                </div>

                <label className="pdf-print-field">
                  <span>每张纸打印的页数</span>
                  <select value={pagesPerSheet} onChange={(event) => setPagesPerSheet(Number(event.target.value))}>
                    {PAGES_PER_SHEET_OPTIONS.map((value) => (
                      <option key={value} value={value}>{value}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>

          <footer className="pdf-print-footer">
            <button className="primary-button" onClick={() => runPrint(false)} disabled={!canPrint}>
              {printing ? <Loader2 className="spin" size={15} /> : <Printer size={15} />}
              {printing ? '正在打印…' : '打印'}
            </button>
            <button className="ghost-button" onClick={onClose} disabled={printing}>取消</button>
            <button className="pdf-print-system" onClick={() => runPrint(true)} disabled={!canPrint}>
              使用系统对话框打印...
            </button>
            {printing && printStatus && <small className="pdf-print-status">{printStatus}</small>}
          </footer>
        </aside>

        <section className="pdf-print-preview" aria-label="打印预览">
          <div className="pdf-print-preview-head">
            <strong>{fileName}</strong>
            <span>{pages.length} 页</span>
          </div>
          <div className="pdf-print-preview-scroll">
            {preparing && (
              <div className="pdf-print-empty">
                <Loader2 className="spin" size={22} />
                <p>{prepareStatus || '正在准备打印预览…'}</p>
              </div>
            )}
            {!preparing && pages.length === 0 && (
              <div className="pdf-print-empty">
                <Printer size={26} />
                <p>请选择有效的页码范围</p>
              </div>
            )}
            {!preparing && sheets.map((sheet, index) => (
              <div className="pdf-print-sheet-wrap" key={index}>
                <div
                  className={`pdf-print-sheet cols-${Math.ceil(Math.sqrt(sheet.length))}`}
                  style={{ aspectRatio: `${paper.width} / ${paper.height}` }}
                >
                  {sheet.map((pageNumber) => {
                    const preview = previewMap.get(pageNumber)
                    return (
                      <div className="pdf-print-sheet-page" key={pageNumber}>
                        {preview ? <img src={preview.dataUrl} alt={`第 ${pageNumber} 页`} /> : <span className="pdf-print-page-missing" />}
                        <em>{pageNumber}</em>
                      </div>
                    )
                  })}
                </div>
                <span className="pdf-print-sheet-label">第 {index + 1} 张纸</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
