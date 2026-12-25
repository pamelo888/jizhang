import 'fake-indexeddb/auto'
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { archiveAccount, createAccount, restoreAccount } from '../../src/actions/accounts'
import { RuleError } from '../../src/actions/core'
import { reconcileAccount } from '../../src/actions/reconcile'
import { createRefund, updateRefund, type RefundInput } from '../../src/actions/refunds'
import {
  createEntry, purgeExpired, purgeTransaction, restoreTransaction, trashTransaction, updateEntry, type EntryInput,
} from '../../src/actions/transactions'
import { createTransfer, updateTransfer, type TransferInput } from '../../src/actions/transfers'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import { LedgerDB } from '../../src/db/db'
import { accountBalances, disposableTotal, lastAdjustmentDate, monthSummary } from '../../src/domain/ledger'

const JAN = Date.parse('2027-01-20T04:00:00Z')
const FEB = Date.parse('2027-02-10T04:00:00Z')
const DAY = 86_400_000

let db: LedgerDB
beforeEach(async () => {
  db = new LedgerDB(`t-${Math.random()}`)
  const add = (id: string, name: string, openingBalanceSen: number, includeInDisposable = true) =>
    createAccount(db, id, { name, openingBalanceSen, openingDate: '2027-01-01', includeInDisposable, color: '' }, JAN)
  await add('tng', 'TNG', 6000)
  await add('grab', 'Grab', 5000)
  await add('cash', '现金', 10000)
  await add('bank', 'Maybank', 100_000, false)
})
afterEach(() => db.delete())

const expense = (changes: Partial<EntryInput> = {}): EntryInput => ({
  type: 'expense', amountSen: 8000, date: '2027-01-20', accountId: 'cash', categoryId: 'expense-shopping',
  isOuting: false, tripName: '', note: '', ...changes,
})
const transfer = (changes: Partial<TransferInput> = {}): TransferInput => ({
  amountSen: 10000, feeSen: 50, date: '2027-01-20', accountId: 'bank', toAccountId: 'tng', note: '', ...changes,
})
const refund = (changes: Partial<RefundInput> = {}): RefundInput =>
  ({ amountSen: 3000, date: '2027-02-10', accountId: 'tng', note: '', ...changes })

const dump = async (): Promise<Record<string, unknown[]>> => {
  const tables: Record<string, unknown[]> = {}
  for (const table of db.tables) tables[table.name] = await table.toArray()
  return tables
}

async function row() {
  const accounts = await db.accounts.toArray()
  const b = accountBalances(accounts, await db.transactions.toArray())
  return [b.get('tng'), b.get('grab'), b.get('cash'), b.get('bank'), disposableTotal(accounts, b, 'MYR')]
}
const month = async (m: string) => monthSummary(await db.transactions.toArray(), m, 'MYR')

it('SPEC 6.1 完整算例，每一步都相同', async () => {
  expect(await row()).toEqual([6000, 5000, 10000, 100000, 21000])
  await createEntry(db, 'a', expense({ accountId: 'tng', categoryId: 'expense-eat', amountSen: 1250 }), JAN)
  expect(await row()).toEqual([4750, 5000, 10000, 100000, 19750])
  await createTransfer(db, 'b', transfer(), JAN)
  expect(await row()).toEqual([14750, 5000, 10000, 89950, 29750])
  await createEntry(db, 'c', expense(), JAN)
  expect(await row()).toEqual([14750, 5000, 2000, 89950, 21750])
  await createRefund(db, 'd', 'c', refund(), FEB)
  expect(await row()).toEqual([17750, 5000, 2000, 89950, 24750])
  expect(await reconcileAccount(db, 'e', 'grab', 4500, FEB)).toBe(-500)
  expect(await row()).toEqual([17750, 4500, 2000, 89950, 24250])
  await createEntry(db, 'f', expense({ categoryId: 'expense-eat', amountSen: 2500, date: '2027-02-10' }), FEB)
  expect(await row()).toEqual([17750, 4500, -500, 89950, 21750])
  expect(await month('2027-01')).toEqual({ expenseSen: 9300, incomeSen: 0 })
  expect(await month('2027-02')).toEqual({ expenseSen: -500, incomeSen: 0 })
})

describe('转账', () => {
  it('手续费跟着转账一起改、删、恢复、清除，不能单独操作', async () => {
    await createTransfer(db, 'a', transfer(), JAN)
    const fee = (await db.transactions.where('parentTransferId').equals('a').first())!
    expect(fee).toMatchObject({ type: 'expense', categoryId: 'expense-fee', amountSen: 50, accountId: 'bank', isOuting: false })
    await expect(trashTransaction(db, fee.id, JAN)).rejects.toThrow('手续费')
    await expect(updateEntry(db, fee.id, expense(), JAN)).rejects.toThrow('手续费')
    await expect(createRefund(db, 'r', fee.id, refund({ amountSen: 10 }), FEB)).rejects.toThrow('手续费')

    await updateTransfer(db, 'a', transfer({ accountId: 'cash', feeSen: 100, date: '2027-01-19' }), JAN)
    expect(await db.transactions.get(fee.id)).toMatchObject({ amountSen: 100, accountId: 'cash', date: '2027-01-19' })
    await trashTransaction(db, 'a', JAN)
    expect(await row()).toEqual([6000, 5000, 10000, 100000, 21000])
    expect((await month('2027-01')).expenseSen).toBe(0)
    await expect(restoreTransaction(db, fee.id, JAN)).rejects.toThrow('手续费')
    await restoreTransaction(db, 'a', JAN)
    expect(await row()).toEqual([16000, 5000, -100, 100000, 20900])
    await updateTransfer(db, 'a', transfer({ feeSen: 0 }), JAN)
    expect(await db.transactions.count()).toBe(1)
    await updateTransfer(db, 'a', transfer(), JAN)
    await trashTransaction(db, 'a', JAN)
    await purgeTransaction(db, 'a', JAN)
    expect(await db.transactions.count()).toBe(0)
  })

  it('拒绝转给自己、没选转入账户、负手续费', async () => {
    await expect(createTransfer(db, 'a', transfer({ toAccountId: 'bank' }), JAN)).rejects.toThrow('同一个')
    await expect(createTransfer(db, 'a', transfer({ toAccountId: '' }), JAN)).rejects.toThrow('转到哪个')
    await expect(createTransfer(db, 'a', transfer({ feeSen: -1 }), JAN)).rejects.toThrow('手续费')
  })

  it('写手续费时出错，转账也不会留下', async () => {
    const failOnFee = (_: unknown, tx: { parentTransferId: string | null }) => {
      if (tx.parentTransferId) throw new Error('模拟写入失败')
    }
    db.transactions.hook('creating', failOnFee)
    await expect(createTransfer(db, 'a', transfer(), JAN)).rejects.toThrow('模拟写入失败')
    db.transactions.hook('creating').unsubscribe(failOnFee)
    expect(await db.transactions.count()).toBe(0)
    expect(await row()).toEqual([6000, 5000, 10000, 100000, 21000])
  })
})

describe('退款', () => {
  beforeEach(() => createEntry(db, 'c', expense(), JAN))

  it('可以分几次，总和不能超过原支出', async () => {
    await createRefund(db, 'r1', 'c', refund(), FEB)
    await expect(createRefund(db, 'r2', 'c', refund({ amountSen: 5001 }), FEB)).rejects.toThrow('最多还能退 RM50.00')
    await createRefund(db, 'r2', 'c', refund({ amountSen: 5000 }), FEB)
    await expect(updateRefund(db, 'r1', refund({ amountSen: 3001 }), FEB)).rejects.toThrow('最多还能退 RM30.00')
    await trashTransaction(db, 'r1', FEB)
    await updateRefund(db, 'r2', refund({ amountSen: 8000 }), FEB)
    await expect(restoreTransaction(db, 'r1', FEB)).rejects.toThrow('最多还能退')
  })

  it('同时提交两笔退款也不会超额', async () => {
    const results = await Promise.allSettled(['r1', 'r2'].map((id) => createRefund(db, id, 'c', refund({ amountSen: 5000 }), FEB)))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  })

  it('不能早于原支出；原支出受退款限制', async () => {
    await expect(createRefund(db, 'r', 'c', refund({ date: '2027-01-19' }), FEB)).rejects.toThrow('早于')
    await createRefund(db, 'r', 'c', refund({ date: '2027-01-25' }), FEB)
    await expect(updateEntry(db, 'c', expense({ amountSen: 2999 }), FEB)).rejects.toThrow('已经退了 RM30.00')
    await expect(updateEntry(db, 'c', expense({ date: '2027-01-26' }), FEB)).rejects.toThrow('晚于退款')
    await expect(trashTransaction(db, 'c', FEB)).rejects.toThrow('先删除退款')
    await updateEntry(db, 'c', expense({ amountSen: 3000, categoryId: 'expense-eat' }), FEB)
  })

  it('原支出在回收站时不能恢复退款；清除原支出时退款一并清除', async () => {
    await createRefund(db, 'r', 'c', refund(), FEB)
    await trashTransaction(db, 'r', FEB)
    await trashTransaction(db, 'c', FEB)
    await expect(restoreTransaction(db, 'r', FEB)).rejects.toThrow('先恢复')
    await purgeTransaction(db, 'c', FEB)
    expect(await db.transactions.count()).toBe(0)
  })

  it('自动清除原支出时，也不会留下孤立的退款', async () => {
    await createRefund(db, 'r', 'c', refund(), FEB)
    await trashTransaction(db, 'r', FEB)
    await trashTransaction(db, 'c', FEB)
    await db.transactions.update('r', { deletedAt: FEB + DAY })
    await purgeExpired(db, FEB + 30 * DAY)
    expect(await db.transactions.count()).toBe(0)
  })

  it('归档账户里的旧支出仍可退到别的账户', async () => {
    await updateEntry(db, 'c', expense({ amountSen: 10000 }), JAN)
    await archiveAccount(db, 'cash', FEB)
    await expect(createRefund(db, 'r', 'c', refund({ accountId: 'cash' }), FEB)).rejects.toThrow('归档')
    await createRefund(db, 'r', 'c', refund(), FEB)
    expect(await row()).toEqual([9000, 5000, 0, 100000, 14000])
  })
})

describe('对账', () => {
  it('余额一致不生成记录；调整不进收支；可删除不可修改', async () => {
    expect(await reconcileAccount(db, 'a', 'grab', 5000, JAN)).toBe(0)
    expect(await db.transactions.count()).toBe(0)
    expect(await reconcileAccount(db, 'a', 'grab', -300, JAN)).toBe(-5300)
    expect(await reconcileAccount(db, 'a', 'grab', -300, JAN)).toBe(-5300)
    expect(await month('2027-01')).toEqual({ expenseSen: 0, incomeSen: 0 })
    expect(lastAdjustmentDate(await db.transactions.toArray(), 'grab')).toBe('2027-01-20')
    await expect(updateEntry(db, 'a', expense(), JAN)).rejects.toThrow('类型')
    await trashTransaction(db, 'a', JAN)
    expect(await row()).toEqual([6000, 5000, 10000, 100000, 21000])
    expect(lastAdjustmentDate(await db.transactions.toArray(), 'grab')).toBeNull()
  })
})

describe('归档', () => {
  it('余额不为 0 不能归档；归档后记录不能动，恢复后可以', async () => {
    await expect(archiveAccount(db, 'cash', JAN)).rejects.toThrow('还有 RM100.00')
    await createTransfer(db, 'a', transfer({ accountId: 'cash', feeSen: 0 }), JAN)
    await archiveAccount(db, 'cash', JAN)
    await expect(trashTransaction(db, 'a', JAN)).rejects.toThrow('归档')
    await expect(updateTransfer(db, 'a', transfer({ accountId: 'cash', feeSen: 0, amountSen: 1 }), JAN)).rejects.toThrow('归档')
    await expect(reconcileAccount(db, 'x', 'cash', 5, JAN)).rejects.toThrow('归档')
    await updateTransfer(db, 'a', transfer({ accountId: 'cash', feeSen: 0, note: '存钱' }), JAN)
    await restoreAccount(db, 'cash', JAN)
    await trashTransaction(db, 'a', JAN)
    await expect(archiveAccount(db, 'cash', JAN)).rejects.toThrow('余额为 0')
  })

  it('最后一个使用中的账户不能归档', async () => {
    for (const id of ['tng', 'grab', 'cash']) {
      await reconcileAccount(db, `r-${id}`, id, 0, JAN)
      await archiveAccount(db, id, JAN)
    }
    await reconcileAccount(db, 'r', 'bank', 0, JAN)
    await expect(archiveAccount(db, 'bank', JAN)).rejects.toThrow('至少')
  })
})

it('随机操作后，余额等于逐笔加减的结果，归档账户始终为 0，退款从不超额', async () => {
  const ids = ['tng', 'grab', 'cash', 'bank']
  const openings = [6000, 5000, 10000, 100_000]
  const dates = ['2026-12-31', '2027-01-01', '2027-01-15', '2027-01-20']
  const step = fc.record({
    action: fc.constantFrom('expense', 'expense', 'income', 'transfer', 'refund', 'adjust', 'zero', 'archive', 'unarchive',
      'edit', 'edit', 'trash', 'trash', 'restore', 'restore', 'purge'),
    pick: fc.nat(), a: fc.nat(3), b: fc.nat(3),
    amountSen: fc.integer({ min: 1, max: 9999 }), feeSen: fc.constantFrom(0, 50), date: fc.constantFrom(...dates),
  })
  type Effect = [account: number, delta: number]
  await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 10, maxLength: 60 }), async (steps) => {
    await db.transactions.clear()
    await db.accounts.toCollection().modify({ archivedAt: null })
    // 参照模型：每步直接加减，和 App 的「从头重算」是两种算法。
    const expected = [...openings]
    const live = new Map<string, { kind: string; effects: Effect[]; trashed: boolean }>()
    const apply = (effects: Effect[], sign: 1 | -1) => effects.forEach(([i, d]) => { expected[i]! += sign * d })
    const counted = (date: string, effects: Effect[]) => (date < '2027-01-01' ? [] : effects)

    for (const [index, s] of steps.entries()) {
      const creating = !['edit', 'trash', 'restore', 'purge'].includes(s.action)
      const keys = [...live.keys()]
      const id = creating ? `n${index}` : keys[s.pick % Math.max(1, keys.length)]
      if (id === undefined) continue
      const old = live.get(id)
      const kind = s.action === 'edit' ? old!.kind : s.action
      const entry = expense({
        type: kind === 'income' ? 'income' : 'expense', categoryId: kind === 'income' ? 'income-other' : 'expense-other',
        accountId: ids[s.a]!, amountSen: s.amountSen, date: s.date,
      })
      const move = transfer({ accountId: ids[s.a]!, toAccountId: ids[s.b]!, amountSen: s.amountSen, feeSen: s.feeSen, date: s.date })
      const back = refund({ accountId: ids[s.a]!, amountSen: s.amountSen, date: s.date })
      let effects: Effect[] = []
      try {
        if (kind === 'expense' || kind === 'income') {
          await (old ? updateEntry : createEntry)(db, id, entry, JAN)
          effects = counted(s.date, [[s.a, kind === 'income' ? s.amountSen : -s.amountSen]])
        } else if (kind === 'transfer') {
          await (old ? updateTransfer : createTransfer)(db, id, move, JAN)
          effects = counted(s.date, [[s.a, -s.amountSen - s.feeSen], [s.b, s.amountSen]])
        } else if (kind === 'refund') {
          const targets = keys.filter((k) => live.get(k)!.kind === 'expense')
          if (!old && targets.length === 0) continue
          await (old ? updateRefund(db, id, back, JAN) : createRefund(db, id, targets[s.pick % targets.length]!, back, JAN))
          effects = counted(s.date, [[s.a, s.amountSen]])
        } else if (kind === 'adjust' || kind === 'zero') {
          if (old) continue
          const target = kind === 'zero' ? 0 : s.amountSen
          const difference = await reconcileAccount(db, id, ids[s.a]!, target, JAN)
          expect(difference).toBe(target - expected[s.a]!)
          if (difference === 0) continue
          effects = [[s.a, difference]]
        } else if (s.action === 'archive') { await archiveAccount(db, ids[s.a]!, JAN); continue }
        else if (s.action === 'unarchive') { await restoreAccount(db, ids[s.a]!, JAN); continue }
        else if (s.action === 'trash') {
          await trashTransaction(db, id, JAN)
          if (!old!.trashed) apply(old!.effects, -1)
          old!.trashed = true
          continue
        } else if (s.action === 'restore') {
          await restoreTransaction(db, id, JAN)
          if (old!.trashed) apply(old!.effects, 1)
          old!.trashed = false
          continue
        } else {
          await purgeTransaction(db, id, JAN)
          const left = new Set(await db.transactions.toCollection().primaryKeys())
          for (const key of keys) if (!left.has(key)) { expect(live.get(key)!.trashed).toBe(true); live.delete(key) }
          continue
        }
        if (old) apply(old.effects, -1)
        apply(effects, 1)
        live.set(id, { kind, effects, trashed: false })
      } catch (error) {
        // 被规则拒绝的操作不能留下任何改动，由下面的比对保证。
        if (!(error instanceof RuleError)) throw error
      } finally {
        const accounts = await db.accounts.toArray()
        const all = await db.transactions.toArray()
        const balances = accountBalances(accounts, all)
        expect(ids.map((a) => balances.get(a))).toEqual(expected)
        for (const a of accounts) if (a.archivedAt !== null) expect(balances.get(a.id)).toBe(0)
        for (const t of all) {
          if (t.type !== 'expense') continue
          const refunded = all.filter((r) => r.originalTransactionId === t.id && r.deletedAt === null)
          expect(refunded.reduce((sum, r) => sum + r.amountSen, 0)).toBeLessThanOrEqual(t.amountSen)
          if (t.parentTransferId) expect(t.deletedAt).toBe(all.find((p) => p.id === t.parentTransferId)!.deletedAt)
        }
      }
    }
    // 不管怎么操作，导出的备份都通得过检查，恢复后完全一致。
    const before = await dump()
    await restoreBackup(db, await readBackup((await createBackup(db, 'test', JAN)).text))
    const { settings, ...tables } = await dump()
    expect({ ...tables, settings: before.settings }).toEqual(before)
    expect(settings).toEqual([{ ...(before.settings![0] as object), lastBackupAt: JAN }])
  }), { numRuns: 60 })
}, 60_000)
