import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export interface EncryptedPayload {
  iv: string
  tag: string
  data: string
}

export const VAULT_VERIFIER_TEXT = 'liuguang-password-vault-v1'
export const VAULT_KDF = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const

export function createVaultKey(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, 32, VAULT_KDF)
}

export function newSalt(): Buffer {
  return randomBytes(16)
}

export function encryptWithKey(key: Buffer, plaintext: string): EncryptedPayload {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64')
  }
}

export function decryptWithKey(key: Buffer, payload: EncryptedPayload): string {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'))
  const data = Buffer.concat([decipher.update(Buffer.from(payload.data, 'base64')), decipher.final()])
  return data.toString('utf8')
}

export function makeVerifier(key: Buffer): EncryptedPayload {
  return encryptWithKey(key, VAULT_VERIFIER_TEXT)
}

export function verifyKey(key: Buffer, verifier: EncryptedPayload): boolean {
  try {
    const value = decryptWithKey(key, verifier)
    const expected = Buffer.from(VAULT_VERIFIER_TEXT, 'utf8')
    const actual = Buffer.from(value, 'utf8')
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
