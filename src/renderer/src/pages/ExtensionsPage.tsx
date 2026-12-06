import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ChevronDown,
  ExternalLink,
  FileArchive,
  FolderInput,
  FolderOpen,
  Info,
  Keyboard,
  Pin,
  PinOff,
  Plus,
  Puzzle,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2
} from 'lucide-react'
import type { ExtensionInfo } from '@shared/types'
import { formatDate } from '@shared/format'
import { EXTENSION_SHORTCUT_SCOPE_LABEL } from '@shared/extensions'
import { useBrowser } from '../browser/BrowserProvider'
import { EmptyState, PageHeader, Switch } from '../components/ui'
import { ExtensionIcon } from '../components/ExtensionIcon'
import { ExtensionShortcutRecorder } from '../components/ExtensionShortcutRecorder'
import {
  allSitesWarning,
  extensionError,
  permissionLabel,
  permissionSummary,
  sourceLabel
} from '../components/extension-ui'

type Tab = 'installed' | 'shortcuts'

export function ExtensionsPage() {
  const { extensions, toast, refreshExtensions } = useBrowser()
  const [tab, setTab] = useState<Tab>('installed')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [developerMode, setDeveloperMode] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void window.liuguang.extensions.getDeveloperMode().then(setDeveloperMode).catch(() => undefined)
    void refreshExtensions()
  }, [refreshExtensions])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return extensions
    return extensions.filter((item) =>
      (item.name + ' ' + item.description + ' ' + item.permissions.join(' ')).toLowerCase().includes(q)
    )
  }, [extensions, query])

  const run = async (action: () => Promise<unknown>, message?: string) => {
    try {
      await action()
      if (message) toast(message)
      return true
    } catch (error) {
      toast(extensionError(error))
      return false
    }
  }

  const importArchive = async () => {
    setBusy(true)
    try {
      const result = await window.liuguang.extensions.importArchive()
      if (!result.canceled) toast(result.replaced ? '扩展已更新' : '扩展已添加')
    } catch (error) {
      toast(extensionError(error))
    } finally {
      setBusy(false)
    }
  }

  const importFolder = async () => {
    setBusy(true)
    try {
      const result = await window.liuguang.extensions.importFolder()
      if (!result.canceled) toast(result.replaced ? '扩展已更新' : '扩展已添加')
    } catch (error) {
      toast(extensionError(error))
    } finally {
      setBusy(false)
    }
  }

  const setEnabled = async (extension: ExtensionInfo, enabled: boolean) => {
    await run(
      () => window.liuguang.extensions.setEnabled(extension.key, enabled),
      enabled ? '扩展已启用，刷新网页后生效' : '扩展已停用，刷新网页后生效'
    )
  }

  const setPinned = async (extension: ExtensionInfo) => {
    await run(() => window.liuguang.extensions.setPinned(extension.key, !extension.pinned))
  }

  const remove = async (extension: ExtensionInfo) => {
    try {
      const next = await window.liuguang.extensions.remove(extension.key)
      if (!next.some((item) => item.key === extension.key)) toast('扩展已删除')
    } catch (error) {
      toast(extensionError(error))
    }
  }

  const activate = async (extension: ExtensionInfo) => {
    await run(() => window.liuguang.extensions.activate(extension.key))
  }

  const openOptions = async (extension: ExtensionInfo) => {
    await run(() => window.liuguang.extensions.openOptions(extension.key))
  }

  const reveal = async (extension: ExtensionInfo) => {
    await run(() => window.liuguang.extensions.reveal(extension.key))
  }

  const openFolder = async () => {
    await run(() => window.liuguang.extensions.openFolder())
  }

  const saveShortcut = async (extension: ExtensionInfo, accelerator: string) => {
    await window.liuguang.extensions.setShortcut(extension.key, accelerator)
    toast(accelerator ? '快捷键已保存' : '快捷键已清除')
  }

  const toggleDeveloperMode = async (value: boolean) => {
    try {
      await window.liuguang.extensions.setDeveloperMode(value)
      setDeveloperMode(value)
    } catch (error) {
      toast(extensionError(error))
    }
  }

  const installDisabled = busy
  const empty = filtered.length === 0

  return (
    <div className="internal-page extensions-page">
      <div className="page-scroll">
        <PageHeader
          title="扩展"
          subtitle="管理已安装的扩展、快捷键与开发者选项"
          icon={<Puzzle size={22} />}
          actions={
            <>
              <button type="button" className="primary-button" disabled={installDisabled} onClick={() => void importArchive()}>
                <FileArchive size={15} /> {busy ? '正在导入…' : '导入扩展'}
              </button>
              {developerMode && (
                <button type="button" className="secondary-button" disabled={installDisabled} onClick={() => void importFolder()}>
                  <FolderInput size={15} /> 加载已解压
                </button>
              )}
            </>
          }
        />

        <div className="extensions-banner">
          <ShieldCheck size={16} />
          <span>扩展从本地文件夹或安装包导入，不会自动从网络下载。安装前请确认扩展来源可信，并留意其权限。</span>
          <button type="button" className="text-button" onClick={() => void openFolder()}>
            <FolderOpen size={13} /> 打开扩展文件夹
          </button>
        </div>

        <div className="extensions-layout">
          <aside className="extensions-sidebar">
            <div className="search-row extensions-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索已安装的扩展"
                aria-label="搜索已安装的扩展"
              />
            </div>
            <nav className="extensions-nav" aria-label="扩展导航">
              <button
                type="button"
                className={'extensions-nav-item' + (tab === 'installed' ? ' is-active' : '')}
                onClick={() => setTab('installed')}
              >
                <Puzzle size={15} /> 我的扩展
                <span className="extensions-count">{extensions.length}</span>
              </button>
              <button
                type="button"
                className={'extensions-nav-item' + (tab === 'shortcuts' ? ' is-active' : '')}
                onClick={() => setTab('shortcuts')}
              >
                <Keyboard size={15} /> 键盘快捷方式
              </button>
            </nav>
            <div className="extensions-sidebar-divider" />
            <div className="extensions-dev-row">
              <div>
                <strong>开发者模式</strong>
                <span>允许加载本地解压的扩展</span>
              </div>
              <Switch checked={developerMode} label="开发者模式" onChange={(value) => void toggleDeveloperMode(value)} />
            </div>
            <button type="button" className="extensions-side-link" onClick={() => void openFolder()}>
              <FolderOpen size={14} /> 打开扩展文件夹
            </button>
            <div className="extensions-sidebar-foot">
              <Info size={14} />
              <span>扩展兼容性取决于其使用的 Chrome API。部分商店扩展可能无法完全工作。</span>
            </div>
          </aside>

          <div className="extensions-main">
            {tab === 'installed' ? (
              <>
                <div className="extensions-main-head">
                  <div>
                    <h2>已安装的扩展</h2>
                    <p>{extensions.filter((item) => item.enabled).length} 个已启用</p>
                  </div>
                  <button type="button" className="icon-button small" title="重新读取" aria-label="重新读取" onClick={() => void refreshExtensions()}>
                    <SlidersHorizontal size={15} />
                  </button>
                </div>

                {empty ? (
                  <EmptyState
                    icon={<Puzzle size={30} />}
                    title={query ? '没有找到匹配的扩展' : '还没有安装扩展'}
                    description={query ? '试试其他关键词。' : '从本地文件导入 .zip、.crx，或开启开发者模式加载解压文件夹。'}
                    action={
                      !query ? (
                        <button type="button" className="primary-button" onClick={() => void importArchive()}>
                          <Plus size={14} /> 导入扩展
                        </button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="extensions-list">
                    {filtered.map((extension) => {
                      const isExpanded = expanded === extension.key
                      return (
                        <article
                          key={extension.key}
                          className={'extension-card' + (extension.enabled ? '' : ' is-disabled') + (isExpanded ? ' is-expanded' : '')}
                        >
                          <div className="extension-card-head">
                            <ExtensionIcon extension={extension} size={42} />
                            <div className="extension-card-title">
                              <div className="extension-name-line">
                                <h3>{extension.name}</h3>
                                <span className="extension-version">v{extension.version}</span>
                                {extension.pinned && <Pin size={12} className="extension-pinned-mark" />}
                              </div>
                              <p>{extension.description || '此扩展没有提供描述。'}</p>
                            </div>
                            <div className="extension-card-controls">
                              <button
                                type="button"
                                className={'icon-button tiny' + (extension.pinned ? ' is-active' : '')}
                                title={extension.pinned ? '取消固定' : '固定到工具栏'}
                                aria-label={extension.pinned ? '取消固定' : '固定到工具栏'}
                                onClick={() => void setPinned(extension)}
                              >
                                {extension.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                              </button>
                              <Switch
                                checked={extension.enabled}
                                label={extension.name + ' 启用'}
                                onChange={(value) => void setEnabled(extension, value)}
                              />
                            </div>
                          </div>

                          {extension.error && (
                            <div className="extension-error">
                              <AlertTriangle size={14} />
                              <span>{extension.error}</span>
                            </div>
                          )}

                          <div className="extension-meta">
                            <span className="extension-id" title={extension.id || '未加载'}>ID {extension.id || '未加载'}</span>
                            <span>{permissionSummary(extension)}</span>
                            <span>{sourceLabel(extension.source)}</span>
                          </div>

                          <div className="extension-card-actions">
                            <button
                              type="button"
                              className="text-button"
                              disabled={!extension.enabled || Boolean(extension.error)}
                              onClick={() => void activate(extension)}
                            >
                              <ExternalLink size={13} /> 打开
                            </button>
                            <button
                              type="button"
                              className="text-button"
                              disabled={!extension.enabled || !extension.hasOptions}
                              onClick={() => void openOptions(extension)}
                            >
                              选项
                            </button>
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => setExpanded(isExpanded ? null : extension.key)}
                            >
                              详细信息
                              <ChevronDown size={13} className={isExpanded ? 'is-rotated' : ''} />
                            </button>
                            <button type="button" className="text-button danger-text" onClick={() => void remove(extension)}>
                              <Trash2 size={13} /> 删除
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="extension-details">
                              <div className="extension-details-grid">
                                <div>
                                  <span>来源</span>
                                  <strong>{sourceLabel(extension.source)}</strong>
                                </div>
                                <div>
                                  <span>安装时间</span>
                                  <strong>{formatDate(extension.installedAt)}</strong>
                                </div>
                                <div>
                                  <span>更新时间</span>
                                  <strong>{formatDate(extension.updatedAt)}</strong>
                                </div>
                                <div>
                                  <span>Manifest</span>
                                  <strong>V{extension.manifestVersion}</strong>
                                </div>
                              </div>
                              <div className="extension-detail-block">
                                <span className="extension-detail-label">文件位置</span>
                                <div className="extension-path">
                                  <code>{extension.path}</code>
                                  <button type="button" className="text-button" onClick={() => void reveal(extension)}>
                                    在文件夹中显示
                                  </button>
                                </div>
                              </div>
                              <div className="extension-detail-block">
                                <span className="extension-detail-label">权限</span>
                                {extension.permissions.length || extension.hostPermissions.length ? (
                                  <div className="extension-permissions">
                                    {[...extension.permissions, ...extension.hostPermissions].map((permission) => (
                                      <span key={permission} className="permission-chip" title={permission}>
                                        {permissionLabel(permission)}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="extension-muted">未声明额外权限。</p>
                                )}
                                {allSitesWarning(extension) && (
                                  <p className="extension-warning"><AlertTriangle size={13} /> {allSitesWarning(extension)}</p>
                                )}
                              </div>
                              {extension.commands.length > 0 && (
                                <div className="extension-detail-block">
                                  <span className="extension-detail-label">扩展声明的命令</span>
                                  <div className="extension-command-list">
                                    {extension.commands.map((command) => (
                                      <div key={command.id} className="extension-command-row">
                                        <span>{command.label}</span>
                                        <code>{command.accelerator || '未设置'}</code>
                                        <span className="extension-unsupported">内核暂不支持</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                              <div className="extension-detail-actions">
                                <button
                                  type="button"
                                  className="secondary-button compact"
                                  disabled={!extension.enabled || !extension.hasPopup}
                                  onClick={() => void activate(extension)}
                                >
                                  打开弹出页
                                </button>
                                <button
                                  type="button"
                                  className="secondary-button compact"
                                  disabled={!extension.enabled || !extension.hasOptions}
                                  onClick={() => void openOptions(extension)}
                                >
                                  打开选项页
                                </button>
                                <button type="button" className="secondary-button compact" onClick={() => void reveal(extension)}>
                                  在文件夹中显示
                                </button>
                              </div>
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                )}
              </>
            ) : (
              <ShortcutsView extensions={filtered} query={query} saveShortcut={saveShortcut} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function ShortcutsView({
  extensions,
  query,
  saveShortcut
}: {
  extensions: ExtensionInfo[]
  query: string
  saveShortcut: (extension: ExtensionInfo, accelerator: string) => Promise<void>
}) {
  return (
    <>
      <div className="extensions-main-head">
        <div>
          <h2>键盘快捷键</h2>
          <p>为扩展设置浏览器内快捷键</p>
        </div>
      </div>
      <div className="shortcut-note">
        <Info size={15} />
        <span>
          Electron 内核暂不支持向扩展分发 chrome.commands 自定义命令。这里设置的是「激活扩展」快捷键，用于打开扩展弹出页或选项页；扩展声明的其他命令仅作展示。
        </span>
      </div>
      {extensions.length === 0 ? (
        <EmptyState
          icon={<Keyboard size={30} />}
          title={query ? '没有找到匹配的扩展' : '还没有可设置快捷键的扩展'}
          description={query ? '清空搜索后重试。' : '先导入扩展，再为它设置激活快捷键。'}
        />
      ) : (
        <div className="shortcut-list">
          {extensions.map((extension) => (
            <section key={extension.key} className={'shortcut-card' + (extension.enabled ? '' : ' is-disabled')}>
              <div className="shortcut-card-head">
                <ExtensionIcon extension={extension} size={30} />
                <div>
                  <h3>{extension.name}</h3>
                  <span>{extension.enabled ? '已启用' : '已停用'}</span>
                </div>
              </div>
              <div className="shortcut-row">
                <div className="shortcut-row-label">
                  <strong>激活扩展</strong>
                  <span>打开弹出页、选项页或扩展管理页</span>
                </div>
                <ExtensionShortcutRecorder
                  value={extension.shortcut}
                  disabled={false}
                  onSave={(accelerator) => saveShortcut(extension, accelerator)}
                />
                <select className="select compact shortcut-scope" disabled aria-label="快捷键作用域">
                  <option>{EXTENSION_SHORTCUT_SCOPE_LABEL}</option>
                </select>
              </div>
              {extension.commands.length > 0 && (
                <div className="shortcut-command-list">
                  {extension.commands.map((command) => (
                    <div key={command.id} className="shortcut-command-row">
                      <div className="shortcut-row-label">
                        <strong>{command.label}</strong>
                        <span>扩展自定义命令</span>
                      </div>
                      <span className="shortcut-disabled-field">{command.accelerator || '未设置'}</span>
                      <span className="extension-unsupported">内核暂不支持</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  )
}
