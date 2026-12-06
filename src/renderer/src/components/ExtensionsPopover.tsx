import { useEffect, useRef } from 'react'
import { Pin, PinOff, Plus, Puzzle, Settings2 } from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'
import { ExtensionIcon } from './ExtensionIcon'
import { Switch } from './ui'
import { extensionError, permissionSummary } from './extension-ui'

export function ExtensionsPopover({ onClose }: { onClose: () => void }) {
  const { extensions, toast, openInternal } = useBrowser()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (
        ref.current &&
        !ref.current.contains(event.target as Node) &&
        !target?.closest('[data-extensions-trigger]')
      ) {
        onClose()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const onGuestPointerDown = () => onClose()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('liuguang:guest-pointerdown', onGuestPointerDown)
    }
  }, [onClose])

  const setEnabled = async (key: string, enabled: boolean) => {
    try {
      await window.liuguang.extensions.setEnabled(key, enabled)
      toast(enabled ? '扩展已启用，刷新网页后生效' : '扩展已停用，刷新网页后生效')
    } catch (error) {
      toast(extensionError(error))
    }
  }

  const setPinned = async (key: string, pinned: boolean) => {
    try {
      await window.liuguang.extensions.setPinned(key, pinned)
    } catch (error) {
      toast(extensionError(error))
    }
  }

  const activate = async (key: string, enabled: boolean) => {
    if (!enabled) {
      toast('扩展已停用')
      return
    }
    try {
      await window.liuguang.extensions.activate(key)
      onClose()
    } catch (error) {
      toast(extensionError(error))
    }
  }

  const importExtension = async () => {
    try {
      const result = await window.liuguang.extensions.importArchive()
      if (result.canceled) return
      toast(result.replaced ? '扩展已更新' : '扩展已添加')
      onClose()
    } catch (error) {
      toast(extensionError(error))
    }
  }

  const enabledCount = extensions.filter((item) => item.enabled).length

  return (
    <div ref={ref} className="extensions-popover" role="dialog" aria-label="扩展">
      <div className="extensions-popover-head">
        <div className="extensions-popover-title">
          <Puzzle size={17} />
          <strong>扩展</strong>
          {extensions.length > 0 && <span>{enabledCount}/{extensions.length}</span>}
        </div>
        <button
          type="button"
          className="icon-button tiny"
          title="管理扩展"
          aria-label="管理扩展"
          onClick={() => {
            openInternal('extensions')
            onClose()
          }}
        >
          <Settings2 size={15} />
        </button>
      </div>

      {extensions.length === 0 ? (
        <div className="extensions-popover-empty">
          <Puzzle size={26} />
          <strong>还没有安装扩展</strong>
          <span>从本地文件夹、.zip 或 .crx 导入扩展。</span>
          <button type="button" className="primary-button compact" onClick={() => void importExtension()}>
            <Plus size={14} /> 导入扩展
          </button>
        </div>
      ) : (
        <div className="extensions-popover-list">
          {extensions.map((extension) => (
            <div
              key={extension.key}
              className={'extension-popover-row' + (extension.enabled ? '' : ' is-disabled')}
            >
              <button
                type="button"
                className="extension-popover-main"
                title={extension.description || extension.name}
                onClick={() => void activate(extension.key, extension.enabled)}
              >
                <ExtensionIcon extension={extension} size={30} />
                <span className="extension-popover-text">
                  <strong>{extension.name}</strong>
                  <small>{extension.error || permissionSummary(extension)}</small>
                </span>
              </button>
              <div className="extension-popover-actions">
                <button
                  type="button"
                  className={'icon-button tiny extension-pin' + (extension.pinned ? ' is-active' : '')}
                  title={extension.pinned ? '取消固定' : '固定到工具栏'}
                  aria-label={extension.pinned ? '取消固定' : '固定到工具栏'}
                  onClick={() => void setPinned(extension.key, !extension.pinned)}
                >
                  {extension.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                </button>
                <Switch
                  checked={extension.enabled}
                  label={extension.name + ' 启用'}
                  onChange={(value) => void setEnabled(extension.key, value)}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="extensions-popover-foot">
        <button type="button" className="text-button" onClick={() => { openInternal('extensions'); onClose() }}>
          管理扩展
        </button>
        <button type="button" className="text-button" onClick={() => void importExtension()}>
          <Plus size={12} /> 导入扩展
        </button>
      </div>
    </div>
  )
}
