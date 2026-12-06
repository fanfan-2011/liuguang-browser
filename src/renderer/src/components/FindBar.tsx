import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { useBrowser } from '../browser/BrowserProvider'

export function FindBar() {
  const { find, findText, closeFind } = useBrowser()
  const [query, setQuery] = useState(find.query)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (find.open) {
      setQuery(find.query)
      const timer = window.setTimeout(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      }, 20)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [find.open, find.query])

  useEffect(() => {
    if (!find.open) return
    const timer = window.setTimeout(() => findText(query), 120)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, find.open])

  return (
    <div className="find-bar">
      <Search size={15} className="find-icon" />
      <input
        ref={inputRef}
        value={query}
        placeholder="在页面中查找"
        aria-label="在页面中查找"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') closeFind()
          if (event.key === 'Enter') {
            event.preventDefault()
            findText(query, !event.shiftKey)
          }
        }}
      />
      <span className="find-count">{find.matches ? find.active + '/' + find.matches : query ? '无结果' : ''}</span>
      <button type="button" className="find-button" aria-label="上一个" title="上一个 (Shift+Enter)" onClick={() => findText(query, false)}>
        <ChevronUp size={15} />
      </button>
      <button type="button" className="find-button" aria-label="下一个" title="下一个 (Enter)" onClick={() => findText(query, true)}>
        <ChevronDown size={15} />
      </button>
      <button type="button" className="find-button" aria-label="关闭" title="关闭" onClick={closeFind}>
        <X size={15} />
      </button>
    </div>
  )
}
