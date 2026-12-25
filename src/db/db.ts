import Dexie, { type EntityTable, type Table } from 'dexie'
import { channel, type Channel } from '../channel'
import { splitCycles } from '../domain/budget'
import { todayInMalaysia } from '../domain/date'
import { defaultSettings, presetCategories } from './presets'
import type {
  Account, Budget, BudgetCycle, Category, DriveLink, Person, Photo, PhotoFile, Settings, Transaction, Trip,
} from './types'

/**
 * 两个版本在同一个网域下，浏览器只靠名称区分数据库。
 * 名称一旦发布就不能改，否则用户会看到一本空账。
 */
export function databaseName(target: Channel): string {
  return target === 'production' ? 'jizhang-ledger' : 'jizhang-ledger-test'
}

/** 例如 `2027-01-10-a1b2c3`。 */
export function newLedgerId(now: number): string {
  return `${todayInMalaysia(now)}-${crypto.randomUUID().slice(0, 6)}`
}

/**
 * 手机会暂停在背景的页面。读写到一半被暂停的话，账本会一直被占住，别的页面（例如 App 和 Chrome 标签）都存不了，
 * 要等它恢复。所以暂停前先放弃还没完成的：读取会在恢复时重来，写入会完整取消，并照常说明没有存好。
 */
function releaseWhenFrozen(target: Dexie): void {
  if (typeof document === 'undefined') return
  const active = new Set<IDBTransaction>()
  target.use({
    stack: 'dbcore',
    name: 'release-when-frozen',
    create: (core) => ({
      ...core,
      transaction: (tables, mode, options) => {
        const transaction = core.transaction(tables, mode, options) as IDBTransaction
        active.add(transaction)
        const done = () => { active.delete(transaction) }
        transaction.addEventListener('complete', done)
        transaction.addEventListener('abort', done)
        return transaction
      },
    }),
  })
  document.addEventListener('freeze', () => {
    for (const transaction of active) {
      try {
        transaction.abort()
      } catch {
        // 刚好完成了。
      }
    }
  })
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
  drive!: Table<DriveLink, 'drive'>
  photos!: EntityTable<Photo, 'id'>
  photoFiles!: EntityTable<PhotoFile, 'id'>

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
    this.version(2).stores({ drive: 'id' })
    this.version(3).stores({ photos: 'id, uploadedTo', photoFiles: 'id' }).upgrade((tx) =>
      tx.table('transactions').toCollection().modify({ photoIds: [] }))
    // 「吃」和「玩」改成各有各的周期。
    this.version(4).stores({ budgetCycles: 'id, &[scope+effectiveFrom]' }).upgrade(async (tx) => {
      const cycles = tx.table('budgetCycles')
      const split = splitCycles(await cycles.toArray(), await tx.table('budgets').toArray())
      await cycles.clear()
      await cycles.bulkAdd(split)
    })
    // 加入多种货币。之前的账全部是 RM。
    this.version(5).stores({
      budgetCycles: 'id, &[currency+scope+effectiveFrom]',
      budgets: 'id, &[currency+scope+effectiveFrom]',
    }).upgrade(async (tx) => {
      for (const name of ['accounts', 'budgetCycles', 'budgets']) {
        await tx.table(name).toCollection().modify({ currency: 'MYR' })
      }
      await tx.table('transactions').toCollection().modify({ currency: 'MYR', counterSen: null })
      await tx.table('settings').toCollection().modify({ mainCurrency: 'MYR' })
    })
    this.on('populate', () => this.writePresets())
    releaseWhenFrozen(this)
  }

  async writePresets(now: number = Date.now()): Promise<void> {
    await this.categories.bulkAdd(presetCategories(now))
    await this.settings.add(defaultSettings)
  }

  /**
   * 清掉整本账，准备放入另一本。要在事务里调用。
   * Drive 的连接留着，但以后存到新的文件夹。照片也留着，恢复的账本可能还用得到。
   */
  async clearLedger(now: number = Date.now()): Promise<void> {
    for (const table of this.tables) if (!['drive', 'photos', 'photoFiles'].includes(table.name)) await table.clear()
    await this.drive.toCollection().modify({ ledgerId: newLedgerId(now), savedChangeAt: null })
  }
}

/** 一键清空，回到第一次打开的样子。只允许测试版使用。 */
export async function clearAll(target: LedgerDB, targetChannel: Channel): Promise<void> {
  if (targetChannel !== 'test') throw new Error('正式版不能一键清空')
  await target.transaction('rw', target.tables, async () => {
    await target.clearLedger()
    await target.photos.clear()
    await target.photoFiles.clear()
    await target.writePresets()
  })
}

export const db = new LedgerDB(databaseName(channel))
