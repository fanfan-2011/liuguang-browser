import { describe, expect, it } from 'vitest'
import {
  createVaultKey,
  decryptWithKey,
  encryptWithKey,
  makeVerifier,
  newSalt,
  verifyKey
} from '../../src/main/stores/password-crypto'

describe('password vault crypto', () => {
  it('encrypts and decrypts with scrypt key', () => {
    const salt = newSalt()
    const key = createVaultKey('correct horse battery staple', salt)
    const payload = encryptWithKey(key, 'hunter2-密码')
    expect(payload.data).not.toContain('hunter2')
    expect(decryptWithKey(key, payload)).toBe('hunter2-密码')
  })

  it('rejects a wrong master password', () => {
    const salt = newSalt()
    const verifier = makeVerifier(createVaultKey('right-password', salt))
    expect(verifyKey(createVaultKey('right-password', salt), verifier)).toBe(true)
    expect(verifyKey(createVaultKey('wrong-password', salt), verifier)).toBe(false)
  })

  it('detects tampered ciphertext', () => {
    const key = createVaultKey('right-password', newSalt())
    const payload = encryptWithKey(key, 'secret')
    const bytes = Buffer.from(payload.data, 'base64')
    bytes[0] ^= 0xff
    expect(() => decryptWithKey(key, { ...payload, data: bytes.toString('base64') })).toThrow()
  })

  it('uses a unique IV for every encryption', () => {
    const key = createVaultKey('right-password', newSalt())
    const first = encryptWithKey(key, 'same')
    const second = encryptWithKey(key, 'same')
    expect(first.iv).not.toBe(second.iv)
    expect(first.data).not.toBe(second.data)
  })
})
