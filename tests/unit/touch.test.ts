import { describe, expect, it } from 'vitest'
import { detectTouch } from '../../src/renderer/src/lib/touch'

describe('detectTouch', () => {
  it('enables touch mode for a touch digitizer', () => {
    expect(detectTouch(5, false)).toEqual({ touch: true, primary: false })
  })

  it('treats a coarse primary pointer as touch even without reported points', () => {
    expect(detectTouch(0, true)).toEqual({ touch: true, primary: true })
  })

  it('keeps the desktop layout for a fine pointer without touch', () => {
    expect(detectTouch(0, false)).toEqual({ touch: false, primary: false })
  })
})
