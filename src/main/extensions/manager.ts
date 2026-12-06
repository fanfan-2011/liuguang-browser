import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync
} from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { BrowserWindow, dialog, screen, shell } from 'electron'
import type { Session } from 'electron'
import { IPC } from '../../shared/constants'
import { isReservedAccelerator, matchesAccelerator, normalizeAccelerator } from '../../shared/extensions'
import type {
  BrowserCommand,
  ExtensionCommandInfo,
  ExtensionImportResult,
  ExtensionInfo,
  ExtensionSource
} from '../../shared/types'
import {
  copyFolderToStaging,
  extractZipToStaging,
  findManifestRoot,
  isDirectoryPath,
  readArchiveBuffer,
  readCrxPayload
} from './archive'
import {
  normalizeExtensionName,
  parseManifestDirectory,
  type ParsedManifest
} from './manifest'
import type { ExtensionStore, StoredExtension } from './store'

const ICON_LIMIT = 256 * 1024
const POPUP_WIDTH = 380
const POPUP_HEIGHT = 620

interface ManagerDeps {
  session: Session
  store: ExtensionStore
  dataDir: string
  getWindow: () => BrowserWindow | null
  send: (channel: string, ...args: unknown[]) => void
  sendCommand: (command: BrowserCommand) => void
}

interface WindowGuard {
  popup?: BrowserWindow
  afterMove?: () => void
  afterResize?: () => void
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel)
}

function iconMime(file: string): string {
  const lower = file.toLowerCase()
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.ico')) return 'image/x-icon'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  return 'image/png'
}

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
}

export class ExtensionManager {
  private readonly session: Session
  private readonly store: ExtensionStore
  private readonly deps: ManagerDeps
  private readonly extensionsDir: string
  private readonly stagingDir: string
  private readonly loaded = new Map<string, Electron.Extension>()
  private readonly runtimeErrors = new Map<string, string>()
  private readonly popupWindows = new Map<string, WindowGuard>()
  private readonly optionWindows = new Map<string, WindowGuard>()
  private readonly iconCache = new Map<string, { stamp: string; data: string }>()
  private disposed = false

  constructor(deps: ManagerDeps) {
    this.deps = deps
    this.session = deps.session
    this.store = deps.store
    this.extensionsDir = join(deps.dataDir, 'extensions')
    this.stagingDir = join(this.extensionsDir, '.staging')
  }

  async init(): Promise<void> {
    mkdirSync(this.extensionsDir, { recursive: true })
    rmSync(this.stagingDir, { recursive: true, force: true })
    mkdirSync(this.stagingDir, { recursive: true })
    let changed = false
    for (const record of this.store.data.items) {
      const dir = this.directoryOf(record)
      if (!existsSync(dir)) {
        this.runtimeErrors.set(record.key, '扩展文件不存在')
        continue
      }
      try {
        const parsed = parseManifestDirectory(dir)
        this.applyManifest(record, parsed)
        changed = true
      } catch (error) {
        this.runtimeErrors.set(record.key, error instanceof Error ? error.message : String(error))
        continue
      }
      if (!record.enabled) continue
      try {
        await this.load(record)
      } catch (error) {
        this.runtimeErrors.set(record.key, error instanceof Error ? error.message : String(error))
      }
    }
    if (changed) this.store.save()
    this.emit()
  }

  list(): ExtensionInfo[] {
    return this.store.data.items
      .slice()
      .sort((a, b) => a.installedAt - b.installedAt)
      .map((record) => this.info(record))
  }

  async importFolder(): Promise<ExtensionImportResult> {
    const parent = this.deps.getWindow()
    if (!parent) throw new Error('浏览器窗口尚未准备好')
    const result = await dialog.showOpenDialog(parent, {
      title: '加载已解压的扩展',
      properties: ['openDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return { canceled: true }
    return this.importFromFolder(result.filePaths[0])
  }

  async importArchive(): Promise<ExtensionImportResult> {
    const parent = this.deps.getWindow()
    if (!parent) throw new Error('浏览器窗口尚未准备好')
    const result = await dialog.showOpenDialog(parent, {
      title: '导入扩展',
      properties: ['openFile'],
      filters: [{ name: '扩展包', extensions: ['zip', 'crx'] }]
    })
    if (result.canceled || !result.filePaths[0]) return { canceled: true }
    return this.importFromArchive(result.filePaths[0])
  }

  async importFromFolder(source: string): Promise<ExtensionImportResult> {
    const sourcePath = resolve(source)
    if (!isDirectoryPath(sourcePath)) throw new Error('选择的扩展文件夹不存在')
    const sameDirectory = resolve(sourcePath) === resolve(this.extensionsDir)
    if (sameDirectory || isInside(this.extensionsDir, sourcePath) || isInside(sourcePath, this.extensionsDir)) {
      throw new Error('不能从扩展数据目录本身导入')
    }
    const stage = this.makeStage()
    try {
      copyFolderToStaging(sourcePath, stage)
      const root = findManifestRoot(stage)
      return await this.installStaged(root, stage, 'folder')
    } catch (error) {
      rmSync(stage, { recursive: true, force: true })
      throw error
    }
  }

  async importFromArchive(file: string): Promise<ExtensionImportResult> {
    const stage = this.makeStage()
    try {
      const buffer = readArchiveBuffer(file)
      const isCrx = buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'Cr24'
      const zip = isCrx ? readCrxPayload(buffer) : buffer
      extractZipToStaging(zip, stage)
      const root = findManifestRoot(stage)
      return await this.installStaged(root, stage, isCrx ? 'crx' : 'zip')
    } catch (error) {
      rmSync(stage, { recursive: true, force: true })
      throw error
    }
  }

  async setEnabled(key: string, enabled: boolean): Promise<ExtensionInfo[]> {
    const record = this.requireRecord(key)
    if (record.enabled === enabled) return this.list()
    if (enabled) {
      try {
        await this.load(record)
      } catch (error) {
        record.enabled = false
        this.runtimeErrors.set(record.key, error instanceof Error ? error.message : String(error))
        this.store.save()
        this.emit()
        throw error
      }
      record.enabled = true
      this.runtimeErrors.delete(record.key)
    } else {
      this.unload(record)
      record.enabled = false
      this.runtimeErrors.delete(record.key)
    }
    this.store.save()
    this.emit()
    return this.list()
  }

  setPinned(key: string, pinned: boolean): ExtensionInfo[] {
    const record = this.requireRecord(key)
    record.pinned = Boolean(pinned)
    this.store.save()
    this.emit()
    return this.list()
  }

  setShortcut(key: string, accelerator: string): ExtensionInfo[] {
    const record = this.requireRecord(key)
    const value = String(accelerator ?? '')
    if (!value.trim()) {
      record.shortcut = ''
      this.store.save()
      this.emit()
      return this.list()
    }
    const normalized = normalizeAccelerator(value)
    if (!normalized) throw new Error('快捷键格式无效，请使用 Ctrl 或 Alt 加字母、数字或功能键')
    if (isReservedAccelerator(normalized)) throw new Error('该快捷键已被浏览器占用')
    const duplicate = this.store.data.items.find((item) => item.key !== key && item.shortcut === normalized)
    if (duplicate) throw new Error('该快捷键已被“' + duplicate.name + '”使用')
    record.shortcut = normalized
    this.store.save()
    this.emit()
    return this.list()
  }

  developerMode(): boolean {
    return this.store.data.developerMode
  }

  async setDeveloperMode(enabled: boolean): Promise<ExtensionInfo[]> {
    this.store.data.developerMode = Boolean(enabled)
    this.store.save()
    this.emit()
    return this.list()
  }

  async remove(key: string): Promise<ExtensionInfo[]> {
    const record = this.requireRecord(key)
    const parent = this.deps.getWindow()
    const options = {
      type: 'warning' as const,
      title: '删除扩展',
      message: '要删除“' + record.name + '”吗？',
      detail: '扩展文件会从本机删除，扩展保存的数据也可能无法恢复。',
      buttons: ['删除', '取消'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    }
    const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
    if (result.response !== 0) return this.list()
    this.unload(record)
    const dir = this.directoryOf(record)
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch (error) {
      throw new Error('无法删除扩展文件：' + (error instanceof Error ? error.message : String(error)))
    }
    this.store.data.items = this.store.data.items.filter((item) => item.key !== key)
    this.runtimeErrors.delete(key)
    this.store.save()
    this.emit()
    return this.list()
  }

  async activate(key: string): Promise<void> {
    const record = this.requireRecord(key)
    if (!record.enabled) throw new Error('扩展已停用')
    const extension = this.loaded.get(key)
    if (!extension) throw new Error('扩展尚未加载')
    if (record.popupPath) {
      this.openPopup(record, extension)
      return
    }
    if (record.optionsPath) {
      this.showOptionsWindow(record, extension)
      return
    }
    this.deps.sendCommand('open-extensions')
    this.toast('该扩展没有弹出页或选项页，已打开扩展管理页')
  }

  openOptions(key: string): void {
    const record = this.requireRecord(key)
    if (!record.optionsPath) throw new Error('该扩展没有选项页')
    const extension = this.loaded.get(key)
    if (!extension) throw new Error('扩展尚未加载')
    this.showOptionsWindow(record, extension)
  }

  reveal(key: string): void {
    const record = this.requireRecord(key)
    const dir = this.directoryOf(record)
    if (!existsSync(dir)) throw new Error('扩展文件夹不存在')
    shell.showItemInFolder(dir)
  }

  async openFolder(): Promise<void> {
    mkdirSync(this.extensionsDir, { recursive: true })
    const error = await shell.openPath(this.extensionsDir)
    if (error) throw new Error(error)
  }

  handleInput(input: Electron.Input): boolean {
    if (this.disposed) return false
    for (const record of this.store.data.items) {
      if (!record.enabled || !record.shortcut) continue
      if (!matchesAccelerator(record.shortcut, input)) continue
      void this.activate(record.key).catch((error) => {
        this.toast(error instanceof Error ? error.message : String(error))
      })
      return true
    }
    return false
  }

  dispose(): void {
    this.disposed = true
    for (const guard of this.popupWindows.values()) {
      if (guard.popup && !guard.popup.isDestroyed()) guard.popup.destroy()
    }
    for (const guard of this.optionWindows.values()) {
      if (guard.popup && !guard.popup.isDestroyed()) guard.popup.destroy()
    }
    this.popupWindows.clear()
    this.optionWindows.clear()
  }

  private makeStage(): string {
    mkdirSync(this.stagingDir, { recursive: true })
    return mkdtempSync(join(this.stagingDir, 'import-'))
  }

  private directoryOf(record: StoredExtension): string {
    return join(this.extensionsDir, record.dir)
  }

  private requireRecord(key: string): StoredExtension {
    const record = this.store.data.items.find((item) => item.key === key)
    if (!record) throw new Error('扩展不存在')
    return record
  }

  private async installStaged(root: string, stage: string, source: ExtensionSource): Promise<ExtensionImportResult> {
    const parsed = parseManifestDirectory(root)
    const normalizedName = normalizeExtensionName(parsed.name)
    const existing = this.store.data.items.find(
      (item) => item.normalizedName === normalizedName || item.key === this.makeKey(parsed)
    )
    if (!existing) {
      const confirmed = await this.confirmInstall(parsed)
      if (!confirmed) {
        rmSync(stage, { recursive: true, force: true })
        return { canceled: true }
      }
    }
    const key = existing?.key ?? this.uniqueKey(parsed)
    const recordDir = existing?.dir ?? key
    const target = join(this.extensionsDir, recordDir)
    const backup = join(this.stagingDir, 'backup-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7))
    let oldLoaded = false
    let movedOld = false
    try {
      if (existing) {
        oldLoaded = Boolean(this.loaded.get(existing.key))
        this.unload(existing)
        if (existsSync(target)) {
          renameSync(target, backup)
          movedOld = true
        }
      }
      renameSync(root, target)
      const now = Date.now()
      const candidate: StoredExtension = {
        key,
        dir: recordDir,
        normalizedName,
        name: parsed.name,
        version: parsed.version,
        description: parsed.description,
        manifestVersion: parsed.manifestVersion,
        iconFile: parsed.iconFile,
        popupPath: parsed.popupPath,
        optionsPath: parsed.optionsPath,
        homepageUrl: parsed.homepageUrl,
        permissions: parsed.permissions,
        hostPermissions: parsed.hostPermissions,
        commands: parsed.commands,
        enabled: existing ? existing.enabled : true,
        pinned: existing?.pinned ?? false,
        shortcut: existing?.shortcut || this.defaultShortcut(parsed),
        source,
        installedAt: existing?.installedAt ?? now,
        updatedAt: now,
        lastId: existing?.lastId ?? ''
      }
      if (candidate.enabled) {
        const extension = await this.session.extensions.loadExtension(target, { allowFileAccess: false })
        candidate.lastId = extension.id
        this.loaded.set(key, extension)
        this.runtimeErrors.delete(key)
      }
      if (existing) {
        Object.assign(existing, candidate)
      } else {
        this.store.data.items.push(candidate)
      }
      rmSync(backup, { recursive: true, force: true })
      this.store.save()
      this.emit()
      return { canceled: false, info: this.info(candidate), replaced: Boolean(existing) }
    } catch (error) {
      rmSync(target, { recursive: true, force: true })
      if (movedOld && existsSync(backup)) {
        renameSync(backup, target)
        if (existing) {
          try {
            if (oldLoaded) {
              const old = await this.session.extensions.loadExtension(target, { allowFileAccess: false })
              this.loaded.set(existing.key, old)
            }
          } catch {
            // keep the error from the failed install
          }
        }
      }
      this.runtimeErrors.set(key, error instanceof Error ? error.message : String(error))
      throw error
    } finally {
      rmSync(stage, { recursive: true, force: true })
    }
  }

  private async confirmInstall(parsed: ParsedManifest): Promise<boolean> {
    const parent = this.deps.getWindow()
    const allSites = parsed.hostPermissions.some((host) => host === '<all_urls>' || host.includes('*://*/*') || host === '*://*/*')
    const permissions = [...parsed.permissions, ...parsed.hostPermissions]
    const detail = [
      '版本 ' + parsed.version + ' · Manifest V' + parsed.manifestVersion,
      allSites ? '此扩展可以读取和更改你访问的所有网站上的数据。' : '',
      permissions.length ? '权限：' + permissions.slice(0, 16).join('、') : '未声明额外权限。'
    ].filter(Boolean).join('\n')
    const options = {
      type: 'warning' as const,
      title: '添加扩展',
      message: '要添加“' + parsed.name + '”吗？',
      detail,
      buttons: ['添加', '取消'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    }
    const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
    return result.response === 0
  }

  private makeKey(parsed: ParsedManifest): string {
    const slug = slugify(parsed.name) || 'ext'
    const seed = parsed.manifestKey || normalizeExtensionName(parsed.name)
    const hash = createHash('sha256').update(seed).digest('hex').slice(0, 10)
    return (slug + '-' + hash).slice(0, 80)
  }

  private uniqueKey(parsed: ParsedManifest): string {
    const base = this.makeKey(parsed)
    let key = base
    let index = 2
    while (this.store.data.items.some((item) => item.key === key) || existsSync(join(this.extensionsDir, key))) {
      key = base + '-' + index
      index += 1
    }
    return key
  }

  private defaultShortcut(parsed: ParsedManifest): string {
    const candidate = parsed.defaultShortcut
    if (!candidate || isReservedAccelerator(candidate)) return ''
    return this.store.data.items.some((item) => item.shortcut === candidate) ? '' : candidate
  }

  private applyManifest(record: StoredExtension, parsed: ParsedManifest): void {
    record.name = parsed.name
    record.normalizedName = normalizeExtensionName(parsed.name)
    record.version = parsed.version
    record.description = parsed.description
    record.manifestVersion = parsed.manifestVersion
    record.iconFile = parsed.iconFile
    record.popupPath = parsed.popupPath
    record.optionsPath = parsed.optionsPath
    record.homepageUrl = parsed.homepageUrl
    record.permissions = parsed.permissions
    record.hostPermissions = parsed.hostPermissions
    record.commands = parsed.commands
  }

  private async load(record: StoredExtension): Promise<Electron.Extension> {
    const existing = this.loaded.get(record.key)
    if (existing) return existing
    const dir = this.directoryOf(record)
    if (!existsSync(dir)) throw new Error('扩展文件不存在')
    const extension = await this.session.extensions.loadExtension(dir, { allowFileAccess: false })
    this.loaded.set(record.key, extension)
    record.lastId = extension.id
    this.runtimeErrors.delete(record.key)
    return extension
  }

  private unload(record: StoredExtension): void {
    const extension = this.loaded.get(record.key)
    if (extension) {
      try {
        this.session.extensions.removeExtension(extension.id)
      } catch {
        // already unloaded
      }
    }
    this.loaded.delete(record.key)
  }

  private info(record: StoredExtension): ExtensionInfo {
    const extension = this.loaded.get(record.key)
    return {
      key: record.key,
      id: extension?.id ?? record.lastId,
      name: record.name,
      version: record.version,
      description: record.description,
      manifestVersion: record.manifestVersion,
      iconDataUrl: this.iconDataUrl(record),
      enabled: record.enabled,
      pinned: record.pinned,
      source: record.source,
      path: this.directoryOf(record),
      installedAt: record.installedAt,
      updatedAt: record.updatedAt,
      permissions: record.permissions.slice(),
      hostPermissions: record.hostPermissions.slice(),
      homepageUrl: record.homepageUrl,
      popupPath: record.popupPath,
      optionsPath: record.optionsPath,
      hasPopup: Boolean(record.popupPath),
      hasOptions: Boolean(record.optionsPath),
      commands: record.commands.map((command) => ({ ...command })),
      shortcut: record.shortcut,
      error: record.enabled ? this.runtimeErrors.get(record.key) ?? '' : ''
    }
  }

  private iconDataUrl(record: StoredExtension): string {
    if (!record.iconFile) return ''
    const file = join(this.directoryOf(record), record.iconFile)
    try {
      const stat = statSync(file)
      if (!stat.isFile() || stat.size > ICON_LIMIT) return ''
      const stamp = stat.size + ':' + stat.mtimeMs
      const cached = this.iconCache.get(record.key)
      if (cached?.stamp === stamp) return cached.data
      const data = 'data:' + iconMime(file) + ';base64,' + readFileSync(file).toString('base64')
      this.iconCache.set(record.key, { stamp, data })
      return data
    } catch {
      return ''
    }
  }

  private extensionUrl(extension: Electron.Extension, relativePath: string): string {
    return new URL(relativePath, extension.url).toString()
  }

  private openPopup(record: StoredExtension, extension: Electron.Extension): void {
    const existing = this.popupWindows.get(record.key)
    if (existing?.popup && !existing.popup.isDestroyed()) {
      existing.popup.show()
      existing.popup.focus()
      return
    }
    const parent = this.deps.getWindow()
    const bounds = parent?.getBounds()
    const area = bounds ? screen.getDisplayMatching(bounds).workArea : screen.getPrimaryDisplay().workArea
    const height = Math.min(POPUP_HEIGHT, Math.max(240, area.height - 120))
    const width = Math.min(POPUP_WIDTH, Math.max(280, area.width - 24))
    const x = bounds
      ? Math.min(Math.max(bounds.x + bounds.width - width - 26, area.x + 8), area.x + area.width - width - 8)
      : area.x + area.width - width - 40
    const y = bounds
      ? Math.min(Math.max(bounds.y + 92, area.y + 8), area.y + area.height - height - 8)
      : area.y + 40
    const popup = new BrowserWindow({
      width,
      height,
      x,
      y,
      show: false,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      parent: parent ?? undefined,
      modal: false,
      backgroundColor: '#ffffff',
      webPreferences: {
        session: this.session,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: false
      }
    })
    popup.setMenuBarVisibility(false)
    const guard: WindowGuard = { popup }
    if (parent) {
      guard.afterMove = () => {
        if (!popup.isDestroyed()) popup.close()
      }
      guard.afterResize = guard.afterMove
      parent.on('move', guard.afterMove)
      parent.on('resize', guard.afterResize)
    }
    this.popupWindows.set(record.key, guard)
    popup.once('ready-to-show', () => {
      if (!popup.isDestroyed()) {
        popup.show()
        popup.focus()
      }
    })
    popup.on('blur', () => {
      if (!popup.isDestroyed()) popup.close()
    })
    popup.on('closed', () => {
      if (guard.afterMove) parent?.removeListener('move', guard.afterMove)
      if (guard.afterResize) parent?.removeListener('resize', guard.afterResize)
      this.popupWindows.delete(record.key)
    })
    popup.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault()
        popup.close()
        return
      }
      if (this.handleInput(input)) event.preventDefault()
    })
    popup.webContents.on('will-attach-webview', (event) => event.preventDefault())
    this.attachExtensionNavigation(popup, extension)
    void popup.loadURL(this.extensionUrl(extension, record.popupPath)).catch((error) => {
      if (popup.isDestroyed()) return
      this.toast('扩展弹出页加载失败：' + (error instanceof Error ? error.message : String(error)))
      popup.close()
    })
  }

  private showOptionsWindow(record: StoredExtension, extension: Electron.Extension): void {
    const existing = this.optionWindows.get(record.key)
    if (existing?.popup && !existing.popup.isDestroyed()) {
      existing.popup.show()
      existing.popup.focus()
      return
    }
    const parent = this.deps.getWindow()
    const options = new BrowserWindow({
      width: 980,
      height: 760,
      minWidth: 640,
      minHeight: 480,
      show: false,
      parent: parent ?? undefined,
      modal: false,
      title: '扩展选项 - ' + record.name,
      backgroundColor: '#ffffff',
      webPreferences: {
        session: this.session,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: false
      }
    })
    options.setMenuBarVisibility(false)
    const guard: WindowGuard = { popup: options }
    this.optionWindows.set(record.key, guard)
    options.once('ready-to-show', () => {
      if (!options.isDestroyed()) {
        options.show()
        options.focus()
      }
    })
    options.on('closed', () => this.optionWindows.delete(record.key))
    options.webContents.on('before-input-event', (event, input) => {
      if (this.handleInput(input)) event.preventDefault()
    })
    options.webContents.on('will-attach-webview', (event) => event.preventDefault())
    this.attachExtensionNavigation(options, extension)
    void options.loadURL(this.extensionUrl(extension, record.optionsPath)).catch((error) => {
      if (options.isDestroyed()) return
      this.toast('扩展选项页加载失败：' + (error instanceof Error ? error.message : String(error)))
      options.close()
    })
  }

  private attachExtensionNavigation(window: BrowserWindow, extension: Electron.Extension): void {
    const contents = window.webContents
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) this.deps.send(IPC.openUrl, url)
      return { action: 'deny' }
    })
    contents.on('will-navigate', (event, url) => {
      if (url.startsWith(extension.url)) return
      event.preventDefault()
      if (/^https?:/i.test(url)) this.deps.send(IPC.openUrl, url)
      else if (/^(mailto|tel):/i.test(url)) void shell.openExternal(url)
    })
    contents.on('render-process-gone', () => {
      if (!window.isDestroyed()) window.close()
      this.toast('扩展页面已停止运行')
    })
  }

  private emit(): void {
    this.deps.send(IPC.extensionsChanged, this.list())
  }

  private toast(message: string): void {
    this.deps.send(IPC.toast, message)
  }
}
