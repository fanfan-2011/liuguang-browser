import { existsSync, mkdirSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { shell, type DownloadItem, type Session, type WebContents } from 'electron'
import type { DownloadEvent, DownloadItemState, Settings } from '../../shared/types'
import type { DownloadsStore } from '../stores/downloads'

function sanitizeFilename(name: string): string {
  const base = basename(name || 'download').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return base.slice(0, 180) || 'download'
}

function uniquePath(path: string): string {
  if (!existsSync(path)) return path
  const ext = extname(path)
  const base = path.slice(0, path.length - ext.length)
  for (let i = 1; i < 1000; i += 1) {
    const candidate = `${base} (${i})${ext}`
    if (!existsSync(candidate)) return candidate
  }
  return `${base}-${Date.now()}${ext}`
}

export class DownloadManager {
  private items = new Map<string, DownloadItem>()
  private lastSent = new Map<string, number>()
  private store: DownloadsStore
  private settings: Settings
  private send: (event: DownloadEvent) => void
  private getSettings: () => Settings
  private onPdf?: (url: string, filename: string) => void

  constructor(
    store: DownloadsStore,
    getSettings: () => Settings,
    send: (event: DownloadEvent) => void,
    onPdf?: (url: string, filename: string) => void
  ) {
    this.store = store
    this.settings = getSettings()
    this.getSettings = getSettings
    this.send = send
    this.onPdf = onPdf
  }

  attach(ses: Session): void {
    ses.on('will-download', (event, item: DownloadItem, _wc: WebContents) => {
      const settings = this.getSettings()
      const url = item.getURL()
      const isPdf = item.getMimeType().toLowerCase() === 'application/pdf' || /\.pdf($|[?#])/i.test(url)
      if (isPdf && settings.pdfOpenInViewer && this.onPdf) {
        event.preventDefault()
        this.onPdf(url, sanitizeFilename(item.getFilename()))
        return
      }
      this.handle(item)
    })
  }

  private handle(item: DownloadItem): void {
    const settings = this.getSettings()
    mkdirSync(settings.downloadDir, { recursive: true })
    const filename = sanitizeFilename(item.getFilename())
    const intended = uniquePath(join(settings.downloadDir, filename))
    const id = 'dl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)
    if (settings.askDownloadPath) {
      item.setSaveDialogOptions({
        title: '保存文件',
        defaultPath: intended,
        buttonLabel: '保存'
      })
    } else {
      item.setSavePath(intended)
    }
    const rec: DownloadItemState = {
      id,
      url: item.getURL(),
      filename,
      savePath: settings.askDownloadPath ? '' : intended,
      state: 'progressing',
      totalBytes: item.getTotalBytes(),
      receivedBytes: 0,
      startedAt: Date.now(),
      paused: false,
      canResume: false,
      mimeType: item.getMimeType()
    }
    this.items.set(id, item)
    const publish = (force = false): void => {
      rec.receivedBytes = item.getReceivedBytes()
      rec.totalBytes = item.getTotalBytes()
      rec.state = item.getState() as DownloadItemState['state']
      rec.paused = item.isPaused()
      rec.canResume = item.canResume()
      rec.savePath = item.getSavePath() || rec.savePath
      if (rec.savePath) rec.filename = basename(rec.savePath)
      const now = Date.now()
      const last = this.lastSent.get(id) ?? 0
      if (!force && now - last < 140) return
      this.lastSent.set(id, now)
      this.store.upsert({ ...rec })
      this.send({ type: 'upsert', item: { ...rec } })
    }
    item.on('updated', (_event, state) => {
      if (state === 'interrupted' && !rec.error) rec.error = '下载中断'
      publish()
    })
    item.on('done', (_event, state) => {
      rec.state = state as DownloadItemState['state']
      rec.receivedBytes = item.getReceivedBytes()
      rec.totalBytes = item.getTotalBytes()
      rec.endedAt = Date.now()
      rec.paused = false
      rec.canResume = state === 'interrupted' && item.canResume()
      if (state === 'interrupted') rec.error = rec.error || '下载中断，可尝试重试'
      if (state === 'cancelled') rec.error = undefined
      publish(true)
      this.items.delete(id)
      this.lastSent.delete(id)
    })
    publish(true)
  }

  pause(id: string): void {
    const item = this.items.get(id)
    if (!item) return
    item.pause()
  }

  resume(id: string): void {
    const item = this.items.get(id)
    if (!item) return
    if (item.canResume()) item.resume()
  }

  cancel(id: string): void {
    const item = this.items.get(id)
    if (!item) return
    item.cancel()
  }

  async open(id: string): Promise<void> {
    const rec = this.store.get(id)
    if (!rec || !rec.savePath) throw new Error('文件尚未保存')
    const error = await shell.openPath(rec.savePath)
    if (error) throw new Error(error)
  }

  show(id: string): void {
    const rec = this.store.get(id)
    if (!rec || !rec.savePath) return
    shell.showItemInFolder(rec.savePath)
  }

  async deleteFile(id: string): Promise<void> {
    const rec = this.store.get(id)
    if (rec?.savePath) {
      try {
        await shell.trashItem(rec.savePath)
      } catch {
        // 文件已被移动或删除时仍然移除下载记录
      }
    }
    this.remove(id)
  }

  remove(id: string): void {
    const item = this.items.get(id)
    if (item) item.cancel()
    this.store.remove(id)
    this.send({ type: 'remove', id })
  }

  clear(): void {
    this.store.clear()
    this.send({ type: 'clear' })
  }
}
