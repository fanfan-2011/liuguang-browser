import { useEffect, useRef, useState } from 'react'
import { Check, Cookie, Globe, LockKeyhole, ShieldAlert, Trash2 } from 'lucide-react'
import type { SiteInfo } from '@shared/types'
import { useBrowser } from '../browser/BrowserProvider'
import type { TabState } from '../browser/types'
import { Logo } from './Logo'

const PERMISSION_LABELS: Record<string, string> = {
  media: '摄像头和麦克风',
  geolocation: '位置信息',
  notifications: '通知',
  'clipboard-read': '读取剪贴板',
  midi: 'MIDI 设备',
  pointerLock: '锁定鼠标指针',
  fullscreen: '全屏',
  openExternal: '打开外部应用'
}

const SETTING_LABELS: Record<string, string> = {
  allow: '允许',
  block: '阻止',
  ask: '每次询问'
}

export function SitePopover({ tab, onClose }: { tab: TabState; onClose: () => void }) {
  const { confirm, toast } = useBrowser()
  const [info, setInfo] = useState<SiteInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setLoading(true)
    setInfo(null)
    void window.liuguang.site
      .info(tab.url)
      .then((next) => {
        if (live) setInfo(next)
      })
      .catch(() => {
        if (live) setInfo(null)
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [tab.url])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (ref.current && !ref.current.contains(event.target as Node) && !target?.closest('[data-site-trigger]')) {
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

  const clearData = async () => {
    if (!info) return
    const ok = await confirm({
      title: '清除站点数据',
      message: '将清除 ' + info.host + ' 的 Cookie、本地存储和缓存，站点会退出登录。确定继续吗？',
      confirmLabel: '清除',
      danger: true
    })
    if (!ok) return
    try {
      await window.liuguang.site.clearData(info.origin)
      toast('站点数据已清除')
      onClose()
    } catch {
      toast('清除失败')
    }
  }

  const internal = info?.internal ?? tab.kind === 'internal'

  return (
    <div ref={ref} className="site-popover" role="dialog" aria-label="站点信息">
      <div className="site-popover-header">
        <div className="site-popover-icon">
          {internal ? <Logo size={30} /> : tab.secure ? <LockKeyhole size={18} /> : <ShieldAlert size={18} />}
        </div>
        <div className="site-popover-heading">
          <div className="site-popover-host">{info?.host ?? (tab.kind === 'internal' ? '流光浏览器' : '正在读取…')}</div>
          <div className="site-popover-sub">
            {internal ? '浏览器内部页面' : tab.secure ? '连接安全（HTTPS）' : '连接不安全（HTTP）'}
          </div>
        </div>
        {internal && <span className="badge badge-accent">内置</span>}
      </div>

      {loading ? (
        <div className="site-popover-loading">正在读取站点信息…</div>
      ) : info ? (
        <>
          <div className="site-info-grid">
            <div className="site-info-item">
              <Globe size={14} />
              <span>来源</span>
              <strong>{info.protocol.replace(':', '').toUpperCase()}</strong>
            </div>
            <div className="site-info-item">
              <Cookie size={14} />
              <span>Cookie</span>
              <strong>{info.cookieCount} 个</strong>
            </div>
          </div>

          <div className="site-section-title">权限</div>
          {info.permissions.length === 0 ? (
            <div className="site-empty">暂无记录的站点权限</div>
          ) : (
            <div className="site-permissions">
              {info.permissions.map((permission) => (
                <div key={permission.permission} className="site-permission-row">
                  <span>{PERMISSION_LABELS[permission.permission] ?? permission.permission}</span>
                  <span className={'permission-pill setting-' + permission.setting}>
                    {permission.setting === 'allow' && <Check size={11} />}
                    {SETTING_LABELS[permission.setting] ?? permission.setting}
                  </span>
                </div>
              ))}
            </div>
          )}

          {!internal && (
            <button type="button" className="site-clear-button" onClick={() => void clearData()}>
              <Trash2 size={14} /> 清除此站点数据
            </button>
          )}
        </>
      ) : (
        <div className="site-empty">无法读取该站点信息</div>
      )}
    </div>
  )
}
