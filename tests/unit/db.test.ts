import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { clearAll, databaseName, LedgerDB } from '../../src/db/db'

const opened: LedgerDB[] = []
const open = (name: string) => {
  const db = new LedgerDB(name)
  opened.push(db)
  return db
}
afterEach(async () => {
  for (const db of opened.splice(0)) await db.delete()
})

describe('账本数据库', () => {
  it('第一次打开时写入预设分类和设置', async () => {
    const db = open('a')
    const categories = await db.categories.orderBy('sortOrder').toArray()
    const names = (kind: string) => categories.filter((c) => c.kind === kind).map((c) => c.name)
    expect(names('expense')).toEqual(['吃', '交通', '购物', '账单', '玩', '医疗', '手续费', '其他'])
    expect(names('income')).toEqual(['零花钱', '工资', '奖金', '其他'])
    expect(Object.fromEntries(categories.filter((c) => c.systemKey).map((c) => [c.systemKey, c.name])))
      .toEqual({ eat: '吃', play: '玩', fee: '手续费' })
    expect(await db.settings.get('main')).toMatchObject({ hideAmounts: false, openToEntry: true, lastBackupAt: null })
  })

  it('关掉再打开，不会重复写入预设', async () => {
    const first = open('a')
    await first.categories.update('expense-eat', { name: '吃饭' })
    first.close()
    const again = open('a')
    expect(await again.categories.count()).toBe(12)
    expect((await again.categories.get('expense-eat'))?.name).toBe('吃饭')
  })

  it('同一组分类、账户、朋友和出行不能重名', async () => {
    const db = open('a')
    const eat = (await db.categories.get('expense-eat'))!
    await expect(db.categories.add({ ...eat, id: 'x' })).rejects.toThrow()
    await db.people.add({ id: '1', name: '阿明', createdAt: 0, updatedAt: 0 })
    await expect(db.people.add({ id: '2', name: '阿明', createdAt: 0, updatedAt: 0 })).rejects.toThrow()
  })

  it('一次操作中途出错时，全部撤回', async () => {
    const db = open('a')
    await expect(db.transaction('rw', db.people, db.trips, async () => {
      await db.people.add({ id: '1', name: '阿明', createdAt: 0, updatedAt: 0 })
      throw new Error('中途出错')
    })).rejects.toThrow('中途出错')
    expect(await db.people.count()).toBe(0)
  })

  it('测试版和正式版用不同的数据库，清空测试版不影响正式版', async () => {
    expect(databaseName('test')).not.toBe(databaseName('production'))
    const test = open(databaseName('test'))
    const production = open(databaseName('production'))
    for (const db of [test, production]) await db.people.add({ id: '1', name: '阿明', createdAt: 0, updatedAt: 0 })
    await clearAll(test, 'test')
    expect(await test.people.count()).toBe(0)
    expect(await test.categories.count()).toBe(12)
    expect(await production.people.count()).toBe(1)
  })

  it('正式版拒绝一键清空', async () => {
    const db = open(databaseName('production'))
    await db.people.add({ id: '1', name: '阿明', createdAt: 0, updatedAt: 0 })
    await expect(clearAll(db, 'production')).rejects.toThrow()
    expect(await db.people.count()).toBe(1)
  })
})
