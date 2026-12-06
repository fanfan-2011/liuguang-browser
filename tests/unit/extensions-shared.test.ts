import { describe, expect, it } from 'vitest'
import {
  acceleratorFromInput,
  acceleratorFromKeyboardEvent,
  isReservedAccelerator,
  matchesAccelerator,
  normalizeAccelerator
} from '../../src/shared/extensions'

describe('扩展快捷键规范化', () => {
  it('统一修饰键顺序并接受键盘 code', () => {
    expect(normalizeAccelerator('shift+ctrl+y')).toBe('Ctrl+Shift+Y')
    expect(normalizeAccelerator('Alt+KeyK')).toBe('Alt+K')
    expect(normalizeAccelerator('Ctrl+Digit1')).toBe('Ctrl+1')
    expect(normalizeAccelerator('Ctrl+F5')).toBe('Ctrl+F5')
  })

  it('拒绝没有 Ctrl 或 Alt、Meta 以及未知键', () => {
    expect(normalizeAccelerator('Shift+Y')).toBeNull()
    expect(normalizeAccelerator('Meta+Y')).toBeNull()
    expect(normalizeAccelerator('Ctrl+UnknownKey')).toBeNull()
    expect(normalizeAccelerator('Ctrl+Shift')).toBeNull()
  })

  it('识别浏览器保留快捷键', () => {
    expect(isReservedAccelerator('Ctrl+T')).toBe(true)
    expect(isReservedAccelerator('shift+ctrl+e')).toBe(true)
    expect(isReservedAccelerator('Ctrl+Shift+Y')).toBe(false)
  })

  it('从键盘事件和 Electron 输入生成相同组合', () => {
    const event = { key: 'y', code: 'KeyY', ctrlKey: true, altKey: false, shiftKey: true, metaKey: false }
    expect(acceleratorFromKeyboardEvent(event)).toBe('Ctrl+Shift+Y')
    expect(acceleratorFromInput({ type: 'keyDown', key: 'Y', code: 'KeyY', control: true, alt: false, shift: true, meta: false })).toBe('Ctrl+Shift+Y')
    expect(acceleratorFromKeyboardEvent({ key: 'y', code: 'KeyY', ctrlKey: false, altKey: false, shiftKey: false })).toBe('')
  })

  it('只在 keyDown 且非自动重复时匹配', () => {
    const input = { type: 'keyDown', key: 'Y', code: 'KeyY', control: true, alt: false, shift: true, meta: false }
    expect(matchesAccelerator('Ctrl+Shift+Y', input)).toBe(true)
    expect(matchesAccelerator('Ctrl+Y', input)).toBe(false)
    expect(matchesAccelerator('Ctrl+Shift+Y', { ...input, type: 'keyUp' })).toBe(false)
    expect(matchesAccelerator('Ctrl+Shift+Y', { ...input, isAutoRepeat: true })).toBe(false)
  })
})
