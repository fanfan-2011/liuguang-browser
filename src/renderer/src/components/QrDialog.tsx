import { useEffect, useRef } from 'react'
import QRCode from 'qrcode'
import { Download, Link2, X } from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'

export function QrDialog() {
  const { qrRequest, closeQr, toast } = useBrowser()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!qrRequest || !canvasRef.current) return
    void QRCode.toCanvas(canvasRef.current, qrRequest.url, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111827', light: '#ffffff' }
    }).catch(() => toast('二维码生成失败'))
  }, [qrRequest, toast])

  useEffect(() => {
    if (!qrRequest) return
    const onPointer = (event: PointerEvent) => {
      if (cardRef.current && !cardRef.current.contains(event.target as Node)) closeQr()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeQr()
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [qrRequest, closeQr])

  if (!qrRequest) return null

  const copy = async () => {
    try {
      await window.liuguang.app.writeClipboard(qrRequest.url)
      toast('链接已复制')
    } catch {
      toast('复制失败')
    }
  }

  const download = async () => {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      await window.liuguang.app.saveQrImage(canvas.toDataURL('image/png'))
      toast('二维码图片已保存到下载文件夹')
    } catch {
      toast('保存二维码图片失败')
    }
  }

  return (
    <div className="modal-backdrop qr-backdrop">
      <div className="modal-card qr-dialog" ref={cardRef} role="dialog" aria-label="二维码">
        <header className="qr-header">
          <div>
            <h2>为此页面创建 QR 代码</h2>
            <p className="qr-sub" title={qrRequest.url}>{qrRequest.url}</p>
          </div>
          <button className="icon-button" onClick={closeQr} aria-label="关闭"><X size={18} /></button>
        </header>
        <div className="qr-canvas-wrap">
          <canvas ref={canvasRef} width={260} height={260} />
        </div>
        <p className="qr-hint">用手机相机扫描，即可在手机上打开此页面。</p>
        <footer className="qr-actions">
          <button className="ghost-button" onClick={copy}><Link2 size={16} />复制链接</button>
          <button className="primary-button" onClick={download}><Download size={16} />下载图片</button>
        </footer>
      </div>
    </div>
  )
}
