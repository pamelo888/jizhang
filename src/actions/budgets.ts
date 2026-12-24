import type { LedgerDB } from '../db/db'
import type { Budget } from '../db/types'
import { baseAt, nextStart, periodAt, previousStart, SCOPES, type CycleRule, type Scope } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import { MAX_AMOUNT_SEN } from '../domain/money'
import { ledgerWrite, rule } from './core'

/** 每期的基础额度，null 表示不设。 */
export type BaseAmounts = Record<Scope, number | null>

function checkAmounts(amounts: BaseAmounts) {
  for (const scope of SCOPES) {
    const sen = amounts[scope]
    rule(sen === null || (Number.isInteger(sen) && sen > 0 && sen <= MAX_AMOUNT_SEN), '额度格式不对')
  }
}

async function putBase(db: LedgerDB, scope: Scope, effectiveFrom: string, baseSen: number | null) {
  const same = await db.budgets.where('[scope+effectiveFrom]').equals([scope, effectiveFrom]).first()
  const budget: Budget = { id: same?.id ?? crypto.randomUUID(), scope, effectiveFrom, baseSen }
  await db.budgets.put(budget)
}

/** 修改额度，从今天所在的这一期起生效；过去的不变。 */
export function updateBudgets(db: LedgerDB, amounts: BaseAmounts, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    checkAmounts(amounts)
    const period = periodAt(await db.budgetCycles.toArray(), todayInMalaysia(now))
    rule(period, '请先设置预算周期')
    const budgets = await db.budgets.toArray()
    for (const scope of SCOPES) {
      if (baseAt(budgets, scope, period.start) !== amounts[scope]) await putBase(db, scope, period.start, amounts[scope])
    }
  })
}

/** 新周期从哪天开始：第一次设置时从今天所在的那期，之后换周期则从最近的新开始日。 */
export const cycleStart = (cycle: CycleRule, isFirst: boolean, today: string) =>
  (isFirst ? previousStart(cycle, today) : nextStart(cycle, today))

/** 第一次设置，或换成新的周期和额度。还没开始的旧安排会被取代。 */
export function startCycle(db: LedgerDB, cycle: CycleRule, amounts: BaseAmounts, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const { kind, startDay } = cycle
    rule(Number.isInteger(startDay) && startDay >= 1 && startDay <= (kind === 'week' ? 7 : 28), '请选择从哪天开始')
    checkAmounts(amounts)
    rule(SCOPES.some((scope) => amounts[scope] !== null), '请至少填一个额度')
    const today = todayInMalaysia(now)
    await dropPending(db, today)
    const current = await db.budgetCycles.orderBy('effectiveFrom').last()
    rule(!current || current.kind !== kind || current.startDay !== startDay, '和现在的周期一样。只改金额的话，请用「修改额度」')

    const effectiveFrom = cycleStart(cycle, !current, today)
    // 今天才换过，又再换一次。
    await db.budgetCycles.where('effectiveFrom').equals(effectiveFrom).delete()
    await db.budgetCycles.add({ id: crypto.randomUUID(), kind, startDay, effectiveFrom })
    for (const scope of SCOPES) await putBase(db, scope, effectiveFrom, amounts[scope])
  })
}

async function dropPending(db: LedgerDB, today: string) {
  await db.budgetCycles.where('effectiveFrom').above(today).delete()
  await db.budgets.filter((b) => b.effectiveFrom > today).delete()
}

/** 取消还没开始的新周期，照旧使用现在的。 */
export function cancelPendingCycle(db: LedgerDB, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, () => dropPending(db, todayInMalaysia(now)))
}
