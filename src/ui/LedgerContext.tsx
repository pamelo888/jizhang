import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { db } from '../db/db'
import type { Account, Budget, BudgetCycle, Category, DriveLink, Person, Settings, Transaction, Trip } from '../db/types'
import { accountBalances } from '../domain/ledger'
import { formatRM, formatSen } from '../domain/money'

export interface Ledger {
  accounts: Account[]
  activeAccounts: Account[]
  accountById: Map<string, Account>
  categories: Category[]
  categoryById: Map<string, Category>
  /** 不含回收站。 */
  transactions: Transaction[]
  /** 含回收站。 */
  allTransactions: Transaction[]
  /** 含回收站。 */
  transactionById: Map<string, Transaction>
  trips: Trip[]
  tripById: Map<string, Trip>
  people: Person[]
  personById: Map<string, Person>
  budgetCycles: BudgetCycle[]
  budgets: Budget[]
  balances: Map<string, number>
  settings: Settings
  drive: DriveLink | null
  /** 显示金额，「隐藏金额」打开时变成 ••••。 */
  rm: (sen: number) => string
  amount: (sen: number) => string
}

const LedgerContext = createContext<Ledger | null>(null)

const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]))

/** 整本账一次读进来，数据一变（包括其他标签页改的）就自动更新。 */
export function LedgerProvider({ children }: { children: ReactNode }) {
  const loaded = useLiveQuery(async () => {
    try {
      return await db.transaction('r', db.tables, async () => ({
        accounts: await db.accounts.orderBy('sortOrder').toArray(),
        categories: await db.categories.orderBy('sortOrder').toArray(),
        allTransactions: await db.transactions.toArray(),
        trips: await db.trips.toArray(),
        people: await db.people.toArray(),
        budgetCycles: await db.budgetCycles.toArray(),
        budgets: await db.budgets.toArray(),
        settings: (await db.settings.get('main'))!,
        drive: (await db.drive.get('drive')) ?? null,
      }))
    } catch (error) {
      console.error(error)
      return 'failed' as const
    }
  })

  const ledger = useMemo((): Ledger | null => {
    if (!loaded || loaded === 'failed') return null
    const { accounts, categories, allTransactions, trips, people, settings } = loaded
    const hide = settings.hideAmounts
    return {
      ...loaded,
      activeAccounts: accounts.filter((a) => a.archivedAt === null),
      accountById: byId(accounts),
      categoryById: byId(categories),
      transactions: allTransactions.filter((t) => t.deletedAt === null),
      transactionById: byId(allTransactions),
      tripById: byId(trips),
      personById: byId(people),
      balances: accountBalances(accounts, allTransactions),
      rm: (sen) => (hide ? '••••' : formatRM(sen)),
      amount: (sen) => (hide ? '••••' : formatSen(sen)),
    }
  }, [loaded])

  if (loaded === 'failed') {
    return (
      <div className="blocked" role="alert">
        <h1>打不开账本</h1>
        <p>请确认没有使用无痕模式，并且手机还有空间，然后重新打开。</p>
        <button type="button" onClick={() => location.reload()}>重新打开</button>
      </div>
    )
  }
  if (!ledger) return null
  return <LedgerContext value={ledger}>{children}</LedgerContext>
}

export function useLedger(): Ledger {
  const ledger = useContext(LedgerContext)
  if (!ledger) throw new Error('useLedger 要放在 LedgerProvider 里')
  return ledger
}
