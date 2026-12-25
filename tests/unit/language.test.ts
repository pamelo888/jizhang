import { afterEach, describe, expect, it } from 'vitest'
import { chooseLanguage, showLanguage } from '../../src/i18n/language'
import { t, translateKnown } from '../../src/i18n/t'

afterEach(() => showLanguage('zh'))

describe('打开 App 时用哪种语言', () => {
  it('选过的最优先', () => {
    expect(chooseLanguage({ saved: 'en', phone: 'zh-CN', hasLedger: true })).toBe('en')
    expect(chooseLanguage({ saved: 'zh', phone: 'en-US', hasLedger: false })).toBe('zh')
  })

  it('第一次打开跟随手机，不是中文就用英文', () => {
    const first = (phone: string) => chooseLanguage({ saved: null, phone, hasLedger: false })
    expect(first('zh-CN')).toBe('zh')
    expect(first('zh-TW')).toBe('zh')
    expect(first('zh')).toBe('zh')
    expect(first('en-MY')).toBe('en')
    expect(first('ms-MY')).toBe('en')
  })

  it('更新前就在记账的人继续看中文，手机是英文也不会突然变', () => {
    expect(chooseLanguage({ saved: null, phone: 'en-US', hasLedger: true })).toBe('zh')
  })

  it('存着看不懂的值时，当作没选过', () => {
    expect(chooseLanguage({ saved: 'fr', phone: 'en-US', hasLedger: false })).toBe('en')
  })
})

describe('翻译', () => {
  it('中文照原文，英文用译文', () => {
    expect(t('保存')).toBe('保存')
    showLanguage('en')
    expect(t('保存')).toBe('Save')
  })

  it('填入数字和名字，英文分单数和复数', () => {
    expect(t('还剩 {days} 天', { days: 1 })).toBe('还剩 1 天')
    showLanguage('en')
    expect(t('还剩 {days} 天', { days: 1 })).toBe('1 day left')
    expect(t('还剩 {days} 天', { days: 12 })).toBe('12 days left')
  })

  it('同一个中文词在不同地方有不同英文时，中文不会显示记号', () => {
    expect(t('朋友@one')).toBe('朋友')
    showLanguage('en')
    expect(t('朋友@one')).toBe('Friend')
    expect(t('朋友')).toBe('Friends')
  })

  it('名字里有大括号也不会被当成要填的地方', () => {
    showLanguage('en')
    expect(t('已删除「{account}」', { account: '{days} $&' })).toBe('Deleted “{days} $&”')
  })

  it('备份脚本回复的中文，认得的才翻译', () => {
    showLanguage('en')
    expect(translateKnown('备份在传送时损坏了')).toBe('The backup was damaged on the way')
    expect(translateKnown('Service error: Drive')).toBe('Service error: Drive')
  })
})
