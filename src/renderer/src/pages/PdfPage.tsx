import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FileText,
  Highlighter,
  Languages,
  Loader2,
  Lock,
  Maximize2,
  MoreHorizontal,
  Pencil,
  Printer,
  RotateCw,
  Save,
  Search,
  Settings,
  Type,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'
import { PdfPrintDialog, type PdfPrintPreviewPage, type PdfPrintRequest } from '../components/PdfPrintDialog'
import { parsePdfInternalUrl, pdfFileName } from '@shared/pdf'
import { paperDimensionsMm } from '@shared/print'
import { resolveTranslateTarget } from '@shared/translate'
import {
  computePan,
  computePinch,
  decayVelocity,
  shouldStartPan,
  type Point as GesturePoint
} from '../lib/pdf-gesture'
import type { PdfPrinter, PdfPrintOptions } from '@shared/types'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

type Tool = 'pen' | 'highlight' | 'eraser' | 'text'

interface Point {
  x: number
  y: number
}

interface Stroke {
  tool: 'pen' | 'highlight'
  color: string
  width: number
  points: Point[]
  rect?: { x: number; y: number; w: number; h: number }
}

interface TextNote {
  id: string
  x: number
  y: number
  text: string
  color: string
  size: number
}

interface PageAnnotations {
  strokes: Stroke[]
  texts: TextNote[]
}

interface PageSize {
  width: number
  height: number
}

interface PrintImage {
  src: string
  widthMm: number
  heightMm: number
}

interface PdfTouchSession {
  mode: 'pending' | 'pan' | 'pinch' | 'done'
  pointerId: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  lastTime: number
  velocityX: number
  velocityY: number
  startScrollLeft: number
  startScrollTop: number
  startZoom: number
  startA: GesturePoint
  startB: GesturePoint
  pinchAId: number
  pinchBId: number
  pagesLeft: number
  pagesTop: number
  maxScrollLeft: number
  maxScrollTop: number
}

const HIGHLIGHT_COLORS = ['#FFEB3B', '#7ED957', '#56CCF2', '#FF9ECD', '#F45B5B']
const PEN_COLORS = [
  '#000000', '#4B5563', '#6B7280', '#9CA3AF', '#D1D5DB', '#FFFFFF',
  '#9F1239', '#E11D48', '#F97316', '#F59E0B', '#FACC15', '#84CC16',
  '#22C55E', '#047857', '#06B6D4', '#2563EB', '#4F46E5', '#7C3AED',
  '#6D28D9', '#B45309', '#92400E', '#EA580C', '#DB2777', '#EC4899'
]
const HIGHLIGHT_WIDTHS = [6, 10, 16, 24]
const PEN_WIDTHS = [2, 4, 8, 14]

function emptyAnnotations(): PageAnnotations {
  return { strokes: [], texts: [] }
}

function hasMarks(page: PageAnnotations | undefined): boolean {
  return Boolean(page && (page.strokes.length > 0 || page.texts.length > 0))
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, width: number, height: number): void {
  ctx.save()
  ctx.lineCap = stroke.tool === 'highlight' ? 'butt' : 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = Math.max(1, stroke.width * width)
  if (stroke.tool === 'highlight') {
    ctx.globalAlpha = 0.38
    ctx.globalCompositeOperation = 'multiply'
  }
  if (stroke.rect) {
    ctx.globalAlpha = 0.42
    ctx.fillRect(stroke.rect.x * width, stroke.rect.y * height, stroke.rect.w * width, stroke.rect.h * height)
    ctx.restore()
    return
  }
  if (stroke.points.length === 1) {
    const point = stroke.points[0]
    ctx.beginPath()
    ctx.arc(point.x * width, point.y * height, Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    return
  }
  ctx.beginPath()
  stroke.points.forEach((point, index) => {
    const x = point.x * width
    const y = point.y * height
    if (index === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.stroke()
  ctx.restore()
}

function drawTextNotes(ctx: CanvasRenderingContext2D, notes: TextNote[], width: number, height: number): void {
  for (const note of notes) {
    const size = Math.max(8, note.size * width)
    ctx.save()
    ctx.fillStyle = note.color
    ctx.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`
    ctx.textBaseline = 'top'
    const maxWidth = width * 0.8
    const lines: string[] = []
    for (const paragraphs of note.text.split(/\r?\n/)) {
      let line = ''
      for (const char of paragraphs) {
        const next = line + char
        if (line && ctx.measureText(next).width > maxWidth) {
          lines.push(line)
          line = char
        } else {
          line = next
        }
      }
      lines.push(line)
    }
    lines.forEach((line, index) => {
      ctx.fillText(line, note.x * width, note.y * height - size + index * size * 1.3)
    })
    ctx.restore()
  }
}

function drawAnnotations(
  canvas: HTMLCanvasElement,
  page: PageAnnotations | undefined,
  displayWidth: number,
  displayHeight: number
): void {
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const pixelWidth = Math.max(1, Math.round(displayWidth * ratio))
  const pixelHeight = Math.max(1, Math.round(displayHeight * ratio))
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight
  canvas.style.width = displayWidth + 'px'
  canvas.style.height = displayHeight + 'px'
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, pixelWidth, pixelHeight)
  if (!page) return
  for (const stroke of page.strokes) drawStroke(ctx, stroke, pixelWidth, pixelHeight)
  for (const note of page.texts) {
    ctx.save()
    ctx.fillStyle = note.color
    ctx.font = `${Math.max(6, note.size * pixelWidth)}px "Microsoft YaHei", "Segoe UI", sans-serif`
    ctx.textBaseline = 'top'
    const lines = note.text.split('\n')
    const lineHeight = Math.max(6, note.size * pixelWidth) * 1.25
    lines.forEach((line, index) => {
      ctx.fillText(line, note.x * pixelWidth, note.y * pixelHeight + index * lineHeight)
    })
    ctx.restore()
  }
}

function PdfPageView({
  doc,
  pageNumber,
  width,
  height,
  rotation,
  scale,
  annotations,
  tool,
  color,
  penWidth,
  highlightWidth,
  textOnly,
  hideAnnotations,
  locked,
  gestureActive,
  touchDraw,
  onChange,
  registerCanvas
}: {
  doc: PDFDocumentProxy
  pageNumber: number
  width: number
  height: number
  rotation: number
  scale: number
  annotations: PageAnnotations
  tool: Tool
  color: string
  penWidth: number
  highlightWidth: number
  textOnly: boolean
  hideAnnotations: boolean
  locked: boolean
  gestureActive: boolean
  touchDraw: boolean
  onChange: (updater: (page: PageAnnotations) => PageAnnotations, pageNumber: number) => void
  registerCanvas: (pageNumber: number, canvas: HTMLCanvasElement | null) => void
}): React.JSX.Element {
  const pageRef = useRef<HTMLDivElement | null>(null)
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const annoCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const textLayerRef = useRef<HTMLDivElement | null>(null)
  const textItemsRef = useRef<{ x: number; y: number; w: number; h: number }[]>([])
  const [visible, setVisible] = useState(false)
  const [rendered, setRendered] = useState(false)
  const [draft, setDraft] = useState<Stroke | null>(null)
  const [draftText, setDraftText] = useState<{ x: number; y: number; value: string } | null>(null)
  const drawingRef = useRef(false)
  const pdfPageRef = useRef<pdfjs.PDFPageProxy | null>(null)

  useEffect(() => {
    const element = pageRef.current
    if (!element) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setVisible(true)
      },
      { rootMargin: '700px 0px' }
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false
    let task: ReturnType<pdfjs.PDFPageProxy['render']> | null = null
    if (!visible) return
    setRendered(false)
    void (async () => {
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled || !baseCanvasRef.current) return
        pdfPageRef.current = page
        const base = page.getViewport({ scale: 1, rotation })
        const ratio = Math.min(2, window.devicePixelRatio || 1)
        const renderViewport = page.getViewport({ scale: (width / base.width) * ratio, rotation })
        const canvas = baseCanvasRef.current
        canvas.width = Math.floor(renderViewport.width)
        canvas.height = Math.floor(renderViewport.height)
        const context = canvas.getContext('2d')
        if (!context) return
        task = page.render({ canvasContext: context, viewport: renderViewport, canvas })
        await task.promise
        if (!cancelled) setRendered(true)
        const viewport = page.getViewport({ scale: width / base.width, rotation })
        const content = await page.getTextContent()
        const items: { x: number; y: number; w: number; h: number }[] = []
        for (const raw of content.items) {
          if (!('str' in raw) || !raw.str.trim()) continue
          const tx = pdfjs.Util.transform(viewport.transform, raw.transform)
          const fontHeight = Math.hypot(tx[2], tx[3]) || 8
          const left = tx[4]
          const top = tx[5] - fontHeight
          items.push({
            x: left / width,
            y: top / height,
            w: (raw.width * viewport.scale) / width,
            h: fontHeight / height
          })
        }
        textItemsRef.current = items
      } catch (error) {
        if (!cancelled) {
          const name = error instanceof Error ? error.name : ''
          if (!/cancel/i.test(name)) console.error('PDF 页面渲染失败', error)
        }
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, pageNumber, rotation, width, height, visible])

  const annotationData = useMemo(() => annotations, [annotations])

  useEffect(() => {
    if (!annoCanvasRef.current) return
    drawAnnotations(annoCanvasRef.current, annotationData, width, height)
    if (draft) drawStroke(annoCanvasRef.current.getContext('2d')!, draft, annoCanvasRef.current.width, annoCanvasRef.current.height)
  }, [annotationData, width, height, draft])

  useEffect(() => {
    if (!gestureActive) return
    drawingRef.current = false
    setDraft(null)
    setDraftText(null)
  }, [gestureActive])

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1)
    }
  }

  const snapHighlight = (points: Point[]): Stroke | null => {
    if (points.length < 2) return null
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    const hit = textItemsRef.current.find(
      (item) => item.x < maxX && item.x + item.w > minX && item.y < maxY && item.y + item.h > minY
    )
    if (!hit) return null
    return {
      tool: 'highlight',
      color,
      width: highlightWidth / width,
      points: [],
      rect: { x: hit.x, y: hit.y, w: hit.w, h: hit.h }
    }
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (event.pointerType === 'touch' && (!touchDraw || gestureActive)) return
    if (locked || hideAnnotations) return
    if (tool === 'text') {
      event.preventDefault()
      setDraftText({ ...pointFromEvent(event), value: '' })
      return
    }
    const point = pointFromEvent(event)
    if (tool === 'eraser') {
      const threshold = 10 / width
      const list = annotationData.strokes
      let best = -1
      let bestDistance = Infinity
      list.forEach((stroke, index) => {
        for (const strokePoint of stroke.points) {
          const distance = Math.hypot(strokePoint.x - point.x, strokePoint.y - point.y)
          if (distance < bestDistance) {
            bestDistance = distance
            best = index
          }
        }
        if (stroke.rect) {
          const inside =
            point.x >= stroke.rect.x &&
            point.x <= stroke.rect.x + stroke.rect.w &&
            point.y >= stroke.rect.y &&
            point.y <= stroke.rect.y + stroke.rect.h
          if (inside) {
            best = index
            bestDistance = 0
          }
        }
      })
      if (best >= 0 && bestDistance <= Math.max(threshold, 0.03)) {
        onChange((page) => ({ ...page, strokes: page.strokes.filter((_, index) => index !== best) }), pageNumber)
      }
      return
    }
    drawingRef.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    setDraft({
      tool: tool === 'highlight' ? 'highlight' : 'pen',
      color,
      width: tool === 'highlight' ? highlightWidth / width : penWidth / width,
      points: [point]
    })
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (!drawingRef.current || !draft) return
    const point = pointFromEvent(event)
    const last = draft.points[draft.points.length - 1]
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.0015) return
    setDraft({ ...draft, points: [...draft.points, point] })
  }

  const finishStroke = (): void => {
    if (!drawingRef.current) return
    drawingRef.current = false
    const current = draft
    setDraft(null)
    if (!current || current.points.length === 0) return
    let stroke: Stroke = current
    if (current.tool === 'highlight' && textOnly) {
      stroke = snapHighlight(current.points) ?? current
    }
    onChange((page) => ({ ...page, strokes: [...page.strokes, stroke] }), pageNumber)
  }

  const commitText = (): void => {
    if (!draftText) return
    const value = draftText.value.trim()
    setDraftText(null)
    if (!value) return
    const note: TextNote = {
      id: 'note-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      x: draftText.x,
      y: draftText.y,
      text: value,
      color,
      size: 12 / width
    }
    onChange((page) => ({ ...page, texts: [...page.texts, note] }), pageNumber)
  }

  return (
    <div
      className="pdf-page"
      ref={pageRef}
      style={{ width: width + 'px', height: height + 'px' }}
      data-page={pageNumber}
    >
      <canvas ref={baseCanvasRef} className="pdf-page-canvas" style={{ width: width + 'px', height: height + 'px' }} />
      {!rendered && <div className="pdf-page-skeleton"><Loader2 className="spin" size={18} /></div>}
      <canvas
        ref={(node) => {
          annoCanvasRef.current = node
          registerCanvas(pageNumber, node)
        }}
        className={`pdf-anno-canvas ${hideAnnotations ? 'is-hidden' : ''} ${locked ? 'is-locked' : ''}`}
        style={{ width: width + 'px', height: height + 'px', cursor: tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : 'crosshair' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onPointerLeave={() => {
          if (drawingRef.current) finishStroke()
        }}
      />
      {!hideAnnotations && annotationData.texts.map((note) => (
        <div
          key={note.id}
          className="pdf-text-note"
          style={{
            left: note.x * 100 + '%',
            top: note.y * 100 + '%',
            color: note.color,
            fontSize: Math.max(8, note.size * width) + 'px'
          }}
        >
          {note.text}
        </div>
      ))}
      {draftText && (
        <textarea
          autoFocus
          className="pdf-text-input"
          style={{ left: draftText.x * 100 + '%', top: draftText.y * 100 + '%', color }}
          value={draftText.value}
          onChange={(event) => setDraftText({ ...draftText, value: event.target.value })}
          onBlur={commitText}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              commitText()
            }
            if (event.key === 'Escape') setDraftText(null)
          }}
        />
      )}
      <div className="pdf-text-layer" ref={textLayerRef} aria-hidden="true" />
    </div>
  )
}

export function PdfPage(): React.JSX.Element {
  const { activeTab, settings, appInfo, toast, openInternal } = useBrowser()
  const source = useMemo(() => {
    if (!activeTab) return ''
    return parsePdfInternalUrl(activeTab.url)?.source || ''
  }, [activeTab])
  const displayName = useMemo(() => (source ? pdfFileName(source) : 'PDF 文档'), [source])

  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [pageSizes, setPageSizes] = useState<PageSize[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [containerWidth, setContainerWidth] = useState(900)
  const [tool, setTool] = useState<Tool>('highlight')
  const [color, setColor] = useState(HIGHLIGHT_COLORS[0])
  const [highlightWidth, setHighlightWidth] = useState(HIGHLIGHT_WIDTHS[1])
  const [penWidth, setPenWidth] = useState(PEN_WIDTHS[1])
  const [textOnly, setTextOnly] = useState(false)
  const [hideAnnotations, setHideAnnotations] = useState(false)
  const [locked, setLocked] = useState(false)
  const [menu, setMenu] = useState<'highlight' | 'pen' | 'settings' | null>(null)
  const [annotations, setAnnotations] = useState<Record<number, PageAnnotations>>({})
  const [currentPage, setCurrentPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<{ page: number; snippet: string }[]>([])
  const [searching, setSearching] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [translation, setTranslation] = useState<{ page: number; original: string; text: string }[]>([])
  const [translateOpen, setTranslateOpen] = useState(false)
  const [progress, setProgress] = useState('')
  const [showProps, setShowProps] = useState(false)
  const [props, setProps] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [printPreviews, setPrintPreviews] = useState<PdfPrintPreviewPage[]>([])
  const [printPreparing, setPrintPreparing] = useState(false)
  const [printPrepareStatus, setPrintPrepareStatus] = useState('')
  const [printers, setPrinters] = useState<PdfPrinter[]>([])
  const [printersError, setPrintersError] = useState('')
  const [printBusy, setPrintBusy] = useState(false)
  const [printStatus, setPrintStatus] = useState('')
  const [gestureActive, setGestureActive] = useState(false)
  const [touchDraw, setTouchDraw] = useState(() => {
    try {
      return window.localStorage.getItem('liuguang.pdf.touchDraw') === '1'
    } catch {
      return false
    }
  })

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const pagesElRef = useRef<HTMLDivElement | null>(null)
  const touchPointersRef = useRef(new Map<number, GesturePoint>())
  const touchSessionRef = useRef<PdfTouchSession | null>(null)
  const inertiaFrameRef = useRef<number | null>(null)
  const pinchCommitRef = useRef<{ zoom: number; scrollLeft: number; scrollTop: number } | null>(null)
  const printTokenRef = useRef(0)
  const pagesRef = useRef(new Map<number, HTMLDivElement>())
  const annoCanvases = useRef(new Map<number, HTMLCanvasElement>())
  const menuRef = useRef<HTMLDivElement | null>(null)
  const total = doc?.numPages ?? 0

  const fitWidth = Math.max(320, containerWidth - 96)
  const translateTarget = resolveTranslateTarget(settings.translateTarget, appInfo?.locale)

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width
      if (width) setContainerWidth(width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem('liuguang.pdf.touchDraw', touchDraw ? '1' : '0')
    } catch {
      // Storage can be unavailable in hardened environments.
    }
  }, [touchDraw])

  useLayoutEffect(() => {
    const pending = pinchCommitRef.current
    if (!pending) return
    pinchCommitRef.current = null
    const container = scrollRef.current
    if (!container) return
    container.scrollLeft = clamp(pending.scrollLeft, 0, container.scrollWidth - container.clientWidth)
    container.scrollTop = clamp(pending.scrollTop, 0, container.scrollHeight - container.clientHeight)
  }, [zoom])

  useEffect(() => () => {
    if (inertiaFrameRef.current != null) cancelAnimationFrame(inertiaFrameRef.current)
    const pages = pagesElRef.current
    if (pages) pages.style.transform = ''
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setDoc(null)
    setAnnotations({})
    setTranslation([])
    if (!source) {
      setError('缺少 PDF 地址')
      setLoading(false)
      return
    }
    void (async () => {
      try {
        const loaded = await window.liuguang.pdf.load(source)
        if (cancelled) return
        setBytes(loaded.bytes)
        const assetBase = new URL('pdfjs/', window.document.baseURI).href
        const task = pdfjs.getDocument({
          data: loaded.bytes.slice(),
          cMapUrl: assetBase + 'cmaps/',
          cMapPacked: true,
          standardFontDataUrl: assetBase + 'standard_fonts/',
          wasmUrl: assetBase + 'wasm/',
          iccUrl: assetBase + 'iccs/'
        })
        const loadedDoc = await task.promise
        if (cancelled) return
        setDoc(loadedDoc)
        setLoading(false)
      } catch (loadError) {
        if (cancelled) return
        setError(loadError instanceof Error ? loadError.message : '无法打开这个 PDF')
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [source])

  useEffect(() => {
    let cancelled = false
    if (!doc) {
      setPageSizes([])
      return
    }
    void (async () => {
      const sizes: PageSize[] = []
      for (let index = 1; index <= doc.numPages; index += 1) {
        const page = await doc.getPage(index)
        const viewport = page.getViewport({ scale: 1, rotation })
        sizes.push({ width: viewport.width, height: viewport.height })
      }
      if (!cancelled) setPageSizes(sizes)
    })()
    return () => {
      cancelled = true
    }
  }, [doc, rotation])

  useEffect(() => {
    if (!menu) return
    const handler = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(null)
    }
    window.addEventListener('pointerdown', handler, true)
    return () => window.removeEventListener('pointerdown', handler, true)
  }, [menu])

  const registerCanvas = useCallback((pageNumber: number, canvas: HTMLCanvasElement | null) => {
    if (canvas) annoCanvases.current.set(pageNumber, canvas)
    else annoCanvases.current.delete(pageNumber)
  }, [])

  const updatePage = useCallback((updater: (page: PageAnnotations) => PageAnnotations, pageNumber: number) => {
    setAnnotations((current) => ({ ...current, [pageNumber]: updater(current[pageNumber] ?? emptyAnnotations()) }))
    setDirty(true)
  }, [])

  const scrollToPage = useCallback((pageNumber: number) => {
    const target = pagesRef.current.get(pageNumber)
    if (!target) return
    target.scrollIntoView({ block: 'start', behavior: 'smooth' })
    setCurrentPage(pageNumber)
    setPageInput(String(pageNumber))
  }, [])

  const onScroll = useCallback(() => {
    const container = scrollRef.current
    if (!container) return
    const top = container.getBoundingClientRect().top
    let nearest = 1
    let distance = Infinity
    pagesRef.current.forEach((element, pageNumber) => {
      const delta = Math.abs(element.getBoundingClientRect().top - top)
      if (delta < distance) {
        distance = delta
        nearest = pageNumber
      }
    })
    if (nearest !== currentPage) {
      setCurrentPage(nearest)
      setPageInput(String(nearest))
    }
  }, [currentPage])

  const selectTool = (next: Tool) => {
    setTool(next)
    if (next === 'highlight') setColor(HIGHLIGHT_COLORS[0])
    else if (next === 'pen' || next === 'text') setColor(PEN_COLORS[0])
  }

  const applyColor = (next: string) => {
    setColor(next)
    setMenu(null)
  }

  const buildAnnotatedBytes = async (): Promise<Uint8Array | null> => {
    if (!bytes || !doc) return null
    const { PDFDocument } = await import('pdf-lib')
    const target = await PDFDocument.load(bytes, { ignoreEncryption: true })
    const pages = target.getPages()
    for (let index = 1; index <= doc.numPages; index += 1) {
      const page = annotations[index]
      if (!hasMarks(page)) continue
      const canvas = annoCanvases.current.get(index)
      if (!canvas) continue
      const merged = document.createElement('canvas')
      merged.width = canvas.width
      merged.height = canvas.height
      const context = merged.getContext('2d')
      if (!context) continue
      context.drawImage(canvas, 0, 0)
      drawTextNotes(context, page.texts, merged.width, merged.height)
      const dataUrl = merged.toDataURL('image/png')
      const embedded = await target.embedPng(dataUrl)
      const targetPage = pages[index - 1]
      targetPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: targetPage.getWidth(),
        height: targetPage.getHeight()
      })
    }
    return new Uint8Array(await target.save())
  }

  const save = async (saveAs: boolean) => {
    if (busy) return
    setBusy(true)
    setProgress(saveAs ? '正在另存为…' : '正在保存…')
    try {
      const merged = await buildAnnotatedBytes()
      if (!merged) throw new Error('PDF 尚未准备完成')
      const result = await window.liuguang.pdf.save({
        source,
        bytes: merged,
        fileName: displayName,
        saveAs
      })
      if (result) {
        setDirty(false)
        toast(saveAs ? '已另存为 PDF' : '已保存批注')
      }
    } catch (saveError) {
      toast(saveError instanceof Error ? saveError.message : '保存失败')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  const loadPrinters = async (): Promise<void> => {
    setPrintersError('')
    try {
      const list = await window.liuguang.pdf.printers()
      setPrinters(list)
      if (list.length === 0) setPrintersError('未发现已安装的打印机，将使用系统默认打印机')
    } catch {
      setPrinters([])
      setPrintersError('无法获取打印机列表，将使用系统默认打印机')
    }
  }

  const preparePrintPreviews = async (): Promise<void> => {
    if (!doc) return
    const token = printTokenRef.current + 1
    printTokenRef.current = token
    setPrintPreparing(true)
    setPrintPreviews([])
    setPrintPrepareStatus('正在准备打印预览…')
    try {
      const previews: PdfPrintPreviewPage[] = []
      for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
        if (token !== printTokenRef.current) return
        setPrintPrepareStatus(`正在准备打印预览… ${pageNumber}/${doc.numPages}`)
        const page = await doc.getPage(pageNumber)
        const base = page.getViewport({ scale: 1, rotation })
        const targetWidth = 280
        const viewport = page.getViewport({ scale: targetWidth / base.width, rotation })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        const context = canvas.getContext('2d')
        if (!context) continue
        await page.render({ canvasContext: context, viewport, canvas }).promise
        const marks = annotations[pageNumber]
        if (hasMarks(marks) && marks) {
          for (const stroke of marks.strokes) drawStroke(context, stroke, canvas.width, canvas.height)
          drawTextNotes(context, marks.texts, canvas.width, canvas.height)
        }
        previews.push({
          page: pageNumber,
          dataUrl: canvas.toDataURL('image/jpeg', 0.78),
          width: base.width,
          height: base.height
        })
      }
      if (token !== printTokenRef.current) return
      setPrintPreviews(previews)
    } catch (previewError) {
      if (token === printTokenRef.current) {
        toast(previewError instanceof Error ? previewError.message : '无法生成打印预览')
      }
    } finally {
      if (token === printTokenRef.current) {
        setPrintPreparing(false)
        setPrintPrepareStatus('')
      }
    }
  }

  const openPrint = (): void => {
    if (!doc || printBusy) return
    setPrintOpen(true)
    void loadPrinters()
    void preparePrintPreviews()
  }

  const closePrint = (): void => {
    printTokenRef.current += 1
    setPrintOpen(false)
    setPrintPreparing(false)
    setPrintPrepareStatus('')
  }

  const runPrint = async (request: PdfPrintRequest): Promise<void> => {
    if (printBusy || !doc || request.pages.length === 0) return
    setPrintBusy(true)
    setPrintStatus('正在准备打印…')
    let printDoc: PDFDocumentProxy | null = null
    try {
      const merged = (await buildAnnotatedBytes()) ?? bytes
      if (!merged) throw new Error('PDF 尚未准备完成')
      printDoc = await pdfjs.getDocument({ data: merged.slice() }).promise
      const paper = paperDimensionsMm(request.options.paperSize, request.options.landscape)
      const images: PrintImage[] = []
      for (let index = 0; index < request.pages.length; index += 1) {
        const pageNumber = request.pages[index]
        setPrintStatus(`正在渲染第 ${index + 1}/${request.pages.length} 页…`)
        const page = await printDoc.getPage(pageNumber)
        const base = page.getViewport({ scale: 1, rotation })
        const viewport = page.getViewport({ scale: 2, rotation })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        const context = canvas.getContext('2d')
        if (!context) continue
        await page.render({ canvasContext: context, viewport, canvas }).promise
        images.push({
          src: canvas.toDataURL('image/jpeg', 0.92),
          widthMm: (base.width * 25.4) / 72,
          heightMm: (base.height * 25.4) / 72
        })
      }
      if (images.length === 0) throw new Error('没有可打印的页面')
      setPrintStatus(request.options.systemDialog ? '正在打开系统打印对话框…' : '正在发送到打印机…')
      const html = buildPrintHtml(displayName, images, request.options, paper)
      const result = await window.liuguang.pdf.print({ html, options: request.options })
      if (result.success) {
        toast('已发送到打印机')
        closePrint()
      } else if (result.canceled) {
        toast('已取消打印')
      } else {
        toast(result.message || '打印失败')
      }
    } catch (printError) {
      toast(printError instanceof Error ? printError.message : '打印失败')
    } finally {
      if (printDoc) void printDoc.cleanup()
      setPrintBusy(false)
      setPrintStatus('')
    }
  }

  const search = async () => {
    const query = searchQuery.trim()
    if (!query || !doc || searching) return
    setSearching(true)
    const results: { page: number; snippet: string }[] = []
    try {
      for (let index = 1; index <= doc.numPages; index += 1) {
        const page = await doc.getPage(index)
        const content = await page.getTextContent()
        const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
        const lower = text.toLowerCase()
        const needle = query.toLowerCase()
        let offset = lower.indexOf(needle)
        while (offset >= 0 && results.length < 300) {
          const start = Math.max(0, offset - 30)
          results.push({
            page: index,
            snippet: text.slice(start, offset + query.length + 40).replace(/\s+/g, ' ').trim()
          })
          offset = lower.indexOf(needle, offset + needle.length)
        }
      }
      setSearchResults(results)
      if (results.length === 0) toast('没有找到匹配内容')
    } catch {
      toast('搜索失败')
    } finally {
      setSearching(false)
    }
  }

  const translateDocument = async () => {
    if (!doc || translating) return
    setTranslating(true)
    setTranslateOpen(true)
    setTranslation([])
    try {
      const pages: { page: number; text: string }[] = []
      for (let index = 1; index <= doc.numPages; index += 1) {
        setProgress(`正在读取第 ${index}/${doc.numPages} 页…`)
        const page = await doc.getPage(index)
        const content = await page.getTextContent()
        let text = ''
        for (const item of content.items) {
          if (!('str' in item)) continue
          text += item.str + (item.hasEOL ? '\n' : ' ')
        }
        const trimmed = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
        if (trimmed) pages.push({ page: index, text: trimmed.slice(0, 8000) })
      }
      const merged: { page: number; original: string; text: string }[] = []
      for (let index = 0; index < pages.length; index += 1) {
        setProgress(`正在翻译第 ${index + 1}/${pages.length} 页…`)
        const entry = pages[index]
        const chunks: string[] = []
        let cursor = 0
        while (cursor < entry.text.length) {
          let end = Math.min(entry.text.length, cursor + 1200)
          if (end < entry.text.length) {
            const boundary = entry.text.lastIndexOf('\n', end)
            if (boundary > cursor + 400) end = boundary
          }
          chunks.push(entry.text.slice(cursor, end))
          cursor = end
        }
        const result = await window.liuguang.translate.texts(chunks, translateTarget.code)
        const translated = result.translations.join('\n')
        merged.push({ page: entry.page, original: entry.text, text: translated || '（本页没有可用译文）' })
        setTranslation([...merged])
      }
      toast('文档翻译完成')
    } catch (translationError) {
      toast(translationError instanceof Error ? translationError.message : '文档翻译失败')
    } finally {
      setTranslating(false)
      setProgress('')
    }
  }

  const openProperties = async () => {
    setMenu(null)
    if (!doc) return
    try {
      const metadata = await doc.getMetadata()
      const info = (metadata.info ?? {}) as Record<string, unknown>
      const read = (key: string): string => (typeof info[key] === 'string' ? (info[key] as string) : '—')
      setProps({
        文件名: displayName,
        页数: String(doc.numPages),
        标题: read('Title'),
        作者: read('Author'),
        主题: read('Subject'),
        创建者: read('Creator'),
        生成器: read('Producer'),
        'PDF 版本': read('PDFFormatVersion'),
        文件大小: bytes ? formatBytes(bytes.byteLength) : '—',
        批注数量: String(
          Object.values(annotations).reduce((sum, page) => sum + page.strokes.length + page.texts.length, 0)
        )
      })
      setShowProps(true)
    } catch {
      toast('无法读取文档属性')
    }
  }

  const zoomBy = (delta: number) => setZoom((value) => clamp(Math.round((value + delta) * 100) / 100, 0.4, 4))

  const cancelInertia = () => {
    if (inertiaFrameRef.current != null) {
      cancelAnimationFrame(inertiaFrameRef.current)
      inertiaFrameRef.current = null
    }
  }

  const clearGestureTransform = () => {
    const pages = pagesElRef.current
    if (!pages) return
    pages.style.transform = ''
    pages.style.transformOrigin = ''
  }

  const startInertia = (session: PdfTouchSession) => {
    cancelInertia()
    let velocityX = session.velocityX
    let velocityY = session.velocityY
    if (Math.abs(velocityX) < 0.05 && Math.abs(velocityY) < 0.05) return
    let last = performance.now()
    const step = (now: number) => {
      const elapsed = Math.max(1, Math.min(50, now - last))
      last = now
      velocityX = decayVelocity(velocityX, elapsed)
      velocityY = decayVelocity(velocityY, elapsed)
      if (velocityX === 0 && velocityY === 0) {
        inertiaFrameRef.current = null
        return
      }
      const container = scrollRef.current
      if (!container) {
        inertiaFrameRef.current = null
        return
      }
      container.scrollLeft += velocityX * elapsed
      container.scrollTop += velocityY * elapsed
      inertiaFrameRef.current = requestAnimationFrame(step)
    }
    inertiaFrameRef.current = requestAnimationFrame(step)
  }

  const beginPinch = (session: PdfTouchSession, aId: number, bId: number, a: GesturePoint, b: GesturePoint) => {
    const container = scrollRef.current
    const pages = pagesElRef.current
    if (!container || !pages) return
    cancelInertia()
    const rect = pages.getBoundingClientRect()
    session.mode = 'pinch'
    session.startZoom = zoom
    session.startScrollLeft = container.scrollLeft
    session.startScrollTop = container.scrollTop
    session.pinchAId = aId
    session.pinchBId = bId
    session.startA = a
    session.startB = b
    session.pagesLeft = rect.left
    session.pagesTop = rect.top
    // The page grows while pinching, so the start-time scroll range is not the
    // final range. Use a wide bound and let the browser clamp the actual scroll.
    session.maxScrollLeft = Number.MAX_SAFE_INTEGER
    session.maxScrollTop = Number.MAX_SAFE_INTEGER
    setGestureActive(true)
    try {
      container.setPointerCapture(aId)
      container.setPointerCapture(bId)
    } catch {
      // Pointer capture is best-effort.
    }
  }

  const finishPinch = (session: PdfTouchSession) => {
    const container = scrollRef.current
    const pages = pagesElRef.current
    if (!container || !pages) return
    const currentA = touchPointersRef.current.get(session.pinchAId) ?? session.startA
    const currentB = touchPointersRef.current.get(session.pinchBId) ?? session.startB
    const result = computePinch({
      startZoom: session.startZoom,
      startScrollLeft: session.startScrollLeft,
      startScrollTop: session.startScrollTop,
      startA: session.startA,
      startB: session.startB,
      currentA,
      currentB,
      pagesLeft: session.pagesLeft,
      pagesTop: session.pagesTop,
      maxScrollLeft: session.maxScrollLeft,
      maxScrollTop: session.maxScrollTop
    })
    clearGestureTransform()
    session.mode = 'done'
    pinchCommitRef.current = {
      zoom: result.zoom,
      scrollLeft: result.commitScrollLeft,
      scrollTop: result.commitScrollTop
    }
    if (Math.abs(result.zoom - zoom) < 0.001) {
      pinchCommitRef.current = null
      container.scrollLeft = clamp(result.commitScrollLeft, 0, container.scrollWidth - container.clientWidth)
      container.scrollTop = clamp(result.commitScrollTop, 0, container.scrollHeight - container.clientHeight)
    } else {
      setZoom(result.zoom)
    }
  }

  const onPdfPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') return
    const target = event.target as HTMLElement
    if (target.closest('input, textarea, select, button, .pdf-popover, .pdf-translate-panel, .pdf-search-popover')) return
    cancelInertia()
    const point: GesturePoint = { x: event.clientX, y: event.clientY }
    touchPointersRef.current.set(event.pointerId, point)
    const pointerCount = touchPointersRef.current.size
    if (pointerCount === 1) {
      const container = scrollRef.current
      if (!container) return
      const drawing = touchDraw && Boolean(target.closest('.pdf-anno-canvas')) && !locked && !hideAnnotations
      touchSessionRef.current = {
        mode: drawing ? 'done' : 'pending',
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        lastTime: performance.now(),
        velocityX: 0,
        velocityY: 0,
        startScrollLeft: container.scrollLeft,
        startScrollTop: container.scrollTop,
        startZoom: zoom,
        startA: point,
        startB: point,
        pinchAId: -1,
        pinchBId: -1,
        pagesLeft: 0,
        pagesTop: 0,
        maxScrollLeft: 0,
        maxScrollTop: 0
      }
      return
    }
    if (pointerCount === 2) {
      const session = touchSessionRef.current
      if (!session || session.mode === 'pinch') return
      const ids = Array.from(touchPointersRef.current.keys())
      const a = touchPointersRef.current.get(ids[0])
      const b = touchPointersRef.current.get(ids[1])
      if (!a || !b) return
      beginPinch(session, ids[0], ids[1], a, b)
    }
  }

  const onPdfPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') return
    if (!touchPointersRef.current.has(event.pointerId)) return
    touchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const session = touchSessionRef.current
    if (!session) return
    const container = scrollRef.current
    if (!container) return
    if (session.mode === 'pending') {
      if (!shouldStartPan(event.clientX - session.startX, event.clientY - session.startY, 8)) return
      session.mode = 'pan'
      setGestureActive(true)
      cancelInertia()
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // best-effort
      }
    }
    if (session.mode === 'pan') {
      event.preventDefault()
      const dx = event.clientX - session.startX
      const dy = event.clientY - session.startY
      const previousLeft = container.scrollLeft
      const previousTop = container.scrollTop
      const pan = computePan(
        session.startScrollLeft,
        session.startScrollTop,
        dx,
        dy,
        container.scrollWidth - container.clientWidth,
        container.scrollHeight - container.clientHeight
      )
      container.scrollLeft = pan.scrollLeft
      container.scrollTop = pan.scrollTop
      const now = performance.now()
      const elapsed = Math.max(1, now - session.lastTime)
      session.velocityX = (pan.scrollLeft - previousLeft) / elapsed
      session.velocityY = (pan.scrollTop - previousTop) / elapsed
      session.lastX = event.clientX
      session.lastY = event.clientY
      session.lastTime = now
      return
    }
    if (session.mode === 'pinch') {
      if (touchPointersRef.current.size < 2) return
      const a = touchPointersRef.current.get(session.pinchAId)
      const b = touchPointersRef.current.get(session.pinchBId)
      if (!a || !b) return
      event.preventDefault()
      const result = computePinch({
        startZoom: session.startZoom,
        startScrollLeft: session.startScrollLeft,
        startScrollTop: session.startScrollTop,
        startA: session.startA,
        startB: session.startB,
        currentA: a,
        currentB: b,
        pagesLeft: session.pagesLeft,
        pagesTop: session.pagesTop,
        maxScrollLeft: session.maxScrollLeft,
        maxScrollTop: session.maxScrollTop
      })
      const pages = pagesElRef.current
      if (pages) {
        pages.style.transformOrigin = result.originX + 'px ' + result.originY + 'px'
        pages.style.transform = 'scale(' + result.ratio + ')'
      }
      container.scrollLeft = result.previewScrollLeft
      container.scrollTop = result.previewScrollTop
    }
  }

  const finishTouchPointer = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (event.pointerType !== 'touch') return
    const session = touchSessionRef.current
    if (session) {
      if (session.mode === 'pinch') {
        if (cancelled) {
          clearGestureTransform()
          const container = scrollRef.current
          if (container) {
            container.scrollLeft = session.startScrollLeft
            container.scrollTop = session.startScrollTop
          }
          session.mode = 'done'
        } else {
          finishPinch(session)
        }
      } else if (session.mode === 'pan' && !cancelled) {
        startInertia(session)
      }
    }
    touchPointersRef.current.delete(event.pointerId)
    if (touchPointersRef.current.size === 0) {
      setGestureActive(false)
      touchSessionRef.current = null
      clearGestureTransform()
    }
  }

  const onPdfPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => finishTouchPointer(event, false)
  const onPdfPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => finishTouchPointer(event, true)


  const settingsPanel = showProps && (
    <div className="modal-backdrop" onPointerDown={(event) => {
      if (event.target === event.currentTarget) setShowProps(false)
    }}>
      <div className="modal-card pdf-props">
        <header className="pdf-props-head">
          <h2>文档属性</h2>
          <button className="icon-button" onClick={() => setShowProps(false)}><X size={18} /></button>
        </header>
        <dl>
          {Object.entries(props).map(([key, value]) => (
            <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </div>
    </div>
  )

  if (loading) {
    return (
      <div className="pdf-shell">
        <div className="pdf-loading"><Loader2 className="spin" size={28} /><span>正在打开 PDF…</span></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="pdf-shell">
        <div className="pdf-error">
          <AlertTriangle size={32} />
          <h2>无法打开这个 PDF</h2>
          <p>{error}</p>
          <div className="pdf-error-actions">
            <button className="ghost-button" onClick={() => openInternal('downloads')}>前往下载内容</button>
            <button className="primary-button" onClick={() => window.location.reload()}>重试</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="pdf-shell">
      <div className="pdf-toolbar">
        <div className="pdf-tools pdf-tools-left">
          <div className="pdf-menu-wrap" ref={tool === 'highlight' ? menuRef : undefined}>
            <button
              className={`pdf-tool-button ${tool === 'highlight' ? 'is-active' : ''}`}
              disabled={locked}
              onClick={() => { setTool('highlight'); setMenu(menu === 'highlight' ? null : 'highlight') }}
              title="荧光笔"
            >
              <Highlighter size={18} /><ChevronDown size={13} />
            </button>
            {menu === 'highlight' && (
              <div className="pdf-popover pdf-highlight-popover">
                <div className="pdf-popover-title">颜色</div>
                <div className="pdf-swatches">
                  {HIGHLIGHT_COLORS.map((item) => (
                    <button
                      key={item}
                      className={`pdf-swatch ${color === item ? 'is-selected' : ''}`}
                      style={{ background: item }}
                      onClick={() => applyColor(item)}
                      aria-label={item}
                    />
                  ))}
                </div>
                <div className="pdf-preview-line" style={{ color }}>
                  <svg viewBox="0 0 200 30" preserveAspectRatio="none"><path d="M4 18 C 50 4, 150 32, 196 14" stroke={color} strokeWidth={highlightWidth} fill="none" strokeLinecap="round" /></svg>
                </div>
                <div className="pdf-slider-row">
                  <span>粗细</span>
                  <input type="range" min={HIGHLIGHT_WIDTHS[0]} max={HIGHLIGHT_WIDTHS[3]} step={2} value={highlightWidth} onChange={(event) => setHighlightWidth(Number(event.target.value))} />
                  <strong>{highlightWidth}</strong>
                </div>
                <label className="pdf-toggle-row">
                  <span>仅文本突出显示</span>
                  <input type="checkbox" checked={textOnly} onChange={(event) => setTextOnly(event.target.checked)} />
                </label>
              </div>
            )}
          </div>
          <div className="pdf-menu-wrap" ref={tool === 'pen' ? menuRef : undefined}>
            <button
              className={`pdf-tool-button ${tool === 'pen' ? 'is-active' : ''}`}
              disabled={locked}
              onClick={() => { setTool('pen'); setMenu(menu === 'pen' ? null : 'pen') }}
              title="绘制"
            >
              <Pencil size={18} /><ChevronDown size={13} />
            </button>
            {menu === 'pen' && (
              <div className="pdf-popover pdf-pen-popover">
                <div className="pdf-popover-title">颜色</div>
                <div className="pdf-swatches pdf-swatches-pen">
                  {PEN_COLORS.map((item) => (
                    <button
                      key={item}
                      className={`pdf-swatch ${color === item ? 'is-selected' : ''}`}
                      style={{ background: item }}
                      onClick={() => applyColor(item)}
                      aria-label={item}
                    />
                  ))}
                </div>
                <div className="pdf-preview-line" style={{ color }}>
                  <svg viewBox="0 0 200 30" preserveAspectRatio="none"><path d="M4 18 C 50 4, 150 32, 196 14" stroke={color} strokeWidth={penWidth} fill="none" strokeLinecap="round" /></svg>
                </div>
                <div className="pdf-slider-row">
                  <span>粗细</span>
                  <input type="range" min={PEN_WIDTHS[0]} max={PEN_WIDTHS[3]} step={2} value={penWidth} onChange={(event) => setPenWidth(Number(event.target.value))} />
                  <strong>{penWidth}</strong>
                </div>
              </div>
            )}
          </div>
          <button className={`pdf-tool-button ${tool === 'eraser' ? 'is-active' : ''}`} disabled={locked} onClick={() => selectTool('eraser')} title="橡皮"><Eraser size={18} /></button>
          <button className={`pdf-tool-button ${tool === 'text' ? 'is-active' : ''}`} disabled={locked} onClick={() => selectTool('text')} title="添加文字"><Type size={18} /></button>
        </div>

        <div className="pdf-tools pdf-tools-center">
          <button className="pdf-icon-button" onClick={() => zoomBy(-0.1)} title="缩小"><ZoomOut size={17} /></button>
          <span className="pdf-zoom-label">{Math.round(zoom * 100)}%</span>
          <button className="pdf-icon-button" onClick={() => zoomBy(0.1)} title="放大"><ZoomIn size={17} /></button>
          <button className="pdf-text-button" onClick={() => setZoom(1)} title="适应宽度">适应宽度</button>
          <span className="pdf-divider" />
          <input
            className="pdf-page-input"
            value={pageInput}
            onChange={(event) => setPageInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                const value = clamp(Number(pageInput) || 1, 1, Math.max(1, total))
                scrollToPage(value)
              }
            }}
            aria-label="当前页"
          />
          <span className="pdf-page-total">/ {total}</span>
          <button className="pdf-icon-button" onClick={() => scrollToPage(clamp(currentPage - 1, 1, total))} title="上一页"><ChevronLeft size={17} /></button>
          <button className="pdf-icon-button" onClick={() => scrollToPage(clamp(currentPage + 1, 1, total))} title="下一页"><ChevronRight size={17} /></button>
          <button className="pdf-icon-button" onClick={() => setRotation((value) => (value + 90) % 360)} title="顺时针旋转"><RotateCw size={17} /></button>
        </div>

        <div className="pdf-tools pdf-tools-right">
          <button className="pdf-icon-button" onClick={() => setSearchOpen((value) => !value)} title="搜索内容"><Search size={17} /></button>
          <button className="pdf-icon-button" onClick={openPrint} disabled={busy} title="打印"><Printer size={17} /></button>
          <button className="pdf-icon-button" onClick={() => void save(false)} disabled={busy} title="保存"><Save size={17} /></button>
          <button className="pdf-icon-button" onClick={() => void save(true)} disabled={busy} title="另存为"><Download size={17} /></button>
          <button className="pdf-icon-button" onClick={() => void window.liuguang.window.toggleFullscreen()} title="全屏"><Maximize2 size={17} /></button>
          <button className={`pdf-icon-button ${translateOpen ? 'is-active' : ''}`} onClick={() => setTranslateOpen((value) => !value)} title="文档翻译"><Languages size={17} /></button>
          <div className="pdf-menu-wrap" ref={menu === 'settings' ? menuRef : undefined}>
            <button className="pdf-icon-button" onClick={() => setMenu(menu === 'settings' ? null : 'settings')} title="设置"><Settings size={17} /></button>
            {menu === 'settings' && (
              <div className="pdf-popover pdf-settings-popover">
                <button className="pdf-menu-item" onClick={() => { setLocked((value) => !value); setMenu(null) }}>
                  {locked ? <Check size={16} /> : <Lock size={16} />}<span>锁定工具栏</span>
                </button>
                <button className="pdf-menu-item" onClick={() => { setHideAnnotations((value) => !value); setMenu(null) }}>
                  {hideAnnotations ? <Check size={16} /> : <MoreHorizontal size={16} />}<span>隐藏所有批注</span>
                </button>
                <button className="pdf-menu-item" onClick={() => setTouchDraw((value) => !value)}>
                  {touchDraw ? <Check size={16} /> : <Pencil size={16} />}
                  <span>手指绘图</span>
                  <span className="pdf-menu-hint">{touchDraw ? '开' : '关'}</span>
                </button>
                <div className="pdf-menu-sep" />
                <button className="pdf-menu-item" onClick={() => void openProperties()}><FileText size={16} /><span>查看文档属性</span></button>
              </div>
            )}
          </div>
        </div>
      </div>

      {progress && <div className="pdf-progress"><Loader2 className="spin" size={14} />{progress}</div>}

      <div className="pdf-body">
        <div
          className={'pdf-scroll' + (gestureActive ? ' is-gesturing' : '')}
          ref={scrollRef}
          onScroll={onScroll}
          onPointerDown={onPdfPointerDown}
          onPointerMove={onPdfPointerMove}
          onPointerUp={onPdfPointerUp}
          onPointerCancel={onPdfPointerCancel}
        >
          <div className="pdf-pages" ref={pagesElRef} style={{ width: fitWidth * zoom + 'px' }}>
            {pageSizes.map((size, index) => {
              const pageNumber = index + 1
              const width = fitWidth * zoom
              const height = width * (size.height / size.width)
              const page = annotations[pageNumber] ?? emptyAnnotations()
              return (
                <div
                  key={pageNumber}
                  ref={(node) => {
                    if (node) pagesRef.current.set(pageNumber, node)
                    else pagesRef.current.delete(pageNumber)
                  }}
                  className="pdf-page-slot"
                >
                  <PdfPageView
                    doc={doc!}
                    pageNumber={pageNumber}
                    width={width}
                    height={height}
                    rotation={rotation}
                    scale={zoom}
                    annotations={page}
                    tool={tool}
                    color={color}
                    penWidth={penWidth}
                    highlightWidth={highlightWidth}
                    textOnly={textOnly}
                    hideAnnotations={hideAnnotations}
                    locked={locked}
                    gestureActive={gestureActive}
                    touchDraw={touchDraw}
                    onChange={updatePage}
                    registerCanvas={registerCanvas}
                  />
                </div>
              )
            })}
          </div>
        </div>

        {translateOpen && (
          <aside className="pdf-translate-panel">
            <header>
              <div>
                <strong>文档翻译</strong>
                <span>译为 {translateTarget.name}</span>
              </div>
              <button className="icon-button" onClick={() => setTranslateOpen(false)}><X size={16} /></button>
            </header>
            <div className="pdf-translate-actions">
              <button className="primary-button" onClick={() => void translateDocument()} disabled={translating}>
                {translating ? <Loader2 className="spin" size={15} /> : <Languages size={15} />}
                {translating ? '翻译中…' : translation.length ? '重新翻译' : '翻译整篇文档'}
              </button>
            </div>
            <div className="pdf-translate-list">
              {translation.length === 0 && !translating && (
                <p className="pdf-translate-empty">将提取 PDF 中的文字并翻译为{translateTarget.name}，译文会按页显示在这里。</p>
              )}
              {translation.map((entry) => (
                <article key={entry.page}>
                  <button className="pdf-translate-page" onClick={() => scrollToPage(entry.page)}>第 {entry.page} 页</button>
                  <p>{entry.text}</p>
                </article>
              ))}
            </div>
          </aside>
        )}
      </div>

      {searchOpen && (
        <div className="pdf-search-popover">
          <form onSubmit={(event) => { event.preventDefault(); void search() }}>
            <Search size={16} />
            <input autoFocus value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="搜索文档内容" />
            <button type="submit" className="ghost-button" disabled={searching}>{searching ? '搜索中' : '搜索'}</button>
            <button type="button" className="icon-button" onClick={() => setSearchOpen(false)}><X size={15} /></button>
          </form>
          {searchResults.length > 0 && (
            <div className="pdf-search-results">
              <div className="pdf-search-count">找到 {searchResults.length} 处结果</div>
              {searchResults.map((result, index) => (
                <button key={index} onClick={() => scrollToPage(result.page)}>
                  <span>第 {result.page} 页</span>
                  <small>{result.snippet}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="pdf-status">
        <span>{displayName}</span>
        {dirty && <span className="pdf-dirty">有未保存的批注</span>}
      </div>
      <PdfPrintDialog
        open={printOpen}
        fileName={displayName}
        totalPages={total}
        previews={printPreviews}
        preparing={printPreparing}
        prepareStatus={printPrepareStatus}
        printers={printers}
        printersError={printersError}
        printing={printBusy}
        printStatus={printStatus}
        onClose={closePrint}
        onPrint={runPrint}
      />
      {settingsPanel}
    </div>
  )
}

function buildPrintHtml(
  fileName: string,
  images: PrintImage[],
  options: PdfPrintOptions,
  paper: { width: number; height: number }
): string {
  const ratio = options.scaleMode === 'fit' ? null : options.scaleMode === 'actual' ? 1 : options.scale / 100
  const sheets = images.map((image) => {
    const sizing = ratio === null
      ? 'max-width:100%;max-height:100%;width:auto;height:auto;'
      : `width:${(image.widthMm * ratio).toFixed(2)}mm;height:${(image.heightMm * ratio).toFixed(2)}mm;max-width:none;max-height:none;`
    return `<div class="sheet"><img src="${image.src}" style="${sizing}"></div>`
  }).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(fileName)}</title><style>
    @page { margin: 0; }
    html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .sheet {
      width: ${paper.width}mm;
      height: ${paper.height}mm;
      box-sizing: border-box;
      padding: 10mm;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      break-after: page;
      page-break-after: always;
      background: #fff;
    }
    .sheet:last-child { break-after: auto; page-break-after: auto; }
    img { display: block; }
  </style></head><body>${sheets}</body></html>`
}

function formatBytes(value: number): string {
  if (value < 1024) return value + ' B'
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB'
  return (value / 1024 / 1024).toFixed(1) + ' MB'
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character] as string)
}
