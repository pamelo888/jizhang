/** App 自带的数字键盘。只负责拼出文字，能不能保存由 parseAmount 判断。 */
export type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '+' | '-' | 'erase'

export function pressKey(text: string, key: Key): string {
  if (key === 'erase') return text.slice(0, -1)
  if (key === '+' || key === '-') {
    if (text === '') return text
    // 连按运算符时，以最后按的为准。
    return /[+\-−]$/.test(text) ? text.slice(0, -1) + key : text + key
  }
  const operand = text.split(/[+\-−]/).at(-1)!
  if (key === '.') {
    if (operand.includes('.')) return text
    return operand === '' ? `${text}0.` : `${text}.`
  }
  // 不显示 `05` 这种开头多余的 0。
  return operand === '0' ? text.slice(0, -1) + key : text + key
}
