import { join } from 'node:path'
import type { ExtensionCommandInfo, ExtensionSource } from '../../shared/types'
import { JsonStore } from '../stores/json-store'
import { normalizeExtensionName, safeRelativePath } from './manifest'

export interface StoredExtension {
  key: string
  dir: string
  normalizedName: string
  name: string
  version: string
  description: string
  manifestVersion: number
  iconFile: string
  popupPath: string
  optionsPath: string
  homepageUrl: string
  permissions: string[]
  hostPermissions: string[]
  commands: ExtensionCommandInfo[]
  enabled: boolean
  pinned: boolean
  shortcut: string
  source: ExtensionSource
  installedAt: number
  updatedAt: number
  lastId: string
}

export interface ExtensionsState {
  schemaVersion: 1
  developerMode: boolean
  items: StoredExtension[]
}

export function defaultExtensionsState(): ExtensionsState {
  return { schemaVersion: 1, developerMode: false, items: [] }
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function commands(value: unknown): ExtensionCommandInfo[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    if (typeof record.id !== 'string' || !record.id) return []
    return [{
      id: record.id,
      label: typeof record.label === 'string' ? record.label : record.id,
      accelerator: typeof record.accelerator === 'string' ? record.accelerator : '',
      supported: false
    }]
  })
}

function sanitize(value: unknown): StoredExtension | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const key = typeof record.key === 'string' ? record.key.trim() : ''
  const dir = safeRelativePath(record.dir)
  if (!key || !dir) return null
  const name = typeof record.name === 'string' ? record.name.trim() : key
  const now = Date.now()
  return {
    key,
    dir,
    normalizedName: typeof record.normalizedName === 'string' && record.normalizedName
      ? record.normalizedName
      : normalizeExtensionName(name),
    name,
    version: typeof record.version === 'string' ? record.version : '',
    description: typeof record.description === 'string' ? record.description : '',
    manifestVersion: typeof record.manifestVersion === 'number' ? record.manifestVersion : 3,
    iconFile: safeRelativePath(record.iconFile),
    popupPath: safeRelativePath(record.popupPath),
    optionsPath: safeRelativePath(record.optionsPath),
    homepageUrl: typeof record.homepageUrl === 'string' ? record.homepageUrl : '',
    permissions: strings(record.permissions),
    hostPermissions: strings(record.hostPermissions),
    commands: commands(record.commands),
    enabled: record.enabled !== false,
    pinned: record.pinned === true,
    shortcut: typeof record.shortcut === 'string' ? record.shortcut : '',
    source: record.source === 'folder' || record.source === 'zip' || record.source === 'crx' ? record.source : 'folder',
    installedAt: typeof record.installedAt === 'number' ? record.installedAt : now,
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : now,
    lastId: typeof record.lastId === 'string' ? record.lastId : ''
  }
}

export class ExtensionStore extends JsonStore<ExtensionsState> {
  constructor(dataDir: string) {
    super(join(dataDir, 'extensions.json'), defaultExtensionsState)
    const raw = (this.data as unknown as { items?: unknown }).items
    this.data.schemaVersion = 1
    this.data.developerMode = this.data.developerMode === true
    this.data.items = Array.isArray(raw) ? raw.map(sanitize).filter((item): item is StoredExtension => Boolean(item)) : []
  }
}
