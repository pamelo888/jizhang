import type { LedgerDB } from '../db/db'
import type { Transaction } from '../db/types'
import { checkRecordDate } from '../domain/date'
import { sumSen } from '../domain/ledger'
import { formatRM, MAX_AMOUNT_SEN } from '../domain/money'
import { addPhotos, deletePhotos, MAX_PHOTOS, type NewPhoto } from '../photos/photos'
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
  /** 保存后要有的照片，按顺序。不填表示不改动。 */
  photoIds?: string[]
  /** `photoIds` 里还没存进数据库的照片。 */
  newPhotos?: NewPhoto[]
}

export async function checkAccountActive(db: LedgerDB, accountId: string | null) {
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

/** 金额、日期和备注的共同规则，返回整理后的备注。 */
export function checkBasics(input: { amountSen: number; date: string; note: string }, now: number): string {
  rule(Number.isInteger(input.amountSen) && input.amountSen > 0, '金额必须大于 0')
  rule(input.amountSen <= MAX_AMOUNT_SEN, '金额太大了')
  const date = checkRecordDate(input.date, now)
  rule(date !== 'future', '不能选未来的日期')
  rule(date === 'ok', '请选择日期')
  const note = input.note.trim()
  rule([...note].length <= 200, '备注最多 200 字')
  return note
}

/** 各类型用不到的关联字段。 */
export const NO_LINKS = {
  toAccountId: null, categoryId: null, isOuting: false, tripId: null, personId: null, splitExpenseId: null,
  forgivenAt: null, originalTransactionId: null, parentTransferId: null, deletedAt: null, photoIds: [],
} satisfies Partial<Transaction>

export async function getEditable(db: LedgerDB, id: string, type: Transaction['type']): Promise<Transaction> {
  const before = await db.transactions.get(id)
  rule(before && before.deletedAt === null, '这笔记录已经被删除')
  rule(before.type === type, '不能改变记录的类型，请删除后重新记')
  return before
}

const refundsFor = (db: LedgerDB, expenseId: string) =>
  db.transactions.where('originalTransactionId').equals(expenseId).filter((t) => t.type === 'refund')

/** 检查退款仍符合原支出：原支出有效、不早于原支出、总和不超过原金额。 */
export async function checkRefundFits(
  db: LedgerDB, refund: Pick<Transaction, 'id' | 'amountSen' | 'date' | 'originalTransactionId'>,
) {
  const original = await db.transactions.get(refund.originalTransactionId!)
  rule(original && original.deletedAt === null, '原来的支出在回收站里，要先恢复它')
  rule(original.type === 'expense' && original.parentTransferId === null, '只能对支出退款，手续费除外')
  rule(refund.date >= original.date, '退款日期不能早于原来的支出')
  const others = await refundsFor(db, original.id).filter((t) => t.deletedAt === null && t.id !== refund.id).toArray()
  const left = original.amountSen - sumSen(others)
  rule(refund.amountSen <= left, `最多还能退 ${formatRM(left)}`)
}

/** 检查输入，存好出行和照片，返回要写入的字段。`before` 是修改前的记录。 */
async function checkEntry(db: LedgerDB, input: EntryInput, now: number, before?: Transaction) {
  const note = checkBasics(input, now)

  const balanceChanged =
    !before || before.amountSen !== input.amountSen || before.date !== input.date || before.accountId !== input.accountId
  if (balanceChanged) {
    await checkAccountActive(db, input.accountId)
    if (before) await checkAccountActive(db, before.accountId)
  }
  if (before) {
    const refunds = await refundsFor(db, before.id).filter((t) => t.deletedAt === null).toArray()
    const refunded = sumSen(refunds)
    rule(input.amountSen >= refunded, `已经退了 ${formatRM(refunded)}，金额不能改到比它低`)
    rule(refunds.every((t) => t.date >= input.date), '日期不能晚于退款日期')
  }

  const category = await db.categories.get(input.categoryId)
  rule(category && category.kind === input.type, '请选择分类')
  rule(category.archivedAt === null || before?.categoryId === category.id, `分类「${category.name}」已停用`)

  const isOuting = input.type === 'expense' && (category.systemKey === 'play' || input.isOuting)
  const tripId = isOuting && input.tripName.trim() !== '' ? await findOrCreateTrip(db, input.tripName, now) : null

  const photoIds = input.photoIds ?? before?.photoIds ?? []
  const newPhotos = input.newPhotos ?? []
  rule(photoIds.length <= MAX_PHOTOS, `每笔最多 ${MAX_PHOTOS} 张照片`)
  rule(photoIds.length === 0 || input.type === 'expense', '只有支出可以加照片')
  const known = new Set([...(before?.photoIds ?? []), ...newPhotos.map((p) => p.id)])
  rule(new Set(photoIds).size === photoIds.length && photoIds.every((id) => known.has(id)), '照片没有准备好，请重新选择')
  await addPhotos(db, newPhotos.filter((p) => photoIds.includes(p.id)), now)
  await deletePhotos(db, (before?.photoIds ?? []).filter((id) => !photoIds.includes(id)))

  return {
    amountSen: input.amountSen, date: input.date, accountId: input.accountId, categoryId: category.id,
    isOuting, tripId, note, photoIds, updatedAt: now,
  }
}

/** `id` 在打开表单时生成，同一张表单重复提交也只会有一笔。 */
export function createEntry(db: LedgerDB, id: string, input: EntryInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    const fields = await checkEntry(db, input, now)
    await db.transactions.add({
      ...NO_LINKS, id, type: input.type, ...fields, createdAt: now,
    })
    await db.settings.update('main', input.type === 'expense'
      ? { lastExpenseAccountId: input.accountId }
      : { lastIncomeAccountId: input.accountId })
  })
}

export function updateEntry(db: LedgerDB, id: string, input: EntryInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const before = await getEditable(db, id, input.type)
    rule(before.parentTransferId === null, '手续费跟着转账，请修改那笔转账')
    await db.transactions.update(id, await checkEntry(db, input, now, before))
  })
}

/** 转账和它的手续费永远一起删除、恢复和清除。 */
async function withFee(db: LedgerDB, tx: Transaction): Promise<Transaction[]> {
  rule(tx.parentTransferId === null, '手续费跟着转账，请操作那笔转账')
  return tx.type === 'transfer'
    ? [tx, ...await db.transactions.where('parentTransferId').equals(tx.id).toArray()]
    : [tx]
}

async function checkAccountsActive(db: LedgerDB, tx: Transaction) {
  await checkAccountActive(db, tx.accountId)
  await checkAccountActive(db, tx.toAccountId)
}

export function trashTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    if (!tx || tx.deletedAt !== null) return
    const records = await withFee(db, tx)
    await checkAccountsActive(db, tx)
    const refunds = await refundsFor(db, id).filter((t) => t.deletedAt === null).count()
    rule(refunds === 0, '这笔支出有退款，要先删除退款')
    for (const record of records) await db.transactions.update(record.id, { deletedAt: now, updatedAt: now })
  })
}

export function restoreTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    rule(tx, '这笔记录已经被永久清除')
    if (tx.deletedAt === null) return
    const records = await withFee(db, tx)
    await checkAccountsActive(db, tx)
    if (tx.type === 'refund') await checkRefundFits(db, tx)
    for (const record of records) await db.transactions.update(record.id, { deletedAt: null, updatedAt: now })
  })
}

/** 清除记录，连同它的手续费、退款和照片。 */
async function purge(db: LedgerDB, ids: string[]) {
  const records = await db.transactions.bulkGet(ids)
  await deletePhotos(db, records.flatMap((t) => t?.photoIds ?? []))
  await db.transactions.where('parentTransferId').anyOf(ids).delete()
  await db.transactions.where('originalTransactionId').anyOf(ids).delete()
  await db.transactions.bulkDelete(ids)
}

/** 永久清除，只能清回收站里的。 */
export function purgeTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    if (!tx) return
    rule(tx.deletedAt !== null, '这笔记录不在回收站里')
    await withFee(db, tx)
    await purge(db, [id])
  })
}

/** 每次打开 App 时清掉在回收站满 30 天的记录。 */
export async function purgeExpired(db: LedgerDB, now = Date.now()): Promise<void> {
  const expired = () => db.transactions.where('deletedAt').belowOrEqual(now - TRASH_DAYS * DAY_MS).primaryKeys()
  if ((await expired()).length === 0) return
  await ledgerWrite(db, now, async () => purge(db, await expired()))
}

export function trashDaysLeft(deletedAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + TRASH_DAYS * DAY_MS - now) / DAY_MS))
}
