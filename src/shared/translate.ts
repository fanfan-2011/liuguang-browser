export interface TranslateLanguage {
  code: string
  name: string
}

/** 必应翻译支持的主要语言（代码与 Microsoft Translator 一致）。 */
export const TRANSLATE_LANGUAGES: TranslateLanguage[] = [
  { code: 'af', name: '南非荷兰语' },
  { code: 'am', name: '阿姆哈拉语' },
  { code: 'ar', name: '阿拉伯语' },
  { code: 'as', name: '阿萨姆语' },
  { code: 'az', name: '阿塞拜疆语' },
  { code: 'bg', name: '保加利亚语' },
  { code: 'bn', name: '孟加拉语' },
  { code: 'bs', name: '波斯尼亚语' },
  { code: 'ca', name: '加泰罗尼亚语' },
  { code: 'cs', name: '捷克语' },
  { code: 'cy', name: '威尔士语' },
  { code: 'da', name: '丹麦语' },
  { code: 'de', name: '德语' },
  { code: 'el', name: '希腊语' },
  { code: 'en', name: '英语' },
  { code: 'es', name: '西班牙语' },
  { code: 'et', name: '爱沙尼亚语' },
  { code: 'eu', name: '巴斯克语' },
  { code: 'fa', name: '波斯语' },
  { code: 'fi', name: '芬兰语' },
  { code: 'fil', name: '菲律宾语' },
  { code: 'fr', name: '法语' },
  { code: 'ga', name: '爱尔兰语' },
  { code: 'gl', name: '加利西亚语' },
  { code: 'gu', name: '古吉拉特语' },
  { code: 'he', name: '希伯来语' },
  { code: 'hi', name: '印地语' },
  { code: 'hr', name: '克罗地亚语' },
  { code: 'hu', name: '匈牙利语' },
  { code: 'hy', name: '亚美尼亚语' },
  { code: 'id', name: '印度尼西亚语' },
  { code: 'is', name: '冰岛语' },
  { code: 'it', name: '意大利语' },
  { code: 'ja', name: '日语' },
  { code: 'ka', name: '格鲁吉亚语' },
  { code: 'kk', name: '哈萨克语' },
  { code: 'km', name: '高棉语' },
  { code: 'kn', name: '卡纳达语' },
  { code: 'ko', name: '韩语' },
  { code: 'ku', name: '库尔德语' },
  { code: 'ky', name: '吉尔吉斯语' },
  { code: 'lo', name: '老挝语' },
  { code: 'lt', name: '立陶宛语' },
  { code: 'lv', name: '拉脱维亚语' },
  { code: 'mk', name: '马其顿语' },
  { code: 'ml', name: '马拉雅拉姆语' },
  { code: 'mn-Cyrl', name: '蒙古语（西里尔）' },
  { code: 'mr', name: '马拉地语' },
  { code: 'ms', name: '马来语' },
  { code: 'mt', name: '马耳他语' },
  { code: 'my', name: '缅甸语' },
  { code: 'nb', name: '挪威语' },
  { code: 'ne', name: '尼泊尔语' },
  { code: 'nl', name: '荷兰语' },
  { code: 'pa', name: '旁遮普语' },
  { code: 'pl', name: '波兰语' },
  { code: 'ps', name: '普什图语' },
  { code: 'pt', name: '葡萄牙语' },
  { code: 'pt-PT', name: '葡萄牙语（葡萄牙）' },
  { code: 'ro', name: '罗马尼亚语' },
  { code: 'ru', name: '俄语' },
  { code: 'sk', name: '斯洛伐克语' },
  { code: 'sl', name: '斯洛文尼亚语' },
  { code: 'so', name: '索马里语' },
  { code: 'sq', name: '阿尔巴尼亚语' },
  { code: 'sr-Cyrl', name: '塞尔维亚语（西里尔）' },
  { code: 'sr-Latn', name: '塞尔维亚语（拉丁）' },
  { code: 'sv', name: '瑞典语' },
  { code: 'sw', name: '斯瓦希里语' },
  { code: 'ta', name: '泰米尔语' },
  { code: 'te', name: '泰卢固语' },
  { code: 'th', name: '泰语' },
  { code: 'tr', name: '土耳其语' },
  { code: 'uk', name: '乌克兰语' },
  { code: 'ur', name: '乌尔都语' },
  { code: 'uz', name: '乌兹别克语' },
  { code: 'vi', name: '越南语' },
  { code: 'zh-Hans', name: '中文（简体）' },
  { code: 'zh-Hant', name: '中文（繁体）' },
  { code: 'zu', name: '祖鲁语' }
]

const LANGUAGE_MAP = new Map(TRANSLATE_LANGUAGES.map((item) => [item.code.toLowerCase(), item]))

const LOCALE_ALIASES: Record<string, string> = {
  zh: 'zh-Hans',
  'zh-cn': 'zh-Hans',
  'zh-sg': 'zh-Hans',
  'zh-hans': 'zh-Hans',
  'zh-tw': 'zh-Hant',
  'zh-hk': 'zh-Hant',
  'zh-mo': 'zh-Hant',
  'zh-hant': 'zh-Hant',
  'pt-br': 'pt',
  'pt-pt': 'pt-PT',
  'sr-latn': 'sr-Latn',
  'sr-cyrl': 'sr-Cyrl',
  'mn-cyrl': 'mn-Cyrl',
  tl: 'fil',
  iw: 'he',
  in: 'id',
  no: 'nb',
  'nb-no': 'nb'
}

export const TRANSLATE_FOLLOW_SYSTEM = 'auto'

export function normalizeLocale(locale: string | null | undefined): string {
  return String(locale ?? '').trim().replace(/_/g, '-').toLowerCase()
}

/** 把浏览器/Windows 区域代码转换成必应翻译使用的语言代码。 */
export function localeToTranslateCode(locale: string | null | undefined): string {
  const normalized = normalizeLocale(locale)
  if (!normalized) return 'en'
  const alias = LOCALE_ALIASES[normalized]
  if (alias) return alias
  if (LANGUAGE_MAP.has(normalized)) return LANGUAGE_MAP.get(normalized)!.code
  const parts = normalized.split('-')
  if (parts.length > 1 && ['hans', 'hant', 'latn', 'cyrl'].includes(parts[1])) {
    const scripted = parts[0] + '-' + parts[1]
    const scriptAlias = LOCALE_ALIASES[scripted]
    if (scriptAlias) return scriptAlias
    if (LANGUAGE_MAP.has(scripted)) return LANGUAGE_MAP.get(scripted)!.code
  }
  const base = parts[0]
  const baseAlias = LOCALE_ALIASES[base]
  if (baseAlias) return baseAlias
  if (LANGUAGE_MAP.has(base)) return LANGUAGE_MAP.get(base)!.code
  return 'en'
}

export function isSupportedTranslateCode(code: string | null | undefined): boolean {
  return LANGUAGE_MAP.has(normalizeLocale(code))
}

/** 解析设置中的目标语言；auto 表示跟随系统。 */
export function resolveTranslateTarget(setting: string | null | undefined, systemLocale: string | null | undefined): TranslateLanguage {
  const normalized = normalizeLocale(setting)
  if (!normalized || normalized === TRANSLATE_FOLLOW_SYSTEM) {
    const code = localeToTranslateCode(systemLocale)
    return LANGUAGE_MAP.get(code.toLowerCase()) ?? { code, name: code }
  }
  const direct = LANGUAGE_MAP.get(normalized)
  if (direct) return direct
  const code = localeToTranslateCode(setting)
  return LANGUAGE_MAP.get(code.toLowerCase()) ?? { code, name: code }
}

/** 页面语言与目标语言是否一致；中文简体/繁体视为不同语言。 */
export function isSameTranslateLanguage(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = normalizeLocale(left)
  const b = normalizeLocale(right)
  if (!a || !b) return false
  const codeA = isSupportedTranslateCode(a) ? (LANGUAGE_MAP.get(a)?.code ?? localeToTranslateCode(a)) : localeToTranslateCode(a)
  const codeB = isSupportedTranslateCode(b) ? (LANGUAGE_MAP.get(b)?.code ?? localeToTranslateCode(b)) : localeToTranslateCode(b)
  if (codeA.toLowerCase() === codeB.toLowerCase()) return true
  if (codeA.startsWith('zh-') || codeB.startsWith('zh-')) return false
  return codeA.split('-')[0] === codeB.split('-')[0]
}

export function translateLanguageName(code: string | null | undefined): string {
  const normalized = normalizeLocale(code)
  return LANGUAGE_MAP.get(normalized)?.name ?? code ?? ''
}
