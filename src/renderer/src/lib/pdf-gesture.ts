export const PDF_MIN_ZOOM = 0.4
export const PDF_MAX_ZOOM = 4
export const PDF_PAN_THRESHOLD = 8
export const PDF_INERTIA_THRESHOLD = 0.02

export interface Point {
  x: number
  y: number
}

export interface PinchInput {
  startZoom: number
  startScrollLeft: number
  startScrollTop: number
  startA: Point
  startB: Point
  currentA: Point
  currentB: Point
  /** Untransformed .pdf-pages bounding rect in viewport coordinates. */
  pagesLeft: number
  pagesTop: number
  maxScrollLeft: number
  maxScrollTop: number
}

export interface PinchResult {
  zoom: number
  ratio: number
  originX: number
  originY: number
  /** Scroll while the preview transform is applied. */
  previewScrollLeft: number
  previewScrollTop: number
  /** Scroll to apply once the new zoom has been laid out. */
  commitScrollLeft: number
  commitScrollTop: number
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function pinchDistance(a: Point, b: Point): number {
  return Math.max(1, distance(a, b))
}

export function shouldStartPan(dx: number, dy: number, threshold = PDF_PAN_THRESHOLD): boolean {
  return Math.hypot(dx, dy) >= threshold
}

export function zoomFromPinch(startZoom: number, startDistance: number, currentDistance: number): number {
  return clamp(startZoom * (Math.max(1, currentDistance) / Math.max(1, startDistance)), PDF_MIN_ZOOM, PDF_MAX_ZOOM)
}

export function computePinch(input: PinchInput): PinchResult {
  const startDistance = pinchDistance(input.startA, input.startB)
  const currentDistance = Math.max(1, distance(input.currentA, input.currentB))
  const zoom = zoomFromPinch(input.startZoom, startDistance, currentDistance)
  const ratio = zoom / input.startZoom
  const startMid = midpoint(input.startA, input.startB)
  const currentMid = midpoint(input.currentA, input.currentB)
  const originX = startMid.x - input.pagesLeft
  const originY = startMid.y - input.pagesTop
  // While previewing, the pages element is scaled about the initial focal point.
  // Moving scroll by the focal-point delta makes the document follow the fingers.
  const dx = currentMid.x - startMid.x
  const dy = currentMid.y - startMid.y
  const previewScrollLeft = clamp(input.startScrollLeft - dx, 0, Math.max(0, input.maxScrollLeft))
  const previewScrollTop = clamp(input.startScrollTop - dy, 0, Math.max(0, input.maxScrollTop))
  // At commit the transform disappears, so preserve the same content point under
  // the current focal point using the newly laid-out zoom.
  const contentX = (startMid.x - input.pagesLeft) / input.startZoom
  const contentY = (startMid.y - input.pagesTop) / input.startZoom
  const commitScrollLeft = clamp(
    input.pagesLeft + input.startScrollLeft + contentX * zoom - currentMid.x,
    0,
    Math.max(0, input.maxScrollLeft)
  )
  const commitScrollTop = clamp(
    input.pagesTop + input.startScrollTop + contentY * zoom - currentMid.y,
    0,
    Math.max(0, input.maxScrollTop)
  )
  return {
    zoom,
    ratio,
    originX,
    originY,
    previewScrollLeft,
    previewScrollTop,
    commitScrollLeft,
    commitScrollTop
  }
}

export function computePan(
  startScrollLeft: number,
  startScrollTop: number,
  dx: number,
  dy: number,
  maxScrollLeft: number,
  maxScrollTop: number
): { scrollLeft: number; scrollTop: number } {
  return {
    scrollLeft: clamp(startScrollLeft - dx, 0, Math.max(0, maxScrollLeft)),
    scrollTop: clamp(startScrollTop - dy, 0, Math.max(0, maxScrollTop))
  }
}

/** Exponential velocity decay that is stable across variable frame times. */
export function decayVelocity(velocity: number, elapsedMs: number, friction = 0.94): number {
  if (!Number.isFinite(velocity) || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return velocity
  const next = velocity * Math.pow(friction, elapsedMs / 16.6667)
  return Math.abs(next) < PDF_INERTIA_THRESHOLD ? 0 : next
}
