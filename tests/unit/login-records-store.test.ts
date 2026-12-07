import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Cookie, CookiesSetDetails, Session } from 'electron'
import { LoginRecordsStore } from '../../src/main/stores/login-records'
import { decryptWithKey } from '../../src/main/stores/password-crypto'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'liuguang-login-records-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function makeCookie(overrides: Partial<Cookie> = {}): Cookie {
  return {
    name: 'sid',
    value: 'session-token',
    domain: '.example.com',
    path: '/',
    secure: true,
    httpOnly: true,
    hostOnly: false,
    session: true,
    sameSite: 'lax',
    ...overrides
  } as Cookie
}

class FakeCookies extends EventEmitter {
  jar: Cookie[] = []
  setCalls: CookiesSetDetails[] = []

  async get(): Promise<Cookie[]> {
    return this.jar
  }

  async set(details: CookiesSetDetails): Promise<void> {
    this.setCalls.push(details)
  }
}

function makeSession(jar: Cookie[] = []): Session & { cookies: FakeCookies } {
  const cookies = new FakeCookies()
  cookies.jar = jar
  return { cookies } as unknown as Session & { cookies: FakeCookies }
}

describe('LoginRecordsStore', () => {
  it('records cookies, encrypts the vault and reloads it', async () => {
    const session = makeSession([
      makeCookie(),
      makeCookie({
        name: 'pref',
        value: 'dark',
        domain: 'example.com',
        hostOnly: true,
        httpOnly: false,
        session: false,
        expirationDate: Math.floor(Date.now() / 1000) + 3600
      })
    ])
    const store = new LoginRecordsStore(dir, true, true)
    expect(store.enabled).toBe(true)
    await store.attach(session)
    store.flush()

    expect(store.list()).toEqual([
      expect.objectContaining({ site: 'example.com', cookieCount: 2, sessionCount: 1 })
    ])
    expect(store.status()).toMatchObject({ siteCount: 1, cookieCount: 2, sessionCount: 1 })

    const raw = await readFile(join(dir, 'login-records.json'), 'utf8')
    expect(raw).not.toContain('example.com')
    const vault = JSON.parse(raw) as { payload: { iv: string; tag: string; data: string } }
    const key = await readFile(join(dir, 'login-records.key'))
    const plain = JSON.parse(decryptWithKey(key, vault.payload)) as {
      sites: { site: string; cookies: { name: string }[] }[]
    }
    expect(plain.sites[0].site).toBe('example.com')
    expect(plain.sites[0].cookies.map((cookie) => cookie.name)).toEqual(['sid', 'pref'])

    const reopened = new LoginRecordsStore(dir, true, true)
    expect(reopened.list()).toEqual([
      expect.objectContaining({ site: 'example.com', cookieCount: 2, sessionCount: 1 })
    ])
  })

  it('restores HttpOnly, host-only and session cookies into a new session', async () => {
    const store = new LoginRecordsStore(dir, true, true)
    await store.attach(
      makeSession([
        makeCookie(),
        makeCookie({
          name: 'pref',
          value: 'dark',
          domain: 'example.com',
          hostOnly: true,
          httpOnly: false,
          session: false,
          expirationDate: Math.floor(Date.now() / 1000) + 3600
        })
      ])
    )
    store.flush()

    const target = makeSession()
    const status = await store.restore(target)
    expect(status.cookieCount).toBe(2)
    expect(target.cookies.setCalls).toHaveLength(2)
    const sessionCookie = target.cookies.setCalls.find((item) => item.name === 'sid')
    expect(sessionCookie).toMatchObject({
      url: 'https://example.com/',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      domain: '.example.com'
    })
    expect(sessionCookie?.expirationDate).toBeUndefined()
    const persistent = target.cookies.setCalls.find((item) => item.name === 'pref')
    expect(persistent).toMatchObject({
      url: 'https://example.com/',
      httpOnly: false,
      secure: true
    })
    expect(persistent?.domain).toBeUndefined()
    expect(persistent?.expirationDate).toBeGreaterThan(Math.floor(Date.now() / 1000))
  })

  it('records changes and removals from the live cookie jar', async () => {
    const session = makeSession()
    const store = new LoginRecordsStore(dir, true, true)
    await store.attach(session)

    session.cookies.emit('changed', {}, makeCookie({ name: 'a', value: '1' }), 'explicit', false)
    session.cookies.emit('changed', {}, makeCookie({ name: 'b', value: '2' }), 'explicit', false)
    expect(store.status().cookieCount).toBe(2)

    session.cookies.emit('changed', {}, makeCookie({ name: 'a', value: '' }), 'explicit', true)
    expect(store.status().cookieCount).toBe(1)
    expect(store.list()[0].site).toBe('example.com')
  })

  it('removes a site and clears the vault without touching live cookies', async () => {
    const session = makeSession([makeCookie()])
    const store = new LoginRecordsStore(dir, true, true)
    await store.attach(session)
    await store.removeSite('example.com')
    expect(store.list()).toEqual([])
    expect(session.cookies.jar).toHaveLength(1)

    session.cookies.jar.push(makeCookie({ name: 'again', value: 'yes' }))
    await store.attach(session)
    store.flush()
    expect(store.list()).toHaveLength(1)

    await store.clear()
    expect(store.list()).toEqual([])
    expect(session.cookies.jar).toHaveLength(2)
    expect(session.cookies.listenerCount('changed')).toBe(1)
  })

  it('stays disabled in installed builds and can be toggled off', async () => {
    const installed = new LoginRecordsStore(dir, false, true)
    expect(installed.enabled).toBe(false)
    const session = makeSession([makeCookie()])
    await installed.attach(session)
    expect(installed.status().cookieCount).toBe(0)

    const portable = new LoginRecordsStore(dir, true, true)
    await portable.attach(session)
    expect(portable.status().cookieCount).toBe(1)
    await portable.setEnabled(false, session)
    expect(portable.enabled).toBe(false)
    expect(session.cookies.listenerCount('changed')).toBe(0)
  })

  it('backs up unreadable vaults and starts empty', async () => {
    await writeFile(join(dir, 'login-records.json'), '{not-json', 'utf8')
    await writeFile(join(dir, 'login-records.key'), 'short', 'utf8')
    const store = new LoginRecordsStore(dir, true, true)
    expect(store.status().lastError).toBeTruthy()
    expect(store.list()).toEqual([])
    const files = await readdir(dir)
    expect(files.some((file) => file.startsWith('login-records.json.corrupt-'))).toBe(true)
    expect(files.some((file) => file.startsWith('login-records.key.corrupt-'))).toBe(true)
  })
})
