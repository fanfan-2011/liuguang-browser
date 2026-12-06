import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import type { PasswordInput, PasswordPublic, PasswordVaultStatus } from '../../shared/types'
import { JsonStore } from './json-store'
import {
  createVaultKey,
  decryptWithKey,
  encryptWithKey,
  makeVerifier,
  newSalt,
  verifyKey,
  type EncryptedPayload
} from './password-crypto'

interface StoredPassword {
  id: string
  origin: string
  username: string
  secret: string
  createdAt: number
  updatedAt: number
}

interface VaultEntry {
  id: string
  origin: string
  username: string
  secret: EncryptedPayload
  createdAt: number
  updatedAt: number
}

interface VaultFile {
  version: 1
  kdf: 'scrypt'
  salt: string
  verifier: EncryptedPayload
  entries: VaultEntry[]
  updatedAt: number
}

export const VAULT_LOCKED = 'VAULT_LOCKED'
export const VAULT_SETUP_REQUIRED = 'VAULT_SETUP_REQUIRED'

function publicEntry(entry: StoredPassword | VaultEntry): PasswordPublic {
  return {
    id: entry.id,
    origin: entry.origin,
    username: entry.username,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  }
}

function normalizeInput(input: PasswordInput): { origin: string; username: string; password: string } {
  const origin = input.origin.trim()
  const username = input.username.trim().slice(0, 200)
  if (!/^https?:\/\//i.test(origin)) throw new Error('无效的站点地址')
  if (!username) throw new Error('用户名为空')
  if (!input.password) throw new Error('密码为空')
  return { origin, username, password: input.password }
}

function isVaultFile(value: unknown): value is VaultFile {
  if (!value || typeof value !== 'object') return false
  const file = value as Partial<VaultFile>
  return (
    file.version === 1 &&
    file.kdf === 'scrypt' &&
    typeof file.salt === 'string' &&
    Boolean(file.verifier) &&
    Array.isArray(file.entries)
  )
}

export class PasswordsStore extends JsonStore<StoredPassword[]> {
  readonly portable: boolean
  private vaultPath: string
  private vault: VaultFile | null = null
  private key: Buffer | null = null

  constructor(userData: string, portable = false) {
    super(join(userData, 'passwords.json'), () => [])
    this.portable = portable
    this.vaultPath = join(userData, 'passwords-vault.json')
    this.vault = this.readVault()
  }

  private readVault(): VaultFile | null {
    if (!this.portable || !existsSync(this.vaultPath)) return null
    try {
      const parsed = JSON.parse(readFileSync(this.vaultPath, 'utf8')) as unknown
      return isVaultFile(parsed) ? parsed : null
    } catch {
      return null
    }
  }

  private writeVault(next: VaultFile): void {
    const temp = this.vaultPath + '.tmp'
    writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', 'utf8')
    renameSync(temp, this.vaultPath)
    this.vault = next
  }

  private usingVault(): boolean {
    return this.portable && this.vault !== null
  }

  private requireUnlocked(): Buffer {
    if (!this.portable) throw new Error('当前不是便携版')
    if (!this.vault) throw new Error(VAULT_SETUP_REQUIRED)
    if (!this.key) throw new Error(VAULT_LOCKED)
    return this.key
  }

  encryptionAvailable(): boolean {
    if (this.usingVault()) return true
    try {
      return safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  status(): PasswordVaultStatus {
    return {
      mode: this.portable ? 'portable' : 'system',
      hasVault: Boolean(this.vault),
      unlocked: Boolean(this.key),
      legacyCount: this.vault ? this.vault.entries.length : this.data.length,
      storagePath: this.vault ? this.vaultPath : this.path
    }
  }

  setupVault(password: string): PasswordVaultStatus & { migrated: number } {
    if (!this.portable) throw new Error('安装版使用 Windows 系统加密，无需主密码')
    if (this.vault) throw new Error('密码库已经存在')
    if (typeof password !== 'string' || password.length < 8) throw new Error('主密码至少需要 8 个字符')
    const salt = newSalt()
    const key = createVaultKey(password, salt)
    const verifier = makeVerifier(key)
    const entries: VaultEntry[] = []
    let migrated = 0
    let failed = 0
    if (this.data.length > 0) {
      if (!this.encryptionAvailable()) throw new Error('系统加密不可用，无法迁移已有密码')
      for (const entry of this.data) {
        try {
          const plaintext = safeStorage.decryptString(Buffer.from(entry.secret, 'base64'))
          entries.push({
            id: entry.id,
            origin: entry.origin,
            username: entry.username,
            secret: encryptWithKey(key, plaintext),
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt
          })
          migrated += 1
        } catch {
          failed += 1
        }
      }
    }
    this.writeVault({ version: 1, kdf: 'scrypt', salt: salt.toString('base64'), verifier, entries, updatedAt: Date.now() })
    this.key = key
    if (this.data.length > 0) {
      try {
        renameSync(this.path, this.path + '.dpapi-backup')
      } catch {
        // keep the original file if it cannot be moved
      }
      this.data = []
      this.flush()
    }
    if (failed > 0) {
      throw new Error('密码库已创建，但有 ' + failed + ' 条旧密码无法迁移（已保留 DPAPI 备份）')
    }
    return { ...this.status(), migrated }
  }

  unlockVault(password: string): PasswordVaultStatus {
    if (!this.portable || !this.vault) throw new Error(VAULT_SETUP_REQUIRED)
    if (typeof password !== 'string' || !password) throw new Error('请输入主密码')
    const key = createVaultKey(password, Buffer.from(this.vault.salt, 'base64'))
    if (!verifyKey(key, this.vault.verifier)) throw new Error('主密码错误')
    this.key = key
    return this.status()
  }

  lockVault(): PasswordVaultStatus {
    this.key = null
    return this.status()
  }

  list(): PasswordPublic[] {
    const items = this.usingVault()
      ? this.vault!.entries
      : this.data
    return items
      .slice()
      .sort((a, b) => a.origin.localeCompare(b.origin) || a.username.localeCompare(b.username))
      .map(publicEntry)
  }

  match(origin: string): PasswordPublic[] {
    const items = this.usingVault() ? this.vault!.entries : this.data
    return items.filter((entry) => entry.origin === origin).map(publicEntry)
  }

  addCredential(input: PasswordInput): PasswordPublic {
    const { origin, username, password } = normalizeInput(input)
    if (this.usingVault()) {
      const key = this.requireUnlocked()
      const existing = this.vault!.entries.find((entry) => entry.origin === origin && entry.username === username)
      const now = Date.now()
      if (existing) {
        existing.secret = encryptWithKey(key, password)
        existing.updatedAt = now
      } else {
        this.vault!.entries.push({
          id: randomUUID(),
          origin,
          username,
          secret: encryptWithKey(key, password),
          createdAt: now,
          updatedAt: now
        })
      }
      this.vault!.updatedAt = now
      this.writeVault(this.vault!)
      return publicEntry(existing ?? this.vault!.entries[this.vault!.entries.length - 1])
    }
    if (this.portable) throw new Error(VAULT_SETUP_REQUIRED)
    if (!this.encryptionAvailable()) throw new Error('系统加密不可用，暂时无法保存密码')
    const encrypted = safeStorage.encryptString(password).toString('base64')
    const existing = this.data.find((entry) => entry.origin === origin && entry.username === username)
    if (existing) {
      existing.secret = encrypted
      existing.updatedAt = Date.now()
      this.scheduleSave()
      return publicEntry(existing)
    }
    const entry: StoredPassword = {
      id: randomUUID(),
      origin,
      username,
      secret: encrypted,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    this.data = [...this.data, entry]
    this.scheduleSave()
    return publicEntry(entry)
  }

  reveal(id: string): { username: string; password: string } {
    if (this.usingVault()) {
      const key = this.requireUnlocked()
      const entry = this.vault!.entries.find((item) => item.id === id)
      if (!entry) throw new Error('密码条目不存在')
      return { username: entry.username, password: decryptWithKey(key, entry.secret) }
    }
    if (this.portable) throw new Error(VAULT_SETUP_REQUIRED)
    const entry = this.data.find((item) => item.id === id)
    if (!entry) throw new Error('密码条目不存在')
    if (!this.encryptionAvailable()) throw new Error('系统加密不可用')
    const password = safeStorage.decryptString(Buffer.from(entry.secret, 'base64'))
    return { username: entry.username, password }
  }

  remove(id: string): void {
    if (this.usingVault()) {
      this.vault!.entries = this.vault!.entries.filter((entry) => entry.id !== id)
      this.vault!.updatedAt = Date.now()
      this.writeVault(this.vault!)
      return
    }
    this.data = this.data.filter((entry) => entry.id !== id)
    this.scheduleSave()
  }

  removeByOrigin(origin: string): void {
    if (this.usingVault()) {
      this.vault!.entries = this.vault!.entries.filter((entry) => entry.origin !== origin)
      this.vault!.updatedAt = Date.now()
      this.writeVault(this.vault!)
      return
    }
    this.data = this.data.filter((entry) => entry.origin !== origin)
    this.scheduleSave()
  }
}
