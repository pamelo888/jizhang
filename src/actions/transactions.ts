import type { LedgerDB } from '../db/db'
import type { Transaction } from '../db/types'
import { checkRecordDate } from '../domain/date'
import { MAX_AMOUNT_SEN } from '../domain/money'
import { cleanName, ledgerWrite, rule } from './core'

export const TRASH_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

export interface EntryInput {
  type: 'expense' | 'income'
  amountSen: number
  date: string
  accountId: string
  categoryId: string
  isOuting: boolean
  /** 出行名称，空白表示不填；没有这个名称时自动建立。 */
  tripName: string
  note: string
}

async function checkAccountActive(db: LedgerDB, accountId: string | null) {
  if (accountId === null) return
  const account = await db.accounts.get(accountId)
  rule(account, '请选择账户')
  rule(account.archivedAt === null, `「${account.name}」已归档，要先恢复这个账户`)
}

async function findOrCreateTrip(db: LedgerDB, tripName: string, now: number): Promise<string> {
  const name = cleanName(tripName, '出行')
  const existing = await db.trips.where('name').equals(name).first()
  if (existing) return existing.id
  const id = crypto.randomUUID()
  await db.trips.add({ id, name, createdAt: now, updatedAt: now })
  return id
}

/** 检查输入，返回要写入的字段。`before` 是修改前的记录。 */
async function checkEntry(db: LedgerDB, input: EntryInput, now: number, before?: Transaction) {
  rule(Number.isInteger(input.amountSen) && input.amountSen > 0, '金额必须大于 0')
  rule(input.amountSen <= MAX_AMOUNT_SEN, '金额太大了')

  const date = checkRecordDate(input.date, now)
  rule(date !== 'future', '不能选未来的日期')
  rule(date === 'ok', '请选择日期')

  const balanceChanged =
    !before || before.amountSen !== input.amountSen || before.date !== input.date || before.accountId !== input.accountId
  if (balanceChanged) {
    await checkAccountActive(db, input.accountId)
    if (before) await checkAccountActive(db, before.accountId)
  }

  const category = await db.categories.get(input.categoryId)
  rule(category && category.kind === input.type, '请选择分类')
  rule(category.archivedAt === null || before?.categoryId === category.id, `分类「${category.name}」已停用`)

  const note = input.note.trim()
  rule([...note].length <= 200, '备注最多 200 字')

  const isOuting = input.type === 'expense' && (category.systemKey === 'play' || input.isOuting)
  const tripId = isOuting && input.tripName.trim() !== '' ? await findOrCreateTrip(db, input.tripName, now) : null

  return {
    amountSen: input.amountSen, date: input.date, accountId: input.accountId, categoryId: category.id,
    isOuting, tripId, note, updatedAt: now,
  }
}

/** `id` 在打开表单时生成，同一张表单重复提交也只会有一笔。 */
export function createEntry(db: LedgerDB, id: string, input: EntryInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    const fields = await checkEntry(db, input, now)
    await db.transactions.add({
      id, type: input.type, ...fields,
      toAccountId: null, personId: null, splitExpenseId: null, forgivenAt: null,
      originalTransactionId: null, parentTransferId: null, deletedAt: null, createdAt: now,
    })
    await db.settings.update('main', input.type === 'expense'
      ? { lastExpenseAccountId: input.accountId }
      : { lastIncomeAccountId: input.accountId })
  })
}

export function updateEntry(db: LedgerDB, id: string, input: EntryInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const before = await db.transactions.get(id)
    rule(before && before.deletedAt === null, '这笔记录已经被删除')
    rule(before.type === input.type, '不能改变记录的类型，请删除后重新记')
    await db.transactions.update(id, await checkEntry(db, input, now, before))
  })
}

export function trashTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    if (!tx || tx.deletedAt !== null) return
    await checkAccountActive(db, tx.accountId)
    await db.transactions.update(id, { deletedAt: now, updatedAt: now })
  })
}

export function restoreTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    rule(tx, '这笔记录已经被永久清除')
    if (tx.deletedAt === null) return
    await checkAccountActive(db, tx.accountId)
    await db.transactions.update(id, { deletedAt: null, updatedAt: now })
  })
}

/** 永久清除，只能清回收站里的。 */
export function purgeTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    if (!tx) return
    rule(tx.deletedAt !== null, '这笔记录不在回收站里')
    await db.transactions.delete(id)
  })
}

/** 每次打开 App 时清掉在回收站满 30 天的记录。 */
export async function purgeExpired(db: LedgerDB, now = Date.now()): Promise<number> {
  const expired = () => db.transactions.where('deletedAt').belowOrEqual(now - TRASH_DAYS * DAY_MS)
  if ((await expired().count()) === 0) return 0
  return ledgerWrite(db, now, () => expired().delete())
}

export function trashDaysLeft(deletedAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + TRASH_DAYS * DAY_MS - now) / DAY_MS))
}
