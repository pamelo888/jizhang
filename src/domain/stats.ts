import type { Transaction } from '../db/types'
import type { Currency } from './currency'
import { parseAmount } from './money'

/** 统计、筛选和出行花费（SPEC 4.12、4.16）。收支合计一律用 ledger.ts 的 summarize。 */

type ById = Map<string, Transaction>

/** 退款的分类、「出去玩」和出行跟随原支出。 */
export const spendingOf = (t: Transaction, byId: ById) =>
  (t.type === 'refund' ? byId.get(t.originalTransactionId!) ?? t : t)

/** 还款的朋友跟随原欠款。 */
const personOf = (t: Transaction, byId: ById) =>
  (t.type === 'repay' ? byId.get(t.originalTransactionId!)?.personId ?? null : t.personId)

/** 往前或往后几个月：`addMonths('2027-01', -1)` 是 `2026-12`。 */
export function addMonths(month: string, count: number): string {
  const [year, index] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(year, index - 1 + count, 1)).toISOString().slice(0, 7)
}

export function monthRange(month: string): { from: string; to: string } {
  const [year, index] = month.split('-').map(Number) as [number, number]
  return { from: `${month}-01`, to: new Date(Date.UTC(year, index, 0)).toISOString().slice(0, 10) }
}

export interface CategoryTotal {
  categoryId: string
  /** 支出减去退款，可能是负数（净退款）。 */
  sen: number
  /** 占所有正数分类的比例；净退款的分类没有。 */
  share: number | null
}

/** 一种货币里，各分类的收入或净支出，多的在前。 */
export function categoryTotals(
  transactions: Transaction[], kind: 'expense' | 'income', byId: ById, currency: Currency,
): CategoryTotal[] {
  const totals = new Map<string, number>()
  for (const t of transactions) {
    if (t.currency !== currency) continue
    if (kind === 'income' ? t.type !== 'income' : t.type !== 'expense' && t.type !== 'refund') continue
    const id = spendingOf(t, byId).categoryId!
    totals.set(id, (totals.get(id) ?? 0) + (t.type === 'refund' ? -t.amountSen : t.amountSen))
  }
  const positive = [...totals.values()].reduce((sum, sen) => sum + Math.max(0, sen), 0)
  return [...totals]
    .map(([categoryId, sen]) => ({ categoryId, sen, share: sen > 0 ? sen / positive : null }))
    .filter((c) => c.sen !== 0)
    .sort((a, b) => b.sen - a.sen)
}

/** 每趟出行的所有支出和它们的退款，不管隔了几个月。 */
export function tripRecords(transactions: Transaction[], byId: ById): Map<string, Transaction[]> {
  const trips = new Map<string, Transaction[]>()
  for (const t of transactions) {
    const { tripId } = spendingOf(t, byId)
    if (tripId === null) continue
    const records = trips.get(tripId)
    if (records) records.push(t)
    else trips.set(tripId, [t])
  }
  return trips
}

/** 筛选条件，空白表示不限。都是文字，方便放进网址。 */
export const EMPTY_FILTERS = {
  q: '', type: '', account: '', category: '', outing: '', trip: '', person: '', from: '', to: '', min: '', max: '', currency: '',
}
export type Filters = typeof EMPTY_FILTERS

export interface Names {
  account: (id: string | null) => string | undefined
  category: (id: string | null) => string | undefined
  trip: (id: string | null) => string | undefined
  person: (id: string | null) => string | undefined
  /** 账户的货币。 */
  currency: (accountId: string | null) => Currency | undefined
}

/** 全部条件都符合才留下。金额没写完整时，当作不限。 */
export function filterTransactions(transactions: Transaction[], filters: Filters, byId: ById, names: Names): Transaction[] {
  const words = filters.q.toLowerCase().split(/\s+/).filter(Boolean)
  const limit = (text: string) => {
    const amount = parseAmount(text)
    return amount.ok ? amount.sen : null
  }
  const min = limit(filters.min)
  const max = limit(filters.max)
  return transactions.filter((t) => {
    if (filters.type && t.type !== filters.type) return false
    if (filters.account && t.accountId !== filters.account && t.toAccountId !== filters.account) return false
    if (filters.from && t.date < filters.from) return false
    if (filters.to && t.date > filters.to) return false
    const size = Math.abs(t.amountSen)
    if (min !== null && size < min) return false
    if (max !== null && size > max) return false
    const spending = spendingOf(t, byId)
    if (filters.category && spending.categoryId !== filters.category) return false
    // 换钱的转账，两边的货币都算。
    if (filters.currency && t.currency !== filters.currency && names.currency(t.toAccountId) !== filters.currency) return false
    if (filters.outing && !spending.isOuting) return false
    if (filters.trip && spending.tripId !== filters.trip) return false
    const person = personOf(t, byId)
    if (filters.person && person !== filters.person) return false
    if (words.length === 0) return true
    const text = [
      t.note, names.category(spending.categoryId), names.account(t.accountId), names.account(t.toAccountId),
      names.trip(spending.tripId), names.person(person),
    ].filter(Boolean).join('\n').toLowerCase()
    return words.every((word) => text.includes(word))
  })
}
