import * as z from 'zod/mini'
import { CURRENCY_CODES } from '../domain/currency'
import { isDebt, settledSen } from '../domain/debts'
import { isValidDate } from '../domain/date'
import { MAX_AMOUNT_SEN } from '../domain/money'
import { MAX_PHOTOS } from '../photos/photos'
import type {
  Account, Budget, BudgetCycle, Category, Person, Settings, Transaction, TransactionType, Trip,
} from '../db/types'

/** 一本账的全部内容，也就是数据库里的每一张表。 */
export interface LedgerData {
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
  people: Person[]
  trips: Trip[]
  budgetCycles: BudgetCycle[]
  budgets: Budget[]
  settings: Settings
}

const id = z.string().check(z.minLength(1))
const photoId = z.string().check(z.regex(/^[0-9a-f-]{36}$/))
const ref = z.nullable(id)
const name = z.string().check(z.minLength(1))
const currency = z.enum(CURRENCY_CODES)
const time = z.int()
const sen = z.int()
const day = z.string().check(z.refine(isValidDate))
const stamps = { createdAt: time, updatedAt: time }
const named = z.strictObject({ id, name, ...stamps })

const shape: z.ZodMiniType<LedgerData> = z.strictObject({
  accounts: z.array(z.strictObject({
    id, name, currency, openingBalanceSen: sen, openingDate: day, includeInDisposable: z.boolean(),
    archivedAt: z.nullable(time), color: z.string(), icon: z.string(), sortOrder: z.number(), ...stamps,
  })),
  categories: z.array(z.strictObject({
    id, kind: z.enum(['expense', 'income']), name, systemKey: z.nullable(z.enum(['eat', 'play', 'fee'])),
    archivedAt: z.nullable(time), color: z.string(), icon: z.string(), sortOrder: z.number(), ...stamps,
  })),
  transactions: z.array(z.strictObject({
    id, type: z.enum(['expense', 'income', 'transfer', 'refund', 'adjustment', 'lend', 'borrow', 'repay']),
    amountSen: sen, currency, counterSen: z.nullable(z.int().check(z.positive(), z.maximum(MAX_AMOUNT_SEN))), date: day, accountId: ref, toAccountId: ref, categoryId: ref, isOuting: z.boolean(),
    tripId: ref, personId: ref, splitExpenseId: ref, forgivenAt: z.nullable(time), originalTransactionId: ref,
    parentTransferId: ref, note: z.string(), photoIds: z.array(photoId).check(z.maxLength(MAX_PHOTOS)), deletedAt: z.nullable(time), ...stamps,
  })),
  people: z.array(named),
  trips: z.array(named),
  budgetCycles: z.array(z.strictObject({
    id, currency, scope: z.enum(['eat', 'play']), kind: z.enum(['week', 'month']), startDay: z.int().check(z.minimum(1), z.maximum(28)), effectiveFrom: day,
  })),
  budgets: z.array(z.strictObject({
    id, currency, scope: z.enum(['eat', 'play']), effectiveFrom: day, baseSen: z.nullable(z.int().check(z.positive())),
  })),
  settings: z.strictObject({
    id: z.literal('main'), mainCurrency: currency, lastExpenseAccountId: ref, lastIncomeAccountId: ref, hideAmounts: z.boolean(),
    openToEntry: z.boolean(), lastBackupAt: z.nullable(time), backupSnoozedUntil: z.nullable(time),
    lastChangeAt: z.nullable(time),
  }),
})

type LinkField = 'accountId' | 'toAccountId' | 'categoryId' | 'originalTransactionId' | 'parentTransferId' | 'personId'
const LINK_FIELDS: LinkField[] = [
  'accountId', 'toAccountId', 'categoryId', 'originalTransactionId', 'parentTransferId', 'personId',
]

/** 每种记录必须填的关联字段（SPEC 5.4），其余必须为空。 */
const LINKS: Record<TransactionType, LinkField[][]> = {
  // 一般支出、朋友帮我付、手续费
  expense: [['accountId', 'categoryId'], ['categoryId', 'personId'], ['accountId', 'categoryId', 'parentTransferId']],
  income: [['accountId', 'categoryId']],
  transfer: [['accountId', 'toAccountId']],
  refund: [['accountId', 'originalTransactionId']],
  adjustment: [['accountId']],
  lend: [['accountId', 'personId']],
  borrow: [['accountId', 'personId']],
  repay: [['accountId', 'originalTransactionId']],
}

/** 各表之间的关系是否说得通。返回第一个问题，没问题返回 null。 */
function findProblem(data: LedgerData): string | null {
  const unique = (values: string[]) => new Set(values).size === values.length
  const tables = [data.accounts, data.categories, data.transactions, data.people, data.trips, data.budgetCycles, data.budgets]
  if (!tables.every((rows) => unique(rows.map((r) => r.id)))) return '编号重复'
  if (![data.accounts, data.people, data.trips].every((rows) => unique(rows.map((r) => r.name)))) return '名称重复'
  if (!unique(data.categories.map((c) => `${c.kind}:${c.name}`))) return '分类重复'
  if (!unique(data.budgetCycles.map((c) => `${c.currency}:${c.scope}:${c.effectiveFrom}`))) return '预算周期重复'
  if (data.budgetCycles.some((c) => c.kind === 'week' && c.startDay > 7)) return '预算周期不对'
  if (!unique(data.budgets.map((b) => `${b.currency}:${b.scope}:${b.effectiveFrom}`))) return '预算重复'
  if (!data.accounts.some((a) => a.archivedAt === null)) return '没有使用中的账户'
  for (const key of ['eat', 'play', 'fee']) {
    const found = data.categories.filter((c) => c.systemKey === key)
    if (found.length !== 1 || found[0]!.kind !== 'expense') return '缺少固定分类'
  }

  if (!unique(data.transactions.flatMap((t) => t.photoIds))) return '照片重复'

  const accounts = new Map(data.accounts.map((a) => [a.id, a.currency]))
  const people = new Set(data.people.map((p) => p.id))
  const trips = new Set(data.trips.map((t) => t.id))
  const categories = new Map(data.categories.map((c) => [c.id, c]))
  const transactions = new Map(data.transactions.map((t) => [t.id, t]))
  const missing = (set: { has: (key: string) => boolean }, key: string | null) => key !== null && !set.has(key)
  const settled = new Map<string, number>()

  for (const t of data.transactions) {
    const filled = LINK_FIELDS.filter((field) => t[field] !== null)
    if (!LINKS[t.type].some((fields) => fields.length === filled.length && fields.every((f) => filled.includes(f)))) {
      return '记录的栏目不对'
    }
    // 余额调整是两个余额相减，所以上限是其他记录的两倍以上，只检查不为 0。
    if (t.type === 'adjustment' ? t.amountSen === 0 : t.amountSen <= 0 || t.amountSen > MAX_AMOUNT_SEN) return '金额不对'
    if (missing(accounts, t.accountId) || missing(accounts, t.toAccountId)) return '记录的账户不存在'
    if (missing(people, t.personId)) return '记录的朋友不存在'
    if (missing(trips, t.tripId)) return '记录的出行不存在'
    if (missing(transactions, t.splitExpenseId)) return '同一次付款的记录不存在'
    if (t.toAccountId !== null && t.toAccountId === t.accountId) return '转账的两个账户相同'

    if (t.accountId !== null && t.currency !== accounts.get(t.accountId)) return '记录和账户的货币不同'
    if (t.type === 'transfer' ? (t.counterSen === null) !== (accounts.get(t.toAccountId!) === t.currency)
      : t.type !== 'repay' && t.counterSen !== null) return '换钱的数字不对'

    if (t.categoryId !== null) {
      const category = categories.get(t.categoryId)
      if (category?.kind !== t.type) return '记录的分类不对'
      if (t.type === 'expense' && t.parentTransferId === null && category.systemKey === 'play' && !t.isOuting) return '「出去玩」不对'
    }
    if (t.isOuting && (t.type !== 'expense' || t.parentTransferId !== null)) return '「出去玩」不对'
    if (t.photoIds.length > 0 && (t.type !== 'expense' || t.parentTransferId !== null)) return '照片不对'
    if (t.tripId !== null && !t.isOuting) return '出行不对'
    if (t.splitExpenseId !== null && t.type !== 'lend') return '同一次付款不对'
    if (t.forgivenAt !== null && !isDebt(t)) return '「不用还了」不对'

    if (t.parentTransferId !== null) {
      const parent = transactions.get(t.parentTransferId)
      if (parent?.type !== 'transfer' || parent.deletedAt !== t.deletedAt) return '手续费和转账对不上'
    }
    if (t.originalTransactionId !== null) {
      const original = transactions.get(t.originalTransactionId)
      const matches = original && (t.type === 'refund'
        ? original.type === 'expense' && original.parentTransferId === null
        // 删掉还款后，支出可以从「朋友帮我付」改成自己付，那笔还款还在回收站里。
        : isDebt(original) || (t.deletedAt !== null && original.type === 'expense'))
      if (!matches) return '退款或还款找不到原记录'
      if (t.deletedAt === null) {
        if (original.deletedAt !== null || t.date < original.date) return '退款或还款和原记录对不上'
        // 还款和退款在回收站时，原记录可以换货币，所以只检查有效的。
        const sameCurrency = original.currency === t.currency
        if (t.type === 'refund' ? !sameCurrency : sameCurrency !== (t.counterSen === null)) return '退款或还款的货币不对'
        const key = `${t.type}:${original.id}`
        settled.set(key, (settled.get(key) ?? 0) + settledSen(t))
        if (settled.get(key)! > original.amountSen) return '退款或还款超过原金额'
      }
    }
  }
  return null
}

/** 检查备份内容，通过后返回，否则抛出错误。 */
export function checkLedgerData(input: unknown): LedgerData {
  const parsed = shape.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error(`栏目不对：${issue?.path.join('.')}`)
  }
  const problem = findProblem(parsed.data)
  if (problem) throw new Error(problem)
  return parsed.data
}
