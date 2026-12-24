import type { MoneyError } from '../domain/money'
import { todayInMalaysia } from '../domain/date'

export const MONEY_ERRORS: Record<MoneyError, string> = {
  empty: '请输入金额',
  invalid: '金额格式不对',
  incomplete: '算式还没写完',
  tooManyDecimals: '最多两位小数',
  notPositive: '金额必须大于 0',
  tooLarge: '金额太大了，最多 9,999,999.99',
}

/** `今天 20:05`，按马来西亚时间。 */
export function timeLabel(time: number): string {
  const clock = new Date(time).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' })
  return `${dayLabel(todayInMalaysia(time))} ${clock}`
}

/** `2027-01` → `2027年1月`。 */
export const monthLabel = (month: string) => `${month.slice(0, 4)}年${Number(month.slice(5))}月`

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

/** `2027-01-10` → `今天`、`1月9日 星期六`，不是今年时加上年份。 */
export function dayLabel(date: string): string {
  const today = todayInMalaysia()
  if (date === today) return '今天'
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
  const prefix = date.slice(0, 4) === today.slice(0, 4) ? '' : `${year}年`
  return `${prefix}${month}月${day}日 星期${weekday}`
}
