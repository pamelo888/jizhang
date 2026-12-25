import type { TransactionType } from '../db/types'
import { feeLast } from '../domain/ledger'
import { CURRENCIES, type Currency } from '../domain/currency'
import { formatSen } from '../domain/money'
import type { LedgerData } from './schema'
import { t, type TextKey } from '../i18n/t'

const TYPES: Record<TransactionType, TextKey> = {
  expense: '支出', income: '收入', transfer: '转账', refund: '退款', adjustment: '余额调整',
  lend: '朋友欠我', borrow: '我欠朋友', repay: '还款',
}
const typeName = (type: TransactionType) => t(TYPES[type])
const HEADER: TextKey[] = ['日期', '类型', '金额', '货币', '分类@one', '账户@one', '转入账户', '出去玩', '出行', '朋友@one', '备注', '收到或抵掉的金额', '收到或抵掉的货币']

/** 用户写的文字：以 = + - @ 开头时加上单引号，免得 Excel 当成公式执行。 */
function textCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** 给 Excel 看的明细，不含回收站，不能用来恢复。开头的 BOM 让 Excel 正确显示中文。 */
export function createCsv(data: Pick<LedgerData, 'accounts' | 'categories' | 'transactions' | 'people' | 'trips'>): string {
  const names = (rows: { id: string; name: string }[]) => {
    const map = new Map(rows.map((r) => [r.id, r.name]))
    return (id: string | null | undefined) => (id ? map.get(id) ?? '' : '')
  }
  const [account, category, person, trip] = [data.accounts, data.categories, data.people, data.trips].map(names) as
    [ReturnType<typeof names>, ReturnType<typeof names>, ReturnType<typeof names>, ReturnType<typeof names>]
  const byId = new Map(data.transactions.map((t) => [t.id, t]))

  const currencies = new Map(data.accounts.map((a) => [a.id, a.currency]))
  const plain = (sen: number) => formatSen(sen).replaceAll(',', '')
  /** 两边货币不同的转账和还款，另一边是多少。 */
  const counter = (sen: number | null, currency: Currency | undefined) =>
    (sen === null || !currency ? ['', ''] : [plain(sen), CURRENCIES[currency].name])

  const yes = t('是')
  const rows = data.transactions
    .filter((t) => t.deletedAt === null)
    .sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt || feeLast(a, b) : a.date < b.date ? -1 : 1))
    .map((t) => {
      // 退款和还款跟随原记录。还款不是支出，所以不写分类和出行，免得筛选「吃」时算两次。
      const source = (t.originalTransactionId && byId.get(t.originalTransactionId)) || t
      const spending = t.type === 'repay' ? t : source
      return [
        t.date, typeName(t.type), plain(t.amountSen), CURRENCIES[t.currency].name,
        ...[category(spending.categoryId), account(t.accountId), account(t.toAccountId), spending.isOuting ? yes : '',
          trip(spending.tripId), person(source.personId), t.note].map(textCell),
        ...counter(t.counterSen, t.type === 'transfer' ? currencies.get(t.toAccountId!) : source.currency),
      ].join(',')
    })
  return `\uFEFF${[HEADER.map((name) => t(name)).join(','), ...rows].join('\r\n')}\r\n`
}
