import type { ExtensionCommandInfo } from './types'

export const EXTENSION_SHORTCUT_SCOPE_LABEL = '在流光浏览器中'

export const RESERVED_ACCELERATORS: readonly string[] = [
  'Ctrl+T',
  'Ctrl+W',
  'Ctrl+Shift+T',
  'Ctrl+L',
  'Ctrl+R',
  'Ctrl+F',
  'Ctrl+P',
  'Ctrl+H',
  'Ctrl+J',
  'Ctrl+Shift+B',
  'Ctrl+Shift+O',
  'Ctrl+Shift+E',
  'Ctrl+,',
  'Ctrl+0',
  'Ctrl+=',
  'Ctrl+-',
  'Ctrl+Tab',
  'Ctrl+Shift+Tab',
  'Ctrl+1',
  'Ctrl+2',
  'Ctrl+3',
  'Ctrl+4',
  'Ctrl+5',
  'Ctrl+6',
  'Ctrl+7',
  'Ctrl+8',
  'Ctrl+9',
  'Alt+ArrowLeft',
  'Alt+ArrowRight',
  'Alt+Home',
  'F5',
  'F11',
  'F12'
]

const RESERVED = new Set(RESERVED_ACCELERATORS)

const NAMED_KEYS: Record<string, string> = {
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  insert: 'Insert',
  delete: 'Delete',
  backspace: 'Backspace',
  enter: 'Enter',
  return: 'Enter',
  space: 'Space',
  spacebar: 'Space',
  tab: 'Tab',
  escape: 'Escape',
  esc: 'Escape'
}

const CODE_KEYS: Record<string, string> = {
  comma: ',',
  period: '.',
  slash: '/',
  semicolon: ';',
  quote: "'",
  bracketleft: '[',
  bracketright: ']',
  backslash: '\\',
  minus: '-',
  equal: '=',
  backquote: '`'
}

const PUNCTUATION = new Set([',', '.', '/', ';', "'", '[', ']', '\\', '-', '=', '`'])

export function normalizeKeyToken(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  if (/^Key[A-Za-z]$/.test(value)) return value.slice(3).toUpperCase()
  if (/^Digit[0-9]$/.test(value)) return value.slice(5)
  if (/^[A-Za-z]$/.test(value)) return value.toUpperCase()
  if (/^[0-9]$/.test(value)) return value
  if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(value)) return 'F' + value.slice(1)
  if (PUNCTUATION.has(value)) return value
  const lower = value.toLowerCase()
  if (NAMED_KEYS[lower]) return NAMED_KEYS[lower]
  if (CODE_KEYS[lower]) return CODE_KEYS[lower]
  return null
}

export function normalizeAccelerator(raw: string): string | null {
  if (typeof raw !== 'string') return null
  const parts = raw.split('+')
  if (parts.length < 2) return null
  let keyPart = ''
  if (raw.endsWith('+') && !raw.endsWith('++')) {
    keyPart = '+'
    parts.pop()
  } else {
    keyPart = parts.pop() ?? ''
  }
  if (!keyPart) return null
  let ctrl = false
  let alt = false
  let shift = false
  for (const part of parts) {
    const token = part.trim().toLowerCase()
    if (!token) return null
    if (token === 'ctrl' || token === 'control') {
      if (ctrl) return null
      ctrl = true
    } else if (token === 'alt' || token === 'option') {
      if (alt) return null
      alt = true
    } else if (token === 'shift') {
      if (shift) return null
      shift = true
    } else {
      return null
    }
  }
  if (!ctrl && !alt) return null
  const key = normalizeKeyToken(keyPart)
  if (!key) return null
  const list: string[] = []
  if (ctrl) list.push('Ctrl')
  if (alt) list.push('Alt')
  if (shift) list.push('Shift')
  list.push(key)
  return list.join('+')
}

export function isReservedAccelerator(accelerator: string | null | undefined): boolean {
  if (!accelerator) return false
  const normalized = normalizeAccelerator(accelerator)
  return normalized ? RESERVED.has(normalized) : false
}

export interface ShortcutKeyboardEvent {
  key: string
  code?: string
  ctrlKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  metaKey?: boolean
}

export function acceleratorFromKeyboardEvent(event: ShortcutKeyboardEvent): string {
  if (event.metaKey) return ''
  const codeKey = event.code ? normalizeKeyToken(event.code) : null
  const key = codeKey ?? normalizeKeyToken(event.key)
  if (!key) return ''
  const ctrl = Boolean(event.ctrlKey)
  const alt = Boolean(event.altKey)
  if (!ctrl && !alt) return ''
  const list: string[] = []
  if (ctrl) list.push('Ctrl')
  if (alt) list.push('Alt')
  if (event.shiftKey) list.push('Shift')
  list.push(key)
  return list.join('+')
}

export interface ShortcutInputLike {
  type?: string
  key: string
  code?: string
  control: boolean
  alt: boolean
  shift: boolean
  meta: boolean
  isAutoRepeat?: boolean
}

export function acceleratorFromInput(input: ShortcutInputLike): string {
  if (input.meta) return ''
  const codeKey = input.code ? normalizeKeyToken(input.code) : null
  const key = codeKey ?? normalizeKeyToken(input.key)
  if (!key) return ''
  if (!input.control && !input.alt) return ''
  const list: string[] = []
  if (input.control) list.push('Ctrl')
  if (input.alt) list.push('Alt')
  if (input.shift) list.push('Shift')
  list.push(key)
  return list.join('+')
}

export function matchesAccelerator(accelerator: string, input: ShortcutInputLike): boolean {
  if (!accelerator) return false
  if (input.type && input.type !== 'keyDown') return false
  if (input.isAutoRepeat) return false
  const normalized = normalizeAccelerator(accelerator)
  if (!normalized) return false
  return acceleratorFromInput(input) === normalized
}

export function extensionCommandLabel(command: ExtensionCommandInfo): string {
  return command.label || command.id
}
