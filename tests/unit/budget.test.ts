import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAccount } from '../../src/actions/accounts'
import { cancelPendingCycle, closeBudget, setBudget } from '../../src/actions/budgets'
import { createRefund } from '../../src/actions/refunds'
import { createEntry, trashTransaction, updateEntry, type EntryInput } from '../../src/actions/transactions'
import { createTransfer } from '../../src/actions/transfers'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import { defaultSettings } from '../../src/db/presets'
import { LedgerDB } from '../../src/db/db'
import { addDays, budgetHistory, budgetLevel, currentBudgets, periodAt, type Scope } from '../../src/domain/budget'
import { accountBalances, monthSummary } from '../../src/domain/ledger'

const at = (date: string) => Date.parse(`${date}T04:00:00Z`)
/** 2027-01-04 是星期一。 */
const MONDAY = '2027-01-04'

let db: LedgerDB
beforeEach(async () => {
  db = new LedgerDB(`t-${Math.random()}`)
  await createAccount(db, 'tng', {
    name: 'TNG', openingBalanceSen: 100_000, openingDate: '2026-01-01', includeInDisposable: false, color: '',
  }, at(MONDAY))
})
afterEach(() => db.delete())

let count = 0
async function spend(rm: number, date: string, changes: Partial<EntryInput> = {}): Promise<string> {
  const id = `e${count++}`
  await createEntry(db, id, {
    type: 'expense', amountSen: Math.round(rm * 100), date, accountId: 'tng', categoryId: 'expense-eat',
    isOuting: false, tripName: '', note: '', ...changes,
  }, at('2027-12-31'))
  return id
}
const data = async () => {
  const all = await db.transactions.toArray()
  return {
    transactions: all, transactionById: new Map(all.map((t) => [t.id, t])),
    categoryById: new Map((await db.categories.toArray()).map((c) => [c.id, c])),
    budgets: await db.budgets.toArray(), budgetCycles: await db.budgetCycles.toArray(), mainCurrency: 'MYR' as const,
  }
}
/** 每期：[开始日, 基础, 结转, 上限, 已用, 剩余]，单位 RM。 */
const history = async (today: string, scope: Scope = 'eat') =>
  budgetHistory(await data(), scope, today).map((p) => [p.start, ...[p.baseSen, p.carrySen, p.limitSen, p.usedSen, p.leftSen].map((n) => n / 100)])
const EVERY_MONDAY = { kind: 'week', startDay: 1 } as const
const weekly = (baseSen = 10000, date = MONDAY, scope: Scope = 'eat') => setBudget(db, scope, EVERY_MONDAY, baseSen, at(date))

it('算例一：每笔最多占一个预算；开关不影响余额和统计', async () => {
  await weekly(10000)
  await weekly(20000, MONDAY, 'play')
  await spend(12, MONDAY)
  const treat = { isOuting: true }
  const id = await spend(60, MONDAY, treat)
  await spend(20, MONDAY, { ...treat, categoryId: 'expense-transport' })
  await spend(5, MONDAY, { categoryId: 'expense-transport' })
  await spend(30, MONDAY, { categoryId: 'expense-play' })
  const used = async () => {
    const { eat, play } = currentBudgets(await data(), MONDAY)
    return [eat!.usedSen, play!.usedSen]
  }
  const totals = async () => [
    accountBalances(await db.accounts.toArray(), await db.transactions.toArray()).get('tng'),
    monthSummary(await db.transactions.toArray(), '2027-01', 'MYR').expenseSen,
  ]
  expect(await used()).toEqual([1200, 11000])
  const before = await totals()
  await updateEntry(db, id, {
    type: 'expense', amountSen: 6000, date: MONDAY, accountId: 'tng', categoryId: 'expense-eat', isOuting: false, tripName: '', note: '',
  }, at(MONDAY))
  expect(await used()).toEqual([7200, 5000])
  expect(await totals()).toEqual(before)
  await createRefund(db, 'r', id, { amountSen: 2000, date: MONDAY, accountId: 'tng', note: '' }, at(MONDAY))
  expect(await used()).toEqual([5200, 5000])
})

it('转账手续费不占预算', async () => {
  await weekly()
  await createAccount(db, 'cash', { name: '现金', openingBalanceSen: 0, openingDate: MONDAY, includeInDisposable: true, color: '' }, at(MONDAY))
  await createTransfer(db, 't', { amountSen: 100, feeSen: 50, date: MONDAY, accountId: 'tng', toAccountId: 'cash', note: '' }, at(MONDAY))
  expect(await history(MONDAY)).toEqual([[MONDAY, 100, 0, 100, 0, 100]])
})

describe('结转', () => {
  beforeEach(() => weekly())

  it('算例二：没花完加到下期，超支从下期扣；补删旧账和改额度', async () => {
    await spend(80, '2027-01-10')
    const id = await spend(20, '2027-01-11')
    await spend(110, '2027-01-17')
    expect(await history('2027-01-18')).toEqual([
      [MONDAY, 100, 0, 100, 80, 20], ['2027-01-11', 100, 20, 120, 130, -10], ['2027-01-18', 100, -10, 90, 0, 90],
    ])
    await trashTransaction(db, id, at('2027-01-18'))
    expect((await history('2027-01-18'))[2]).toEqual(['2027-01-18', 100, 10, 110, 0, 110])
    await weekly(12000, '2027-01-20')
    expect(await history('2027-01-20')).toEqual([
      [MONDAY, 100, 0, 100, 80, 20], ['2027-01-11', 100, 20, 120, 110, 10], ['2027-01-18', 120, 10, 130, 0, 130],
    ])
  })
  it('算例三：更早的作废', async () => {
    await spend(20, MONDAY)
    expect(await history('2027-01-18')).toEqual([
      [MONDAY, 100, 0, 100, 20, 80], ['2027-01-11', 100, 80, 180, 0, 180], ['2027-01-18', 100, 100, 200, 0, 200],
    ])
  })
  it('算例四：超支很多，扣到扣完为止', async () => {
    await spend(240, MONDAY)
    expect(await history('2027-01-18')).toEqual([
      [MONDAY, 100, 0, 100, 240, -140], ['2027-01-11', 100, -140, -40, 0, -40], ['2027-01-18', 100, -40, 60, 0, 60],
    ])
    expect(budgetLevel({ limitSen: -4000, usedSen: 0 })).toBe(2)
  })
  it('退款多于支出时，已用是 0，不会增加预算', async () => {
    const id = await spend(50, MONDAY)
    await createRefund(db, 'r', id, { amountSen: 5000, date: '2027-01-12', accountId: 'tng', note: '' }, at('2027-01-12'))
    expect((await history('2027-01-12'))[1]).toEqual(['2027-01-11', 100, 50, 150, 0, 150])
  })
  it('关闭从本期起生效，重新开启时结转从 0 开始', async () => {
    await spend(240, MONDAY)
    await weekly(3000, MONDAY, 'play')
    await closeBudget(db, 'eat', at('2027-01-12'))
    expect(currentBudgets(await data(), '2027-01-12')).toMatchObject({ eat: null, play: { baseSen: 3000 } })
    await weekly(5000, '2027-01-20')
    expect(await history('2027-01-20')).toEqual([[MONDAY, 100, 0, 100, 240, -140], ['2027-01-18', 50, 0, 50, 0, 50]])
  })
})

describe('周期', () => {
  it('第一次设置从今天所在的那期算起，并计入那期已有的支出', async () => {
    await spend(7, '2027-01-03')
    await spend(9, MONDAY)
    await weekly(10000, '2027-01-07')
    expect(await history('2027-01-07')).toEqual([[MONDAY, 100, 0, 100, 9, 91]])
  })

  it('算例五：每周改成每月 28 号，旧周期提早结束，新周期结转为 0', async () => {
    await weekly(10000, '2027-01-11')
    await setBudget(db, 'eat', { kind: 'month', startDay: 28 }, 50000, at('2027-01-13'))
    const rows = budgetHistory(await data(), 'eat', '2027-02-28')
    expect(rows.map((p) => [p.start, p.end, p.baseSen / 100, p.carrySen / 100])).toEqual([
      ['2027-01-11', '2027-01-17', 100, 0], ['2027-01-18', '2027-01-24', 100, 100], ['2027-01-25', '2027-01-27', 100, 100],
      ['2027-01-28', '2027-02-27', 500, 0], ['2027-02-28', '2027-03-27', 500, 500],
    ])
  })

  it('还没开始的可以取消，恢复成原来的样子；也可以改成另一个安排', async () => {
    await weekly()
    const before = [await db.budgetCycles.toArray(), await db.budgets.toArray()]
    await setBudget(db, 'eat', { kind: 'month', startDay: 28 }, 50000, at('2027-01-13'))
    await setBudget(db, 'eat', { kind: 'month', startDay: 20 }, 40000, at('2027-01-13'))
    expect((await db.budgetCycles.toArray()).map((c) => c.effectiveFrom).sort()).toEqual([MONDAY, '2027-01-20'])
    await cancelPendingCycle(db, 'eat', at('2027-01-14'))
    expect([await db.budgetCycles.toArray(), await db.budgets.toArray()]).toEqual(before)
  })

  it('今天正好是新的开始日就从今天开始；同一天再换也可以', async () => {
    await weekly()
    await setBudget(db, 'eat', { kind: 'week', startDay: 3 }, 100, at('2027-01-13'))
    await setBudget(db, 'eat', { kind: 'month', startDay: 13 }, 200, at('2027-01-13'))
    expect(periodAt(await db.budgetCycles.toArray(), 'eat', '2027-01-12')).toMatchObject({ start: '2027-01-11', end: '2027-01-12' })
    expect(currentBudgets(await data(), '2027-01-13').eat).toMatchObject({ start: '2027-01-13', end: '2027-02-12', baseSen: 200 })
  })

  it('拒绝不合理的设置，而且不留下改动', async () => {
    await expect(setBudget(db, 'eat', { kind: 'month', startDay: 29 }, 1, at(MONDAY))).rejects.toThrow('哪天')
    await expect(weekly(0)).rejects.toThrow('格式')
    expect(await db.budgetCycles.count() + await db.budgets.count()).toBe(0)
  })

  it('关闭后换周期重新开启，今天就开始', async () => {
    await weekly()
    await closeBudget(db, 'eat', at('2027-01-12'))
    await setBudget(db, 'eat', { kind: 'month', startDay: 1 }, 50000, at('2027-01-13'))
    expect(currentBudgets(await data(), '2027-01-13').eat).toMatchObject({ start: '2027-01-13', end: '2027-01-31', baseSen: 50000, carrySen: 0 })
  })

  it('吃每周、玩每月，各算各的：换期、结转、改动和取消都不影响另一个', async () => {
    await weekly(10000)
    await setBudget(db, 'play', { kind: 'month', startDay: 1 }, 20000, at(MONDAY))
    await spend(80, MONDAY)
    await spend(50, '2027-01-02', { categoryId: 'expense-play' })
    await spend(30, '2027-01-12', { isOuting: true })
    const play = [['2027-01-01', 200, 0, 200, 80, 120]]
    expect(await history('2027-01-13')).toEqual([[MONDAY, 100, 0, 100, 80, 20], ['2027-01-11', 100, 20, 120, 0, 120]])
    expect(await history('2027-01-13', 'play')).toEqual(play)
    expect((await history('2027-02-01', 'play'))[1]).toEqual(['2027-02-01', 200, 120, 320, 0, 320])

    await setBudget(db, 'eat', { kind: 'month', startDay: 28 }, 50000, at('2027-01-13'))
    await setBudget(db, 'play', { kind: 'month', startDay: 15 }, 30000, at('2027-01-13'))
    await cancelPendingCycle(db, 'eat', at('2027-01-13'))
    expect((await db.budgetCycles.toArray()).filter((c) => c.effectiveFrom > '2027-01-13')).toMatchObject([{ scope: 'play', startDay: 15 }])
    await closeBudget(db, 'eat', at('2027-01-13'))
    expect(await history('2027-01-13', 'play')).toEqual(play)
  })

  it('随机换周期后，日期不重叠也不遗漏，备份能恢复', async () => {
    const change = fc.record({
      kind: fc.constantFrom('week' as const, 'month' as const), startDay: fc.integer({ min: 1, max: 28 }), after: fc.integer({ min: 0, max: 45 }),
    })
    await fc.assert(fc.asyncProperty(fc.array(change, { minLength: 1, maxLength: 8 }), async (changes) => {
      await db.budgetCycles.clear()
      await db.budgets.clear()
      let today = '2026-11-20'
      for (const { kind, startDay, after } of changes) {
        today = addDays(today, after)
        await setBudget(db, 'eat', { kind, startDay: kind === 'week' ? ((startDay - 1) % 7) + 1 : startDay }, 100, at(today))
      }
      const cycles = await db.budgetCycles.toArray()
      const first = cycles.map((c) => c.effectiveFrom).sort()[0]!
      let day = first
      while (day < addDays(today, 70)) {
        const period = periodAt(cycles, 'eat', day)!
        expect(period.start).toBe(day)
        expect(period.end >= day).toBe(true)
        expect(periodAt(cycles, 'eat', period.end)).toEqual(period)
        day = addDays(period.end, 1)
      }
      const before = [cycles, await db.budgets.toArray()]
      await restoreBackup(db, await readBackup((await createBackup(db, 'test', at(today))).text))
      expect([await db.budgetCycles.toArray(), await db.budgets.toArray()]).toEqual(before)
    }), { numRuns: 60 })
  }, 60_000)
})

describe('旧版共用一个周期的账本', () => {
  const cycles = [
    { id: 'c1', kind: 'week', startDay: 1, effectiveFrom: MONDAY },
    { id: 'c2', kind: 'month', startDay: 28, effectiveFrom: '2027-01-28' },
  ]
  const both = [
    { id: 'b1', scope: 'eat', effectiveFrom: MONDAY, baseSen: 10000 },
    { id: 'b2', scope: 'play', effectiveFrom: MONDAY, baseSen: 20000 },
    { id: 'b3', scope: 'eat', effectiveFrom: '2027-01-28', baseSen: 50000 },
    { id: 'b4', scope: 'play', effectiveFrom: '2027-01-28', baseSen: null },
  ]
  const onlyEat = both.map((b) => (b.scope === 'play' ? { ...b, baseSen: null } : b))
  const expectSplit = async (target: LedgerDB) => {
    expect((await target.budgetCycles.orderBy('id').toArray()).map((c) => [c.id, c.scope, c.kind, c.startDay, c.effectiveFrom])).toEqual([
      ['c1-eat', 'eat', 'week', 1, MONDAY], ['c1-play', 'play', 'week', 1, MONDAY],
      ['c2-eat', 'eat', 'month', 28, '2027-01-28'], ['c2-play', 'play', 'month', 28, '2027-01-28'],
    ])
    expect(await target.budgets.orderBy('id').toArray()).toEqual(both.map((b) => ({ ...b, currency: 'MYR' })))
  }

  it.each([['两个都设了', both, 4], ['只设了吃', onlyEat, 2]] as const)('打开后各有一份，额度和记录不变：%s', async (_, budgets, count) => {
    await spend(80, MONDAY)
    const name = `t-${Math.random()}`
    const old = new Dexie(name)
    old.version(3).stores({
      accounts: 'id, &name, sortOrder', categories: 'id, &[kind+name], sortOrder',
      transactions: 'id, date, accountId, toAccountId, categoryId, tripId, personId, splitExpenseId, originalTransactionId, parentTransferId, deletedAt',
      people: 'id, &name', trips: 'id, &name', budgetCycles: 'id, &effectiveFrom',
      budgets: 'id, &[scope+effectiveFrom]', settings: 'id',
      drive: 'id', photos: 'id, uploadedTo', photoFiles: 'id',
    })
    await old.table('settings').add(defaultSettings)
    for (const table of ['accounts', 'categories', 'transactions']) await old.table(table).bulkAdd(await db.table(table).toArray())
    await old.table('budgetCycles').bulkAdd(cycles)
    await old.table('budgets').bulkAdd([...budgets])
    old.close()

    const upgraded = new LedgerDB(name)
    expect(await upgraded.transactions.toArray()).toEqual(await db.transactions.toArray())
    expect(await upgraded.accounts.toArray()).toEqual(await db.accounts.toArray())
    expect(await upgraded.budgetCycles.count()).toBe(count)
    if (count === 4) await expectSplit(upgraded)
    await upgraded.delete()
  })

  it('旧备份能恢复，结果和升级一样', async () => {
    const file = JSON.parse(await readFile('tests/fixtures/backup-format-2.json', 'utf8'))
    Object.assign(file.data, { budgetCycles: cycles, budgets: both })
    file.checksum = createHash('sha256').update(JSON.stringify(file.data)).digest('hex')
    await restoreBackup(db, await readBackup(JSON.stringify(file)))
    await expectSplit(db)
  })
})

it('第 3 版格式的备份永远能恢复', async () => {
  await restoreBackup(db, await readBackup(await readFile('tests/fixtures/backup-format-3.json', 'utf8')))
  expect(await history('2027-01-11')).toEqual([[MONDAY, 100, 0, 100, 80, 20], ['2027-01-11', 100, 20, 120, 0, 120]])
  expect(await history('2027-01-11', 'play')).toEqual([['2027-01-01', 200, 0, 200, 30, 170]])
})

it('备份里的周期不合理时拒绝恢复', async () => {
  await db.budgetCycles.add({ id: 'c', currency: 'MYR', scope: 'eat', kind: 'week', startDay: 8, effectiveFrom: MONDAY })
  await expect(createBackup(db, 'test', at(MONDAY)).then((backup) => readBackup(backup.text))).rejects.toThrow('损坏')
})

it('80% 和 100% 的边界，用整数比较', () => {
  const level = (usedSen: number, limitSen = 10000) => budgetLevel({ limitSen, usedSen })
  expect([level(7999), level(8000), level(9999), level(10000), level(10001)]).toEqual([0, 1, 1, 2, 2])
  expect([level(9599, 12000), level(9600, 12000)]).toEqual([0, 1])
  expect([level(0, 1), level(0, 0)]).toEqual([0, 2])
})
