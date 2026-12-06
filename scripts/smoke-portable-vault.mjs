import { mkdtemp, cp, writeFile, rm, rename, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from '@playwright/test'

const root = resolve(import.meta.dirname, '..')
const source = join(root, 'release', 'win-unpacked')
const temp = await mkdtemp(join(tmpdir(), 'liuguang-portable-'))
let appDir = join(temp, '流光浏览器-便携测试')
let running = null
const exe = () => join(appDir, '流光浏览器.exe')

function step(name) {
  console.log('STEP ' + name)
}

async function launch() {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.LIUGUANG_USER_DATA
  const app = await electron.launch({ executablePath: exe(), args: [], cwd: appDir, env })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  await page.waitForSelector('.app-shell', { timeout: 45000 })
  running = app
  return { app, page }
}

async function openPasswords(page) {
  await page.locator('.address-input').fill('dsh://internal/passwords')
  await page.locator('.address-input').press('Enter')
  await page.waitForSelector('.passwords-page', { timeout: 15000 })
}

async function renameWithRetry(from, to) {
  let last
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      last = error
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  throw last
}

async function waitBanner(page, text) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if ((await page.locator('.vault-banner').innerText().catch(() => '')).includes(text)) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('密码库状态未变为：' + text)
}

async function unlock(page, password) {
  if (!(await page.locator('#vault-password').isVisible())) {
    await page.locator('.vault-banner .primary-button').click()
  }
  await page.locator('#vault-password').fill(password)
  await page.getByRole('button', { name: '解锁', exact: true }).click()
  await waitBanner(page, '密码库已解锁')
}

try {
  step('复制程序到便携目录')
  await cp(source, appDir, { recursive: true })
  await writeFile(join(appDir, '.portable'), '')

  step('首次启动')
  let { app, page } = await launch()
  const info = await page.evaluate(() => window.liuguang.app.info())
  console.log('portable=' + info.portable + ' userData=' + info.userData)
  if (!info.portable || !info.userData.toLowerCase().includes('data')) throw new Error('便携模式未生效')

  step('打开密码页并设置主密码')
  await openPasswords(page)
  await page.locator('.vault-banner .primary-button').click()
  await page.locator('#vault-password').fill('test-master-123')
  await page.locator('#vault-confirm').fill('test-master-123')
  await page.getByRole('button', { name: '设置并解锁' }).click()
  await waitBanner(page, '密码库已解锁')

  step('添加密码')
  await page.locator('.page-header .primary-button').click()
  await page.waitForSelector('.password-add-card')
  const add = page.locator('.password-add-card')
  await add.locator('input').nth(0).fill('https://example.com')
  await add.locator('input').nth(1).fill('tester')
  await add.locator('input').nth(2).fill('secret-123')
  await add.getByRole('button', { name: '保存密码' }).click()
  await page.getByText('example.com', { exact: true }).first().waitFor({ timeout: 15000 })

  step('立即锁定并验证错误主密码')
  await page.getByRole('button', { name: '立即锁定' }).click()
  await waitBanner(page, '密码库已锁定')
  await page.getByText('解锁密码库', { exact: true }).first().click()
  await page.locator('#vault-password').fill('wrong-password')
  await page.getByRole('button', { name: '解锁', exact: true }).click()
  await page.getByText('主密码错误', { exact: false }).waitFor({ timeout: 15000 })
  await page.locator('#vault-password').fill('test-master-123')
  await page.getByRole('button', { name: '解锁', exact: true }).click()
  await waitBanner(page, '密码库已解锁')
  await page.getByText('tester', { exact: false }).first().waitFor({ timeout: 15000 })
  running = null
  await app.close()
  await new Promise((resolve) => setTimeout(resolve, 3000))

  step('检查密文落盘')
  const vault = await readFile(join(appDir, 'Data', 'passwords-vault.json'), 'utf8')
  if (vault.includes('secret-123')) throw new Error('密码库包含明文密码')

  step('移动程序目录后重新启动')
  appDir = join(temp, '移动后的便携目录')
  await renameWithRetry(join(temp, '流光浏览器-便携测试'), appDir)
  await new Promise((resolve) => setTimeout(resolve, 3000))
  ;({ app, page } = await launch())
  const movedInfo = await page.evaluate(() => window.liuguang.app.info())
  console.log('移动后 userData=' + movedInfo.userData)
  if (!movedInfo.userData.includes('移动后的便携目录')) throw new Error('移动后数据目录不正确')
  await openPasswords(page)
  await waitBanner(page, '密码库已锁定')
  running = null
  await unlock(page, 'test-master-123')
  await page.getByText('tester', { exact: false }).first().waitFor({ timeout: 15000 })
  running = null
  await app.close()
  console.log('便携密码库冒烟全部通过')
  await rm(temp, { recursive: true, force: true })
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  if (running) {
    await running.close().catch(() => undefined)
    running = null
  }
}
