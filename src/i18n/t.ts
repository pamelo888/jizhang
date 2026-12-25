import { createElement, Fragment, type ReactNode } from 'react'
import { EN } from './en'
import { language } from './language'

/** 中文原文就是编号，所以程序里看得到画面上的字；漏了英文时类型检查不会通过。 */
export type TextKey = keyof typeof EN

type Values = Record<string, string | number>

/**
 * 原文和译文里可以写：
 * - `{name}`：填入名字、数字等；
 * - `{days|day|days}`：只用在英文，days 是 1 时用前面的字，否则用后面的。
 * 编号结尾的 `@…` 用来分辨同一个中文词的不同英文，中文不会显示。
 */
const template = (key: TextKey): string => (language() === 'en' ? EN[key] : key.replace(/@\w+$/, ''))

const HOLE = /\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/

export function t(key: TextKey, values: Values = {}): string {
  return template(key).replace(new RegExp(HOLE, 'g'), (hole, name: string, one?: string, many?: string) => {
    if (one !== undefined) return values[name] === 1 ? one : many!
    return name in values ? String(values[name]) : hole
  })
}

/** 句子中间有链接或粗体时用，两种语言的语序可以不同。 */
export function rich(key: TextKey, values: Record<string, ReactNode>): ReactNode {
  // split 会把每个空格的名字和单复数也列出来，四个一组。
  const parts = template(key).split(new RegExp(HOLE, 'g'))
  return createElement(Fragment, null, ...parts.map((part, index): ReactNode => {
    if (index % 4 === 0) return part
    if (index % 4 !== 1) return null
    const [one, many] = [parts[index + 1], parts[index + 2]]
    return one === undefined ? values[part] : values[part] === 1 ? one : many
  }))
}

/** 不是写在程序里的字，例如备份脚本的回复：认得就翻译，不认得就照原样。 */
export const translateKnown = (text: string): string => (text in EN ? t(text as TextKey) : text)
