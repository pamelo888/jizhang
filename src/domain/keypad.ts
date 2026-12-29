/** 金额像 TNG 那样从右往左推：依次按 8、0、0 是 0.08、0.80、8.00。能不能保存由 parseAmount 判断。 */
export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00' | '+' | '-' | 'erase'

/** 输入框刚被改过的文字 → 重新排好小数点的数字，最后两位永远是仙。 */
export function pushNumber(typed: string): string {
  const digits = typed.replace(/\D/g, '')
  // `0.0` 是从 `0.00` 或 `0.08` 删掉一位，等于删光了。
  if (digits === '' || typed === '0.0') return ''
  const sen = digits.replace(/^0+/, '').padStart(3, '0')
  return `${sen.slice(0, -2)}.${sen.slice(-2)}`
}

/** 同上，但可以连续加减，每个数字各推各的。 */
export const pushAmount = (typed: string): string =>
  typed.replaceAll('−', '-')
    .replace(/[^+-]+/g, pushNumber)
    .replace(/^[+-]+/, '')
    // 连按运算符时，以最后按的为准。
    .replace(/[+-]+(?=[+-])/g, '')

export const pressKey = (text: string, key: Key): string =>
  pushAmount(key === 'erase' ? text.slice(0, -1) : text + key)
