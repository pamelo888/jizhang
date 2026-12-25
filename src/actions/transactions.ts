import type { LedgerDB } from '../db/db'
import type { Transaction } from '../db/types'
import { CURRENCIES, CURRENCY_CODES, type Currency } from '../domain/currency'
import { checkRecordDate } from '../domain/date'
import { isDebt, settledSen, sumSettled } from '../domain/debts'
import { sumSen } from '../domain/ledger'
import { formatMoney, MAX_AMOUNT_SEN } from '../domain/money'
import { addPhotos, deletePhotos, MAX_PHOTOS, type NewPhoto } from '../photos/photos'
import { cleanName, ledgerWrite, rule } from './core'
import { findOrCreatePerson } from './people'
import { categoryName } from '../i18n/categoryName'
import { t } from '../i18n/t'

export const TRASH_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

export interface EntryInput {
  type: 'expense' | 'income'
  amountSen: number
  date: string
  /** 朋友帮我付时不使用。 */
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
  /** 帮我付这笔支出的朋友。填了就不动账户，并算成我欠朋友。 */
  payerName?: string
  /** 朋友帮我付时用的货币，不填就是主要货币。自己付的一律跟着账户。 */
  currency?: Currency
}

/** 账单里朋友的份。 */
export interface ShareInput {
  personName: string
  amountSen: number
}

export async function checkAccountActive(db: LedgerDB, accountId: string | null) {
  if (accountId === null) return
  const account = await db.accounts.get(accountId)
  rule(account, t('请选择账户'))
  rule(account.archivedAt === null, t('「{account}」已归档，要先恢复这个账户', { account: account.name }))
}

/** 账户的货币，已归档的也能查。 */
export async function currencyOf(db: LedgerDB, accountId: string): Promise<Currency> {
  const account = await db.accounts.get(accountId)
  rule(account, t('请选择账户'))
  return account.currency
}

/** 两边货币不同时，另一边的数字由用户自己填；相同时不需要。 */
export function checkCounter(from: Currency, to: Currency, sen: number | null | undefined, question: string): number | null {
  if (from === to) return null
  rule(typeof sen === 'number' && Number.isInteger(sen) && sen > 0, t('请填写{question}（{currency}）', { question, currency: CURRENCIES[to].name }))
  rule(sen <= MAX_AMOUNT_SEN, t('金额太大了'))
  return sen
}

async function findOrCreateTrip(db: LedgerDB, tripName: string, now: number): Promise<string> {
  const name = cleanName(tripName, t('出行@word'))
  const existing = await db.trips.where('name').equals(name).first()
  if (existing) return existing.id
  const id = crypto.randomUUID()
  await db.trips.add({ id, name, createdAt: now, updatedAt: now })
  return id
}

/** 金额、日期和备注的共同规则，返回整理后的备注。 */
export function checkBasics(input: { amountSen: number; date: string; note: string }, now: number): string {
  rule(Number.isInteger(input.amountSen) && input.amountSen > 0, t('金额必须大于 0'))
  rule(input.amountSen <= MAX_AMOUNT_SEN, t('金额太大了'))
  const date = checkRecordDate(input.date, now)
  rule(date !== 'future', t('不能选未来的日期'))
  rule(date === 'ok', t('请选择日期'))
  const note = input.note.trim()
  rule([...note].length <= 200, t('备注最多 200 字'))
  return note
}

/** 各类型用不到的关联字段。 */
export const NO_LINKS = {
  toAccountId: null, categoryId: null, isOuting: false, tripId: null, personId: null, splitExpenseId: null,
  forgivenAt: null, originalTransactionId: null, parentTransferId: null, deletedAt: null, photoIds: [], counterSen: null,
} satisfies Partial<Transaction>

export async function getEditable(db: LedgerDB, id: string, type: Transaction['type']): Promise<Transaction> {
  const before = await db.transactions.get(id)
  rule(before && before.deletedAt === null, t('这笔记录已经被删除'))
  rule(before.type === type, t('不能改变记录的类型，请删除后重新记'))
  return before
}

const refundsFor = (db: LedgerDB, expenseId: string) =>
  db.transactions.where('originalTransactionId').equals(expenseId).filter((t) => t.type === 'refund')

/** 某笔欠款的有效还款。 */
export const repaysFor = (db: LedgerDB, debtId: string) =>
  db.transactions.where('originalTransactionId').equals(debtId).filter((t) => t.type === 'repay' && t.deletedAt === null)

/** 检查还款仍符合原欠款：欠款有效、不早于欠款、抵掉的总和不超过欠款。返回要存的 `counterSen`。 */
export async function checkRepayFits(
  db: LedgerDB, repay: Pick<Transaction, 'id' | 'amountSen' | 'date' | 'originalTransactionId' | 'currency' | 'counterSen'>,
): Promise<number | null> {
  const debt = await db.transactions.get(repay.originalTransactionId!)
  rule(debt && debt.deletedAt === null, t('原来的欠款在回收站里，要先恢复它'))
  rule(isDebt(debt), t('这笔记录不是欠款'))
  rule(debt.forgivenAt === null, t('这笔欠款已经「不用还了」，要先撤销'))
  rule(repay.date >= debt.date, t('还款日期不能早于欠款日期'))
  const others = await repaysFor(db, debt.id).filter((t) => t.id !== repay.id).toArray()
  const counterSen = checkCounter(repay.currency, debt.currency, repay.counterSen, t('抵掉多少欠款@word'))
  const left = debt.amountSen - sumSettled(others)
  rule(left > 0, t('这笔欠款已经还清了'))
  rule(settledSen({ ...repay, counterSen }) <= left, t('最多还能还 {amount}', { amount: formatMoney(left, debt.currency) }))
  return counterSen
}

/** 欠款有还款时，不能改到和还款对不上。 */
export async function checkDebtAgainstRepays(
  db: LedgerDB, before: Transaction, after: Pick<Transaction, 'amountSen' | 'date' | 'personId' | 'currency'>,
) {
  const repays = await repaysFor(db, before.id).toArray()
  if (repays.length === 0) return
  const paid = sumSettled(repays)
  rule(after.personId === before.personId, t('已经还过钱，不能换人或改付款方式，要先删除还款'))
  rule(after.currency === before.currency, t('已经还过钱，不能换成别的货币，要先删除还款'))
  rule(after.amountSen >= paid, t('已经还了 {amount}，金额不能改到比它低', { amount: formatMoney(paid, before.currency) }))
  rule(repays.every((t) => t.date >= after.date), t('日期不能晚于还款日期'))
}

/** 检查退款仍符合原支出：原支出有效、同一种货币、不早于原支出、总和不超过原金额。 */
export async function checkRefundFits(
  db: LedgerDB, refund: Pick<Transaction, 'id' | 'amountSen' | 'date' | 'originalTransactionId' | 'currency'>,
) {
  const original = await db.transactions.get(refund.originalTransactionId!)
  rule(original && original.deletedAt === null, t('原来的支出在回收站里，要先恢复它'))
  rule(original.type === 'expense' && original.parentTransferId === null, t('只能对支出退款，手续费除外'))
  const { name } = CURRENCIES[original.currency]
  rule(refund.currency === original.currency, t('原来的支出是{name}，货币要一样，请选{name}的账户', { name }))
  rule(refund.date >= original.date, t('退款日期不能早于原来的支出'))
  const others = await refundsFor(db, original.id).filter((t) => t.deletedAt === null && t.id !== refund.id).toArray()
  const left = original.amountSen - sumSen(others)
  rule(refund.amountSen <= left, t('最多还能退 {amount}', { amount: formatMoney(left, original.currency) }))
}

/** 检查输入，存好朋友、出行和照片，返回要写入的字段。`before` 是修改前的记录。 */
async function checkEntry(db: LedgerDB, input: EntryInput, now: number, before?: Transaction) {
  const note = checkBasics(input, now)

  const paidByFriend = input.type === 'expense' && (input.payerName ?? '').trim() !== ''
  const accountId = paidByFriend ? null : input.accountId
  const currency = accountId !== null ? await currencyOf(db, accountId)
    : input.currency ?? before?.currency ?? (await db.settings.get('main'))!.mainCurrency
  rule(CURRENCY_CODES.includes(currency), t('请选择货币'))
  const balanceChanged =
    !before || before.amountSen !== input.amountSen || before.date !== input.date || before.accountId !== accountId
  if (balanceChanged) {
    await checkAccountActive(db, accountId)
    if (before) await checkAccountActive(db, before.accountId)
  }
  const personId = paidByFriend ? await findOrCreatePerson(db, input.payerName!, now) : null
  if (before) {
    await checkDebtAgainstRepays(db, before, { ...input, personId, currency })
    const refunds = await refundsFor(db, before.id).filter((t) => t.deletedAt === null).toArray()
    const refunded = sumSen(refunds)
    rule(refunds.length === 0 || currency === before.currency, t('已经有退款，不能换成别的货币，要先删除退款'))
    rule(input.amountSen >= refunded, t('已经退了 {amount}，金额不能改到比它低', { amount: formatMoney(refunded, before.currency) }))
    rule(refunds.every((t) => t.date >= input.date), t('日期不能晚于退款日期'))
  }

  const category = await db.categories.get(input.categoryId)
  rule(category && category.kind === input.type, t('请选择分类'))
  rule(category.archivedAt === null || before?.categoryId === category.id, t('分类「{category}」已停用', { category: categoryName(category) }))

  const isOuting = input.type === 'expense' && (category.systemKey === 'play' || input.isOuting)
  const tripId = isOuting && input.tripName.trim() !== '' ? await findOrCreateTrip(db, input.tripName, now) : null

  const photoIds = input.photoIds ?? before?.photoIds ?? []
  const newPhotos = input.newPhotos ?? []
  rule(photoIds.length <= MAX_PHOTOS, t('每笔最多 {max} 张照片', { max: MAX_PHOTOS }))
  rule(photoIds.length === 0 || input.type === 'expense', t('只有支出可以加照片'))
  const known = new Set([...(before?.photoIds ?? []), ...newPhotos.map((p) => p.id)])
  rule(new Set(photoIds).size === photoIds.length && photoIds.every((id) => known.has(id)), t('照片没有准备好，请重新选择'))
  await addPhotos(db, newPhotos.filter((p) => photoIds.includes(p.id)), now)
  await deletePhotos(db, (before?.photoIds ?? []).filter((id) => !photoIds.includes(id)))

  return {
    amountSen: input.amountSen, currency, date: input.date, accountId, categoryId: category.id,
    personId, forgivenAt: personId !== null && personId === before?.personId ? before.forgivenAt : null, isOuting, tripId, note, photoIds, updatedAt: now,
  }
}

/** `id` 在打开表单时生成，同一张表单重复提交也只会有一笔。 */
export function createEntry(db: LedgerDB, id: string, input: EntryInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    await addEntry(db, id, input, now)
  })
}

/** 付了整张账单，其中有朋友的份：自己的份记支出，每位朋友各记一笔「朋友欠我」。 */
export function createSplitEntry(
  db: LedgerDB, id: string, bill: EntryInput, shares: ShareInput[], now = Date.now(),
): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    const note = checkBasics(bill, now)
    rule(bill.type === 'expense' && !bill.payerName?.trim(), t('自己付的支出才能分给朋友'))
    rule(shares.length > 0, t('请填写朋友的份'))
    rule(shares.every((s) => Number.isInteger(s.amountSen) && s.amountSen > 0), t('朋友的份必须大于 0'))
    const theirs = sumSen(shares)
    rule(theirs < bill.amountSen, t('朋友的份加起来要小于账单。整张都是朋友的，请改用「欠款」来记'))

    await addEntry(db, id, { ...bill, amountSen: bill.amountSen - theirs }, now)
    const currency = await currencyOf(db, bill.accountId)
    const seen = new Set<string>()
    for (const [index, share] of shares.entries()) {
      const personId = await findOrCreatePerson(db, share.personName, now)
      rule(!seen.has(personId), t('「{name}」填了两次，请合成一份', { name: share.personName.trim() }))
      seen.add(personId)
      await db.transactions.add({
        ...NO_LINKS, id: crypto.randomUUID(), type: 'lend', amountSen: share.amountSen, currency, date: bill.date,
        accountId: bill.accountId, personId, splitExpenseId: id, note, createdAt: now + index + 1, updatedAt: now,
      })
    }
  })
}

async function addEntry(db: LedgerDB, id: string, input: EntryInput, now: number) {
  const fields = await checkEntry(db, input, now)
  await db.transactions.add({
    ...NO_LINKS, id, type: input.type, ...fields, createdAt: now,
  })
  if (fields.accountId === null) return
  await db.settings.update('main', input.type === 'expense'
    ? { lastExpenseAccountId: fields.accountId }
    : { lastIncomeAccountId: fields.accountId })
}

export function updateEntry(db: LedgerDB, id: string, input: EntryInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const before = await getEditable(db, id, input.type)
    rule(before.parentTransferId === null, t('手续费跟着转账，请修改那笔转账'))
    await db.transactions.update(id, await checkEntry(db, input, now, before))
  })
}

/** 转账和它的手续费永远一起删除、恢复和清除。 */
async function withFee(db: LedgerDB, tx: Transaction): Promise<Transaction[]> {
  rule(tx.parentTransferId === null, t('手续费跟着转账，请操作那笔转账'))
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
    rule(refunds === 0, t('这笔支出有退款，要先删除退款'))
    rule(await repaysFor(db, id).count() === 0, t('这笔欠款有还款，要先删除还款'))
    for (const record of records) await db.transactions.update(record.id, { deletedAt: now, updatedAt: now })
  })
}

export function restoreTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    rule(tx, t('这笔记录已经被永久清除'))
    if (tx.deletedAt === null) return
    const records = await withFee(db, tx)
    await checkAccountsActive(db, tx)
    if (tx.type === 'refund') await checkRefundFits(db, tx)
    if (tx.type === 'repay') {
      // 删除期间欠款可能换了货币，原来填的数字就对不上了。
      const debt = await db.transactions.get(tx.originalTransactionId!)
      rule(!debt || (debt.currency === tx.currency) === (tx.counterSen === null), t('原来的欠款换了货币，请重新记还款'))
      await checkRepayFits(db, tx)
    }
    for (const record of records) await db.transactions.update(record.id, { deletedAt: null, updatedAt: now })
  })
}

/** 清除记录，连同它的手续费、退款、还款和照片。同一次付款的朋友的份留着。 */
async function purge(db: LedgerDB, ids: string[]) {
  const records = await db.transactions.bulkGet(ids)
  await deletePhotos(db, records.flatMap((t) => t?.photoIds ?? []))
  await db.transactions.where('splitExpenseId').anyOf(ids).modify({ splitExpenseId: null })
  await db.transactions.where('parentTransferId').anyOf(ids).delete()
  await db.transactions.where('originalTransactionId').anyOf(ids).delete()
  await db.transactions.bulkDelete(ids)
}

/** 永久清除，只能清回收站里的。 */
export function purgeTransaction(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const tx = await db.transactions.get(id)
    if (!tx) return
    rule(tx.deletedAt !== null, t('这笔记录不在回收站里'))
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
