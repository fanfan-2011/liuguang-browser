import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseManifestDirectory, safeRelativePath } from '../../src/main/extensions/manifest'

let dir = ''
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'liuguang-manifest-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function write(relative: string, content: string | Buffer): Promise<void> {
  const file = join(dir, relative)
  await mkdir(join(file, '..'), { recursive: true })
  await writeFile(file, content)
}

describe('parseManifestDirectory', () => {
  it('解析 MV2、本地化文案、主机权限与默认快捷键', async () => {
    await write('manifest.json', JSON.stringify({
      manifest_version: 2,
      name: '__MSG_appName__',
      version: '1.2.3',
      description: '__MSG_appDesc__',
      default_locale: 'en',
      permissions: ['storage', '<all_urls>', 'https://*.example.com/*', 'tabs'],
      host_permissions: ['http://extra.test/*'],
      browser_action: { default_popup: 'popup.html', default_icon: { '16': 'missing16.png', '128': 'icon128.png' } },
      options_page: 'options.html',
      homepage_url: 'https://example.com/help',
      commands: {
        _execute_action: { description: '__MSG_open__', suggested_key: { default: 'Ctrl+Shift+Y' } },
        reserved: { description: 'Reserved shortcut', suggested_key: { default: 'Ctrl+T' } }
      }
    }))
    await write('_locales/en/messages.json', JSON.stringify({
      appName: { message: 'Probe Extension' },
      appDesc: { message: 'Localized description' },
      open: { message: 'Open probe' }
    }))
    await write('popup.html', '<html></html>')
    await write('options.html', '<html></html>')
    await write('icon128.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]))

    const parsed = parseManifestDirectory(dir)
    expect(parsed.name).toBe('Probe Extension')
    expect(parsed.description).toBe('Localized description')
    expect(parsed.version).toBe('1.2.3')
    expect(parsed.manifestVersion).toBe(2)
    expect(parsed.permissions).toEqual(['storage', 'tabs'])
    expect(parsed.hostPermissions).toEqual(['<all_urls>', 'https://*.example.com/*', 'http://extra.test/*'])
    expect(parsed.popupPath).toBe('popup.html')
    expect(parsed.optionsPath).toBe('options.html')
    expect(parsed.iconFile).toBe('icon128.png')
    expect(parsed.homepageUrl).toBe('https://example.com/help')
    expect(parsed.defaultShortcut).toBe('Ctrl+Shift+Y')
    expect(parsed.commands).toEqual([
      { id: '_execute_action', label: 'Open probe', accelerator: 'Ctrl+Shift+Y', supported: false },
      { id: 'reserved', label: 'Reserved shortcut', accelerator: 'Ctrl+T', supported: false }
    ])
  })

  it('解析 MV3 host_permissions、options_ui 并过滤不存在的页面', async () => {
    await write('manifest.json', JSON.stringify({
      manifest_version: 3,
      name: 'MV3 Probe',
      version: '2.0.0',
      host_permissions: ['<all_urls>', '*://*.example.org/*'],
      action: { default_popup: 'missing.html', default_icon: { '32': 'icon32.png' } },
      options_ui: { page: 'options.html' },
      icons: { '48': 'icon48.png' }
    }))
    await write('options.html', '<html></html>')
    await write('icon32.png', Buffer.from([1]))
    await write('icon48.png', Buffer.from([2]))

    const parsed = parseManifestDirectory(dir)
    expect(parsed.popupPath).toBe('')
    expect(parsed.optionsPath).toBe('options.html')
    expect(parsed.iconFile).toBe('icon32.png')
    expect(parsed.hostPermissions).toEqual(['<all_urls>', '*://*.example.org/*'])
    expect(parsed.permissions).toEqual([])
    expect(parsed.defaultShortcut).toBe('')
  })

  it('没有 default_locale 时回退到 _locales 中第一个语言', async () => {
    await write('manifest.json', JSON.stringify({
      manifest_version: 3,
      name: '__MSG_name__',
      version: '1.0.0'
    }))
    await write('_locales/zh_CN/messages.json', JSON.stringify({ name: { message: '本地化扩展' } }))
    expect(parseManifestDirectory(dir).name).toBe('本地化扩展')
  })

  it('拒绝缺失、坏 JSON 或不兼容的 manifest', async () => {
    expect(() => parseManifestDirectory(dir)).toThrow('缺少 manifest.json')
    await write('manifest.json', '{oops')
    expect(() => parseManifestDirectory(dir)).toThrow('不是有效的 JSON')
    await write('manifest.json', JSON.stringify({ manifest_version: 1, name: 'Old', version: '1' }))
    expect(() => parseManifestDirectory(dir)).toThrow('仅支持 Manifest V2 或 V3')
    await write('manifest.json', JSON.stringify({ manifest_version: 3, name: '', version: '1' }))
    expect(() => parseManifestDirectory(dir)).toThrow('缺少名称')
    await write('manifest.json', JSON.stringify({ manifest_version: 3, name: 'No version' }))
    expect(() => parseManifestDirectory(dir)).toThrow('缺少版本号')
  })
})

describe('safeRelativePath', () => {
  it('只接受扩展目录内的相对文件路径', () => {
    expect(safeRelativePath('pages/popup.html')).toBe('pages/popup.html')
    expect(safeRelativePath('\\pages\\popup.html')).toBe('pages/popup.html')
    expect(safeRelativePath('../secret.txt')).toBe('')
    expect(safeRelativePath('/etc/passwd')).toBe('etc/passwd')
    expect(safeRelativePath('C:\\Windows\\win.ini')).toBe('')
    expect(safeRelativePath('a//b')).toBe('')
    expect(safeRelativePath('a/../b')).toBe('')
    expect(safeRelativePath('')).toBe('')
  })
})
