import type { ExtensionInfo } from '@shared/types'

const LABELS: Record<string, string> = {
  storage: '存储数据',
  tabs: '读取标签页',
  webRequest: '拦截网络请求',
  webNavigation: '读取浏览记录',
  scripting: '注入脚本',
  cookies: '读取 Cookie',
  alarms: '定时任务',
  notifications: '显示通知',
  contextMenus: '右键菜单',
  downloads: '管理下载',
  history: '读取历史记录',
  bookmarks: '读取收藏夹',
  activeTab: '当前标签页',
  clipboardRead: '读取剪贴板',
  clipboardWrite: '写入剪贴板',
  identity: '账户信息',
  unlimitedStorage: '无限存储',
  '<all_urls>': '所有网站',
  '*://*/*': '所有网站'
}

export function permissionLabel(value: string): string {
  return LABELS[value] ?? value
}

export function permissionSummary(extension: ExtensionInfo): string {
  const allSites = extension.hostPermissions.some(
    (host) => host === '<all_urls>' || host === '*://*/*' || host.includes('*://*/*')
  )
  if (allSites) return '可访问所有网站'
  const parts = [...extension.hostPermissions, ...extension.permissions].slice(0, 3).map(permissionLabel)
  if (!parts.length) return '无需额外权限'
  return parts.join(' · ') + (extension.permissions.length + extension.hostPermissions.length > 3 ? '…' : '')
}

export function sourceLabel(source: ExtensionInfo['source']): string {
  if (source === 'crx') return 'CRX 安装包'
  if (source === 'zip') return 'ZIP 安装包'
  return '本地文件夹'
}

export function extensionError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function allSitesWarning(extension: ExtensionInfo): string {
  return extension.hostPermissions.some(
    (host) => host === '<all_urls>' || host === '*://*/*' || host.includes('*://*/*')
  )
    ? '此扩展可以读取和更改你访问的所有网站上的数据。'
    : ''
}
