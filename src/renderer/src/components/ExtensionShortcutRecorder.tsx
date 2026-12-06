import { useEffect, useRef, useState } from 'react'
import { Pencil, X } from 'lucide-react'
import { acceleratorFromKeyboardEvent } from '@shared/extensions'
import { extensionError } from './extension-ui'

export function ExtensionShortcutRecorder({
  value,
  disabled,
  onSave
}: {
  value: string
  disabled?: boolean
  onSave: (accelerator: string) => Promise<void>
}) {
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const boxRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!recording) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setRecording(false)
        setError('')
        return
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        void save('')
        return
      }
      const accelerator = acceleratorFromKeyboardEvent(event)
      if (!accelerator) {
        setError('请按下 Ctrl 或 Alt 加字母、数字或功能键')
        return
      }
      void save(accelerator)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [recording, onSave])

  const save = async (accelerator: string) => {
    setSaving(true)
    try {
      await onSave(accelerator)
      setRecording(false)
      setError('')
    } catch (saveError) {
      setError(extensionError(saveError))
      setRecording(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="shortcut-recorder-wrap">
      <button
        ref={boxRef}
        type="button"
        className={'shortcut-recorder' + (recording ? ' is-recording' : '') + (value ? ' has-value' : '')}
        disabled={disabled || saving}
        onClick={() => {
          setError('')
          setRecording(true)
          window.setTimeout(() => boxRef.current?.focus(), 0)
        }}
        title={recording ? '按下组合键，Esc 取消' : '点击设置快捷键'}
      >
        <span>{recording ? '按下快捷键…' : value || '未设置'}</span>
        {value && !recording ? (
          <span
            className="shortcut-clear"
            role="button"
            tabIndex={0}
            title="清除快捷键"
            onClick={(event) => {
              event.stopPropagation()
              void save('')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                event.stopPropagation()
                void save('')
              }
            }}
          >
            <X size={12} />
          </span>
        ) : (
          <Pencil size={12} />
        )}
      </button>
      {error && <span className="shortcut-error">{error}</span>}
    </div>
  )
}
