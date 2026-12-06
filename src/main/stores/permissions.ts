import { join } from 'node:path'
import type { PermissionEntry, PermissionSetting } from '../../shared/types'
import { JsonStore } from './json-store'

export class PermissionsStore extends JsonStore<PermissionEntry[]> {
  constructor(userData: string) {
    super(join(userData, 'permissions.json'), () => [])
  }

  get(origin: string, permission: string): PermissionSetting | undefined {
    return this.data.find((entry) => entry.origin === origin && entry.permission === permission)?.setting
  }

  forOrigin(origin: string): PermissionEntry[] {
    return this.data.filter((entry) => entry.origin === origin)
  }

  set(origin: string, permission: string, setting: PermissionSetting): void {
    const existing = this.data.find((entry) => entry.origin === origin && entry.permission === permission)
    if (existing) {
      existing.setting = setting
      existing.updatedAt = Date.now()
    } else {
      this.data = [...this.data, { origin, permission, setting, updatedAt: Date.now() }]
    }
    this.scheduleSave()
  }
}
