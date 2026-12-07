import { randomBytes } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import type { Cookie, CookiesSetDetails, Session } from 'electron'
import type { LoginRecordSite, LoginRecordStatus } from '../../shared/types'
import { decryptWithKey, encryptWithKey, type EncryptedPayload } from './password-crypto'

const COOKIE_SAME_SITE = ['unspecified', 'no_restriction', 'lax', 'strict'] as const
type SameSite = (typeof COOKIE_SAME_SITE)[number]

interface StoredCookie {
  name: string
  value: string
  domain: string
  path: string
  secure: boolean
  httpOnly: boolean
  hostOnly: boolean
  session: boolean
  sameSite: SameSite
  expirationDate?: number
}

interface StoredSite {
  site: string
  updatedAt: number
  cookies: StoredCookie[]
}

interface VaultFile {
  version: 1
  updatedAt: number
  payload: EncryptedPayload
}

function isSameSite(value: unknown): value is SameSite {
  return typeof value === 'string' && (COOKIE_SAME_SITE as readonly string[]).includes(value)
}

function normalizeSite(domain: string | undefined): string {
  return (domain ?? '').replace(/^\./, '').trim().toLowerCase()
}

function cookieKey(cookie: Pick<StoredCookie, 'domain' | 'path' | 'name'>): string {
  return [cookie.domain, cookie.path, cookie.name].join('\u0000')
}

function isAlive(cookie: StoredCookie): boolean {
  if (!cookie.name || cookie.value === '') return false
  if (typeof cookie.expirationDate === 'number' && cookie.expirationDate * 1000 <= Date.now()) return false
  return true
}

function toStoredCookie(cookie: Cookie): StoredCookie | null {
  if (!cookie.name || !cookie.domain) return null
  const sameSite = isSameSite(cookie.sameSite) ? cookie.sameSite : 'lax'
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path && cookie.path.startsWith('/') ? cookie.path : '/',
    secure: Boolean(cookie.secure),
    httpOnly: Boolean(cookie.httpOnly),
    hostOnly: Boolean(cookie.hostOnly),
    session: Boolean(cookie.session),
    sameSite,
    ...(typeof cookie.expirationDate === 'number' ? { expirationDate: cookie.expirationDate } : {})
  }
}

function readStoredCookie(value: unknown): StoredCookie | null {
  if (!value || typeof value !== 'object') return null
  const cookie = value as Record<string, unknown>
  if (typeof cookie.name !== 'string' || typeof cookie.value !== 'string') return null
  if (typeof cookie.domain !== 'string' || typeof cookie.path !== 'string') return null
  if (!isSameSite(cookie.sameSite)) return null
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path.startsWith('/') ? cookie.path : '/',
    secure: cookie.secure === true,
    httpOnly: cookie.httpOnly === true,
    hostOnly: cookie.hostOnly === true,
    session: cookie.session === true,
    sameSite: cookie.sameSite,
    ...(typeof cookie.expirationDate === 'number' ? { expirationDate: cookie.expirationDate } : {})
  }
}

function isPayload(value: unknown): value is EncryptedPayload {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return ['iv', 'tag', 'data'].every((key) => typeof payload[key] === 'string')
}

/**
 * Portable-only encrypted login record cache.
 *
 * The vault is intentionally stored beside the portable executable so a user can
 * copy the whole folder to another PC and keep authenticated sessions. It is a
 * mirror of cookies, never the only cookie store: deleting a site here never
 * clears the live cookie jar.
 */
export class LoginRecordsStore {
  private readonly vaultPath: string
  private readonly keyPath: string
  private key: Buffer | null = null
  private data = new Map<string, StoredSite>()
  private updatedAt = 0
  private dirty = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private session: Session | null = null
  private listener:
    | ((event: unknown, cookie: Cookie, cause: string, removed: boolean) => void)
    | null = null
  private lastError: string | null = null
  private enabledValue: boolean

  constructor(
    private readonly directory: string,
    private readonly portable: boolean,
    enabled: boolean
  ) {
    this.vaultPath = join(directory, 'login-records.json')
    this.keyPath = join(directory, 'login-records.key')
    this.enabledValue = portable && enabled
    if (portable) this.load()
  }

  get enabled(): boolean {
    return this.enabledValue
  }

  status(): LoginRecordStatus {
    let cookieCount = 0
    let sessionCount = 0
    for (const site of this.data.values()) {
      for (const cookie of site.cookies) {
        if (!isAlive(cookie)) continue
        cookieCount += 1
        if (cookie.session) sessionCount += 1
      }
    }
    return {
      portable: this.portable,
      enabled: this.enabledValue,
      siteCount: this.data.size,
      cookieCount,
      sessionCount,
      updatedAt: this.updatedAt,
      storagePath: this.vaultPath,
      lastError: this.lastError
    }
  }

  list(): LoginRecordSite[] {
    return [...this.data.values()]
      .map((site) => ({
        site: site.site,
        cookieCount: site.cookies.filter(isAlive).length,
        sessionCount: site.cookies.filter((cookie) => isAlive(cookie) && cookie.session).length,
        updatedAt: site.updatedAt
      }))
      .filter((site) => site.cookieCount > 0)
      .sort((a, b) => a.site.localeCompare(b.site))
  }

  async restore(session: Session): Promise<LoginRecordStatus> {
    if (!this.enabledValue) return this.status()
    let failed = 0
    for (const site of [...this.data.values()]) {
      const alive = site.cookies.filter(isAlive)
      if (alive.length !== site.cookies.length) {
        site.cookies = alive
        this.dirty = true
      }
      if (site.cookies.length === 0) {
        this.data.delete(site.site)
        this.dirty = true
        continue
      }
      for (const cookie of site.cookies) {
        try {
          await session.cookies.set(this.toSetDetails(cookie))
        } catch {
          failed += 1
        }
      }
    }
    if (failed > 0) {
      this.lastError = '有 ' + failed + ' 条登录记录无法恢复到当前内核'
    }
    if (this.dirty) this.scheduleSave()
    return this.status()
  }

  async attach(session: Session, seed = true): Promise<LoginRecordStatus> {
    if (!this.enabledValue) return this.status()
    this.detach()
    this.session = session
    this.listener = (_event, cookie, _cause, removed) => this.onCookieChanged(cookie, removed)
    session.cookies.on('changed', this.listener)
    if (!seed) return this.status()
    try {
      const cookies = await session.cookies.get({})
      for (const cookie of cookies) this.upsert(cookie)
      if (cookies.length > 0) this.scheduleSave()
    } catch {
      this.lastError = '读取当前登录状态失败'
    }
    return this.status()
  }

  async setEnabled(enabled: boolean, session: Session): Promise<LoginRecordStatus> {
    this.enabledValue = this.portable && enabled
    if (!this.enabledValue) {
      this.detach()
      return this.status()
    }
    try {
      await this.restore(session)
      await this.attach(session)
    } catch {
      this.lastError = '开启登录记录同步失败'
    }
    return this.status()
  }

  async removeSite(site: string): Promise<LoginRecordStatus> {
    const key = normalizeSite(site)
    if (!key) return this.status()
    if (this.data.delete(key)) {
      this.updatedAt = Date.now()
      this.dirty = true
      this.flush()
    }
    return this.status()
  }

  async clear(): Promise<LoginRecordStatus> {
    if (!this.portable) return this.status()
    const session = this.session
    const shouldReattach = Boolean(session && this.enabledValue)
    const hadData = this.data.size > 0 || existsSync(this.vaultPath)
    this.data.clear()
    this.updatedAt = Date.now()
    this.detach()
    if (hadData) {
      this.dirty = true
      this.flush()
    }
    if (shouldReattach && session) await this.attach(session, false)
    return this.status()
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (!this.dirty) return
    this.save()
  }

  dispose(): void {
    this.detach()
    this.flush()
  }

  private detach(): void {
    if (this.session && this.listener) {
      this.session.cookies.removeListener('changed', this.listener)
    }
    this.session = null
    this.listener = null
  }

  private onCookieChanged(cookie: Cookie, removed: boolean): void {
    if (!this.enabledValue) return
    const stored = toStoredCookie(cookie)
    if (removed || !stored || !isAlive(stored)) {
      this.removeCookie(cookie)
      return
    }
    this.upsert(cookie)
  }

  private upsert(cookie: Cookie): void {
    const siteName = normalizeSite(cookie.domain)
    const stored = toStoredCookie(cookie)
    if (!siteName || !stored || !isAlive(stored)) return
    const now = Date.now()
    let site = this.data.get(siteName)
    if (!site) {
      site = { site: siteName, updatedAt: now, cookies: [] }
      this.data.set(siteName, site)
    }
    const key = cookieKey(stored)
    const index = site.cookies.findIndex((item) => cookieKey(item) === key)
    if (index >= 0) site.cookies[index] = stored
    else site.cookies.push(stored)
    site.updatedAt = now
    this.updatedAt = now
    this.dirty = true
    this.scheduleSave()
  }

  private removeCookie(cookie: Cookie): void {
    const siteName = normalizeSite(cookie.domain)
    const site = siteName ? this.data.get(siteName) : undefined
    if (!site || !cookie.domain) return
    const key = cookieKey({
      domain: cookie.domain,
      path: cookie.path && cookie.path.startsWith('/') ? cookie.path : '/',
      name: cookie.name
    })
    const index = site.cookies.findIndex((item) => cookieKey(item) === key)
    if (index < 0) return
    site.cookies.splice(index, 1)
    const now = Date.now()
    site.updatedAt = now
    this.updatedAt = now
    if (site.cookies.length === 0) this.data.delete(siteName)
    this.dirty = true
    this.scheduleSave()
  }

  private toSetDetails(cookie: StoredCookie): CookiesSetDetails {
    const host = cookie.domain.replace(/^\./, '')
    const path = cookie.path.startsWith('/') ? cookie.path : '/'
    const secure = cookie.secure || cookie.sameSite === 'no_restriction'
    const details: CookiesSetDetails = {
      url: (secure ? 'https' : 'http') + '://' + host + path,
      name: cookie.name,
      value: cookie.value,
      path,
      secure,
      httpOnly: cookie.httpOnly,
      sameSite: cookie.sameSite
    }
    if (!cookie.hostOnly) details.domain = cookie.domain
    if (!cookie.session && typeof cookie.expirationDate === 'number') {
      details.expirationDate = cookie.expirationDate
    }
    return details
  }

  private scheduleSave(): void {
    if (!this.portable) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      this.save()
    }, 800)
    this.timer.unref?.()
  }

  private save(): void {
    if (!this.portable || !this.dirty) return
    try {
      mkdirSync(this.directory, { recursive: true })
      const key = this.ensureKey()
      const plaintext = JSON.stringify({
        sites: [...this.data.values()]
      })
      const vault: VaultFile = {
        version: 1,
        updatedAt: this.updatedAt || Date.now(),
        payload: encryptWithKey(key, plaintext)
      }
      const temp = this.vaultPath + '.tmp'
      writeFileSync(temp, JSON.stringify(vault) + '\n', 'utf8')
      try {
        renameSync(temp, this.vaultPath)
      } catch {
        copyFileSync(temp, this.vaultPath)
        try {
          unlinkSync(temp)
        } catch {
          // ignore
        }
      }
      this.dirty = false
      this.lastError = null
    } catch (error) {
      this.lastError = '保存登录记录失败：' + (error instanceof Error ? error.message : String(error))
    }
  }

  private ensureKey(): Buffer {
    if (this.key) return this.key
    if (existsSync(this.keyPath)) {
      const existing = readFileSync(this.keyPath)
      if (existing.length === 32) {
        this.key = existing
        return existing
      }
      this.backup(this.keyPath)
    }
    mkdirSync(this.directory, { recursive: true })
    const key = randomBytes(32)
    writeFileSync(this.keyPath, key)
    try {
      chmodSync(this.keyPath, 0o600)
    } catch {
      // Windows does not enforce POSIX modes.
    }
    this.key = key
    return key
  }

  private load(): void {
    if (!existsSync(this.vaultPath)) return
    try {
      const parsed = JSON.parse(readFileSync(this.vaultPath, 'utf8')) as Partial<VaultFile>
      if (parsed.version !== 1 || !isPayload(parsed.payload)) {
        throw new Error('登录记录文件格式无效')
      }
      const payload = JSON.parse(decryptWithKey(this.ensureKey(), parsed.payload)) as {
        sites?: unknown
      }
      if (!Array.isArray(payload.sites)) throw new Error('登录记录内容无效')
      const data = new Map<string, StoredSite>()
      let dropped = false
      for (const rawSite of payload.sites) {
        if (!rawSite || typeof rawSite !== 'object') {
          dropped = true
          continue
        }
        const record = rawSite as Record<string, unknown>
        const siteName = normalizeSite(typeof record.site === 'string' ? record.site : '')
        if (!siteName || !Array.isArray(record.cookies)) {
          dropped = true
          continue
        }
        const cookies: StoredCookie[] = []
        for (const rawCookie of record.cookies) {
          const cookie = readStoredCookie(rawCookie)
          if (!cookie || !isAlive(cookie)) {
            dropped = true
            continue
          }
          cookies.push(cookie)
        }
        if (cookies.length === 0) {
          dropped = true
          continue
        }
        data.set(siteName, {
          site: siteName,
          updatedAt:
            typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
              ? record.updatedAt
              : Date.now(),
          cookies
        })
      }
      this.data = data
      this.updatedAt =
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : Date.now()
      this.dirty = dropped
      this.lastError = null
    } catch (error) {
      this.backup(this.vaultPath)
      this.backup(this.keyPath)
      this.data.clear()
      this.updatedAt = Date.now()
      this.lastError = '读取登录记录失败，已备份原文件：' + (error instanceof Error ? error.message : String(error))
    }
  }

  private backup(path: string): void {
    if (!existsSync(path)) return
    try {
      copyFileSync(path, path + '.corrupt-' + Date.now())
    } catch {
      // A best-effort backup must never block startup.
    }
  }
}
