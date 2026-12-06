import { _electron as electron } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const exe = 'D:\\浏览器\\install-test\\流光浏览器.exe'
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
const userDataOverride = process.env.LIUGUANG_SMOKE_USER_DATA
if (userDataOverride) env.LIUGUANG_USER_DATA = userDataOverride
else delete env.LIUGUANG_USER_DATA

const app = await electron.launch({ executablePath: exe, args: [], cwd: 'D:\\浏览器\\install-test', env })
try {
  const page = await app.firstWindow()
  await page.waitForSelector('.app-shell', { timeout: 20000 })
  const info = await page.evaluate(() => window.liuguang.app.info())
  console.log(JSON.stringify(info, null, 2))
  if (info.version !== pkg.version) throw new Error('版本不是 ' + pkg.version + '：' + info.version)
  if (info.chromium !== '156.0.8078.114') throw new Error('Chromium 版本不符：' + info.chromium)
  if (info.portable) throw new Error('安装版不应为便携模式')
  if (!userDataOverride && !info.userData.toLowerCase().endsWith('appdata\\roaming\\流光浏览器')) throw new Error('数据目录不符：' + info.userData)
  await page.locator('.address-input').fill('https://example.com')
  await page.locator('.address-input').press('Enter')
  await page.waitForFunction(() => {
    const title = document.querySelector('.tab.is-active .tab-title')?.textContent ?? ''
    return title.includes('Example')
  }, null, { timeout: 30000 })
  console.log('安装版冒烟通过')
} finally {
  await app.close().catch(() => undefined)
}
