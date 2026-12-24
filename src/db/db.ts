import Dexie, { type EntityTable, type Table } from 'dexie'
import { channel, type Channel } from '../channel'
import { defaultSettings, presetCategories } from './presets'
import type {
  Account, Budget, BudgetCycle, Category, Person, Settings, Transaction, Trip,
} from './types'

/**
 * 两个版本在同一个网域下，浏览器只靠名称区分数据库。
 * 名称一旦发布就不能改，否则用户会看到一本空账。
 */
export function databaseName(target: Channel): string {
  return target === 'production' ? 'jizhang-ledger' : 'jizhang-ledger-test'
}

export class LedgerDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>
  categories!: EntityTable<Category, 'id'>
  transactions!: EntityTable<Transaction, 'id'>
  people!: EntityTable<Person, 'id'>
  trips!: EntityTable<Trip, 'id'>
  budgetCycles!: EntityTable<BudgetCycle, 'id'>
  budgets!: EntityTable<Budget, 'id'>
  settings!: Table<Settings, 'main'>

  constructor(name: string) {
    super(name)
    // 已发布的版本不能再改；要改结构时新增 version(2) 并写迁移。
    this.version(1).stores({
      accounts: 'id, &name, sortOrder',
      categories: 'id, &[kind+name], sortOrder',
      transactions:
        'id, date, accountId, toAccountId, categoryId, tripId, personId, splitExpenseId, originalTransactionId, parentTransferId, deletedAt',
      people: 'id, &name',
      trips: 'id, &name',
      budgetCycles: 'id, &effectiveFrom',
      budgets: 'id, &[scope+effectiveFrom]',
      settings: 'id',
    })
    this.on('populate', () => this.writePresets())
  }

  async writePresets(now: number = Date.now()): Promise<void> {
    await this.categories.bulkAdd(presetCategories(now))
    await this.settings.add(defaultSettings)
  }
}

/** 一键清空，回到第一次打开的样子。只允许测试版使用。 */
export async function clearAll(target: LedgerDB, targetChannel: Channel): Promise<void> {
  if (targetChannel !== 'test') throw new Error('正式版不能一键清空')
  await target.transaction('rw', target.tables, async () => {
    for (const table of target.tables) await table.clear()
    await target.writePresets()
  })
}

export const db = new LedgerDB(databaseName(channel))
