import { weekdayOf } from '../domain/budget'
import type { MoneyError } from '../domain/money'
import { todayInMalaysia } from '../domain/date'
import { language } from '../i18n/language'
import { t, type TextKey } from '../i18n/t'

const MONEY_ERRORS: Record<MoneyError, TextKey> = {
  empty: '请输入金额',
  invalid: '金额格式不对',
  incomplete: '算式还没写完',
  tooManyDecimals: '最多两位小数',
  notPositive: '金额必须大于 0',
  tooLarge: '金额太大了，最多 9,999,999.99',
}

export const moneyError = (error: MoneyError): string => t(MONEY_ERRORS[error])

/** `今天 20:05`，按马来西亚时间。 */
export function timeLabel(time: number): string {
  const clock = new Date(time).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' })
  return `${dayLabel(todayInMalaysia(time))} ${clock}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 中文写 `9`，英文写 `Sep`。 */
const monthName = (month: number) => (language() === 'en' ? MONTHS[month - 1]! : month)

/** `2027-01` → `2027年1月`、`Jan 2027`。 */
export const monthLabel = (month: string) => t('{year}年{month}月', { year: month.slice(0, 4), month: monthName(Number(month.slice(5))) })

/** `2027-01` → `1月`、`Jan`。 */
export const shortMonthLabel = (month: string) => t('{month}月', { month: monthName(Number(month.slice(5))) })

/** `2027-01-10` → `1月10日`、`10 Jan`。 */
export const shortDay = (date: string) => t('{month}月{day}日', { month: monthName(Number(date.slice(5, 7))), day: Number(date.slice(8)) })

const WEEKDAYS: TextKey[] = ['一', '二', '三', '四', '五', '六', '日']

/** 1～7：`一` 至 `日`、`Mon` 至 `Sun`。 */
export const shortWeekday = (day: number) => t(WEEKDAYS[day - 1]!)

/** `2027-01-10` → `今天`、`1月9日 星期六`，不是今年时加上年份。 */
export function dayLabel(date: string): string {
  const today = todayInMalaysia()
  if (date === today) return t('今天')
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const parts = { year, month: monthName(month), day, weekday: shortWeekday(weekdayOf(date)) }
  return date.slice(0, 4) === today.slice(0, 4)
    ? t('{month}月{day}日 星期{weekday}', parts) : t('{year}年{month}月{day}日 星期{weekday}', parts)
}

/** 放在句子中间的日期；英文的 today 要小写。 */
export const dayInText = (date: string): string => (date === todayInMalaysia() ? t('今天@word') : dayLabel(date))
