import { useEffect, useRef } from 'react'
import { Fingerprint, KeyRound, Settings2, X } from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'

export function PasskeyPrompt() {
  const { passkeyRequest, respondPasskey } = useBrowser()
  const cardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!passkeyRequest) return
    const onPointer = (event: PointerEvent) => {
      if (cardRef.current && !cardRef.current.contains(event.target as Node)) void respondPasskey(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void respondPasskey(null)
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [passkeyRequest, respondPasskey])

  if (!passkeyRequest) return null

  const manage = async () => {
    await respondPasskey(null)
    try {
      await window.liuguang.app.openSettingsPage('signinoptions')
    } catch {
      // Windows settings may be unavailable
    }
  }

  return (
    <div className="modal-backdrop passkey-backdrop">
      <div className="modal-card passkey-dialog" ref={cardRef} role="dialog" aria-label="选择通行密钥">
        <header className="passkey-header">
          <div className="passkey-icon"><Fingerprint size={22} /></div>
          <div className="passkey-heading">
            <h2>使用保存的通行密钥登录</h2>
            <p>{passkeyRequest.rpId}</p>
          </div>
          <button className="icon-button" onClick={() => void respondPasskey(null)} aria-label="关闭"><X size={18} /></button>
        </header>
        <div className="passkey-list">
          {passkeyRequest.accounts.map((account) => {
            const label = account.displayName || account.name || '通行密钥'
            return (
              <button
                key={account.credentialId}
                className="passkey-row"
                onClick={() => void respondPasskey(account.credentialId)}
              >
                <span className="passkey-avatar">{(label[0] || 'K').toUpperCase()}</span>
                <span className="passkey-meta">
                  <strong>{label}</strong>
                  <small>{account.name && account.name !== label ? account.name : '保存在此设备上的通行密钥'}</small>
                </span>
                <KeyRound size={16} />
              </button>
            )
          })}
        </div>
        <footer className="passkey-footer">
          <button className="ghost-button" onClick={() => void manage()}><Settings2 size={16} />管理通行密钥</button>
          <button className="ghost-button" onClick={() => void respondPasskey(null)}>取消</button>
        </footer>
      </div>
    </div>
  )
}
