import 'fake-indexeddb/auto'
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { archiveAccount, createAccount } from '../../src/actions/accounts'
import { RuleError } from '../../src/actions/core'
import { createDebt, createRepay, setForgiven, updateDebt, updateRepay, type DebtInput, type RepayInput } from '../../src/actions/debts'
import { deletePerson, renamePerson } from '../../src/actions/people'
import { createRefund } from '../../src/actions/refunds'
import {
  createEntry, createSplitEntry, purgeTransaction, restoreTransaction, trashTransaction, updateEntry, type EntryInput,
} from '../../src/actions/transactions'
import { createTransfer } from '../../src/actions/transfers'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import { LedgerDB } from '../../src/db/db'
import { debtsOf, debtTotals } from '../../src/domain/debts'
import { accountBalances, disposableTotal, monthSummary } from '../../src/domain/ledger'

const NOW = Date.parse('2027-01-20T04:00:00Z')
const TODAY = '2027-01-20'

let db: LedgerDB
beforeEach(async () => {
  db = new LedgerDB(`t-${Math.random()}`)
  const add = (id: string, name: string, openingBalanceSen: number) =>
    createAccount(db, id, { name, openingBalanceSen, openingDate: '2027-01-01', includeInDisposable: true, color: '' }, NOW)
  await add('tng', 'TNG', 6000)
  await add('grab', 'Grab', 5000)
  await add('cash', '现金', 10000)
})
afterEach(() => db.delete())

const spend = (changes: Partial<EntryInput> = {}): EntryInput => ({
  type: 'expense', amountSen: 3000, date: TODAY, accountId: 'cash', categoryId: 'expense-eat',
  isOuting: false, tripName: '', note: '', ...changes,
})
const debt = (changes: Partial<DebtInput> = {}): DebtInput =>
  ({ type: 'lend', personName: '阿明', amountSen: 6000, date: TODAY, accountId: 'cash', note: '', ...changes })
const repay = (changes: Partial<RepayInput> = {}): RepayInput =>
  ({ amountSen: 2000, date: TODAY, accountId: 'tng', note: '', ...changes })

const all = () => db.transactions.toArray()
const balances = async () => accountBalances(await db.accounts.toArray(), await all())
const find = async (id: string) => debtsOf(await all(), TODAY).find((d) => d.tx.id === id)!
/** TNG、Grab、现金、总额、朋友欠我、我欠朋友。 */
async function row() {
  const b = await balances()
  const totals = debtTotals(debtsOf(await all(), TODAY), 'MYR')
  return [b.get('tng'), b.get('grab'), b.get('cash'), disposableTotal(await db.accounts.toArray(), b, 'MYR'),
    totals.owedToMeSen, totals.iOweSen]
}

it('SPEC 6.2 完整算例，每一步都相同', async () => {
  await createDebt(db, 'a', debt({ type: 'borrow', personName: '小美', amountSen: 5000 }), NOW)
  expect(await row()).toEqual([6000, 5000, 15000, 26000, 0, 5000])
  await createDebt(db, 'b', debt({ accountId: 'tng', amountSen: 5000 }), NOW)
  expect(await row()).toEqual([1000, 5000, 15000, 21000, 5000, 5000])
  await createSplitEntry(db, 'c', spend({ amountSen: 10000 }), [{ personName: '阿明', amountSen: 6000 }], NOW)
  expect(await row()).toEqual([1000, 5000, 5000, 11000, 11000, 5000])
  await createRepay(db, 'd', 'b', repay({ amountSen: 5000, accountId: 'cash' }), NOW)
  expect(await row()).toEqual([1000, 5000, 10000, 16000, 6000, 5000])
  const share = (await all()).find((t) => t.splitExpenseId === 'c')!
  await createRepay(db, 'e', share.id, repay(), NOW)
  expect(await row()).toEqual([3000, 5000, 10000, 18000, 4000, 5000])
  await createRepay(db, 'f', 'a', repay({ amountSen: 5000, accountId: 'cash' }), NOW)
  expect(await row()).toEqual([3000, 5000, 5000, 13000, 4000, 0])
  await createEntry(db, 'g', spend({ payerName: '小美' }), NOW)
  expect(await row()).toEqual([3000, 5000, 5000, 13000, 4000, 3000])
  expect(monthSummary(await all(), '2027-01', 'MYR')).toEqual({ expenseSen: 7000, incomeSen: 0 })
  await createRepay(db, 'h', 'g', repay({ amountSen: 3000 }), NOW)
  expect(await row()).toEqual([0, 5000, 5000, 10000, 4000, 0])
  expect(monthSummary(await all(), '2027-01', 'MYR')).toEqual({ expenseSen: 7000, incomeSen: 0 })
})

describe('欠款和还款', () => {
  beforeEach(() => createDebt(db, 'd', debt({ date: '2027-01-10' }), NOW))

  it('可以分次还，不能超额，不能早于欠款', async () => {
    expect((await find('d')).days).toBe(10)
    await createRepay(db, 'r1', 'd', repay(), NOW)
    await expect(createRepay(db, 'r2', 'd', repay({ amountSen: 4001 }), NOW)).rejects.toThrow('最多还能还 RM40.00')
    await expect(createRepay(db, 'r2', 'd', repay({ date: '2027-01-09' }), NOW)).rejects.toThrow('早于')
    await createRepay(db, 'r2', 'd', repay({ amountSen: 4000 }), NOW)
    expect((await find('d')).leftSen).toBe(0)
    await expect(createRepay(db, 'r3', 'd', repay({ amountSen: 1 }), NOW)).rejects.toThrow('还清')
    await expect(updateRepay(db, 'r1', repay({ amountSen: 2001 }), NOW)).rejects.toThrow('最多还能还 RM20.00')
  })

  it('同时提交两笔还款也不会超额', async () => {
    const results = await Promise.allSettled(['r1', 'r2'].map((id) => createRepay(db, id, 'd', repay({ amountSen: 4000 }), NOW)))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  })

  it('有还款时，欠款不能改低、改晚、换人或删除；删除还款后恢复未结清', async () => {
    await createRepay(db, 'r', 'd', repay({ date: '2027-01-15' }), NOW)
    const change = (changes: Partial<DebtInput>) => updateDebt(db, 'd', debt({ date: '2027-01-10', ...changes }), NOW)
    await expect(change({ amountSen: 1999 })).rejects.toThrow('已经还了 RM20.00')
    await expect(change({ date: '2027-01-16' })).rejects.toThrow('晚于还款')
    await expect(change({ personName: '小美' })).rejects.toThrow('换人')
    expect(await db.people.count()).toBe(1)
    await expect(trashTransaction(db, 'd', NOW)).rejects.toThrow('先删除还款')
    await change({ amountSen: 2000 })
    expect((await find('d')).leftSen).toBe(0)
    await trashTransaction(db, 'r', NOW)
    expect((await find('d')).leftSen).toBe(2000)
    await createRepay(db, 'r2', 'd', repay(), NOW)
    await expect(restoreTransaction(db, 'r', NOW)).rejects.toThrow('还清')
  })

  it('欠款在回收站时不能恢复还款；清除欠款时还款一并清除', async () => {
    await createRepay(db, 'r', 'd', repay(), NOW)
    await trashTransaction(db, 'r', NOW)
    await trashTransaction(db, 'd', NOW)
    await expect(restoreTransaction(db, 'r', NOW)).rejects.toThrow('先恢复')
    await purgeTransaction(db, 'd', NOW)
    expect(await db.transactions.count()).toBe(0)
  })

  it('不用还了：余额和统计不变，要先撤销才能再还款', async () => {
    await createRepay(db, 'r', 'd', repay(), NOW)
    const before = await row()
    await setForgiven(db, 'd', true, NOW)
    expect((await row()).slice(0, 4)).toEqual(before.slice(0, 4))
    expect((await find('d')).leftSen).toBe(0)
    await expect(createRepay(db, 'r2', 'd', repay(), NOW)).rejects.toThrow('撤销')
    await expect(updateRepay(db, 'r', repay({ amountSen: 1 }), NOW)).rejects.toThrow('撤销')
    await setForgiven(db, 'd', false, NOW)
    expect(await row()).toEqual(before)
    await createRepay(db, 'r2', 'd', repay({ amountSen: 4000 }), NOW)
    await expect(setForgiven(db, 'd', true, NOW)).rejects.toThrow('还清')
  })

  it('归档账户里的旧欠款，可以还进别的账户', async () => {
    await createTransfer(db, 't', { amountSen: 4000, feeSen: 0, date: TODAY, accountId: 'cash', toAccountId: 'grab', note: '' }, NOW)
    await archiveAccount(db, 'cash', NOW)
    await expect(createRepay(db, 'r', 'd', repay({ accountId: 'cash' }), NOW)).rejects.toThrow('归档')
    await createRepay(db, 'r', 'd', repay({ amountSen: 6000 }), NOW)
    expect(await row()).toEqual([12000, 9000, 0, 21000, 0, 0])
    await expect(trashTransaction(db, 'd', NOW)).rejects.toThrow()
  })

  it('不是欠款的记录不能记还款', async () => {
    await createEntry(db, 'e', spend(), NOW)
    await expect(createRepay(db, 'r', 'e', repay(), NOW)).rejects.toThrow('不是欠款')
    await expect(setForgiven(db, 'e', true, NOW)).rejects.toThrow('不在')
  })
})

describe('朋友帮我付', () => {
  beforeEach(() => createEntry(db, 'e', spend({ payerName: ' 阿明 ' }), NOW))

  it('账户不变，算支出；改金额时欠款一起变', async () => {
    expect(await row()).toEqual([6000, 5000, 10000, 21000, 0, 3000])
    await updateEntry(db, 'e', spend({ payerName: '阿明', amountSen: 2500 }), NOW)
    expect(await row()).toEqual([6000, 5000, 10000, 21000, 0, 2500])
    expect(monthSummary(await all(), '2027-01', 'MYR').expenseSen).toBe(2500)
    expect(await db.settings.get('main')).toMatchObject({ lastExpenseAccountId: null })
  })

  it('没还过可以改成自己付，还过就不行', async () => {
    await createRepay(db, 'r', 'e', repay({ amountSen: 1000 }), NOW)
    await expect(updateEntry(db, 'e', spend(), NOW)).rejects.toThrow('付款方式')
    await expect(updateEntry(db, 'e', spend({ payerName: '小美' }), NOW)).rejects.toThrow('付款方式')
    await trashTransaction(db, 'r', NOW)
    await updateEntry(db, 'e', spend({ payerName: '小美' }), NOW)
    await updateEntry(db, 'e', spend(), NOW)
    expect(await row()).toEqual([6000, 5000, 7000, 18000, 0, 0])
    // 这时导出的备份，仍要能恢复。
    await restoreBackup(db, await readBackup((await createBackup(db, 'test', NOW)).text))
    // 已经不是欠款，旧还款不能再恢复。
    await expect(restoreTransaction(db, 'r', NOW)).rejects.toThrow('不是欠款')
  })

  it('不用还了：支出仍在；退款进我的账户，欠款不变', async () => {
    await createRefund(db, 'f', 'e', { amountSen: 1000, date: TODAY, accountId: 'tng', note: '' }, NOW)
    expect(await row()).toEqual([7000, 5000, 10000, 22000, 0, 3000])
    await setForgiven(db, 'e', true, NOW)
    expect((await row())[5]).toBe(0)
    expect(monthSummary(await all(), '2027-01', 'MYR').expenseSen).toBe(2000)
    // 改成自己付以后，「不用还了」不会留着。
    await updateEntry(db, 'e', spend(), NOW)
    expect(await db.transactions.get('e')).toMatchObject({ personId: null, forgivenAt: null })
  })
})

describe('账单有朋友的份', () => {
  const shares = [{ personName: '阿明', amountSen: 6000 }, { personName: '小美', amountSen: 1000 }]

  it('自己的份算支出，账户减少整张账单，几笔互相独立', async () => {
    await createSplitEntry(db, 'e', spend({ amountSen: 10000 }), shares, NOW)
    await createSplitEntry(db, 'e', spend({ amountSen: 10000 }), shares, NOW)
    expect(await row()).toEqual([6000, 5000, 0, 11000, 7000, 0])
    expect(monthSummary(await all(), '2027-01', 'MYR').expenseSen).toBe(3000)
    await trashTransaction(db, 'e', NOW)
    expect(await row()).toEqual([6000, 5000, 3000, 14000, 7000, 0])
    await purgeTransaction(db, 'e', NOW)
    expect((await all()).map((t) => t.splitExpenseId)).toEqual([null, null])
  })

  it('拒绝超额、重复的朋友、空名字，而且什么都不留下', async () => {
    const split = (amountSen: number, people = shares) => createSplitEntry(db, 'e', spend({ amountSen }), people, NOW)
    await expect(split(7000)).rejects.toThrow('小于账单')
    await expect(split(10000, [shares[0]!, { personName: '阿明 ', amountSen: 1 }])).rejects.toThrow('两次')
    await expect(split(10000, [{ personName: ' ', amountSen: 1 }])).rejects.toThrow('朋友')
    await expect(split(10000, [])).rejects.toThrow('朋友的份')
    await expect(createSplitEntry(db, 'e', spend({ amountSen: 10000, payerName: '阿明' }), shares, NOW)).rejects.toThrow('自己付')
    expect(await db.transactions.count() + await db.people.count()).toBe(0)
  })
})

it('朋友改名后欠款跟着显示新名字；有欠款不能删除', async () => {
  await createDebt(db, 'a', debt(), NOW)
  await createDebt(db, 'b', debt({ personName: '小美' }), NOW)
  const [first, second] = [(await find('a')).personId, (await find('b')).personId]
  await expect(renamePerson(db, first, '小美', NOW)).rejects.toThrow('已经有')
  await renamePerson(db, first, '阿明哥', NOW)
  expect((await db.people.get(first))!.name).toBe('阿明哥')
  await trashTransaction(db, 'b', NOW)
  await expect(deletePerson(db, second, NOW)).rejects.toThrow('不能删除')
  await purgeTransaction(db, 'b', NOW)
  await deletePerson(db, second, NOW)
  expect(await db.people.count()).toBe(1)
})

it('随机操作后：余额、欠款都等于逐笔加减，还款从不超额，备份能完整恢复', async () => {
  const accounts = ['tng', 'grab', 'cash']
  const names = ['阿明', '小美']
  const step = fc.record({
    action: fc.constantFrom('lend', 'borrow', 'paid', 'split', 'repay', 'repay', 'repay', 'forgive', 'unforgive',
      'edit', 'edit', 'trash', 'trash', 'restore', 'restore', 'purge'),
    pick: fc.nat(), a: fc.nat(2), p: fc.nat(1), amountSen: fc.integer({ min: 2, max: 9999 }),
    date: fc.constantFrom('2026-12-31', '2027-01-15', TODAY),
  })
  await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 10, maxLength: 50 }), async (steps) => {
    await db.transactions.clear()
    await db.people.clear()
    for (const [index, s] of steps.entries()) {
      const id = `n${index}`
      const rows = await all()
      const pickFrom = (list: typeof rows) => list[s.pick % Math.max(1, list.length)]
      const target = pickFrom(rows)
      const accountId = accounts[s.a]!
      const personName = names[s.p]!
      const base = { amountSen: s.amountSen, date: s.date, accountId, note: '' }
      try {
        if (s.action === 'lend' || s.action === 'borrow') await createDebt(db, id, { ...base, type: s.action, personName }, NOW)
        else if (s.action === 'paid') await createEntry(db, id, spend({ ...base, payerName: personName }), NOW)
        else if (s.action === 'split') {
          await createSplitEntry(db, id, spend(base), [{ personName, amountSen: Math.floor(s.amountSen / 2) }], NOW)
        } else if (s.action === 'repay') {
          const original = pickFrom(rows.filter((t) => t.personId !== null))
          if (original) await createRepay(db, id, original.id, base, NOW)
        } else if (!target) continue
        else if (s.action === 'forgive' || s.action === 'unforgive') await setForgiven(db, target.id, s.action === 'forgive', NOW)
        else if (s.action === 'trash') await trashTransaction(db, target.id, NOW)
        else if (s.action === 'restore') await restoreTransaction(db, target.id, NOW)
        else if (s.action === 'purge') await purgeTransaction(db, target.id, NOW)
        else if (target.type === 'repay') await updateRepay(db, target.id, base, NOW)
        else if (target.type === 'expense') await updateEntry(db, target.id, spend({ ...base, payerName: s.pick % 3 ? personName : '' }), NOW)
        else await updateDebt(db, target.id, { ...base, type: target.type as 'lend' | 'borrow', personName }, NOW)
      } catch (error) {
        if (!(error instanceof RuleError)) throw error
      }

      const live = (await all()).filter((t) => t.deletedAt === null)
      const byId = new Map((await all()).map((t) => [t.id, t]))
      const expected = new Map([['tng', 6000], ['grab', 5000], ['cash', 10000]])
      const left = new Map<string, number>()
      for (const t of live) if (t.personId) left.set(t.id, t.amountSen)
      for (const t of live) {
        const original = t.type === 'repay' ? byId.get(t.originalTransactionId!)! : undefined
        if (original) {
          expect(original.deletedAt).toBeNull()
          expect(t.date >= original.date).toBe(true)
          left.set(original.id, left.get(original.id)! - t.amountSen)
        }
        const gain = t.type === 'borrow' || original?.type === 'lend'
        if (t.accountId && t.date >= '2027-01-01') expected.set(t.accountId, expected.get(t.accountId)! + (gain ? 1 : -1) * t.amountSen)
      }
      expect(await balances()).toEqual(expected)
      for (const d of debtsOf(live, TODAY)) {
        expect(left.get(d.tx.id)).toBeGreaterThanOrEqual(0)
        expect(d.leftSen).toBe(d.tx.forgivenAt === null ? left.get(d.tx.id) : 0)
      }
      expect(monthSummary(live, '2027-01', 'MYR').incomeSen).toBe(0)
    }
    const before = [await all(), await db.people.toArray()]
    await restoreBackup(db, await readBackup((await createBackup(db, 'test', NOW)).text))
    expect([await all(), await db.people.toArray()]).toEqual(before)
  }), { numRuns: 50 })
}, 60_000)
