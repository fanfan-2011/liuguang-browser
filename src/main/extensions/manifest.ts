import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { isReservedAccelerator, normalizeAccelerator } from '../../shared/extensions'
import type { ExtensionCommandInfo } from '../../shared/types'

export interface ParsedManifest {
  name: string
  version: string
  description: string
  manifestVersion: number
  manifestKey: string
  iconFile: string
  popupPath: string
  optionsPath: string
  homepageUrl: string
  permissions: string[]
  hostPermissions: string[]
  commands: ExtensionCommandInfo[]
  defaultShortcut: string
}

type Manifest = Record<string, unknown>

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
}

export function normalizeExtensionName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function safeRelativePath(value: unknown): string {
  const raw = stringValue(value)
  if (!raw) return ''
  const normalized = raw.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return ''
  const parts = normalized.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..' || part.includes('\u0000'))) return ''
  return parts.join('/')
}

function readMessagesFile(dir: string, locale: string): Record<string, string> {
  if (!locale) return {}
  try {
    const file = join(dir, '_locales', locale, 'messages.json')
    if (!existsSync(file)) return {}
    const data = asRecord(JSON.parse(readFileSync(file, 'utf8')))
    if (!data) return {}
    const result: Record<string, string> = {}
    for (const [key, entry] of Object.entries(data)) {
      const message = asRecord(entry)?.message
      if (typeof message === 'string') result[key.toLowerCase()] = message
    }
    return result
  } catch {
    return {}
  }
}

function readMessages(dir: string, locale: string): Record<string, string> {
  let firstLocale = ''
  try {
    firstLocale = readdirSync(join(dir, '_locales'), { withFileTypes: true }).find((entry) => entry.isDirectory())?.name ?? ''
  } catch {
    // no locales
  }
  const candidates = [locale, 'en', 'zh_CN', 'zh-CN', firstLocale].filter(Boolean)
  for (const name of candidates) {
    const messages = readMessagesFile(dir, name)
    if (Object.keys(messages).length) return messages
  }
  return {}
}

export function resolveManifestMessage(value: unknown, dir: string, messages: Record<string, string>): string {
  const text = stringValue(value)
  if (!text) return ''
  return text.replace(/__MSG_([A-Za-z0-9_@.-]+)__/gi, (_match, key: string) => messages[key.toLowerCase()] ?? _match)
}

function pickIconPath(raw: unknown): string {
  if (typeof raw === 'string') return safeRelativePath(raw)
  const record = asRecord(raw)
  if (!record) return ''
  const entries = Object.entries(record)
    .map(([size, file]) => ({ size: Number(size) || 0, file: safeRelativePath(file) }))
    .filter((entry) => Boolean(entry.file))
    .sort((a, b) => b.size - a.size)
  return entries[0]?.file ?? ''
}

function existingFile(dir: string, relative: string): string {
  if (!relative) return ''
  try {
    const full = join(dir, relative)
    return existsSync(full) && statSync(full).isFile() ? relative : ''
  } catch {
    return ''
  }
}

function parseCommands(manifest: Manifest, messages: Record<string, string>, dir: string): {
  commands: ExtensionCommandInfo[]
  defaultShortcut: string
} {
  const source = asRecord(manifest.commands)
  if (!source) return { commands: [], defaultShortcut: '' }
  const commands: ExtensionCommandInfo[] = []
  let defaultShortcut = ''
  for (const [id, raw] of Object.entries(source)) {
    if (!id) continue
    const command = asRecord(raw) ?? {}
    const label = resolveManifestMessage(command.description, dir, messages) || id
    const suggested = asRecord(command.suggested_key)
    const rawAccelerator = stringValue(suggested?.windows) || stringValue(suggested?.default)
    const accelerator = normalizeAccelerator(rawAccelerator) ?? ''
    commands.push({ id, label, accelerator, supported: false })
    if ((id === '_execute_action' || id === '_execute_browser_action') && accelerator && !isReservedAccelerator(accelerator)) {
      defaultShortcut = accelerator
    }
  }
  return { commands, defaultShortcut }
}

export function parseManifestDirectory(dir: string): ParsedManifest {
  const manifestPath = join(dir, 'manifest.json')
  if (!existsSync(manifestPath)) throw new Error('扩展目录缺少 manifest.json')
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    throw new Error('manifest.json 不是有效的 JSON')
  }
  const manifest = asRecord(parsed)
  if (!manifest) throw new Error('manifest.json 格式无效')
  const manifestVersion = Number(manifest.manifest_version)
  if (manifestVersion !== 2 && manifestVersion !== 3) throw new Error('仅支持 Manifest V2 或 V3 扩展')
  const name = resolveManifestMessage(manifest.name, dir, {}) || stringValue(manifest.name)
  if (!name) throw new Error('扩展缺少名称')
  const version = stringValue(manifest.version)
  if (!version) throw new Error('扩展缺少版本号')
  const locale = stringValue(manifest.default_locale)
  const messages = locale ? readMessages(dir, locale) : readMessages(dir, 'en')
  const resolvedName = resolveManifestMessage(manifest.name, dir, messages) || name
  const description = resolveManifestMessage(manifest.description, dir, messages)
  const action = asRecord(manifest.action) ?? asRecord(manifest.browser_action)
  const optionsUi = asRecord(manifest.options_ui)
  const popupPath = existingFile(dir, safeRelativePath(action?.default_popup))
  const optionsPath = existingFile(
    dir,
    safeRelativePath(optionsUi?.page) || safeRelativePath(manifest.options_page)
  )
  const actionIcon = pickIconPath(action?.default_icon)
  const iconFile = existingFile(dir, actionIcon) || existingFile(dir, pickIconPath(manifest.icons))
  const permissions = new Set<string>()
  const hostPermissions = new Set<string>()
  const isHostPattern = (value: string): boolean =>
    value === '<all_urls>' || /^(https?|file|ftp|\*):\/\//i.test(value)
  for (const key of ['permissions', 'optional_permissions']) {
    const list = manifest[key]
    if (!Array.isArray(list)) continue
    for (const permission of list) {
      const value = stringValue(permission)
      if (!value) continue
      // Manifest V2 declares host patterns in "permissions"; keep the two
      // categories separate so the install prompt and permission summary are
      // accurate for both MV2 and MV3 extensions.
      if (isHostPattern(value)) hostPermissions.add(value)
      else permissions.add(value)
    }
  }
  const rawHosts = manifest.host_permissions
  if (Array.isArray(rawHosts)) {
    for (const host of rawHosts) {
      const value = stringValue(host)
      if (value) hostPermissions.add(value)
    }
  }
  const { commands, defaultShortcut } = parseCommands(manifest, messages, dir)
  return {
    name: resolvedName,
    version,
    description,
    manifestVersion,
    manifestKey: stringValue(manifest.key),
    iconFile,
    popupPath,
    optionsPath,
    homepageUrl: stringValue(manifest.homepage_url),
    permissions: [...permissions],
    hostPermissions: [...hostPermissions],
    commands,
    defaultShortcut
  }
}
