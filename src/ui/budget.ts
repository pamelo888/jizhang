import { db } from '../db/db'
import { budgetLevel, currentBudgets, SCOPES, type BudgetPeriod, type CycleRule, type Scope } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import type { Ledger } from './LedgerContext'
import { shortDay, shortWeekday } from './text'
import { t } from '../i18n/t'

export const weekdayLabel = (day: number) => t('星期{weekday}', { weekday: shortWeekday(day) })

export const cycleLabel = ({ kind, startDay }: CycleRule) =>
  (kind === 'week' ? t('每周，{weekday}开始', { weekday: weekdayLabel(startDay) }) : t('每月，{day} 号开始', { day: startDay }))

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
  if (limitSen <= 0) return leftSen < 0 ? t('额度已用完，还要从下期扣 {amount}', { amount: rm(-leftSen) }) : t('额度已用完')
  if (leftSen < 0) return t('超支 {amount}，会从下期扣', { amount: rm(-leftSen) })
  if (leftSen === 0) return t('已用 100%，刚好用完')
  return t('已用 {percent}%，还剩 {amount}', { percent: Math.floor((usedSen / limitSen) * 100), amount: rm(leftSen) })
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
    return t('「{name}」的预算{state}', { name: scopeName(before, scope), state: budgetState(b, before.mainMoney) })
  }).join(t('。'))
}
