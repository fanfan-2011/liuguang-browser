import { randomUUID } from 'node:crypto'
import type { Session, WebContents } from 'electron'
import type { PermissionRequestPayload, PermissionSetting } from '../../shared/types'
import type { PermissionsStore } from '../stores/permissions'
import { displayHost, safeOrigin } from '../../shared/url'

interface Pending {
  callback: (granted: boolean) => void
  timer: NodeJS.Timeout
  origin: string
  permission: string
}

const AUTO_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write'])
const AUTO_DENY = new Set(['openExternal', 'display-capture'])

export class PermissionManager {
  private pending = new Map<string, Pending>()
  private store: PermissionsStore
  private send: (payload: PermissionRequestPayload) => void
  private ses: Session

  constructor(ses: Session, store: PermissionsStore, send: (payload: PermissionRequestPayload) => void) {
    this.ses = ses
    this.store = store
    this.send = send
  }

  attach(): void {
    this.ses.setPermissionRequestHandler((wc: WebContents, permission, callback, details) => {
      let origin = ''
      try {
        origin = safeOrigin(details.requestingUrl || wc.getURL())
      } catch {
        origin = ''
      }
      if (!origin) {
        callback(false)
        return
      }
      if (AUTO_ALLOW.has(permission)) {
        callback(true)
        return
      }
      if (AUTO_DENY.has(permission)) {
        callback(false)
        return
      }
      const stored = this.store.get(origin, permission)
      if (stored) {
        callback(stored === 'allow')
        return
      }
      const id = randomUUID()
      const timer = setTimeout(() => {
        const entry = this.pending.get(id)
        if (!entry) return
        this.pending.delete(id)
        entry.callback(false)
      }, 30_000)
      this.pending.set(id, { callback, timer, origin, permission })
      this.send({
        requestId: id,
        origin,
        host: displayHost(origin),
        permission
      })
    })
  }

  respond(requestId: string, allow: boolean, remember: boolean): void {
    const entry = this.pending.get(requestId)
    if (!entry) return
    clearTimeout(entry.timer)
    this.pending.delete(requestId)
    entry.callback(allow)
    if (remember) {
      this.store.set(entry.origin, entry.permission, allow ? ('allow' as PermissionSetting) : ('block' as PermissionSetting))
    }
  }

  dispose(): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      try {
        entry.callback(false)
      } catch {
        // ignore
      }
    }
    this.pending.clear()
  }
}
