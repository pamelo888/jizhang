import type { LedgerDB } from '../db/db'
import { ledgerWrite } from './core'
import { checkAccountActive, checkBasics, checkRefundFits, currencyOf, getEditable, NO_LINKS } from './transactions'

export interface RefundInput {
  amountSen: number
  date: string
  accountId: string
  note: string
}

/** 退款不存分类和「出去玩」，永远跟随原支出。 */
export function createRefund(
  db: LedgerDB, id: string, expenseId: string, input: RefundInput, now = Date.now(),
): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    const note = checkBasics(input, now)
    const { amountSen, date, accountId } = input
    const currency = await currencyOf(db, accountId)
    await checkRefundFits(db, { id, amountSen, currency, date, originalTransactionId: expenseId })
    await checkAccountActive(db, accountId)
    await db.transactions.add({
      ...NO_LINKS, id, type: 'refund', amountSen, currency, date, accountId, note,
      originalTransactionId: expenseId, createdAt: now, updatedAt: now,
    })
  })
}

export function updateRefund(db: LedgerDB, id: string, input: RefundInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const before = await getEditable(db, id, 'refund')
    const note = checkBasics(input, now)
    const { amountSen, date, accountId } = input
    const currency = await currencyOf(db, accountId)
    await checkRefundFits(db, { ...before, amountSen, currency, date })
    if (before.amountSen !== amountSen || before.date !== date || before.accountId !== accountId) {
      await checkAccountActive(db, before.accountId)
      await checkAccountActive(db, accountId)
    }
    await db.transactions.update(id, { amountSen, date, accountId, note, updatedAt: now })
  })
}
