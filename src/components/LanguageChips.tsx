import { setLanguage, useLanguage, type Language } from '../i18n/language'

const NAMES: [Language, lang: string, name: string][] = [['zh', 'zh-CN', '中文'], ['en', 'en', 'English']]

/** 两种语言都用自己的文字写，看不懂现在的画面也找得到。 */
export function LanguageChips({ onChange = setLanguage }: { onChange?: (language: Language) => void }) {
  const current = useLanguage()
  return (
    <div className="chips" role="group" aria-label="语言 / Language" lang="zh-CN">
      {NAMES.map(([language, lang, name]) => (
        <button key={language} type="button" lang={lang} aria-pressed={language === current} onClick={() => onChange(language)}>{name}</button>
      ))}
    </div>
  )
}
