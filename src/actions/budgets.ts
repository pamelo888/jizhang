import type { LedgerDB } from '../db/db'
import { baseAt, newCycleStart, periodAt, type CycleRule, type Scope } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import { MAX_AMOUNT_SEN } from '../domain/money'
import { ledgerWrite, rule } from './core'

async function putBase(db: LedgerDB, scope: Scope, effectiveFrom: string, baseSen: number | null) {
  const same = await db.budgets.where('[scope+effectiveFrom]').equals([scope, effectiveFrom]).first()
  await db.budgets.put({ id: same?.id ?? crypto.randomUUID(), scope, effectiveFrom, baseSen })
}

/**
 * 设置一个预算的周期和每期的基础额度，不影响另一个。
 * 周期没变时，额度从今天所在的这一期起生效；换了周期则从新的开始日起，还没开始的旧安排会被取代。
 */
export function setBudget(db: LedgerDB, scope: Scope, cycle: CycleRule, baseSen: number, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const { kind, startDay } = cycle
    rule(Number.isInteger(startDay) && startDay >= 1 && startDay <= (kind === 'week' ? 7 : 28), '请选择从哪天开始')
    rule(Number.isInteger(baseSen) && baseSen > 0 && baseSen <= MAX_AMOUNT_SEN, '额度格式不对')
    const today = todayInMalaysia(now)
    const cycles = await db.budgetCycles.toArray()
    const budgets = await db.budgets.toArray()
    const period = periodAt(cycles, scope, today)
    const current = cycles.find((c) => c.id === period?.cycleId)

    if (period && current?.kind === kind && current.startDay === startDay) {
      if (baseAt(budgets, scope, period.start) !== baseSen) await putBase(db, scope, period.start, baseSen)
      return
    }
    const effectiveFrom = newCycleStart(cycles, budgets, scope, cycle, today)
    await dropPending(db, scope, today)
    // 今天才换过，又再换一次。
    await db.budgetCycles.where('[scope+effectiveFrom]').equals([scope, effectiveFrom]).delete()
    await db.budgetCycles.add({ id: crypto.randomUUID(), scope, kind, startDay, effectiveFrom })
    await putBase(db, scope, effectiveFrom, baseSen)
  })
}

/** 关闭一个预算，从今天所在的这一期起生效；过去的不变。 */
export function closeBudget(db: LedgerDB, scope: Scope, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const today = todayInMalaysia(now)
    await dropPending(db, scope, today)
    const period = periodAt(await db.budgetCycles.toArray(), scope, today)
    if (period) await putBase(db, scope, period.start, null)
  })
}

async function dropPending(db: LedgerDB, scope: Scope, today: string) {
  await db.budgetCycles.filter((c) => c.scope === scope && c.effectiveFrom > today).delete()
  await db.budgets.filter((b) => b.scope === scope && b.effectiveFrom > today).delete()
}

/** 取消还没开始的新周期，照旧使用现在的。 */
export function cancelPendingCycle(db: LedgerDB, scope: Scope, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, () => dropPending(db, scope, todayInMalaysia(now)))
}
