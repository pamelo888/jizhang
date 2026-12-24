import 'fake-indexeddb/auto'
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAccount, deleteAccount, setUpAccounts, updateAccount, type AccountInput } from '../../src/actions/accounts'
import { archiveCategory, createCategory, deleteCategory, restoreCategory, updateCategory } from '../../src/actions/categories'
import {
  createEntry, purgeExpired, purgeTransaction, restoreTransaction, trashDaysLeft, trashTransaction, updateEntry,
  type EntryInput,
} from '../../src/actions/transactions'
import { deleteTrip, renameTrip } from '../../src/actions/trips'
import { LedgerDB } from '../../src/db/db'
import { accountBalances, disposableTotal, monthSummary } from '../../src/domain/ledger'

const NOW = Date.parse('2027-01-10T04:00:00Z')
const DAY = 86_400_000
const TODAY = '2027-01-10'

let db: LedgerDB
beforeEach(async () => {
  db = new LedgerDB(`t-${Math.random()}`)
  await setUpAccounts(db, [
    { name: 'TNG', openingBalanceSen: 6000 },
    { name: 'Grab', openingBalanceSen: 5000 },
    { name: '现金', openingBalanceSen: 10000 },
  ], NOW)
})
afterEach(() => db.delete())

const accountId = async (name: string) => (await db.accounts.where('name').equals(name).first())!.id
const entry = async (changes: Partial<EntryInput> = {}): Promise<EntryInput> => ({
  type: 'expense', amountSen: 1250, date: TODAY, accountId: await accountId('TNG'),
  categoryId: 'expense-eat', isOuting: false, tripName: '', note: '', ...changes,
})
async function state() {
  const accounts = await db.accounts.toArray()
  const transactions = await db.transactions.toArray()
  const balances = accountBalances(accounts, transactions)
  return {
    total: disposableTotal(accounts, balances),
    balance: async (name: string) => balances.get(await accountId(name)),
    month: monthSummary(transactions, '2027-01'),
  }
}

describe('SPEC 阶段 1 的验收算例', () => {
  it('210 → 记吃 12.50 → 197.50 → 删除 210 → 恢复 197.50', async () => {
    expect((await state()).total).toBe(21000)
    await createEntry(db, 'a', await entry(), NOW)
    expect((await state()).total).toBe(19750)
    expect(await (await state()).balance('TNG')).toBe(4750)
    await trashTransaction(db, 'a', NOW)
    expect((await state()).total).toBe(21000)
    expect((await state()).month.expenseSen).toBe(0)
    await restoreTransaction(db, 'a', NOW)
    expect((await state()).total).toBe(19750)
  })
})

describe('支出和收入', () => {
  it('同一张表单提交两次，只有一笔', async () => {
    const input = await entry()
    await Promise.all([createEntry(db, 'a', input, NOW), createEntry(db, 'a', input, NOW)])
    expect(await db.transactions.count()).toBe(1)
  })

  it('收入增加余额；记住上次用的账户，收支分开记', async () => {
    const [grab, cash] = [await accountId('Grab'), await accountId('现金')]
    await createEntry(db, 'a', await entry({ accountId: grab }), NOW)
    await createEntry(db, 'b', await entry({ type: 'income', accountId: cash, categoryId: 'income-salary', amountSen: 500 }), NOW)
    expect(await (await state()).balance('现金')).toBe(10500)
    expect((await state()).month).toEqual({ expenseSen: 1250, incomeSen: 500 })
    expect(await db.settings.get('main')).toMatchObject({ lastExpenseAccountId: grab, lastIncomeAccountId: cash, lastChangeAt: NOW })
  })

  it('余额不足也能保存，余额变负数', async () => {
    await createEntry(db, 'a', await entry({ amountSen: 7000 }), NOW)
    expect(await (await state()).balance('TNG')).toBe(-1000)
  })

  it('早于账户开始日期的补记，只进统计', async () => {
    await createEntry(db, 'a', await entry({ amountSen: 1000, date: '2027-01-09' }), NOW)
    expect(await (await state()).balance('TNG')).toBe(6000)
    expect((await state()).month.expenseSen).toBe(1000)
  })

  it.each<[string, Partial<EntryInput>, string]>([
    ['金额为 0', { amountSen: 0 }, '大于 0'],
    ['金额有小数仙', { amountSen: 1.5 }, '大于 0'],
    ['金额过大', { amountSen: 1_000_000_000 }, '太大'],
    ['未来日期', { date: '2027-01-11' }, '未来'],
    ['无效日期', { date: '' }, '日期'],
    ['没选分类', { categoryId: '' }, '分类'],
    ['支出用了收入分类', { categoryId: 'income-salary' }, '分类'],
    ['账户不存在', { accountId: 'x' }, '账户'],
    ['备注过长', { note: '字'.repeat(201) }, '200'],
  ])('拒绝：%s', async (_, changes, message) => {
    await expect(createEntry(db, 'a', await entry(changes), NOW)).rejects.toThrow(message)
    expect(await db.transactions.count()).toBe(0)
  })

  it('保存失败时，新出行名称也不会留下', async () => {
    const cash = await accountId('现金')
    await db.accounts.update(cash, { archivedAt: NOW })
    await expect(createEntry(db, 'a', await entry({ accountId: cash, isOuting: true, tripName: '槟城' }), NOW)).rejects.toThrow('归档')
    expect(await db.trips.count()).toBe(0)
  })

  it('不能改类型；已删除的不能改', async () => {
    await createEntry(db, 'a', await entry(), NOW)
    await expect(updateEntry(db, 'a', await entry({ type: 'income', categoryId: 'income-salary' }), NOW)).rejects.toThrow('类型')
    await trashTransaction(db, 'a', NOW)
    await expect(updateEntry(db, 'a', await entry(), NOW)).rejects.toThrow('删除')
  })

  it('修改时可以换账户、保留已停用的分类', async () => {
    await createEntry(db, 'a', await entry({ categoryId: 'expense-shopping' }), NOW)
    await archiveCategory(db, 'expense-shopping', NOW)
    await updateEntry(db, 'a', await entry({ categoryId: 'expense-shopping', accountId: await accountId('Grab'), amountSen: 100 }), NOW)
    expect(await (await state()).balance('TNG')).toBe(6000)
    expect(await (await state()).balance('Grab')).toBe(4900)
    await expect(createEntry(db, 'b', await entry({ categoryId: 'expense-shopping' }), NOW)).rejects.toThrow('停用')
  })

  it('归档账户的记录：不能改金额、删除，但能改备注', async () => {
    await createEntry(db, 'a', await entry(), NOW)
    await db.accounts.update(await accountId('TNG'), { archivedAt: NOW })
    await expect(updateEntry(db, 'a', await entry({ amountSen: 1 }), NOW)).rejects.toThrow('归档')
    await expect(updateEntry(db, 'a', await entry({ accountId: await accountId('Grab') }), NOW)).rejects.toThrow('归档')
    await expect(trashTransaction(db, 'a', NOW)).rejects.toThrow('归档')
    await updateEntry(db, 'a', await entry({ note: '午餐' }), NOW)
    expect((await db.transactions.get('a'))?.note).toBe('午餐')
  })
})

describe('出去玩和出行', () => {
  it('选「玩」自动打开；收入没有这个开关', async () => {
    await createEntry(db, 'a', await entry({ categoryId: 'expense-play' }), NOW)
    await createEntry(db, 'b', await entry({ type: 'income', categoryId: 'income-salary', isOuting: true, tripName: '槟城' }), NOW)
    expect((await db.transactions.get('a'))?.isOuting).toBe(true)
    expect(await db.transactions.get('b')).toMatchObject({ isOuting: false, tripId: null })
  })

  it('同名出行只建一个；关掉「出去玩」就不属于那趟', async () => {
    await createEntry(db, 'a', await entry({ isOuting: true, tripName: ' 槟城旅行 ' }), NOW)
    await createEntry(db, 'b', await entry({ isOuting: true, tripName: '槟城旅行' }), NOW)
    expect(await db.trips.count()).toBe(1)
    await updateEntry(db, 'b', await entry({ isOuting: false, tripName: '槟城旅行' }), NOW)
    expect((await db.transactions.get('b'))?.tripId).toBeNull()
  })

  it('改名、删除出行，支出不变', async () => {
    await createEntry(db, 'a', await entry({ isOuting: true, tripName: '槟城' }), NOW)
    await createEntry(db, 'b', await entry({ isOuting: true, tripName: '怡保' }), NOW)
    await trashTransaction(db, 'a', NOW)
    const id = (await db.transactions.get('a'))!.tripId!
    await expect(renameTrip(db, id, '怡保', NOW)).rejects.toThrow('已经有')
    await deleteTrip(db, id, NOW)
    expect(await db.transactions.get('a')).toMatchObject({ tripId: null, isOuting: true, amountSen: 1250 })
  })
})

describe('账户', () => {
  const input = (changes: Partial<AccountInput> = {}): AccountInput =>
    ({ name: 'ShopeePay', openingBalanceSen: 0, openingDate: TODAY, includeInDisposable: true, color: '#000', ...changes })

  it('不计入可支配的账户不进总额', async () => {
    await createAccount(db, 'm', input({ name: 'Maybank', openingBalanceSen: 100_000, includeInDisposable: false }), NOW)
    expect((await state()).total).toBe(21000)
  })
  it('不能重名、不能空名、不能未来开始', async () => {
    await expect(createAccount(db, 'x', input({ name: ' TNG ' }), NOW)).rejects.toThrow('已经有')
    await expect(createAccount(db, 'x', input({ name: '  ' }), NOW)).rejects.toThrow('名称')
    await expect(createAccount(db, 'x', input({ openingDate: '2027-01-11' }), NOW)).rejects.toThrow('未来')
  })
  it('有记录后（包括回收站）不能改初始余额，也不能删除', async () => {
    const id = await accountId('TNG')
    await updateAccount(db, id, input({ name: 'TNG', openingBalanceSen: 7000 }), NOW)
    await createEntry(db, 'a', await entry(), NOW)
    await trashTransaction(db, 'a', NOW)
    await expect(updateAccount(db, id, input({ name: 'TNG', openingBalanceSen: 1 }), NOW)).rejects.toThrow('初始余额')
    await expect(deleteAccount(db, id, NOW)).rejects.toThrow('回收站')
    await updateAccount(db, id, input({ name: "Touch 'n Go", openingBalanceSen: 7000 }), NOW)
    await purgeTransaction(db, 'a', NOW)
    await deleteAccount(db, id, NOW)
    expect(await db.accounts.count()).toBe(2)
  })
  it('最后一个账户不能删除；重复首次设置不会多出账户', async () => {
    await deleteAccount(db, await accountId('TNG'), NOW)
    await deleteAccount(db, await accountId('Grab'), NOW)
    await expect(deleteAccount(db, await accountId('现金'), NOW)).rejects.toThrow('至少')
    await setUpAccounts(db, [{ name: 'TNG', openingBalanceSen: 0 }], NOW)
    expect(await db.accounts.count()).toBe(1)
  })
})

describe('分类', () => {
  it('吃、玩、手续费可以改名，不能停用或删除', async () => {
    for (const id of ['expense-eat', 'expense-play', 'expense-fee']) {
      await expect(archiveCategory(db, id, NOW)).rejects.toThrow('不能停用')
      await expect(deleteCategory(db, id, NOW)).rejects.toThrow('不能停用')
    }
    await updateCategory(db, 'expense-play', { name: '娱乐', icon: '🎡' }, NOW)
    await createEntry(db, 'a', await entry({ categoryId: 'expense-play' }), NOW)
    expect((await db.transactions.get('a'))?.isOuting).toBe(true)
  })
  it('有记录只能停用，没记录可以删除', async () => {
    await createEntry(db, 'a', await entry({ categoryId: 'expense-shopping' }), NOW)
    await expect(deleteCategory(db, 'expense-shopping', NOW)).rejects.toThrow('只能停用')
    await archiveCategory(db, 'expense-shopping', NOW)
    await expect(createCategory(db, 'x', 'expense', { name: '购物', icon: '' }, NOW)).rejects.toThrow('已停用')
    await restoreCategory(db, 'expense-shopping', NOW)
    await deleteCategory(db, 'expense-medical', NOW)
    await createCategory(db, 'x', 'income', { name: '购物', icon: '' }, NOW)
    expect(await db.categories.count()).toBe(12)
  })
})

describe('回收站', () => {
  it('满 30 天才清除', async () => {
    await createEntry(db, 'a', await entry(), NOW)
    await trashTransaction(db, 'a', NOW)
    expect(trashDaysLeft(NOW, NOW)).toBe(30)
    expect(await purgeExpired(db, NOW + 30 * DAY - 1)).toBe(0)
    expect(await purgeExpired(db, NOW + 30 * DAY)).toBe(1)
    await expect(restoreTransaction(db, 'a', NOW)).rejects.toThrow('永久')
  })
  it('不在回收站的不能永久清除', async () => {
    await createEntry(db, 'a', await entry(), NOW)
    await expect(purgeTransaction(db, 'a', NOW)).rejects.toThrow('不在回收站')
  })
})

it('随机增删改恢复后，余额始终等于逐笔加减的结果', async () => {
  const ids = [await accountId('TNG'), await accountId('Grab'), await accountId('现金')]
  const step = fc.record({
    action: fc.constantFrom('create', 'create', 'update', 'trash', 'restore', 'purge'),
    pick: fc.nat(), account: fc.nat(2), income: fc.boolean(),
    amountSen: fc.integer({ min: 1, max: 99_999 }), date: fc.constantFrom('2027-01-08', '2027-01-09', TODAY),
  })
  await fc.assert(fc.asyncProperty(fc.array(step, { maxLength: 40 }), async (steps) => {
    await db.transactions.clear()
    // 参照模型：每步直接加减，和 App 的「从头重算」是两种算法。
    const expected = [6000, 5000, 10000]
    const live = new Map<string, { account: number; delta: number; income: boolean; trashed: boolean }>()
    for (const [index, s] of steps.entries()) {
      const id = s.action === 'create' ? `r${index}` : [...live.keys()][s.pick % Math.max(1, live.size)]
      if (!id) continue
      const old = live.get(id)
      const income = old?.income ?? s.income
      const input = await entry({
        type: income ? 'income' : 'expense', categoryId: income ? 'income-other' : 'expense-other',
        accountId: ids[s.account]!, amountSen: s.amountSen, date: s.date,
      })
      const delta = s.date < TODAY ? 0 : income ? s.amountSen : -s.amountSen
      if (s.action === 'create') {
        await createEntry(db, id, input, NOW)
        expected[s.account]! += delta
        live.set(id, { account: s.account, delta, income, trashed: false })
      } else if (s.action === 'update' && !old!.trashed) {
        await updateEntry(db, id, input, NOW)
        expected[old!.account]! -= old!.delta
        expected[s.account]! += delta
        live.set(id, { account: s.account, delta, income, trashed: false })
      } else if (s.action === 'trash' && !old!.trashed) {
        await trashTransaction(db, id, NOW)
        expected[old!.account]! -= old!.delta
        old!.trashed = true
      } else if (s.action === 'restore' && old!.trashed) {
        await restoreTransaction(db, id, NOW)
        expected[old!.account]! += old!.delta
        old!.trashed = false
      } else if (s.action === 'purge' && old!.trashed) {
        await purgeTransaction(db, id, NOW)
        live.delete(id)
      }
      const balances = accountBalances(await db.accounts.toArray(), await db.transactions.toArray())
      expect(ids.map((a) => balances.get(a))).toEqual(expected)
    }
  }), { numRuns: 40 })
}, 60_000)
