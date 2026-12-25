import type { Budget, BudgetCycle, Category, Transaction } from '../db/types'
import type { Currency } from './currency'
import { DAY_MS } from './date'
import { spendingOf } from './stats'

/** 「吃」和「玩」的预算，规则见 SPEC 4.11。全部从记录和设置实时算出，不存任何结果。 */

export type Scope = Budget['scope']
export const SCOPES: Scope[] = ['eat', 'play']

export type CycleRule = Pick<BudgetCycle, 'kind' | 'startDay'>

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10)
}

/** 1～7：星期一至星期日。 */
export const weekdayOf = (date: string) => new Date(Date.parse(date)).getUTCDay() || 7

const isStart = (rule: CycleRule, date: string) =>
  (rule.kind === 'week' ? weekdayOf(date) : Number(date.slice(8))) === rule.startDay

/** 这一天，或之后第一个符合的开始日。 */
export function nextStart(rule: CycleRule, date: string): string {
  let day = date
  while (!isStart(rule, day)) day = addDays(day, 1)
  return day
}

/** 这一天，或之前最近一个符合的开始日。 */
export function previousStart(rule: CycleRule, date: string): string {
  let day = date
  while (!isStart(rule, day)) day = addDays(day, -1)
  return day
}

export interface Period { start: string; end: string; cycleId: string; kind: CycleRule['kind'] }

/** 一个预算的某一天在哪一期；还没有设置周期时是 null。换周期时，旧周期的最后一期提早结束。 */
export function periodAt(cycles: BudgetCycle[], scope: Scope, date: string): Period | null {
  let cycle: BudgetCycle | undefined
  let next: BudgetCycle | undefined
  for (const c of cycles) {
    if (c.scope !== scope) continue
    if (c.effectiveFrom <= date) {
      if (!cycle || c.effectiveFrom > cycle.effectiveFrom) cycle = c
    } else if (!next || c.effectiveFrom < next.effectiveFrom) next = c
  }
  if (!cycle) return null
  const start = previousStart(cycle, date)
  const end = addDays(nextStart(cycle, addDays(date, 1)), -1)
  return {
    start: start < cycle.effectiveFrom ? cycle.effectiveFrom : start,
    end: next && next.effectiveFrom <= end ? addDays(next.effectiveFrom, -1) : end,
    cycleId: cycle.id,
    kind: cycle.kind,
  }
}

/** 换成新周期时，从哪天开始。 */
export function newCycleStart(cycles: BudgetCycle[], budgets: Budget[], scope: Scope, rule: CycleRule, today: string): string {
  const current = periodAt(cycles, scope, today)
  // 第一次设置：从今天所在的那一期算起。
  if (!current) return previousStart(rule, today)
  // 正在用的先照旧，等到新的开始日；关闭了的没有东西要等，今天就开始。
  return baseAt(budgets, scope, current.start) === null ? today : nextStart(rule, today)
}

/** 旧版两个预算共用一个周期。拆开后各有一份，日期和额度不变；没设过的那个不用留。 */
export function splitCycles<T extends Pick<BudgetCycle, 'id'>>(
  shared: T[], budgets: Pick<Budget, 'scope' | 'baseSen'>[],
): (T & { scope: Scope })[] {
  return SCOPES
    .filter((scope) => budgets.some((b) => b.scope === scope && b.baseSen !== null))
    .flatMap((scope) => shared.map((c) => ({ ...c, id: `${c.id}-${scope}`, scope })))
}

/** 某一天生效的基础额度，null 表示没设或已关闭。 */
export function baseAt(budgets: Budget[], scope: Scope, date: string): number | null {
  let latest: Budget | undefined
  for (const b of budgets) {
    if (b.scope === scope && b.effectiveFrom <= date && (!latest || b.effectiveFrom > latest.effectiveFrom)) latest = b
  }
  return latest?.baseSen ?? null
}

/** 这笔算进哪个预算。预算只算主要货币的支出。退款跟随原支出；手续费和其他类型都不占。 */
export function scopeOf(
  t: Transaction, { transactionById: byId, categoryById, mainCurrency }: Pick<BudgetData, 'transactionById' | 'categoryById' | 'mainCurrency'>,
): Scope | null {
  if (t.currency !== mainCurrency) return null
  const spending = spendingOf(t, byId)
  if (spending.type !== 'expense' || spending.parentTransferId !== null) return null
  return scopeOfSpending(spending.isOuting, categoryById.get(spending.categoryId!))
}

/** 「出去玩」不论分类都算玩，其余分类是「吃」的算吃。记账时的提示也用它。 */
export function scopeOfSpending(isOuting: boolean, category: Category | undefined): Scope | null {
  if (isOuting) return 'play'
  return category?.systemKey === 'eat' ? 'eat' : null
}

export interface BudgetPeriod extends Period {
  baseSen: number
  /** 上期结转：正数是没花完的，负数是超支。 */
  carrySen: number
  /** 基础额度 + 结转，可能小于 0（还没扣完的超支）。 */
  limitSen: number
  usedSen: number
  /** 上限 − 已用，负数表示超支。 */
  leftSen: number
}

export interface BudgetData {
  mainCurrency: Currency
  budgetCycles: BudgetCycle[]
  budgets: Budget[]
  transactions: Transaction[]
  transactionById: Map<string, Transaction>
  categoryById: Map<string, Category>
}

/** 一个预算从第一次设置到今天的每一期，旧的在前。关闭的那几期不列出。 */
export function budgetHistory(data: BudgetData, scope: Scope, today: string): BudgetPeriod[] {
  const { transactions, mainCurrency } = data
  const budgetCycles = data.budgetCycles.filter((c) => c.currency === mainCurrency)
  const budgets = data.budgets.filter((b) => b.currency === mainCurrency)
  const first = budgets
    .filter((b) => b.scope === scope && b.baseSen !== null)
    .reduce<string | null>((min, b) => (min === null || b.effectiveFrom < min ? b.effectiveFrom : min), null)
  if (first === null) return []

  const byDate = new Map<string, number>()
  for (const t of transactions) {
    if (t.deletedAt !== null || t.date < first || scopeOf(t, data) !== scope) continue
    byDate.set(t.date, (byDate.get(t.date) ?? 0) + (t.type === 'refund' ? -t.amountSen : t.amountSen))
  }
  const spending = [...byDate].sort(([a], [b]) => (a < b ? -1 : 1))

  const history: BudgetPeriod[] = []
  let position = 0
  let carrySen = 0
  let cycleId = ''
  for (let period = periodAt(budgetCycles, scope, first); period && period.start <= today; period = periodAt(budgetCycles, scope, addDays(period.end, 1))) {
    let net = 0
    while (position < spending.length && spending[position]![0] <= period.end) net += spending[position++]![1]
    if (period.cycleId !== cycleId) carrySen = 0
    cycleId = period.cycleId
    const baseSen = baseAt(budgets, scope, period.start)
    if (baseSen === null) {
      carrySen = 0
      continue
    }
    const limitSen = baseSen + carrySen
    const usedSen = Math.max(0, net)
    const leftSen = limitSen - usedSen
    history.push({ ...period, baseSen, carrySen, limitSen, usedSen, leftSen })
    // 先用结转来的，再用本期的，所以最多只剩一期的基础额度。超支则全额往后扣。
    carrySen = Math.min(leftSen, baseSen)
  }
  return history
}

export type CurrentBudgets = Record<Scope, BudgetPeriod | null>

/** 今天所在的这一期，没设的是 null。 */
export function currentBudgets(data: BudgetData, today: string): CurrentBudgets {
  const current = (scope: Scope) => {
    const last = budgetHistory(data, scope, today).at(-1)
    return last && last.end >= today ? last : null
  }
  return { eat: current('eat'), play: current('play') }
}

/** 0 正常；1 用了 80%；2 用完或超支。 */
export function budgetLevel({ limitSen, usedSen }: Pick<BudgetPeriod, 'limitSen' | 'usedSen'>): 0 | 1 | 2 {
  if (limitSen <= 0 || usedSen >= limitSen) return 2
  return usedSen * 5 >= limitSen * 4 ? 1 : 0
}
