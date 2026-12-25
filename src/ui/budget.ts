import { db } from '../db/db'
import { budgetLevel, currentBudgets, SCOPES, type BudgetPeriod, type CycleRule, type Scope } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import type { Ledger } from './LedgerContext'

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

export const weekdayLabel = (day: number) => `星期${WEEKDAYS[day - 1]}`

export const cycleLabel = ({ kind, startDay }: CycleRule) =>
  (kind === 'week' ? `每周，${weekdayLabel(startDay)}开始` : `每月，${startDay} 号开始`)

const shortDay = (date: string) => `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`

export const periodLabel = ({ start, end }: { start: string; end: string }) =>
  (start === end ? shortDay(start) : `${shortDay(start)} – ${shortDay(end)}`)

/** 预算名跟着分类名，改名后也对得上。 */
export const scopeName = ({ categories }: Ledger, scope: Scope) =>
  categories.find((c) => c.systemKey === scope)!.name

/** 主要货币的预算和周期；其他货币的设置留着，但不用。 */
export const mainBudgets = ({ budgets, budgetCycles, mainCurrency }: Ledger) => ({
  budgets: budgets.filter((b) => b.currency === mainCurrency),
  budgetCycles: budgetCycles.filter((c) => c.currency === mainCurrency),
})

/** 一句话说明状态。 */
export function budgetState(budget: BudgetPeriod, rm: (sen: number) => string): string {
  const { limitSen, usedSen, leftSen } = budget
  if (limitSen <= 0) return `额度已用完${leftSen < 0 ? `，还要从下期扣 ${rm(-leftSen)}` : ''}`
  if (leftSen < 0) return `超支 ${rm(-leftSen)}，会从下期扣`
  if (leftSen === 0) return '已用 100%，刚好用完'
  return `已用 ${Math.floor((usedSen / limitSen) * 100)}%，还剩 ${rm(leftSen)}`
}

/** 提醒只是附带的：账已经存好了，算不出来也不能当成保存失败。 */
export const budgetNotice = (before: Ledger): Promise<string> =>
  findCrossed(before).catch((error: unknown) => { console.error(error); return '' })

/** 保存一笔后，这一期的预算有没有跨过 80% 或 100%。`before` 是保存前的账本。 */
async function findCrossed(before: Ledger): Promise<string> {
  const today = todayInMalaysia()
  const old = currentBudgets(before, today)
  if (!old.eat && !old.play) return ''
  const all = await db.transactions.toArray()
  const now = currentBudgets({
    ...before,
    transactions: all.filter((t) => t.deletedAt === null),
    transactionById: new Map(all.map((t) => [t.id, t])),
  }, today)
  return SCOPES.flatMap((scope) => {
    const [a, b] = [old[scope], now[scope]]
    if (!a || !b || budgetLevel(b) <= budgetLevel(a)) return []
    return `「${scopeName(before, scope)}」的预算${budgetState(b, before.mainMoney)}`
  }).join('。')
}
