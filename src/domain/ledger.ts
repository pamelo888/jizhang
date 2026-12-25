import type { Account, Transaction } from '../db/types'
import { sortCurrencies, type Currency } from './currency'
import { monthOf } from './date'

/** 首页最多显示几个账户，其余的收进「查看全部」。 */
export const HOME_ACCOUNTS = 4

/** 余额、总额和月度收支都从记录实时算出，全 App 只用这里的算法（SPEC 4.3、4.4）。 */

export type BalanceInput = Pick<
  Transaction, 'type' | 'amountSen' | 'date' | 'accountId' | 'toAccountId' | 'originalTransactionId' | 'counterSen'
>

/** 还款的方向取决于原来是「我欠朋友」还是「朋友欠我」。 */
function repaySign(original: Transaction | undefined): 1 | -1 {
  return original?.type === 'lend' ? 1 : -1
}

function effects(tx: BalanceInput, byId: Map<string, Transaction>): [accountId: string, delta: number][] {
  // 朋友帮我付的支出没有账户，不影响余额。
  if (tx.accountId === null) return []
  switch (tx.type) {
    case 'expense':
    case 'lend':
      return [[tx.accountId, -tx.amountSen]]
    case 'income':
    case 'refund':
    case 'borrow':
    case 'adjustment':
      return [[tx.accountId, tx.amountSen]]
    case 'transfer':
      return [[tx.accountId, -tx.amountSen], [tx.toAccountId!, tx.counterSen ?? tx.amountSen]]
    case 'repay':
      return [[tx.accountId, repaySign(byId.get(tx.originalTransactionId!)) * tx.amountSen]]
  }
}

/** 每个账户的余额。早于账户开始日期的记录不影响余额，因为初始余额已经包含了它。 */
export function accountBalances(accounts: Account[], transactions: Transaction[]): Map<string, number> {
  const balances = new Map(accounts.map((a) => [a.id, a.openingBalanceSen]))
  const openingDates = new Map(accounts.map((a) => [a.id, a.openingDate]))
  const byId = new Map(transactions.map((t) => [t.id, t]))
  for (const tx of transactions) {
    if (tx.deletedAt !== null) continue
    for (const [accountId, delta] of effects(tx, byId)) {
      const opening = openingDates.get(accountId)
      if (opening === undefined || tx.date < opening) continue
      balances.set(accountId, balances.get(accountId)! + delta)
    }
  }
  return balances
}

/** 一种货币里，使用中、且打开「计入可支配」的账户余额之和，负数照实计入。 */
export function disposableTotal(accounts: Account[], balances: Map<string, number>, currency: Currency): number {
  return accounts
    .filter((a) => a.currency === currency && a.archivedAt === null && a.includeInDisposable)
    .reduce((sum, a) => sum + balances.get(a.id)!, 0)
}

/** 一种货币的净支出和收入。退款冲减支出；转账、调整、欠款和还款不计入。首页、统计和筛选都用它。 */
export function summarize(transactions: Transaction[], currency: Currency): { expenseSen: number; incomeSen: number } {
  let expenseSen = 0
  let incomeSen = 0
  for (const tx of transactions) {
    if (tx.deletedAt !== null || tx.currency !== currency) continue
    if (tx.type === 'expense') expenseSen += tx.amountSen
    else if (tx.type === 'refund') expenseSen -= tx.amountSen
    else if (tx.type === 'income') incomeSen += tx.amountSen
  }
  return { expenseSen, incomeSen }
}

/** 某月的净支出和收入。退款算在退款当月。 */
export function monthSummary(transactions: Transaction[], month: string, currency: Currency) {
  return summarize(transactions.filter((tx) => monthOf(tx.date) === month), currency)
}

/** 有收支的货币，主要货币在前。 */
export function spendingCurrencies(transactions: Transaction[], main: Currency): Currency[] {
  return sortCurrencies(
    transactions.filter((t) => ['expense', 'refund', 'income'].includes(t.type)).map((t) => t.currency), main)
}

/** 每种货币的净支出，主要货币在前。没有支出时是空的。 */
export function expenseTotals(transactions: Transaction[], main: Currency): [Currency, number][] {
  return spendingCurrencies(transactions.filter((t) => t.type !== 'income'), main)
    .map((currency) => [currency, summarize(transactions, currency).expenseSen])
}

/** 新的在前；同一天按记下的先后。 */
export function newestFirst(a: Transaction, b: Transaction): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return b.createdAt - a.createdAt || feeLast(a, b)
}

/** 手续费和它的转账同时记下，固定排在转账后面。 */
export function feeLast(a: Transaction, b: Transaction): number {
  return Number(a.parentTransferId !== null) - Number(b.parentTransferId !== null)
}

/** 某笔支出的有效退款。 */
export function refundsOf(transactions: Transaction[], expenseId: string): Transaction[] {
  return transactions.filter(
    (t) => t.type === 'refund' && t.originalTransactionId === expenseId && t.deletedAt === null)
}

export function sumSen(transactions: Pick<Transaction, 'amountSen'>[]): number {
  return transactions.reduce((sum, t) => sum + t.amountSen, 0)
}

/** 最近一次有差额的对账日期。那次的差额可能已经包含了更早的漏记。 */
export function lastAdjustmentDate(transactions: Transaction[], accountId: string): string | null {
  let latest: string | null = null
  for (const t of transactions) {
    if (t.type !== 'adjustment' || t.accountId !== accountId || t.deletedAt !== null) continue
    if (latest === null || t.date > latest) latest = t.date
  }
  return latest
}
