import { _electron as electron } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = process.cwd()
const dataDir = await mkdtemp(join(tmpdir(), 'liuguang-passkey-smoke-'))
const childEnv = { ...process.env, LIUGUANG_USER_DATA: dataDir }
delete childEnv.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  executablePath: join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
  args: ['.'], cwd: root, env: childEnv
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
await page.waitForSelector('.app-shell', { timeout: 45000 })

await app.evaluate(({ session }) => {
  globalThis.__passkeyCallback = 'waiting'
  const ses = session.fromPartition('persist:main')
  ses.emit('select-webauthn-account', {}, {
    relyingPartyId: 'example.com',
    accounts: [
      { credentialId: 'cred-1', name: 'fanhaoran01', displayName: 'Fan Haoran', userHandle: 'dXNlcjE' },
      { credentialId: 'cred-2', name: 'admin', displayName: 'Admin' }
    ],
    frame: null
  }, (credentialId) => { globalThis.__passkeyCallback = credentialId ?? 'undefined' })
})
await page.waitForSelector('.passkey-dialog', { timeout: 15000 })
console.log('PASSKEY_DIALOG', (await page.locator('.passkey-dialog').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'test-results/passkey-smoke.png' })
await page.locator('.passkey-row').first().click()
await page.waitForTimeout(500)
console.log('PASSKEY_CALLBACK', await app.evaluate(() => globalThis.__passkeyCallback))

// 取消路径
await app.evaluate(({ session }) => {
  globalThis.__passkeyCallback = 'waiting'
  const ses = session.fromPartition('persist:main')
  ses.emit('select-webauthn-account', {}, {
    relyingPartyId: 'example.org',
    accounts: [{ credentialId: 'cred-3', name: 'tester' }],
    frame: null
  }, (credentialId) => { globalThis.__passkeyCallback = credentialId ?? 'undefined' })
})
await page.waitForSelector('.passkey-dialog', { timeout: 15000 })
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
console.log('PASSKEY_CANCEL', await app.evaluate(() => globalThis.__passkeyCallback))

// 能力信息
console.log('CAPS', JSON.stringify(await page.evaluate(async () => (await window.liuguang.app.info()).capabilities)))
console.log('ERRORS', JSON.stringify(errors))
await app.close()
await rm(dataDir, { recursive: true, force: true })
