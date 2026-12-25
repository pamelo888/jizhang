import type { LedgerDB } from '../db/db'
import type { Currency } from '../domain/currency'
import { baseAt, newCycleStart, periodAt, type CycleRule, type Scope } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import { MAX_AMOUNT_SEN } from '../domain/money'
import { ledgerWrite, rule } from './core'
import { t } from '../i18n/t'

const mainCurrencyOf = async (db: LedgerDB) => (await db.settings.get('main'))!.mainCurrency

const readCycles = (db: LedgerDB, currency: Currency) => db.budgetCycles.filter((c) => c.currency === currency).toArray()

async function putBase(db: LedgerDB, currency: Currency, scope: Scope, effectiveFrom: string, baseSen: number | null) {
  const same = await db.budgets.where('[currency+scope+effectiveFrom]').equals([currency, scope, effectiveFrom]).first()
  await db.budgets.put({ id: same?.id ?? crypto.randomUUID(), currency, scope, effectiveFrom, baseSen })
}

/**
 * 设置一个预算的周期和每期的基础额度，不影响另一个，也不影响其他货币的。
 * 周期没变时，额度从今天所在的这一期起生效；换了周期则从新的开始日起，还没开始的旧安排会被取代。
 */
export function setBudget(db: LedgerDB, scope: Scope, cycle: CycleRule, baseSen: number, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const { kind, startDay } = cycle
    rule(Number.isInteger(startDay) && startDay >= 1 && startDay <= (kind === 'week' ? 7 : 28), t('请选择从哪天开始'))
    rule(Number.isInteger(baseSen) && baseSen > 0 && baseSen <= MAX_AMOUNT_SEN, t('额度格式不对'))
    const today = todayInMalaysia(now)
    const currency = await mainCurrencyOf(db)
    const cycles = await readCycles(db, currency)
    const budgets = await db.budgets.filter((b) => b.currency === currency).toArray()
    const period = periodAt(cycles, scope, today)
    const current = cycles.find((c) => c.id === period?.cycleId)

    if (period && current?.kind === kind && current.startDay === startDay) {
      if (baseAt(budgets, scope, period.start) !== baseSen) await putBase(db, currency, scope, period.start, baseSen)
      return
    }
    const effectiveFrom = newCycleStart(cycles, budgets, scope, cycle, today)
    await dropPending(db, currency, scope, today)
    // 今天才换过，又再换一次。
    await db.budgetCycles.where('[currency+scope+effectiveFrom]').equals([currency, scope, effectiveFrom]).delete()
    await db.budgetCycles.add({ id: crypto.randomUUID(), currency, scope, kind, startDay, effectiveFrom })
    await putBase(db, currency, scope, effectiveFrom, baseSen)
  })
}

/** 关闭一个预算，从今天所在的这一期起生效；过去的不变。 */
export function closeBudget(db: LedgerDB, scope: Scope, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const today = todayInMalaysia(now)
    const currency = await mainCurrencyOf(db)
    await dropPending(db, currency, scope, today)
    const period = periodAt(await readCycles(db, currency), scope, today)
    if (period) await putBase(db, currency, scope, period.start, null)
  })
}

async function dropPending(db: LedgerDB, currency: Currency, scope: Scope, today: string) {
  await db.budgetCycles.filter((c) => c.currency === currency && c.scope === scope && c.effectiveFrom > today).delete()
  await db.budgets.filter((b) => b.currency === currency && b.scope === scope && b.effectiveFrom > today).delete()
}

/** 取消还没开始的新周期，照旧使用现在的。 */
export function cancelPendingCycle(db: LedgerDB, scope: Scope, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => dropPending(db, await mainCurrencyOf(db), scope, todayInMalaysia(now)))
}
