import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { archiveAccount, createAccount, setUpAccounts, updateAccount } from '../../src/actions/accounts'
import { closeBudget, setBudget } from '../../src/actions/budgets'
import { createDebt, createRepay, updateDebt, updateRepay } from '../../src/actions/debts'
import { reconcileAccount } from '../../src/actions/reconcile'
import { createRefund } from '../../src/actions/refunds'
import { setMainCurrency } from '../../src/actions/settings'
import { createEntry, createSplitEntry, restoreTransaction, trashTransaction, updateEntry, type EntryInput } from '../../src/actions/transactions'
import { createTransfer, updateTransfer } from '../../src/actions/transfers'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import { createCsv } from '../../src/backup/csv'
import { checkLedgerData, type LedgerData } from '../../src/backup/schema'
import { LedgerDB } from '../../src/db/db'
import { currentBudgets } from '../../src/domain/budget'
import { debtsOf, debtTotals } from '../../src/domain/debts'
import { accountBalances, disposableTotal, expenseTotals, monthSummary } from '../../src/domain/ledger'
import { formatAmount, formatMoney } from '../../src/domain/money'
import { categoryTotals, EMPTY_FILTERS, filterTransactions } from '../../src/domain/stats'

const NOW = Date.parse('2027-01-20T04:00:00Z')
const TODAY = '2027-01-20'

let db: LedgerDB
const extra: { delete: () => Promise<void> }[] = []
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  db = new LedgerDB(`t-${Math.random()}`)
  const add = (id: string, name: string, openingBalanceSen: number, currency: 'MYR' | 'TWD') =>
    createAccount(db, id, { name, openingBalanceSen, openingDate: '2027-01-01', includeInDisposable: true, color: '', currency }, NOW)
  await add('tng', 'TNG', 6000, 'MYR')
  await add('cash', '现金', 10000, 'MYR')
  await add('ntd', '台币现金', 50000, 'TWD')
})
afterEach(async () => {
  vi.restoreAllMocks()
  for (const each of [db, ...extra.splice(0)]) await each.delete()
})

const spend = (changes: Partial<EntryInput> = {}): EntryInput => ({
  type: 'expense', amountSen: 20000, date: TODAY, accountId: 'ntd', categoryId: 'expense-eat',
  isOuting: false, tripName: '', note: '', ...changes,
})
const all = () => db.transactions.toArray()
const balance = async (id: string) => accountBalances(await db.accounts.toArray(), await all()).get(id)
const byId = async () => new Map((await all()).map((t) => [t.id, t]))
const debt = async (id: string) => debtsOf(await all(), TODAY).find((d) => d.tx.id === id)!

it('金额带各自的符号；台币没有小数时不显示 .00', () => {
  expect([formatMoney(21000, 'MYR'), formatMoney(-500, 'MYR')]).toEqual(['RM210.00', '-RM5.00'])
  expect([formatMoney(300000, 'TWD'), formatMoney(-1250, 'TWD')]).toEqual(['NT$3,000', '-NT$12.50'])
  expect([formatMoney(100, 'CNY'), formatMoney(100, 'SGD')]).toEqual(['¥1.00', 'S$1.00'])
  expect([formatAmount(20000, 'TWD'), formatAmount(20000, 'MYR')]).toEqual(['200', '200.00'])
})

it('可支配总额按货币分开，不会相加', async () => {
  const accounts = await db.accounts.toArray()
  const balances = accountBalances(accounts, [])
  expect(disposableTotal(accounts, balances, 'MYR')).toBe(16000)
  expect(disposableTotal(accounts, balances, 'TWD')).toBe(50000)
  expect(disposableTotal(accounts, balances, 'CNY')).toBe(0)
})

describe('账户的货币', () => {
  const input = { name: '台币现金', openingBalanceSen: 50000, openingDate: '2027-01-01', includeInDisposable: true, color: '' }
  it('没有记录时可以改，有记录后不能改，但仍可改名', async () => {
    await updateAccount(db, 'ntd', { ...input, currency: 'CNY' }, NOW)
    expect((await db.accounts.get('ntd'))!.currency).toBe('CNY')
    await updateAccount(db, 'ntd', { ...input, currency: 'TWD' }, NOW)
    await createEntry(db, 'e', spend(), NOW)
    await expect(updateAccount(db, 'ntd', { ...input, currency: 'MYR' }, NOW)).rejects.toThrow('货币')
    await updateAccount(db, 'ntd', { ...input, name: '钱包', currency: 'TWD' }, NOW)
    expect(await db.accounts.get('ntd')).toMatchObject({ name: '钱包', currency: 'TWD' })
  })
  it('首次设置：选主要货币，账户默认跟着它，也可以个别不同', async () => {
    const fresh = new LedgerDB(`t-${Math.random()}`)
    extra.push(fresh)
    await setUpAccounts(fresh, [{ name: '悠游卡', openingBalanceSen: 0 }, { name: 'TNG', openingBalanceSen: 0, currency: 'MYR' }], NOW, 'TWD')
    expect((await fresh.accounts.orderBy('sortOrder').toArray()).map((a) => a.currency)).toEqual(['TWD', 'MYR'])
    expect((await fresh.settings.get('main'))!.mainCurrency).toBe('TWD')
  })
  it('归档提示用账户自己的货币', async () => {
    await expect(archiveAccount(db, 'ntd', NOW)).rejects.toThrow('NT$500')
  })
})

describe('换钱用转账', () => {
  const swap = { amountSen: 10000, feeSen: 0, date: TODAY, accountId: 'cash', toAccountId: 'ntd', note: '' }
  it('RM100 换到 NT$700：两边各按自己的数字变动，不算收支；手续费用转出的货币', async () => {
    await createTransfer(db, 't', { ...swap, feeSen: 200, toAmountSen: 70000 }, NOW)
    expect([await balance('cash'), await balance('ntd')]).toEqual([-200, 120000])
    expect(monthSummary(await all(), '2027-01', 'MYR')).toEqual({ expenseSen: 200, incomeSen: 0 })
    expect(monthSummary(await all(), '2027-01', 'TWD')).toEqual({ expenseSen: 0, incomeSen: 0 })
  })
  it('不同货币一定要填收到多少', async () => {
    await expect(createTransfer(db, 't', swap, NOW)).rejects.toThrow('收到')
    await expect(createTransfer(db, 't', { ...swap, toAmountSen: 0 }, NOW)).rejects.toThrow('收到')
    expect(await db.transactions.count()).toBe(0)
  })
  it('改成同一种货币的账户后，不留下旧的另一个数字', async () => {
    await createTransfer(db, 't', { ...swap, toAmountSen: 70000 }, NOW)
    await updateTransfer(db, 't', { ...swap, toAccountId: 'tng', toAmountSen: 70000 }, NOW)
    expect([await balance('tng'), await balance('ntd')]).toEqual([16000, 50000])
    expect((await db.transactions.get('t'))!.counterSen).toBeNull()
  })
  it('只改收到的数字也会生效；其中一边已归档时不能改', async () => {
    await createTransfer(db, 't', { ...swap, toAmountSen: 70000 }, NOW)
    await updateTransfer(db, 't', { ...swap, toAmountSen: 71000 }, NOW)
    expect(await balance('ntd')).toBe(121000)
    await archiveAccount(db, 'cash', NOW)
    await expect(updateTransfer(db, 't', { ...swap, toAmountSen: 72000 }, NOW)).rejects.toThrow('归档')
  })
})

describe('外币支出、统计和预算', () => {
  it('台币支出不占 RM 预算，统计按货币分开', async () => {
    await setBudget(db, 'eat', { kind: 'week', startDay: 1 }, 10000, NOW)
    await createEntry(db, 'nt', spend({ isOuting: false }), NOW)
    await createEntry(db, 'rm', spend({ accountId: 'tng', amountSen: 1200 }), NOW)
    const settings = (await db.settings.get('main'))!
    const data = {
      transactions: await all(), transactionById: await byId(), mainCurrency: settings.mainCurrency,
      categoryById: new Map((await db.categories.toArray()).map((c) => [c.id, c])),
      budgets: await db.budgets.toArray(), budgetCycles: await db.budgetCycles.toArray(),
    }
    expect(currentBudgets(data, TODAY).eat).toMatchObject({ usedSen: 1200, leftSen: 8800 })
    expect(monthSummary(await all(), '2027-01', 'TWD').expenseSen).toBe(20000)
    expect(monthSummary(await all(), '2027-01', 'MYR').expenseSen).toBe(1200)
    expect(categoryTotals(await all(), 'expense', await byId(), 'TWD')).toEqual([{ categoryId: 'expense-eat', sen: 20000, share: 1 }])
    expect(expenseTotals(await all(), 'MYR')).toEqual([['MYR', 1200], ['TWD', 20000]])
    expect(expenseTotals(await all(), 'TWD')).toEqual([['TWD', 20000], ['MYR', 1200]])
  })
  it('换主要货币：旧账不变，预算重新设；换回来时原来的预算还在', async () => {
    const budgets = async () => {
      const { mainCurrency } = (await db.settings.get('main'))!
      return currentBudgets({
        transactions: await all(), transactionById: await byId(), mainCurrency,
        categoryById: new Map((await db.categories.toArray()).map((c) => [c.id, c])),
        budgets: await db.budgets.toArray(), budgetCycles: await db.budgetCycles.toArray(),
      }, TODAY).eat
    }
    const weekly = { kind: 'week', startDay: 1 } as const
    await setBudget(db, 'eat', weekly, 10000, NOW)
    await createEntry(db, 'nt', spend(), NOW)
    const before = await all()
    await setMainCurrency(db, 'TWD', NOW)
    expect(await budgets()).toBeNull()
    expect(await all()).toEqual(before)
    await setBudget(db, 'eat', weekly, 200000, NOW)
    expect(await budgets()).toMatchObject({ baseSen: 200000, usedSen: 20000 })
    await closeBudget(db, 'eat', NOW)
    expect(await budgets()).toBeNull()
    await setMainCurrency(db, 'MYR', NOW)
    expect(await budgets()).toMatchObject({ baseSen: 10000, usedSen: 0 })
  })
  it('筛选货币：换钱的两边都找得到', async () => {
    await createEntry(db, 'nt', spend(), NOW)
    await createEntry(db, 'rm', spend({ accountId: 'tng' }), NOW)
    await createTransfer(db, 't', { amountSen: 100, feeSen: 0, date: TODAY, accountId: 'tng', toAccountId: 'ntd', note: '', toAmountSen: 700 }, NOW)
    const accounts = new Map((await db.accounts.toArray()).map((a) => [a.id, a]))
    const none = () => undefined
    const names = { account: none, category: none, trip: none, person: none, currency: (id: string | null) => accounts.get(id ?? '')?.currency }
    const find = async (currency: string) =>
      filterTransactions(await all(), { ...EMPTY_FILTERS, currency }, await byId(), names).map((t) => t.id).sort()
    expect(await find('TWD')).toEqual(['nt', 't'])
    expect(await find('MYR')).toEqual(['rm', 't'])
  })
  it('对账的差额用账户的货币', async () => {
    await reconcileAccount(db, 'a', 'ntd', 40000, NOW)
    expect(await db.transactions.get('a')).toMatchObject({ amountSen: -10000, currency: 'TWD' })
  })
})

describe('退款', () => {
  it('只能退到同一种货币的账户', async () => {
    await createEntry(db, 'e', spend(), NOW)
    const refund = { amountSen: 5000, date: TODAY, accountId: 'tng', note: '' }
    await expect(createRefund(db, 'r', 'e', refund, NOW)).rejects.toThrow('台币')
    await createRefund(db, 'r', 'e', { ...refund, accountId: 'ntd' }, NOW)
    expect(monthSummary(await all(), '2027-01', 'TWD').expenseSen).toBe(15000)
    await expect(updateEntry(db, 'e', spend({ accountId: 'tng' }), NOW)).rejects.toThrow('货币')
  })
  it('退款在回收站时原支出换了货币，就不能恢复那笔退款，备份仍然可以恢复', async () => {
    await createEntry(db, 'e', spend(), NOW)
    await createRefund(db, 'r', 'e', { amountSen: 5000, date: TODAY, accountId: 'ntd', note: '' }, NOW)
    await trashTransaction(db, 'r', NOW)
    await updateEntry(db, 'e', spend({ accountId: 'tng' }), NOW)
    await expect(restoreTransaction(db, 'r', NOW)).rejects.toThrow('货币')
    await readBackup((await createBackup(db, 'test', NOW)).text)
  })
})

describe('外币欠款', () => {
  const repay = { amountSen: 4200, date: TODAY, accountId: 'tng', note: '' }
  beforeEach(() => createEntry(db, 'd', spend({ amountSen: 30000, payerName: '阿明', currency: 'TWD' }), NOW))

  it('朋友帮我付 NT$300：按台币记欠款，账户不变', async () => {
    expect(await debt('d')).toMatchObject({ leftSen: 30000, owedToMe: false })
    const debts = debtsOf(await all(), TODAY)
    expect([debtTotals(debts, 'TWD').iOweSen, debtTotals(debts, 'MYR').iOweSen]).toEqual([30000, 0])
    expect(await balance('ntd')).toBe(50000)
  })
  it('用 RM 还：自己填还了 RM28、抵掉 NT$200，还剩 NT$100', async () => {
    await createRepay(db, 'r', 'd', { ...repay, amountSen: 2800, settledSen: 20000 }, NOW)
    expect(await debt('d')).toMatchObject({ paidSen: 20000, leftSen: 10000 })
    expect(await balance('tng')).toBe(3200)
    await expect(createRepay(db, 'r2', 'd', { ...repay, settledSen: 10001 }, NOW)).rejects.toThrow('NT$100')
    await updateRepay(db, 'r', { ...repay, amountSen: 2800, settledSen: 30000 }, NOW)
    expect((await debt('d')).leftSen).toBe(0)
  })
  it('不同货币要填抵掉多少；同一种货币不用', async () => {
    await expect(createRepay(db, 'r', 'd', repay, NOW)).rejects.toThrow('抵掉')
    await createRepay(db, 'r', 'd', { ...repay, accountId: 'ntd', amountSen: 30000 }, NOW)
    expect((await debt('d')).leftSen).toBe(0)
    expect((await db.transactions.get('r'))!.counterSen).toBeNull()
  })
  it('还过钱后不能换货币；还款删除后换了货币，就不能恢复那笔还款', async () => {
    await createRepay(db, 'r', 'd', { ...repay, settledSen: 30000 }, NOW)
    const inRm = spend({ amountSen: 30000, payerName: '阿明', currency: 'MYR' })
    await expect(updateEntry(db, 'd', inRm, NOW)).rejects.toThrow('货币')
    await trashTransaction(db, 'r', NOW)
    await updateEntry(db, 'd', inRm, NOW)
    await expect(restoreTransaction(db, 'r', NOW)).rejects.toThrow('货币')
    await readBackup((await createBackup(db, 'test', NOW)).text)
  })
  it('朋友欠我也一样，改账户不能改到另一种货币', async () => {
    const lend = { type: 'lend' as const, personName: '小美', amountSen: 10000, date: TODAY, accountId: 'ntd', note: '' }
    await createDebt(db, 'l', lend, NOW)
    await createRepay(db, 'r', 'l', { ...repay, amountSen: 1400, settledSen: 10000 }, NOW)
    expect([await balance('tng'), await balance('ntd'), (await debt('l')).leftSen]).toEqual([7400, 40000, 0])
    await expect(updateDebt(db, 'l', { ...lend, accountId: 'tng' }, NOW)).rejects.toThrow('货币')
  })
  it('账单里朋友的份跟着付款账户的货币', async () => {
    await createSplitEntry(db, 's', spend(), [{ personName: '小美', amountSen: 5000 }], NOW)
    expect((await all()).filter((t) => t.id === 's' || t.splitExpenseId === 's').map((t) => t.currency)).toEqual(['TWD', 'TWD'])
  })
})

describe('备份和旧账', () => {
  const mixed = async () => {
    await setBudget(db, 'eat', { kind: 'week', startDay: 1 }, 10000, NOW)
    await setMainCurrency(db, 'TWD', NOW)
    await setBudget(db, 'eat', { kind: 'week', startDay: 1 }, 200000, NOW)
    await createEntry(db, 'd', spend({ amountSen: 30000, payerName: '阿明', currency: 'TWD' }), NOW)
    await createRepay(db, 'r', 'd', { amountSen: 4200, settledSen: 30000, date: TODAY, accountId: 'tng', note: '' }, NOW + 1)
    await createTransfer(db, 't', { amountSen: 1000, toAmountSen: 7000, feeSen: 0, date: TODAY, accountId: 'tng', toAccountId: 'ntd', note: '' }, NOW + 2)
  }
  it('多币种的账备份再恢复，完全一致', async () => {
    await mixed()
    const phone = new LedgerDB(`t-${Math.random()}`)
    extra.push(phone)
    await restoreBackup(phone, await readBackup((await createBackup(db, 'test', NOW)).text))
    for (const name of ['accounts', 'transactions', 'budgets', 'budgetCycles']) {
      expect(await phone.table(name).toArray()).toEqual(await db.table(name).toArray())
    }
    expect((await phone.settings.get('main'))!.mainCurrency).toBe('TWD')
  })
  it.each([1, 2, 3])('第 %i 版格式的旧备份：全部是 RM，余额不变', async (format) => {
    const text = await readFile(`tests/fixtures/backup-format-${format}.json`, 'utf8')
    const raw = JSON.parse(text).data
    const { data } = await readBackup(text)
    expect(data.settings.mainCurrency).toBe('MYR')
    for (const rows of [data.accounts, data.transactions, data.budgets, data.budgetCycles]) {
      expect(rows.every((r) => r.currency === 'MYR')).toBe(true)
    }
    expect(data.transactions.every((t) => t.counterSen === null)).toBe(true)
    expect([...accountBalances(data.accounts, data.transactions)]).toEqual([...accountBalances(raw.accounts, raw.transactions)])
  })
  it('第 4 版格式的备份永远能恢复', async () => {
    const { data } = await readBackup(await readFile('tests/fixtures/backup-format-4.json', 'utf8'))
    await restoreBackup(db, { channel: 'test', exportedAt: NOW, data })
    expect([await balance('tng'), await balance('ntd')]).toEqual([7100, 100000])
    expect(await debt('friend')).toMatchObject({ paidSen: 20000, leftSen: 10000 })
    expect(data.settings.mainCurrency).toBe('TWD')
    expect(data.budgets.map((b) => [b.currency, b.baseSen]).sort()).toEqual([['MYR', 10000], ['TWD', 200000]])
  })
  it('手机里 1.2.1 的账本打开后自动升级，记录一笔不少', async () => {
    const { data } = JSON.parse(await readFile('tests/fixtures/backup-format-3.json', 'utf8'))
    const name = `t-${Math.random()}`
    const old = new Dexie(name)
    old.version(4).stores({
      accounts: 'id, &name, sortOrder', categories: 'id, &[kind+name], sortOrder',
      transactions: 'id, date, accountId, toAccountId, categoryId, tripId, personId, splitExpenseId, originalTransactionId, parentTransferId, deletedAt',
      people: 'id, &name', trips: 'id, &name', budgetCycles: 'id, &[scope+effectiveFrom]',
      budgets: 'id, &[scope+effectiveFrom]', settings: 'id', drive: 'id', photos: 'id, uploadedTo', photoFiles: 'id',
    })
    const { settings, ...tables } = data
    for (const [table, rows] of Object.entries(tables)) await old.table(table).bulkAdd(rows as object[])
    await old.table('settings').add(settings)
    old.close()

    const upgraded = new LedgerDB(name)
    extra.push(upgraded)
    const strip = ({ currency, counterSen, ...rest }: Record<string, unknown>) => rest
    for (const table of ['accounts', 'transactions', 'budgets', 'budgetCycles']) {
      const rows = await upgraded.table(table).toArray()
      expect(rows.every((r) => r.currency === 'MYR')).toBe(true)
      const sorted = (list: any[]) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1))
      expect(sorted(rows).map(strip)).toEqual(sorted(tables[table]))
    }
    expect(await upgraded.settings.get('main')).toEqual({ ...settings, mainCurrency: 'MYR' })
    await readBackup((await createBackup(upgraded, 'test', NOW)).text)
  })
  it.each<[string, (d: LedgerData) => void]>([
    ['记录和账户的货币不同', (d) => { d.transactions.find((t) => t.id === 't')!.currency = 'TWD' }],
    ['换钱少了收到的数字', (d) => { d.transactions.find((t) => t.id === 't')!.counterSen = null }],
    ['还款少了抵掉的数字', (d) => { d.transactions.find((t) => t.id === 'r')!.counterSen = null }],
    ['抵掉的超过欠款', (d) => { d.transactions.find((t) => t.id === 'r')!.counterSen = 30001 }],
    ['支出多了另一个数字', (d) => { d.transactions.find((t) => t.id === 'd')!.counterSen = 1 }],
    ['不认识的货币', (d) => { (d.accounts[0] as { currency: string }).currency = 'USD' }],
  ])('拒绝：%s', async (_, damage) => {
    await mixed()
    const { data } = await readBackup((await createBackup(db, 'test', NOW)).text)
    expect(() => checkLedgerData(data)).not.toThrow()
    damage(data)
    expect(() => checkLedgerData(data)).toThrow()
  })
  it('CSV 写明货币，换钱和还款写出另一边的数字', async () => {
    await mixed()
    const lines = createCsv((await readBackup((await createBackup(db, 'test', NOW)).text)).data).split('\r\n')
    expect(lines[0]).toBe('\uFEFF日期,类型,金额,货币,分类,账户,转入账户,出去玩,出行,朋友,备注,收到或抵掉的金额,收到或抵掉的货币')
    expect(lines).toContain('2027-01-20,转账,10.00,马币,,TNG,台币现金,,,,,70.00,台币')
    expect(lines).toContain('2027-01-20,还款,42.00,马币,,TNG,,,,阿明,,300.00,台币')
    expect(lines).toContain('2027-01-20,支出,300.00,台币,吃,,,,,阿明,,,')
  })
})
