import type { LedgerDB } from '../db/db'
import { isDebt } from '../domain/debts'
import { sumSen } from '../domain/ledger'
import { ledgerWrite, rule } from './core'
import { findOrCreatePerson } from './people'
import {
  checkAccountActive, checkBasics, checkDebtAgainstRepays, checkRepayFits, getEditable, NO_LINKS, repaysFor,
} from './transactions'

export interface DebtInput {
  type: 'lend' | 'borrow'
  personName: string
  amountSen: number
  date: string
  /** 朋友欠我：钱从哪里出去。我欠朋友：钱进了哪里。 */
  accountId: string
  note: string
}

export function createDebt(db: LedgerDB, id: string, input: DebtInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    const note = checkBasics(input, now)
    await checkAccountActive(db, input.accountId)
    const personId = await findOrCreatePerson(db, input.personName, now)
    const { type, amountSen, date, accountId } = input
    await db.transactions.add({
      ...NO_LINKS, id, type, amountSen, date, accountId, personId, note, createdAt: now, updatedAt: now,
    })
  })
}

export function updateDebt(db: LedgerDB, id: string, input: DebtInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const before = await getEditable(db, id, input.type)
    const note = checkBasics(input, now)
    const { amountSen, date, accountId } = input
    if (before.amountSen !== amountSen || before.date !== date || before.accountId !== accountId) {
      await checkAccountActive(db, before.accountId)
      await checkAccountActive(db, accountId)
    }
    const personId = await findOrCreatePerson(db, input.personName, now)
    await checkDebtAgainstRepays(db, before, { amountSen, date, personId })
    await db.transactions.update(id, { amountSen, date, accountId, personId, note, updatedAt: now })
  })
}

export interface RepayInput {
  amountSen: number
  date: string
  accountId: string
  note: string
}

/** 还款的方向跟随原欠款：朋友欠我就是进账，我欠朋友就是付出。 */
export function createRepay(
  db: LedgerDB, id: string, debtId: string, input: RepayInput, now = Date.now(),
): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.transactions.get(id)) return
    const note = checkBasics(input, now)
    const { amountSen, date, accountId } = input
    await checkRepayFits(db, { id, amountSen, date, originalTransactionId: debtId })
    await checkAccountActive(db, accountId)
    await db.transactions.add({
      ...NO_LINKS, id, type: 'repay', amountSen, date, accountId, note,
      originalTransactionId: debtId, createdAt: now, updatedAt: now,
    })
  })
}

export function updateRepay(db: LedgerDB, id: string, input: RepayInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const before = await getEditable(db, id, 'repay')
    const note = checkBasics(input, now)
    const { amountSen, date, accountId } = input
    if (before.amountSen !== amountSen || before.date !== date || before.accountId !== accountId) {
      await checkRepayFits(db, { ...before, amountSen, date })
      await checkAccountActive(db, before.accountId)
      await checkAccountActive(db, accountId)
    }
    await db.transactions.update(id, { amountSen, date, accountId, note, updatedAt: now })
  })
}

/** 「不用还了」：只从清单移走，余额和统计都不变。`forgiven` 为 false 时撤销。 */
export function setForgiven(db: LedgerDB, id: string, forgiven: boolean, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const debt = await db.transactions.get(id)
    rule(debt && debt.deletedAt === null && isDebt(debt), '这笔欠款已经不在了')
    if ((debt.forgivenAt !== null) === forgiven) return
    if (forgiven) rule(sumSen(await repaysFor(db, id).toArray()) < debt.amountSen, '这笔欠款已经还清了')
    await db.transactions.update(id, { forgivenAt: forgiven ? now : null, updatedAt: now })
  })
}
