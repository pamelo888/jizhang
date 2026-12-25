import type { LedgerDB } from '../db/db'
import type { Transaction } from '../db/types'
import { MAX_AMOUNT_SEN } from '../domain/money'
import { ledgerWrite, rule } from './core'
import { checkAccountActive, checkBasics, checkCounter, currencyOf, getEditable, NO_LINKS } from './transactions'
import { t } from '../i18n/t'

export interface TransferInput {
  /** 转出多少，用转出账户的货币。 */
  amountSen: number
  /** 收到多少，用转入账户的货币。两边货币不同时必填，相同时不用。 */
  toAmountSen?: number | null
  /** 手续费由转出账户另外付；没有就填 0。 */
  feeSen: number
  date: string
  accountId: string
  toAccountId: string
  note: string
}

async function checkTransfer(db: LedgerDB, input: TransferInput, now: number) {
  const note = checkBasics(input, now)
  rule(Number.isInteger(input.feeSen) && input.feeSen >= 0 && input.feeSen <= MAX_AMOUNT_SEN, t('手续费格式不对'))
  rule(input.toAccountId !== '', t('请选择转到哪个账户'))
  rule(input.accountId !== input.toAccountId, t('转出和转入不能是同一个账户'))
  const currency = await currencyOf(db, input.accountId)
  return {
    amountSen: input.amountSen, currency,
    counterSen: checkCounter(currency, await currencyOf(db, input.toAccountId), input.toAmountSen, t('收到多少@word')),
    date: input.date, accountId: input.accountId, toAccountId: input.toAccountId, note,
  }
}

const feeOf = (db: LedgerDB, transferId: string) =>
  db.transactions.where('parentTransferId').equals(transferId).first()

/** 让手续费记录和转账保持一致：新增、修改或去掉。 */
async function syncFee(db: LedgerDB, transferId: string, input: TransferInput, now: number) {
  const existing = await feeOf(db, transferId)
  if (input.feeSen === 0) {
    if (existing) await db.transactions.delete(existing.id)
    return
  }
  const currency = await currencyOf(db, input.accountId)
  const fields = { amountSen: input.feeSen, currency, date: input.date, accountId: input.accountId, updatedAt: now }
  if (existing) {
    await db.transactions.update(existing.id, fields)
    return
  }
  const category = await db.categories.filter((c) => c.systemKey === 'fee').first()
  await db.transactions.add({
    ...NO_LINKS, id: crypto.randomUUID(), type: 'expense', ...fields,
    categoryId: category!.id, parentTransferId: transferId, note: '', createdAt: now,
  })
}

export function createTransfer(db: LedgerDB, id: string, input: TransferInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    const fields = await checkTransfer(db, input, now)
    await checkAccountActive(db, input.accountId)
    await checkAccountActive(db, input.toAccountId)
    await db.transactions.add({ ...NO_LINKS, id, type: 'transfer', ...fields, createdAt: now, updatedAt: now })
    await syncFee(db, id, input, now)
  })
}

export function updateTransfer(db: LedgerDB, id: string, input: TransferInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const before = await getEditable(db, id, 'transfer')
    const fields = await checkTransfer(db, input, now)
    const oldFee = (await feeOf(db, id))?.amountSen ?? 0
    const changed = (['amountSen', 'counterSen', 'date', 'accountId', 'toAccountId'] satisfies (keyof Transaction)[])
      .some((key) => before[key] !== fields[key]) || oldFee !== input.feeSen
    if (changed) {
      for (const account of [before.accountId, before.toAccountId, input.accountId, input.toAccountId]) {
        await checkAccountActive(db, account)
      }
    }
    await db.transactions.update(id, { ...fields, updatedAt: now })
    await syncFee(db, id, input, now)
  })
}
