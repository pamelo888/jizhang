import { CURRENCIES, type Currency } from './currency'

/** 金额一律用整数「仙」，其他货币也是百分之一。解析时直接拆文本，不经过小数运算。 */

export const MAX_AMOUNT_SEN = 999_999_999

export type MoneyError =
  | 'empty'
  | 'invalid'
  | 'incomplete'
  | 'tooManyDecimals'
  | 'notPositive'
  | 'tooLarge'

export type MoneyResult = { ok: true; sen: number } | { ok: false; error: MoneyError }

const fail = (error: MoneyError): MoneyResult => ({ ok: false, error })

function parseUnsigned(text: string): MoneyResult {
  const match = /^(\d*)(?:\.(\d*))?$/.exec(text)
  if (!match) return fail('invalid')
  const [, ringgit = '', sen = ''] = match
  if (ringgit === '' && sen === '') return fail('invalid')
  if (sen.length > 2) return fail('tooManyDecimals')
  const digits = ringgit.replace(/^0+/, '')
  if (digits.length > 7) return fail('tooLarge')
  return { ok: true, sen: Number(digits + sen.padEnd(2, '0')) }
}

/** 记一笔的金额，可以是连续加减的算式，例如 `12.50+3`。结果必须大于 0。 */
export function parseAmount(text: string): MoneyResult {
  const expression = text.trim().replaceAll('−', '-')
  if (expression === '') return fail('empty')
  if (/[+-]$/.test(expression)) return fail('incomplete')

  let total = 0
  // 保留运算符：['12.50', '+', '3']
  const parts = expression.split(/([+-])/)
  for (let i = 0; i < parts.length; i += 2) {
    const operand = parseUnsigned(parts[i]!.trim())
    if (!operand.ok) return operand
    total += parts[i - 1] === '-' ? -operand.sen : operand.sen
  }
  if (total <= 0) return fail('notPositive')
  if (total > MAX_AMOUNT_SEN) return fail('tooLarge')
  return { ok: true, sen: total }
}

/** 账户的初始余额或实际余额，可以是 0 或负数，不支持算式。 */
export function parseBalance(text: string): MoneyResult {
  const trimmed = text.trim().replace(/^−/, '-')
  if (trimmed === '') return fail('empty')
  if (trimmed === '-') return fail('incomplete')
  const negative = trimmed.startsWith('-')
  const parsed = parseUnsigned(negative ? trimmed.slice(1) : trimmed)
  if (!parsed.ok || !negative || parsed.sen === 0) return parsed
  return { ok: true, sen: -parsed.sen }
}

/** 1250 → `12.50`，100000 → `1,000.00` */
export function formatSen(sen: number): string {
  if (!Number.isSafeInteger(sen)) throw new RangeError(`金额必须是整数仙：${sen}`)
  const digits = String(Math.abs(sen)).padStart(3, '0')
  const ringgit = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ',')
  return `${sen < 0 ? '-' : ''}${ringgit}.${digits.slice(-2)}`
}

/** 1250000 → `12500.00`，放进输入框和 CSV，没有逗号。 */
export const plainAmount = (sen: number) => formatSen(sen).replaceAll(',', '')

/** 不带符号的金额。台币平常没有小数，所以整数时不显示 `.00`。 */
export function formatAmount(sen: number, currency: Currency): string {
  const text = formatSen(sen)
  return currency === 'TWD' && text.endsWith('.00') ? text.slice(0, -3) : text
}

/** 21000 → `RM210.00`，-500 → `-RM5.00`，台币 300000 → `NT$3,000` */
export function formatMoney(sen: number, currency: Currency): string {
  const text = formatAmount(sen, currency)
  const { symbol } = CURRENCIES[currency]
  return text.startsWith('-') ? `-${symbol}${text.slice(1)}` : `${symbol}${text}`
}
