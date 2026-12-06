import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { BookmarkInput, BookmarkNode, BookmarkPatch } from '../../shared/types'
import { JsonStore } from './json-store'

export class BookmarksStore extends JsonStore<BookmarkNode[]> {
  constructor(userData: string) {
    super(join(userData, 'bookmarks.json'), () => [])
  }

  list(): BookmarkNode[] {
    return this.data.slice().sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  }

  private siblings(parentId: string | null): BookmarkNode[] {
    return this.data.filter((node) => node.parentId === parentId)
  }

  private nextOrder(parentId: string | null): number {
    const siblings = this.siblings(parentId)
    return siblings.length ? Math.max(...siblings.map((n) => n.order)) + 1 : 0
  }

  private descendants(id: string): string[] {
    const result: string[] = []
    const walk = (parentId: string): void => {
      for (const node of this.data) {
        if (node.parentId === parentId) {
          result.push(node.id)
          if (node.type === 'folder') walk(node.id)
        }
      }
    }
    walk(id)
    return result
  }

  create(input: BookmarkInput): BookmarkNode {
    const now = Date.now()
    const type = input.type === 'folder' ? 'folder' : 'url'
    const title = (input.title || '').trim().slice(0, 200) || (type === 'folder' ? '新建文件夹' : '未命名书签')
    const parentId = input.parentId && this.data.some((n) => n.id === input.parentId && n.type === 'folder') ? input.parentId : null
    const node: BookmarkNode = {
      id: randomUUID(),
      type,
      title,
      url: type === 'url' ? (input.url || '').trim() : undefined,
      parentId,
      order: this.nextOrder(parentId),
      createdAt: now,
      updatedAt: now
    }
    if (type === 'url' && !node.url) throw new Error('书签地址不能为空')
    this.data = [...this.data, node]
    this.scheduleSave()
    return node
  }

  update(id: string, patch: BookmarkPatch): BookmarkNode {
    const node = this.data.find((n) => n.id === id)
    if (!node) throw new Error('书签不存在')
    if (patch.title !== undefined) node.title = patch.title.trim().slice(0, 200) || node.title
    if (patch.url !== undefined && node.type === 'url') node.url = patch.url.trim()
    if (patch.parentId !== undefined) {
      let parentId = patch.parentId
      if (parentId && !this.data.some((n) => n.id === parentId && n.type === 'folder')) parentId = null
      if (parentId === id) throw new Error('不能移动到自身')
      if (parentId && this.descendants(id).includes(parentId)) throw new Error('不能移动到子文件夹')
      if (parentId !== node.parentId) {
        node.parentId = parentId
        node.order = this.nextOrder(parentId)
      }
    }
    if (patch.order !== undefined) node.order = patch.order
    node.updatedAt = Date.now()
    this.data = [...this.data]
    this.scheduleSave()
    return node
  }

  remove(id: string): void {
    const ids = new Set([id, ...this.descendants(id)])
    this.data = this.data.filter((n) => !ids.has(n.id))
    this.scheduleSave()
  }

  reorder(items: { id: string; parentId: string | null; order: number }[]): void {
    const map = new Map(items.map((item) => [item.id, item]))
    for (const node of this.data) {
      const change = map.get(node.id)
      if (!change) continue
      const parentId = change.parentId && this.data.some((n) => n.id === change.parentId && n.type === 'folder') ? change.parentId : null
      if (parentId === node.id || (parentId && this.descendants(node.id).includes(parentId))) continue
      node.parentId = parentId
      node.order = change.order
      node.updatedAt = Date.now()
    }
    this.data = [...this.data]
    this.scheduleSave()
  }

  addImported(tree: { title: string; url?: string; children?: unknown[] }[]): number {
    let count = 0
    const walk = (items: { title: string; url?: string; children?: unknown[] }[], parentId: string | null): void => {
      for (const item of items) {
        const type = item.url ? 'url' : 'folder'
        const node = this.create({
          type,
          title: item.title || (type === 'folder' ? '导入的文件夹' : item.url || '未命名'),
          url: item.url,
          parentId
        })
        count += 1
        if (Array.isArray(item.children) && item.children.length) {
          walk(item.children as { title: string; url?: string; children?: unknown[] }[], node.id)
        }
      }
    }
    walk(tree, null)
    return count
  }
}
