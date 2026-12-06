import { ipcRenderer } from 'electron'

interface FillPayload {
  username?: string
  password?: string
  force?: boolean
}

interface CapturedPayload {
  origin: string
  url: string
  username: string
  password: string
}

interface PasswordChoice {
  id: string
  username: string
}

interface TranslatePagePayload {
  target: string
  targetName?: string
}

interface TranslateSelectionPayload extends TranslatePagePayload {
  text?: string
}

interface TranslateBatchPayload {
  id: string
  texts: string[]
  target: string
}

interface TranslateResultPayload {
  id: string
  translations?: string[]
  error?: string
}

interface TranslateStatePayload {
  translating: boolean
  translated: boolean
  target?: string
  error?: string
  partial?: boolean
  success?: boolean
  restored?: boolean
}

const PASSWORD_FILL_CHANNEL = 'lg:password-fill'
const PASSWORD_FILL_RESULT_CHANNEL = 'lg:password-fill-result'
const PASSWORD_CAPTURED_CHANNEL = 'lg:password-captured'
const PASSWORD_FORM_CHANNEL = 'lg:password-form-detected'
const PASSWORD_PROBE_CHANNEL = 'lg:password-probe'
const PASSWORD_CHOICES_CHANNEL = 'lg:password-choices'
const PASSWORD_CHOICES_HIDE_CHANNEL = 'lg:password-choices-hide'
const PASSWORD_CHOICE_CHANNEL = 'lg:password-choice'
const PASSWORD_MANAGER_CHANNEL = 'lg:password-open-manager'
const TRANSLATE_PAGE_CHANNEL = 'lg:translate-page'
const TRANSLATE_RESTORE_CHANNEL = 'lg:translate-restore'
const TRANSLATE_SELECTION_CHANNEL = 'lg:translate-selection'
const TRANSLATE_BATCH_CHANNEL = 'lg:translate-batch'
const TRANSLATE_RESULT_CHANNEL = 'lg:translate-result'
const TRANSLATE_PAGE_INFO_CHANNEL = 'lg:translate-page-info'
const TRANSLATE_STATE_CHANNEL = 'lg:translate-state'
const PINCH_ZOOM_CHANNEL = 'lg:pinch-zoom'

const MAX_PAGE_NODES = 2000
const MAX_PAGE_CHARS = 120000
const MAX_BATCH_TEXTS = 30

function isVisible(input: HTMLInputElement): boolean {
  if (input.disabled || input.readOnly) return false
  if (input.type === 'hidden') return false
  const style = window.getComputedStyle(input)
  return style.display !== 'none' && style.visibility !== 'hidden' && input.getClientRects().length > 0
}

function passwordInputs(root: ParentNode = document): HTMLInputElement[] {
  return Array.from(root.querySelectorAll<HTMLInputElement>('input[type="password"]'))
}

function findUsername(form: HTMLFormElement, password: HTMLInputElement): HTMLInputElement | null {
  const candidates = Array.from(
    form.querySelectorAll<HTMLInputElement>(
      'input[autocomplete="username"], input[type="email"], input[type="text"], input[type="tel"], input:not([type])'
    )
  ).filter((input) => input !== password && isVisible(input))
  if (candidates.length === 0) return null
  const before = candidates.filter((input) => {
    const position = password.compareDocumentPosition(input)
    return Boolean(position & Node.DOCUMENT_POSITION_PRECEDING)
  })
  const pool = before.length ? before : candidates
  const preferred = pool.find((input) => input.autocomplete === 'username') || pool.find((input) => input.type === 'email')
  return preferred || pool[pool.length - 1] || null
}

function usernameInputFor(password: HTMLInputElement): HTMLInputElement | null {
  if (password.form) {
    const direct = findUsername(password.form, password)
    if (direct) return direct
  }
  const container = password.closest('form, [role="form"], main, section, body')
  if (!container) return null
  const candidates = Array.from(
    container.querySelectorAll<HTMLInputElement>('input[type="email"], input[type="text"], input[autocomplete="username"]')
  ).filter((input) => input !== password && isVisible(input))
  const before = candidates.filter((input) => {
    const position = password.compareDocumentPosition(input)
    return Boolean(position & Node.DOCUMENT_POSITION_PRECEDING)
  })
  return before[before.length - 1] ?? null
}

function setNativeValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
  if (descriptor?.set) descriptor.set.call(input, value)
  else input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function usernameFor(password: HTMLInputElement): string {
  const username = usernameInputFor(password)
  if (username) return username.value.trim()
  return ''
}

let lastCaptureSignature = ''
let lastCaptureAt = 0
let fillSignature = ''

function captureFromForm(form: HTMLFormElement): void {
  if (!/^https?:$/.test(location.protocol)) return
  const fields = Array.from(form.querySelectorAll<HTMLInputElement>('input[type="password"]'))
  if (fields.length === 0 || fields.length > 2) return
  const password = fields[0]
  if (!password.value) return
  const username = usernameFor(password)
  if (!username) return
  const signature = location.origin + '|' + username + '|' + password.value
  const now = Date.now()
  if (fillSignature && signature === fillSignature) return
  if (signature === lastCaptureSignature && now - lastCaptureAt < 15000) return
  lastCaptureSignature = signature
  lastCaptureAt = now
  const payload: CapturedPayload = {
    origin: location.origin,
    url: location.href,
    username,
    password: password.value
  }
  ipcRenderer.sendToHost(PASSWORD_CAPTURED_CHANNEL, payload)
}

function submitHandler(event: Event): void {
  const target = event.target
  if (target instanceof HTMLFormElement) {
    captureFromForm(target)
    return
  }
  const form = (target as Element | null)?.closest?.('form')
  if (form instanceof HTMLFormElement) captureFromForm(form)
}

let detectedKey = ''

function reportPasswordForm(): void {
  if (!/^https?:$/.test(location.protocol)) return
  const fields = passwordInputs().filter(isVisible)
  if (fields.length === 0) return
  const key = location.origin + location.pathname + ':' + fields.length
  if (key === detectedKey) return
  detectedKey = key
  ipcRenderer.sendToHost(PASSWORD_FORM_CHANNEL, {
    origin: location.origin,
    url: location.href,
    fieldCount: fields.length,
    hasUsername: Boolean(usernameFor(fields[0]))
  })
}

function applyFill(payload: FillPayload): void {
  if (!payload || typeof payload !== 'object') return
  const fields = passwordInputs().filter(isVisible)
  if (fields.length === 0) {
    ipcRenderer.sendToHost(PASSWORD_FILL_RESULT_CHANNEL, { filled: false, reason: 'no-fields', url: location.href })
    return
  }
  const password = fields[0]
  const username = usernameInputFor(password)
  let usernameFilled = false
  let passwordFilled = false
  if (payload.username && username && (payload.force || !username.value)) {
    setNativeValue(username, payload.username)
    usernameFilled = true
  }
  if (payload.password && (payload.force || !password.value)) {
    setNativeValue(password, payload.password)
    passwordFilled = true
  }
  if (payload.password) {
    fillSignature = location.origin + '|' + (payload.username ?? '') + '|' + payload.password
    lastCaptureSignature = fillSignature
    lastCaptureAt = Date.now()
  }
  closePasswordChoices()
  ipcRenderer.sendToHost(PASSWORD_FILL_RESULT_CHANNEL, {
    filled: passwordFilled || usernameFilled,
    usernameFilled,
    passwordFilled,
    url: location.href
  })
}

/* ------------------------------------------------------------------ */
/* 密码多账号选择浮层                                                   */
/* ------------------------------------------------------------------ */

let choicesHost: HTMLElement | null = null

function ensureOverlayHost(id: string): HTMLElement {
  const previous = document.getElementById(id)
  if (previous) previous.remove()
  const host = document.createElement('div')
  host.id = id
  host.style.setProperty('all', 'initial', 'important')
  host.style.setProperty('position', 'fixed', 'important')
  host.style.setProperty('z-index', '2147483647', 'important')
  host.style.setProperty('margin', '0', 'important')
  host.style.setProperty('padding', '0', 'important')
  host.style.setProperty('border', '0', 'important')
  document.documentElement.appendChild(host)
  return host
}

function overlayBaseStyle(): string {
  return [
    ':host{all:initial;font-family:"Segoe UI","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif;font-size:13px;line-height:1.5;color:#1f2328;direction:ltr;text-align:left}',
    '*{box-sizing:border-box}',
    '.card{background:#ffffff;border:1px solid rgba(15,23,42,.12);border-radius:12px;box-shadow:0 12px 40px rgba(15,23,42,.20);overflow:hidden}',
    '.head{display:flex;align-items:center;gap:8px;padding:12px 14px 8px}',
    '.head .title{font-size:13px;font-weight:600;flex:1;min-width:0}',
    '.close{appearance:none;border:0;background:transparent;color:#64748b;width:26px;height:26px;border-radius:7px;cursor:pointer;font-size:17px;line-height:1;display:flex;align-items:center;justify-content:center;padding:0}',
    '.close:hover{background:rgba(15,23,42,.07);color:#0f172a}',
    '.foot{display:flex;align-items:center;gap:8px;padding:10px 14px;border-top:1px solid rgba(15,23,42,.08);background:rgba(248,250,252,.7)}',
    '.link{appearance:none;border:0;background:transparent;color:#5b5bd6;font:inherit;font-size:12.5px;cursor:pointer;padding:4px 6px;border-radius:6px;display:flex;align-items:center;gap:6px}',
    '.link:hover{background:rgba(91,91,214,.08)}',
    '.spacer{flex:1}',
    '@media (prefers-color-scheme: dark){:host{color:#e6edf3}.card{background:#1b1f27;border-color:rgba(255,255,255,.13);box-shadow:0 16px 44px rgba(0,0,0,.55)}.close{color:#94a3b8}.close:hover{background:rgba(255,255,255,.09);color:#f8fafc}.foot{border-top-color:rgba(255,255,255,.09);background:rgba(255,255,255,.03)}.link{color:#a5b4fc}.link:hover{background:rgba(165,180,252,.12)}}',
    '@media (any-pointer: coarse){:host{font-size:14px}.head{padding:14px 16px 10px}.close{width:40px;height:40px;font-size:21px}.foot{padding:8px 12px}.link{min-height:40px;padding:8px 12px;font-size:13.5px}}'
  ].join('')
}

function placeNearPassword(host: HTMLElement, width: number, height: number): void {
  const anchor = passwordInputs().filter(isVisible)[0]
  const rect = anchor?.getBoundingClientRect()
  let left = rect ? rect.left : (window.innerWidth - width) / 2
  let top = rect ? rect.bottom + 8 : (window.innerHeight - height) / 2
  left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
  if (top + height > window.innerHeight - 8) {
    top = rect ? Math.max(8, rect.top - height - 8) : Math.max(8, window.innerHeight - height - 8)
  }
  host.style.setProperty('left', Math.round(left) + 'px', 'important')
  host.style.setProperty('top', Math.round(top) + 'px', 'important')
  host.style.setProperty('width', width + 'px', 'important')
}

let choicesOutsideHandler: ((event: PointerEvent) => void) | null = null

function closePasswordChoices(): void {
  if (choicesOutsideHandler) {
    document.removeEventListener('pointerdown', choicesOutsideHandler, true)
    choicesOutsideHandler = null
  }
  if (choicesHost) {
    choicesHost.remove()
    choicesHost = null
  }
}

function showPasswordChoices(payload: { choices?: PasswordChoice[] }): void {
  closePasswordChoices()
  const choices = Array.isArray(payload?.choices) ? payload.choices : []
  if (choices.length === 0) return
  if (passwordInputs().filter(isVisible).length === 0) {
    ipcRenderer.sendToHost(PASSWORD_FILL_RESULT_CHANNEL, { filled: false, reason: 'no-fields', url: location.href })
    return
  }
  const host = ensureOverlayHost('lg-password-choices')
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = overlayBaseStyle() + [
    '.rows{padding:2px 8px 8px;max-height:260px;overflow:auto}',
    '.row{display:flex;align-items:center;gap:10px;width:100%;appearance:none;border:0;background:transparent;text-align:left;padding:9px 8px;border-radius:8px;cursor:pointer;color:inherit;font:inherit}',
    '.row:hover,.row:focus{background:rgba(91,91,214,.10);outline:none}',
    '.avatar{width:28px;height:28px;border-radius:50%;background:#eef2ff;color:#5b5bd6;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex:none}',
    '.name{font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px}',
    '.dots{font-size:11px;color:#64748b;letter-spacing:1.5px;margin-top:1px}',
    '@media (prefers-color-scheme: dark){.row:hover,.row:focus{background:rgba(165,180,252,.14)}.avatar{background:#2a3040;color:#c7d2fe}.dots{color:#94a3b8}}'
  ].join('')
  shadow.appendChild(style)
  const card = document.createElement('div')
  card.className = 'card'
  const head = document.createElement('div')
  head.className = 'head'
  const title = document.createElement('div')
  title.className = 'title'
  title.textContent = '保存的密码'
  const closeButton = document.createElement('button')
  closeButton.className = 'close'
  closeButton.type = 'button'
  closeButton.setAttribute('aria-label', '关闭')
  closeButton.textContent = '×'
  closeButton.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    closePasswordChoices()
  })
  head.appendChild(title)
  head.appendChild(closeButton)
  card.appendChild(head)
  const rows = document.createElement('div')
  rows.className = 'rows'
  for (const choice of choices) {
    const row = document.createElement('button')
    row.className = 'row'
    row.type = 'button'
    const avatar = document.createElement('span')
    avatar.className = 'avatar'
    avatar.textContent = (choice.username || '?').slice(0, 1).toUpperCase()
    const text = document.createElement('span')
    const name = document.createElement('div')
    name.className = 'name'
    name.textContent = choice.username || '未命名账号'
    const dots = document.createElement('div')
    dots.className = 'dots'
    dots.textContent = '••••••••'
    text.appendChild(name)
    text.appendChild(dots)
    row.appendChild(avatar)
    row.appendChild(text)
    row.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      ipcRenderer.sendToHost(PASSWORD_CHOICE_CHANNEL, { id: choice.id })
      closePasswordChoices()
    })
    rows.appendChild(row)
  }
  card.appendChild(rows)
  const foot = document.createElement('div')
  foot.className = 'foot'
  const manager = document.createElement('button')
  manager.className = 'link'
  manager.type = 'button'
  manager.textContent = '管理密码'
  manager.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    ipcRenderer.sendToHost(PASSWORD_MANAGER_CHANNEL)
    closePasswordChoices()
  })
  foot.appendChild(manager)
  card.appendChild(foot)
  shadow.appendChild(card)
  choicesHost = host
  placeNearPassword(host, 300, 300)
  ipcRenderer.sendToHost(PASSWORD_FILL_RESULT_CHANNEL, { filled: true, shown: true, url: location.href })
  host.addEventListener('pointerdown', (event) => event.stopPropagation())
  choicesOutsideHandler = (event: PointerEvent) => {
    if (!host.contains(event.target as Node)) closePasswordChoices()
  }
  document.addEventListener('pointerdown', choicesOutsideHandler, true)
}

/* ------------------------------------------------------------------ */
/* 翻译：语言信息与批量请求                                             */
/* ------------------------------------------------------------------ */

function requestTranslations(texts: string[], target: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
    const timer = window.setTimeout(() => {
      pendingTranslations.delete(id)
      reject(new Error('翻译请求超时，请重试'))
    }, 60000)
    pendingTranslations.set(id, {
      resolve: (translations) => {
        window.clearTimeout(timer)
        resolve(translations)
      },
      reject: (error) => {
        window.clearTimeout(timer)
        reject(error)
      }
    })
    const payload: TranslateBatchPayload = { id, texts, target }
    ipcRenderer.sendToHost(TRANSLATE_BATCH_CHANNEL, payload)
  })
}

const pendingTranslations = new Map<
  string,
  { resolve: (translations: string[]) => void; reject: (error: Error) => void }
>()

function onTranslateResult(payload: TranslateResultPayload): void {
  if (!payload || typeof payload.id !== 'string') return
  const pending = pendingTranslations.get(payload.id)
  if (!pending) return
  pendingTranslations.delete(payload.id)
  if (payload.error) pending.reject(new Error(payload.error))
  else pending.resolve(Array.isArray(payload.translations) ? payload.translations : [])
}

async function translateUniqueTexts(texts: string[], target: string): Promise<Map<string, string>> {
  const unique = Array.from(new Set(texts.map((text) => text.trim()).filter(Boolean)))
  const map = new Map<string, string>()
  const batches: string[][] = []
  for (let index = 0; index < unique.length; index += MAX_BATCH_TEXTS) {
    batches.push(unique.slice(index, index + MAX_BATCH_TEXTS))
  }
  for (let index = 0; index < batches.length; index += 2) {
    await Promise.all(
      batches.slice(index, index + 2).map(async (batch) => {
        let translations: string[] = []
        let lastError: unknown = null
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            translations = await requestTranslations(batch, target)
            lastError = null
            break
          } catch (error) {
            lastError = error
          }
        }
        if (lastError) throw lastError
        batch.forEach((text, offset) => {
          const translated = translations[offset]
          if (typeof translated === 'string' && translated.trim().length > 0) map.set(text, translated)
        })
      })
    )
  }
  return map
}

function pageLanguage(): string {
  const htmlLanguage = document.documentElement.getAttribute('lang') || ''
  if (htmlLanguage.trim()) return htmlLanguage.trim()
  const meta = document.querySelector('meta[http-equiv="content-language" i]')
  const content = meta?.getAttribute('content') || ''
  return content.split(',')[0]?.trim() ?? ''
}

function reportPageInfo(): void {
  if (!/^https?:$/.test(location.protocol)) return
  let sample = (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 900)
  for (const frame of Array.from(document.querySelectorAll('iframe'))) {
    try {
      const text = frame.contentDocument?.body?.innerText ?? ''
      if (text.trim()) sample += ' ' + text.replace(/\s+/g, ' ').trim()
    } catch {
      /* cross-origin */
    }
    if (sample.length >= 900) break
  }
  ipcRenderer.sendToHost(TRANSLATE_PAGE_INFO_CHANNEL, {
    url: location.href,
    language: pageLanguage(),
    sample: sample.slice(0, 900)
  })
}

/* ------------------------------------------------------------------ */
/* 翻译：整页文本节点                                                   */
/* ------------------------------------------------------------------ */

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'SVG',
  'CANVAS',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'MATH',
  'TEMPLATE'
])

interface TextRecord {
  node: Text
  original: string
  translated: string
}

let pageRecords: TextRecord[] = []
let pageTranslated = false
let pageTranslating = false
let pageTarget = ''
let pageTargetName = ''
let pagePartial = false
let pageApplying = false
let pageObserver: MutationObserver | null = null
let pageReapplyTimer = 0

function sendTranslateState(extra?: Partial<TranslateStatePayload>): void {
  const payload: TranslateStatePayload = {
    translating: pageTranslating,
    translated: pageTranslated,
    target: pageTarget,
    ...extra
  }
  ipcRenderer.sendToHost(TRANSLATE_STATE_CHANNEL, payload)
}

function elementVisible(element: Element): boolean {
  if ((element as HTMLElement).hidden) return false
  const check = (element as Element & { checkVisibility?: (options?: Record<string, boolean>) => boolean })
    .checkVisibility
  if (typeof check === 'function') {
    try {
      return check.call(element, { checkOpacity: true, checkVisibilityCSS: true })
    } catch {
      return true
    }
  }
  return element.getClientRects().length > 0
}

function shouldSkipElement(element: Element): boolean {
  if (SKIP_TAGS.has(element.tagName)) return true
  if ((element as HTMLElement).isContentEditable) return true
  if (element.getAttribute('translate') === 'no') return true
  if (element.classList.contains('notranslate') || element.hasAttribute('data-lg-no-translate')) return true
  if (element.getAttribute('role') === 'textbox') return true
  if (!elementVisible(element)) return true
  return false
}

function meaningfulText(value: string): boolean {
  if (value.trim().length < 2) return false
  return /[\p{L}\p{N}]/u.test(value)
}

function collectTextNodes(
  maxNodes: number,
  maxChars: number,
  accept: (node: Text) => boolean = () => true
): { records: TextRecord[]; partial: boolean; roots: ParentNode[] } {
  const records: TextRecord[] = []
  const roots: ParentNode[] = []
  let chars = 0
  let partial = false
  const visit = (root: ParentNode): void => {
    roots.push(root)
    if (records.length >= maxNodes || chars >= maxChars) {
      partial = true
      return
    }
    let children: Node[] = []
    try {
      children = Array.from(root.childNodes)
    } catch {
      return
    }
    for (const child of children) {
      if (records.length >= maxNodes || chars >= maxChars) {
        partial = true
        return
      }
      if (child.nodeType === Node.TEXT_NODE) {
        const node = child as Text
        const original = node.nodeValue ?? ''
        if (!meaningfulText(original) || !accept(node)) continue
        records.push({ node, original, translated: '' })
        chars += original.length
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      const element = child as Element
      if (element.tagName === 'IFRAME') {
        try {
          const body = (element as HTMLIFrameElement).contentDocument?.body
          if (body) visit(body)
        } catch {
          /* cross-origin iframe */
        }
        continue
      }
      if (shouldSkipElement(element)) continue
      if (element.shadowRoot) visit(element.shadowRoot)
      visit(element)
    }
  }
  const body = document.body
  if (body) visit(body)
  return { records, partial, roots }
}

function splitWhitespace(original: string): { leading: string; trailing: string } {
  return {
    leading: original.match(/^\s*/)?.[0] ?? '',
    trailing: original.match(/\s*$/)?.[0] ?? ''
  }
}

function applyTranslatedRecords(records: TextRecord[], translated: Map<string, string>): number {
  let applied = 0
  pageApplying = true
  try {
    for (const record of records) {
      if (!record.node.isConnected) continue
      const value = translated.get(record.original.trim())
      if (!value) continue
      const { leading, trailing } = splitWhitespace(record.original)
      const next = leading + value + trailing
      record.translated = next
      record.node.nodeValue = next
      pageRecords.push(record)
      applied += 1
    }
  } finally {
    window.setTimeout(() => {
      pageApplying = false
    }, 0)
  }
  return applied
}

function disconnectPageObserver(): void {
  if (pageObserver) {
    pageObserver.disconnect()
    pageObserver = null
  }
  if (pageReapplyTimer) {
    window.clearTimeout(pageReapplyTimer)
    pageReapplyTimer = 0
  }
}

function startPageObserver(roots: ParentNode[]): void {
  disconnectPageObserver()
  if (typeof MutationObserver === 'undefined') return
  pageObserver = new MutationObserver(() => {
    if (pageApplying || pageTranslating || !pageTranslated) return
    if (pageReapplyTimer) window.clearTimeout(pageReapplyTimer)
    pageReapplyTimer = window.setTimeout(() => {
      pageReapplyTimer = 0
      void reapplyPageTranslations()
    }, 450)
  })
  const observed = new Set<ParentNode>()
  for (const root of roots) {
    if (observed.has(root)) continue
    observed.add(root)
    try {
      pageObserver.observe(root as Node, { childList: true, subtree: true, characterData: true })
    } catch {
      /* detached root */
    }
  }
}

async function reapplyPageTranslations(): Promise<void> {
  if (!pageTranslated || pageTranslating || !pageTarget) return
  const known = new Set(pageRecords.map((record) => record.node))
  const collected = collectTextNodes(MAX_PAGE_NODES, MAX_PAGE_CHARS, (node) => !known.has(node))
  if (collected.records.length === 0) return
  pageTranslating = true
  sendTranslateState()
  try {
    const texts = collected.records.map((record) => record.original)
    const translated = await translateUniqueTexts(texts, pageTarget)
    const applied = applyTranslatedRecords(collected.records, translated)
    pageTranslating = false
    if (applied > 0) {
      pagePartial = pagePartial || collected.partial
      startPageObserver(collected.roots)
      sendTranslateState({ translated: true, partial: pagePartial })
    } else {
      sendTranslateState({ translated: true })
    }
  } catch (error) {
    pageTranslating = false
    sendTranslateState({
      translated: pageTranslated,
      error: error instanceof Error ? error.message : '翻译失败，请稍后重试'
    })
  }
}

function restorePage(): void {
  disconnectPageObserver()
  pageApplying = true
  for (const record of pageRecords) {
    if (record.node.isConnected) record.node.nodeValue = record.original
  }
  window.setTimeout(() => {
    pageApplying = false
  }, 0)
  pageRecords = []
  pageTranslated = false
  pageTranslating = false
  pageTarget = ''
  pageTargetName = ''
  pagePartial = false
  sendTranslateState({ restored: true })
}

async function translatePage(payload: TranslatePagePayload): Promise<void> {
  if (pageTranslating) {
    sendTranslateState()
    return
  }
  if (pageTranslated) {
    restorePage()
    return
  }
  const target = String(payload?.target ?? '').trim()
  if (!target) {
    sendTranslateState({ error: '翻译目标语言未设置，请在设置中选择' })
    return
  }
  const body = document.body
  if (!body) {
    sendTranslateState({ error: '页面尚未加载完成，请稍后再试' })
    return
  }
  pageTarget = target
  pageTargetName = String(payload?.targetName ?? '')
  pageTranslating = true
  sendTranslateState()
  try {
    const collected = collectTextNodes(MAX_PAGE_NODES, MAX_PAGE_CHARS)
    pagePartial = collected.partial
    if (collected.records.length === 0) throw new Error('这个页面没有可翻译的文本')
    const texts = collected.records.map((record) => record.original)
    const translated = await translateUniqueTexts(texts, target)
    const applied = applyTranslatedRecords(collected.records, translated)
    if (applied === 0) throw new Error('翻译服务没有返回结果，请稍后重试')
    pageTranslated = true
    pageTranslating = false
    startPageObserver(collected.roots)
    sendTranslateState({ translated: true, partial: pagePartial, success: true })
  } catch (error) {
    disconnectPageObserver()
    pageRecords = []
    pageTranslated = false
    pageTranslating = false
    pageTarget = ''
    pageTargetName = ''
    const message = error instanceof Error ? error.message : '翻译失败，请稍后重试'
    sendTranslateState({ error: message })
  }
}

/* ------------------------------------------------------------------ */
/* 翻译：选中文字浮层                                                   */
/* ------------------------------------------------------------------ */

let selectionHost: HTMLElement | null = null

let selectionOutsideHandler: ((event: PointerEvent) => void) | null = null

function closeSelectionCard(): void {
  if (selectionOutsideHandler) {
    document.removeEventListener('pointerdown', selectionOutsideHandler, true)
    selectionOutsideHandler = null
  }
  if (selectionHost) {
    selectionHost.remove()
    selectionHost = null
  }
}

function copyText(value: string): void {
  try {
    const area = document.createElement('textarea')
    area.value = value
    area.style.setProperty('position', 'fixed')
    area.style.setProperty('opacity', '0')
    area.style.setProperty('pointer-events', 'none')
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  } catch {
    // ignore
  }
}

function showSelectionCard(payload: TranslateSelectionPayload): void {
  closeSelectionCard()
  const selection = window.getSelection()
  const selectedText = String(payload?.text ?? selection?.toString() ?? '').trim()
  if (!selectedText) return
  let rect: DOMRect | null = null
  try {
    if (selection && selection.rangeCount > 0) rect = selection.getRangeAt(0).getBoundingClientRect()
  } catch {
    rect = null
  }
  const target = String(payload?.target ?? '').trim()
  const targetName = payload?.targetName || target
  const host = ensureOverlayHost('lg-translate-selection')
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = overlayBaseStyle() + [
    '.body{padding:2px 14px 12px;max-height:42vh;overflow:auto}',
    '.source{color:#64748b;font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-word;margin-bottom:8px}',
    '.result{font-size:14px;line-height:1.65;white-space:pre-wrap;word-break:break-word;min-height:22px}',
    '.status{color:#64748b;font-size:12.5px}',
    '.error{color:#dc2626;font-size:12.5px}',
    '@media (prefers-color-scheme: dark){.source{color:#94a3b8}.status{color:#94a3b8}.error{color:#f87171}}'
  ].join('')
  shadow.appendChild(style)
  const card = document.createElement('div')
  card.className = 'card'
  const head = document.createElement('div')
  head.className = 'head'
  const title = document.createElement('div')
  title.className = 'title'
  title.textContent = '翻译为 ' + targetName
  const closeButton = document.createElement('button')
  closeButton.className = 'close'
  closeButton.type = 'button'
  closeButton.setAttribute('aria-label', '关闭')
  closeButton.textContent = '×'
  closeButton.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    closeSelectionCard()
  })
  head.appendChild(title)
  head.appendChild(closeButton)
  card.appendChild(head)
  const body = document.createElement('div')
  body.className = 'body'
  const source = document.createElement('div')
  source.className = 'source'
  source.textContent = selectedText
  const result = document.createElement('div')
  result.className = 'result'
  result.textContent = '正在翻译…'
  body.appendChild(source)
  body.appendChild(result)
  card.appendChild(body)
  const foot = document.createElement('div')
  foot.className = 'foot'
  const copyButton = document.createElement('button')
  copyButton.className = 'link'
  copyButton.type = 'button'
  copyButton.textContent = '复制译文'
  copyButton.disabled = true
  copyButton.style.opacity = '0.5'
  const spacer = document.createElement('span')
  spacer.className = 'spacer'
  const label = document.createElement('span')
  label.className = 'status'
  label.textContent = ''
  foot.appendChild(copyButton)
  foot.appendChild(spacer)
  foot.appendChild(label)
  card.appendChild(foot)
  shadow.appendChild(card)
  selectionHost = host
  const width = Math.min(380, Math.max(280, window.innerWidth - 32))
  let left = rect ? rect.left : (window.innerWidth - width) / 2
  let top = rect ? rect.bottom + 10 : (window.innerHeight - 260) / 2
  left = Math.max(12, Math.min(left, window.innerWidth - width - 12))
  if (rect && top + 280 > window.innerHeight) top = Math.max(12, rect.top - 290)
  host.style.setProperty('left', Math.round(left) + 'px', 'important')
  host.style.setProperty('top', Math.round(top) + 'px', 'important')
  host.style.setProperty('width', width + 'px', 'important')
  host.addEventListener('pointerdown', (event) => event.stopPropagation())
  selectionOutsideHandler = (event: PointerEvent) => {
    if (!host.contains(event.target as Node)) closeSelectionCard()
  }
  document.addEventListener('pointerdown', selectionOutsideHandler, true)

  translateUniqueTexts([selectedText], target)
    .then((map) => {
      if (!selectionHost) return
      const translated = map.get(selectedText)
      if (!translated) throw new Error('翻译服务没有返回结果')
      result.textContent = translated
      result.classList.remove('error')
      label.textContent = ''
      copyButton.disabled = false
      copyButton.style.opacity = '1'
      copyButton.onclick = (event) => {
        event.preventDefault()
        event.stopPropagation()
        copyText(translated)
        copyButton.textContent = '已复制'
        window.setTimeout(() => {
          copyButton.textContent = '复制译文'
        }, 1500)
      }
    })
    .catch((error: unknown) => {
      if (!selectionHost) return
      result.textContent = '翻译失败'
      result.classList.add('error')
      label.textContent = error instanceof Error ? error.message : '请稍后重试'
      label.classList.add('error')
    })
  window.setTimeout(() => {
    document.addEventListener(
      'pointerdown',
      (event) => {
        if (!selectionHost) return
        const path = event.composedPath()
        if (!path.includes(selectionHost)) closeSelectionCard()
      },
      { capture: true, once: true }
    )
  }, 50)
}

/* ------------------------------------------------------------------ */
/* 安装                                                                 */
/* ------------------------------------------------------------------ */

function installTouchPinch(): void {
  let startDistance = 0
  let lastDistance = 0
  let engaged = false
  const distance = (touches: TouchList): number => {
    const first = touches[0]
    const second = touches[1]
    if (!first || !second) return 0
    return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
  }
  document.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 2) {
        startDistance = 0
        lastDistance = 0
        engaged = false
        return
      }
      startDistance = distance(event.touches)
      lastDistance = startDistance
      engaged = false
    },
    { capture: true, passive: true }
  )
  document.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches.length !== 2 || !startDistance) return
      const current = distance(event.touches)
      if (!current) return
      if (!engaged) {
        if (Math.abs(current / startDistance - 1) < 0.1) {
          lastDistance = current
          return
        }
        engaged = true
      }
      event.preventDefault()
      const ratio = current / lastDistance
      lastDistance = current
      if (Number.isFinite(ratio) && ratio > 0) {
        ipcRenderer.sendToHost(PINCH_ZOOM_CHANNEL, { ratio })
      }
    },
    { capture: true, passive: false }
  )
  const reset = (event: TouchEvent): void => {
    if (event.touches.length >= 2) return
    startDistance = 0
    lastDistance = 0
    engaged = false
  }
  document.addEventListener('touchend', reset, { capture: true, passive: true })
  document.addEventListener('touchcancel', reset, { capture: true, passive: true })
}

function install(): void {
  installTouchPinch()
  document.addEventListener(
    'pointerdown',
    () => ipcRenderer.sendToHost('lg:page-pointerdown'),
    true
  )
  document.addEventListener('submit', submitHandler, true)
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target as Element | null
      if (!target) return
      const button = target.closest('button, input[type="submit"], [role="button"]')
      if (!button) return
      const form = button.closest('form')
      if (form instanceof HTMLFormElement) {
        window.setTimeout(() => captureFromForm(form), 60)
      }
    },
    true
  )
  ipcRenderer.on(PASSWORD_FILL_CHANNEL, (_event, payload: FillPayload) => {
    applyFill(payload)
  })
  ipcRenderer.on(PASSWORD_CHOICES_CHANNEL, (_event, payload: { choices?: PasswordChoice[] }) => {
    showPasswordChoices(payload)
  })
  ipcRenderer.on(PASSWORD_CHOICES_HIDE_CHANNEL, () => {
    closePasswordChoices()
  })
  ipcRenderer.on(PASSWORD_PROBE_CHANNEL, () => {
    reportPasswordForm()
    reportPageInfo()
  })
  ipcRenderer.on(TRANSLATE_PAGE_CHANNEL, (_event, payload: TranslatePagePayload) => {
    void translatePage(payload)
  })
  ipcRenderer.on(TRANSLATE_RESTORE_CHANNEL, () => {
    restorePage()
  })
  ipcRenderer.on(TRANSLATE_SELECTION_CHANNEL, (_event, payload: TranslateSelectionPayload) => {
    showSelectionCard(payload)
  })
  ipcRenderer.on(TRANSLATE_RESULT_CHANNEL, (_event, payload: TranslateResultPayload) => {
    onTranslateResult(payload)
  })
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    closePasswordChoices()
    closeSelectionCard()
  })
  window.addEventListener('hashchange', () => {
    window.setTimeout(reportPageInfo, 300)
  })
  const observer = new MutationObserver(() => {
    window.clearTimeout((observer as unknown as { timer?: number }).timer)
    ;(observer as unknown as { timer?: number }).timer = window.setTimeout(reportPasswordForm, 350)
    window.clearTimeout((observer as unknown as { infoTimer?: number }).infoTimer)
    ;(observer as unknown as { infoTimer?: number }).infoTimer = window.setTimeout(reportPageInfo, 1200)
  })
  try {
    observer.observe(document.documentElement, { childList: true, subtree: true })
  } catch {
    // ignore
  }
  reportPasswordForm()
  reportPageInfo()
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', install, { once: true })
} else {
  install()
}
