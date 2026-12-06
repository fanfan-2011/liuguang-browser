import type { TranslateDetectResult, TranslateTextResult } from '../../shared/types'
import { isSupportedTranslateCode, localeToTranslateCode } from '../../shared/translate'

const ENDPOINT = 'https://edge.microsoft.com/translate/translatetext'
const MAX_TEXT_LENGTH = 5000
const MAX_BATCH_ITEMS = 20
const MAX_BATCH_CHARS = 3000
const CACHE_LIMIT = 800

interface TranslateResponseItem {
  detectedLanguage?: { language?: string; score?: number }
  translations?: { text?: string; to?: string }[]
}

interface CacheEntry {
  text: string
  detected?: string
}

function cleanTarget(target: string): string {
  const value = String(target ?? '').trim()
  if (!value) return 'en'
  if (isSupportedTranslateCode(value)) return localeToTranslateCode(value)
  return localeToTranslateCode(value)
}

function chunksOf(texts: string[]): number[][] {
  const chunks: number[][] = []
  let current: number[] = []
  let chars = 0
  for (let index = 0; index < texts.length; index += 1) {
    const length = texts[index].length
    if (current.length > 0 && (current.length >= MAX_BATCH_ITEMS || chars + length > MAX_BATCH_CHARS)) {
      chunks.push(current)
      current = []
      chars = 0
    }
    current.push(index)
    chars += length
  }
  if (current.length) chunks.push(current)
  return chunks
}

export class TranslateService {
  private cache = new Map<string, CacheEntry>()

  private async request(texts: string[], target: string): Promise<TranslateResponseItem[]> {
    let response: Response
    try {
      response = await fetch(
        `${ENDPOINT}?from=&to=${encodeURIComponent(target)}&isEnterpriseClient=false`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            'user-agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0'
          },
          body: JSON.stringify(texts),
          signal: AbortSignal.timeout(20_000)
        }
      )
    } catch {
      throw new Error('无法连接翻译服务，请检查网络后重试')
    }
    if (response.status === 429) throw new Error('翻译请求过于频繁，请稍后再试')
    if (!response.ok) throw new Error(`翻译服务暂时不可用（${response.status}）`)
    try {
      const data = (await response.json()) as unknown
      if (!Array.isArray(data)) throw new Error('bad response')
      return data as TranslateResponseItem[]
    } catch {
      throw new Error('翻译服务返回了无法识别的数据')
    }
  }

  private remember(key: string, value: CacheEntry): void {
    if (this.cache.has(key)) this.cache.delete(key)
    this.cache.set(key, value)
    if (this.cache.size > CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value
      if (oldest) this.cache.delete(oldest)
    }
  }

  async translateTexts(input: unknown, rawTarget: unknown): Promise<TranslateTextResult> {
    if (!Array.isArray(input)) throw new Error('无效的翻译内容')
    const target = cleanTarget(String(rawTarget ?? 'en'))
    const texts = input
      .slice(0, 80)
      .map((item) => String(item ?? '').slice(0, MAX_TEXT_LENGTH))
      .filter((item) => item.trim().length > 0)
    if (texts.length === 0) return { translations: [] }

    const results = new Array<string>(texts.length).fill('')
    let detectedLanguage: string | undefined
    const chunks = chunksOf(texts)
    for (let offset = 0; offset < chunks.length; offset += 2) {
      await Promise.all(
        chunks.slice(offset, offset + 2).map(async (indices) => {
          const missing = indices.filter((index) => !this.cache.has(target + '\n' + texts[index]))
          if (missing.length > 0) {
            const items = await this.request(
              missing.map((index) => texts[index]),
              target
            )
            missing.forEach((index, itemIndex) => {
              const item = items[itemIndex]
              const translated = item?.translations?.[0]?.text ?? ''
              if (item?.detectedLanguage?.language && !detectedLanguage) {
                detectedLanguage = item.detectedLanguage.language
              }
              this.remember(target + '\n' + texts[index], {
                text: translated,
                detected: item?.detectedLanguage?.language
              })
            })
          }
          for (const index of indices) {
            const cached = this.cache.get(target + '\n' + texts[index])
            results[index] = cached?.text ?? ''
            if (cached?.detected && !detectedLanguage) detectedLanguage = cached.detected
          }
        })
      )
    }
    return { translations: results, detectedLanguage }
  }

  async detect(text: unknown, rawTarget: unknown): Promise<TranslateDetectResult> {
    const sample = String(text ?? '').trim().slice(0, 1200)
    if (!sample) return { language: '' }
    const result = await this.translateTexts([sample], rawTarget)
    return { language: result.detectedLanguage ?? '' }
  }
}
