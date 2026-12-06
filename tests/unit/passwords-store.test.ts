import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PasswordsStore, VAULT_LOCKED, VAULT_SETUP_REQUIRED } from '../../src/main/stores/passwords'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from('enc:' + value, 'utf8'),
    decryptString: (value: Buffer) => value.toString('utf8').replace(/^enc:/, '')
  }
}))

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'liuguang-vault-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('PasswordsStore portable vault', () => {
  it('sets up, persists, locks and unlocks credentials', async () => {
    const store = new PasswordsStore(dir, true)
    expect(store.status()).toMatchObject({ mode: 'portable', hasVault: false, unlocked: false })
    expect(() => store.addCredential({ origin: 'https://example.com', username: 'a', password: 'b' })).toThrow(VAULT_SETUP_REQUIRED)

    const created = store.setupVault('master-password')
    expect(created.hasVault).toBe(true)
    expect(created.unlocked).toBe(true)

    const saved = store.addCredential({ origin: 'https://example.com', username: 'alice', password: 's3cret' })
    expect(store.reveal(saved.id).password).toBe('s3cret')

    store.lockVault()
    expect(() => store.reveal(saved.id)).toThrow(VAULT_LOCKED)

    const reopened = new PasswordsStore(dir, true)
    expect(reopened.status()).toMatchObject({ hasVault: true, unlocked: false })
    expect(reopened.list().map((item) => item.username)).toEqual(['alice'])
    expect(() => reopened.reveal(saved.id)).toThrow(VAULT_LOCKED)
    expect(() => reopened.unlockVault('wrong-password')).toThrow('主密码错误')
    expect(reopened.unlockVault('master-password').unlocked).toBe(true)
    expect(reopened.reveal(saved.id).password).toBe('s3cret')
  })

  it('migrates legacy DPAPI entries into the vault', async () => {
    const legacy = [
      {
        id: 'legacy-1',
        origin: 'https://legacy.example',
        username: 'bob',
        secret: Buffer.from('enc:old-password', 'utf8').toString('base64'),
        createdAt: 1,
        updatedAt: 2
      }
    ]
    await writeFile(join(dir, 'passwords.json'), JSON.stringify(legacy), 'utf8')
    const store = new PasswordsStore(dir, true)
    expect(store.status().legacyCount).toBe(1)
    const status = store.setupVault('master-password')
    expect(status.migrated).toBe(1)
    expect(store.list().map((item) => item.username)).toEqual(['bob'])
    expect(store.reveal('legacy-1').password).toBe('old-password')
    const backup = JSON.parse(await readFile(join(dir, 'passwords.json.dpapi-backup'), 'utf8'))
    expect(backup).toHaveLength(1)
  })
})
