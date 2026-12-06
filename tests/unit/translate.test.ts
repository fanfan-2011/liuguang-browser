import { describe, expect, it } from 'vitest'
import {
  TRANSLATE_FOLLOW_SYSTEM,
  isSameTranslateLanguage,
  isSupportedTranslateCode,
  localeToTranslateCode,
  normalizeLocale,
  resolveTranslateTarget,
  translateLanguageName
} from '@shared/translate'

describe('translate languages', () => {
  it('normalizes locale codes', () => {
    expect(normalizeLocale('ZH_cn')).toBe('zh-cn')
    expect(normalizeLocale(null)).toBe('')
  })

  it('maps Windows and browser locales to Bing codes', () => {
    expect(localeToTranslateCode('zh-CN')).toBe('zh-Hans')
    expect(localeToTranslateCode('zh-TW')).toBe('zh-Hant')
    expect(localeToTranslateCode('en-US')).toBe('en')
    expect(localeToTranslateCode('pt-BR')).toBe('pt')
    expect(localeToTranslateCode('pt-PT')).toBe('pt-PT')
    expect(localeToTranslateCode('sr-Latn-RS')).toBe('sr-Latn')
    expect(localeToTranslateCode('')).toBe('en')
    expect(localeToTranslateCode('xx-YY')).toBe('en')
  })

  it('validates supported codes', () => {
    expect(isSupportedTranslateCode('zh-Hans')).toBe(true)
    expect(isSupportedTranslateCode('EN')).toBe(true)
    expect(isSupportedTranslateCode('klingon')).toBe(false)
  })

  it('resolves follow-system and explicit targets', () => {
    expect(resolveTranslateTarget(TRANSLATE_FOLLOW_SYSTEM, 'zh-CN')).toEqual({ code: 'zh-Hans', name: '中文（简体）' })
    expect(resolveTranslateTarget(TRANSLATE_FOLLOW_SYSTEM, 'en-US')).toEqual({ code: 'en', name: '英语' })
    expect(resolveTranslateTarget('ja', 'zh-CN')).toEqual({ code: 'ja', name: '日语' })
    expect(resolveTranslateTarget('pt-BR', 'zh-CN').code).toBe('pt')
    expect(resolveTranslateTarget('auto', 'de-DE')).toEqual({ code: 'de', name: '德语' })
  })

  it('compares languages while keeping Chinese variants apart', () => {
    expect(isSameTranslateLanguage('zh-CN', 'zh-Hans')).toBe(true)
    expect(isSameTranslateLanguage('zh-CN', 'zh-TW')).toBe(false)
    expect(isSameTranslateLanguage('en-US', 'en-GB')).toBe(true)
    expect(isSameTranslateLanguage('pt-BR', 'pt')).toBe(true)
    expect(isSameTranslateLanguage('fr', 'de')).toBe(false)
    expect(isSameTranslateLanguage('', 'en')).toBe(false)
  })

  it('names known languages', () => {
    expect(translateLanguageName('zh-Hant')).toBe('中文（繁体）')
    expect(translateLanguageName('unknown')).toBe('unknown')
  })
})
