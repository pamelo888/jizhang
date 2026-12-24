/** 记账日期是 `YYYY-MM-DD` 文本，固定按马来西亚时间（UTC+8，没有夏令时）。 */

const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000

export function todayInMalaysia(now: number = Date.now()): string {
  return new Date(now + MALAYSIA_OFFSET_MS).toISOString().slice(0, 10)
}

export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const time = Date.parse(`${date}T00:00:00Z`)
  // 有些引擎会把 2 月 30 日顺延成 3 月，所以转回来再比对一次。
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date
}

/** 可以补记过去，不可选未来。 */
export function checkRecordDate(date: string, now: number = Date.now()): 'ok' | 'invalid' | 'future' {
  if (!isValidDate(date)) return 'invalid'
  return date > todayInMalaysia(now) ? 'future' : 'ok'
}

export function monthOf(date: string): string {
  return date.slice(0, 7)
}
