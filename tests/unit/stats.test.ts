import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../src/db/types'
import { monthSummary, summarize } from '../../src/domain/ledger'
import {
  addMonths, categoryTotals, EMPTY_FILTERS, filterTransactions, monthRange, tripRecords, type Filters, type Names,
} from '../../src/domain/stats'

let count = 0
const tx = (changes: Partial<Transaction>): Transaction => ({
  id: `t${count++}`, type: 'expense', amountSen: 1000, currency: 'MYR', counterSen: null, date: '2027-01-10', accountId: 'tng', toAccountId: null,
  categoryId: 'eat', isOuting: false, tripId: null, personId: null, splitExpenseId: null, forgivenAt: null,
  originalTransactionId: null, parentTransferId: null, note: '', photoIds: [], deletedAt: null, createdAt: count, updatedAt: 0,
  ...changes,
})
const byId = (all: Transaction[]) => new Map(all.map((t) => [t.id, t]))
const label: Record<string, string> = {
  tng: 'TNG', cash: '现金', eat: '吃', car: '交通', play: '玩', salary: '工资', trip: '槟城旅行', ming: '阿明',
}
const lookup = (id: string | null) => label[id ?? '']
const names: Names = { account: lookup, category: lookup, trip: lookup, person: lookup, currency: () => 'MYR' }
const filter = (all: Transaction[], changes: Partial<Filters>) =>
  filterTransactions(all, { ...EMPTY_FILTERS, ...changes }, byId(all), names)

it('月份加减和起止日期，跨年和闰年都对', () => {
  expect([addMonths('2027-01', -1), addMonths('2026-12', 1), addMonths('2027-03', -15)]).toEqual(['2026-12', '2027-01', '2025-12'])
  expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' })
})

/** 槟城旅行：好料 60、车费 20、门票 30（跨月），另有平时的吃 12。 */
const trip = { isOuting: true, tripId: 'trip' }
const food = tx({ id: 'food', amountSen: 6000, ...trip, note: '好料' })
const all = [
  food,
  tx({ amountSen: 2000, categoryId: 'car', ...trip, accountId: 'cash' }),
  tx({ id: 'ticket', amountSen: 3000, categoryId: 'play', ...trip, date: '2027-02-01', note: 'Penang Hill' }),
  tx({ amountSen: 1200 }),
  tx({ type: 'income', categoryId: 'salary', amountSen: 200_000 }),
  tx({ type: 'transfer', categoryId: null, toAccountId: 'cash', amountSen: 5000 }),
  tx({ type: 'adjustment', categoryId: null, amountSen: -700 }),
  tx({ id: 'debt', type: 'lend', categoryId: null, personId: 'ming', amountSen: 4000 }),
  tx({ type: 'repay', categoryId: null, originalTransactionId: 'debt', amountSen: 1500, date: '2027-02-03' }),
  tx({ id: 'paid', personId: 'ming', accountId: null, amountSen: 800 }),
]
const back = tx({ type: 'refund', categoryId: null, originalTransactionId: 'food', amountSen: 1000, date: '2027-02-02' })

describe('出行花费', () => {
  it('SPEC 4.16：整趟 RM110，跨月也算', () => {
    const records = tripRecords(all, byId(all)).get('trip')!
    expect(summarize(records, 'MYR')).toEqual({ expenseSen: 11000, incomeSen: 0 })
    expect(categoryTotals(records, 'expense', byId(all), 'MYR').map((c) => [c.categoryId, c.sen])).toEqual([['eat', 6000], ['play', 3000], ['car', 2000]])
  })
  it('减去隔月的退款', () => {
    const more = [...all, back]
    expect(summarize(tripRecords(more, byId(more)).get('trip')!, 'MYR').expenseSen).toBe(10000)
  })
})

describe('分类统计', () => {
  it('净退款的分类没有占比，其余占比加起来是 1', () => {
    const more = [...all, back]
    const february = more.filter((t) => t.date.startsWith('2027-02'))
    expect(categoryTotals(february, 'expense', byId(more), 'MYR')).toEqual([
      { categoryId: 'play', sen: 3000, share: 1 }, { categoryId: 'eat', sen: -1000, share: null },
    ])
    const january = categoryTotals(more.filter((t) => t.date.startsWith('2027-01')), 'expense', byId(more), 'MYR')
    expect(january.reduce((sum, c) => sum + c.share!, 0)).toBeCloseTo(1)
    expect(january.reduce((sum, c) => sum + c.sen, 0)).toBe(monthSummary(more, '2027-01', 'MYR').expenseSen)
  })
  it('收入另外算', () => {
    expect(categoryTotals(all, 'income', byId(all), 'MYR')).toEqual([{ categoryId: 'salary', sen: 200_000, share: 1 }])
  })
})

describe('筛选', () => {
  it('分类 + 月份的合计，和统计的分类数字一样', () => {
    const more = [...all, back]
    for (const month of ['2027-01', '2027-02']) {
      const inMonth = more.filter((t) => t.date.startsWith(month))
      for (const { categoryId, sen } of categoryTotals(inMonth, 'expense', byId(more), 'MYR')) {
        expect(summarize(filter(more, { category: categoryId, ...monthRange(month) }), 'MYR').expenseSen).toBe(sen)
      }
    }
  })
  it('账户包含转入和转出；朋友包含还款和帮我付的', () => {
    expect(filter(all, { account: 'cash' }).map((t) => t.type)).toEqual(['expense', 'transfer'])
    expect(filter(all, { person: 'ming' }).map((t) => t.type)).toEqual(['lend', 'repay', 'expense'])
  })
  it('出行和「出去玩」包含退款', () => {
    const more = [...all, back]
    expect(filter(more, { trip: 'trip' })).toHaveLength(4)
    expect(filter(more, { outing: '1' })).toHaveLength(4)
  })
  it('关键字：备注、分类、账户、朋友、出行；不分大小写；几个词都要有', () => {
    expect(filter(all, { q: 'penang' }).map((t) => t.id)).toEqual(['ticket'])
    expect(filter(all, { q: '阿明' })).toHaveLength(3)
    expect(filter(all, { q: '槟城 交通' })).toHaveLength(1)
    expect(filter(all, { q: '工资' })).toHaveLength(1)
    expect(filter(all, { q: '  ' })).toHaveLength(all.length)
    expect(filter(all, { q: '没有这个' })).toHaveLength(0)
  })
  it('金额看绝对值，包含两端；没写完整时当作不限', () => {
    expect(filter(all, { min: '7', max: '8' }).map((t) => t.amountSen)).toEqual([-700, 800])
    expect(filter(all, { min: '7.' , max: 'abc' }).length).toBeGreaterThan(8)
  })
  it('多个条件要同时符合', () => {
    expect(filter(all, { type: 'expense', account: 'tng', from: '2027-02-01' }).map((t) => t.id)).toEqual(['ticket'])
  })
})
