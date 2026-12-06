import { join } from 'node:path'
import type { DownloadItemState } from '../../shared/types'
import { JsonStore } from './json-store'

const MAX_ITEMS = 1000

export class DownloadsStore extends JsonStore<DownloadItemState[]> {
  constructor(userData: string) {
    super(join(userData, 'downloads.json'), () => [])
    let changed = false
    for (const item of this.data) {
      if (item.state === 'progressing') {
        item.state = 'interrupted'
        item.paused = false
        item.canResume = false
        item.error = item.error || '下载在退出时中断'
        changed = true
      }
    }
    if (changed) this.save()
  }

  list(): DownloadItemState[] {
    return this.data.slice().sort((a, b) => b.startedAt - a.startedAt)
  }

  get(id: string): DownloadItemState | undefined {
    return this.data.find((item) => item.id === id)
  }

  upsert(item: DownloadItemState): void {
    const index = this.data.findIndex((entry) => entry.id === item.id)
    if (index >= 0) this.data[index] = item
    else this.data = [item, ...this.data]
    if (this.data.length > MAX_ITEMS) {
      this.data.sort((a, b) => b.startedAt - a.startedAt)
      this.data = this.data.slice(0, MAX_ITEMS)
    }
    this.scheduleSave(400)
  }

  remove(id: string): void {
    this.data = this.data.filter((item) => item.id !== id)
    this.scheduleSave()
  }

  clear(): void {
    this.data = this.data.filter((item) => item.state === 'progressing')
    this.scheduleSave()
  }
}
