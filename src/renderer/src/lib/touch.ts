export interface TouchProfile {
  touch: boolean
  primary: boolean
}

/**
 * Decide whether the touch layout should be enabled.
 * "touch" means any touch digitizer exists; "primary" means the main pointer is coarse.
 */
export function detectTouch(maxTouchPoints: number, coarsePointer: boolean): TouchProfile {
  const touch = maxTouchPoints > 0 || coarsePointer
  return { touch, primary: coarsePointer }
}

export function isTouchCapable(): boolean {
  if (typeof navigator === 'undefined') return false
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(any-pointer: coarse)').matches
    : false
  return detectTouch(navigator.maxTouchPoints ?? 0, coarse).touch
}

/**
 * Add the global touch classes used by the stylesheet and keep them in sync
 * with pointer-capability changes (for example when a tablet mode is toggled).
 */
export function installTouchUi(documentElement: HTMLElement = document.documentElement): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined
  const touchQuery = window.matchMedia('(any-pointer: coarse)')
  const hoverQuery = window.matchMedia('(any-hover: hover)')
  const apply = (): void => {
    const profile = detectTouch(navigator.maxTouchPoints ?? 0, touchQuery.matches)
    documentElement.classList.toggle('touch-ui', profile.touch)
    documentElement.classList.toggle('touch-primary', profile.primary)
    documentElement.classList.toggle('touch-hybrid', profile.touch && hoverQuery.matches)
  }
  apply()
  const onChange = (): void => apply()
  // A touchscreen may appear after the window was created (or be enabled by the
  // OS after launch). Re-evaluate on the first real touch so the layout updates.
  const onFirstTouch = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' && !documentElement.classList.contains('touch-ui')) apply()
  }
  window.addEventListener('pointerdown', onFirstTouch, { capture: true, passive: true })
  const cleanup = (): void => {
    window.removeEventListener('pointerdown', onFirstTouch, { capture: true })
  }
  if (typeof touchQuery.addEventListener === 'function') {
    touchQuery.addEventListener('change', onChange)
    hoverQuery.addEventListener('change', onChange)
    return () => {
      touchQuery.removeEventListener('change', onChange)
      hoverQuery.removeEventListener('change', onChange)
      cleanup()
    }
  }
  // Older Chromium fallback (Electron 45 supports addEventListener, kept for safety).
  touchQuery.addListener(onChange)
  hoverQuery.addListener(onChange)
  return () => {
    touchQuery.removeListener(onChange)
    hoverQuery.removeListener(onChange)
    cleanup()
  }
}
