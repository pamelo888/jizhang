import type { Transaction } from '../db/types'
import type { Currency } from './currency'

/** 欠款：朋友欠我、我欠朋友，以及朋友帮我付的支出（也是我欠朋友）。SPEC 4.15。 */
export const isDebt = (t: Pick<Transaction, 'type' | 'personId'>) =>
  t.type === 'lend' || t.type === 'borrow' || (t.type === 'expense' && t.personId !== null)

export interface Debt {
  tx: Transaction
  personId: string
  /** true：朋友欠我；false：我欠朋友。 */
  owedToMe: boolean
  /** 已还多少，和欠款同一种货币。 */
  paidSen: number
  /** 还剩多少，点了「不用还了」时是 0。 */
  leftSen: number
  /** 过了几天，按记账日期计算。 */
  days: number
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** 一笔还款抵掉多少欠款，用欠款的货币计算。 */
export const settledSen = (repay: Pick<Transaction, 'amountSen' | 'counterSen'>) => repay.counterSen ?? repay.amountSen

export const sumSettled = (repays: Transaction[]) => repays.reduce((sum, t) => sum + settledSen(t), 0)

/** 某笔欠款的有效还款。 */
export function repaysOf(transactions: Transaction[], debtId: string): Transaction[] {
  return transactions.filter((t) => t.type === 'repay' && t.originalTransactionId === debtId && t.deletedAt === null)
}

/** 所有有效的欠款，日期早的在前。同一个朋友互相欠的钱不抵消。 */
export function debtsOf(transactions: Transaction[], today: string): Debt[] {
  const paid = new Map<string, number>()
  for (const t of transactions) {
    if (t.type !== 'repay' || t.deletedAt !== null) continue
    paid.set(t.originalTransactionId!, (paid.get(t.originalTransactionId!) ?? 0) + settledSen(t))
  }
  return transactions
    .filter((t) => t.deletedAt === null && isDebt(t))
    .map((tx) => {
      const paidSen = paid.get(tx.id) ?? 0
      return {
        tx, personId: tx.personId!, owedToMe: tx.type === 'lend', paidSen,
        leftSen: tx.forgivenAt === null ? tx.amountSen - paidSen : 0, days: daysBetween(tx.date, today),
      }
    })
    .sort((a, b) => (a.tx.date === b.tx.date ? a.tx.createdAt - b.tx.createdAt : a.tx.date < b.tx.date ? -1 : 1))
}

/** 一种货币的欠款合计。 */
export function debtTotals(debts: Debt[], currency: Currency): { owedToMeSen: number; iOweSen: number } {
  let owedToMeSen = 0
  let iOweSen = 0
  for (const debt of debts) {
    if (debt.tx.currency !== currency) continue
    if (debt.owedToMe) owedToMeSen += debt.leftSen
    else iOweSen += debt.leftSen
  }
  return { owedToMeSen, iOweSen }
}
