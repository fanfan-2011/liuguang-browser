import { describe, expect, it } from 'vitest'
import {
  PDF_MAX_ZOOM,
  PDF_MIN_ZOOM,
  computePan,
  computePinch,
  decayVelocity,
  distance,
  midpoint,
  pinchDistance,
  shouldStartPan,
  zoomFromPinch
} from '../../src/renderer/src/lib/pdf-gesture'

describe('pdf touch geometry', () => {
  it('measures distance and midpoint', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
    expect(midpoint({ x: 0, y: 2 }, { x: 4, y: 6 })).toEqual({ x: 2, y: 4 })
  })

  it('avoids division by zero for a degenerate pinch', () => {
    expect(pinchDistance({ x: 1, y: 1 }, { x: 1, y: 1 })).toBe(1)
  })

  it('starts panning only after the drag threshold', () => {
    expect(shouldStartPan(3, 4, 8)).toBe(false)
    expect(shouldStartPan(6, 8, 8)).toBe(true)
  })

  it('clamps zoom to the PDF range', () => {
    expect(zoomFromPinch(1, 100, 10)).toBe(PDF_MIN_ZOOM)
    expect(zoomFromPinch(1, 100, 1000)).toBe(PDF_MAX_ZOOM)
    expect(zoomFromPinch(1, 100, 150)).toBeCloseTo(1.5)
  })

  it('pans with the finger direction and clamps at the edges', () => {
    expect(computePan(40, 40, 10, -20, 100, 100)).toEqual({ scrollLeft: 30, scrollTop: 60 })
    expect(computePan(5, 5, 100, 100, 30, 30)).toEqual({ scrollLeft: 0, scrollTop: 0 })
    expect(computePan(25, 25, -100, -100, 30, 30)).toEqual({ scrollLeft: 30, scrollTop: 30 })
  })
})

describe('computePinch', () => {
  const base = {
    startZoom: 1,
    startScrollLeft: 50,
    startScrollTop: 20,
    startA: { x: 200, y: 120 },
    startB: { x: 300, y: 120 },
    pagesLeft: 100,
    pagesTop: 60,
    maxScrollLeft: 2000,
    maxScrollTop: 2000
  }

  it('doubles the zoom and keeps the focal content under the fingers', () => {
    const result = computePinch({
      ...base,
      currentA: { x: 200, y: 120 },
      currentB: { x: 400, y: 120 }
    })
    expect(result.zoom).toBe(2)
    expect(result.ratio).toBe(2)
    expect(result.originX).toBe(150)
    expect(result.originY).toBe(60)
    expect(result.previewScrollLeft).toBe(0)
    expect(result.previewScrollTop).toBe(20)
    expect(result.commitScrollLeft).toBe(150)
    expect(result.commitScrollTop).toBe(80)
  })

  it('follows a two-finger pan without changing zoom', () => {
    const result = computePinch({
      ...base,
      currentA: { x: 180, y: 100 },
      currentB: { x: 280, y: 100 }
    })
    expect(result.zoom).toBe(1)
    expect(result.previewScrollLeft).toBe(70)
    expect(result.previewScrollTop).toBe(40)
    expect(result.commitScrollLeft).toBe(70)
    expect(result.commitScrollTop).toBe(40)
  })

  it('clamps preview and commit scroll to the scrollable range', () => {
    const result = computePinch({
      ...base,
      startScrollLeft: 2,
      maxScrollLeft: 30,
      currentA: { x: -50, y: 60 },
      currentB: { x: 50, y: 60 }
    })
    expect(result.previewScrollLeft).toBe(30)
    expect(result.commitScrollLeft).toBe(30)
  })
})

describe('decayVelocity', () => {
  it('decays exponentially with elapsed time', () => {
    expect(decayVelocity(1, 16.6667)).toBeCloseTo(0.94, 2)
    expect(decayVelocity(1, 33.3334)).toBeCloseTo(0.8836, 3)
  })

  it('stops below the inertia threshold', () => {
    expect(decayVelocity(0.01, 16)).toBe(0)
  })

  it('keeps invalid input unchanged', () => {
    expect(decayVelocity(Number.NaN, 16)).toBeNaN()
    expect(decayVelocity(1, 0)).toBe(1)
  })
})
