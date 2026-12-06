import { Puzzle } from 'lucide-react'
import type { ExtensionInfo } from '@shared/types'

export function ExtensionIcon({
  extension,
  size = 32,
  className
}: {
  extension: Pick<ExtensionInfo, 'name' | 'iconDataUrl'>
  size?: number
  className?: string
}) {
  const style = { width: size, height: size }
  if (extension.iconDataUrl) {
    return (
      <span className={'extension-icon' + (className ? ' ' + className : '')} style={style}>
        <img src={extension.iconDataUrl} alt="" draggable={false} />
      </span>
    )
  }
  return (
    <span className={'extension-icon is-fallback' + (className ? ' ' + className : '')} style={style} aria-hidden="true">
      <Puzzle size={Math.max(14, Math.round(size * 0.52))} />
    </span>
  )
}
