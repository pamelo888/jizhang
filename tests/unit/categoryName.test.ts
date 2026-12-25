import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createCategory, updateCategory } from '../../src/actions/categories'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import { LedgerDB } from '../../src/db/db'
import { categoryName } from '../../src/i18n/categoryName'
import { showLanguage } from '../../src/i18n/language'

let db: LedgerDB
beforeEach(() => { db = new LedgerDB(`language-${crypto.randomUUID()}`) })
afterEach(async () => { showLanguage('zh'); await db.delete() })

const shown = async (id: string) => categoryName((await db.categories.get(id))!)
const stored = async (id: string) => (await db.categories.get(id))!.name

it('没改过名的预设分类跟着语言，账本里存的不变', async () => {
  expect(await shown('expense-eat')).toBe('吃')
  showLanguage('en')
  expect(await shown('expense-eat')).toBe('Food')
  expect(await shown('income-other')).toBe('Other')
  expect(await stored('expense-eat')).toBe('吃')
})

it('改过名的和自己加的分类，换语言也照原样', async () => {
  await updateCategory(db, 'expense-eat', { name: '美食', icon: '🍜' })
  await createCategory(db, 'mine', 'expense', { name: '咖啡', icon: '☕' })
  // 名字刚好和预设的一样，但在别的种类里，也是用户自己打的。
  await createCategory(db, 'mine-2', 'income', { name: '吃', icon: '☕' })
  showLanguage('en')
  expect(await shown('expense-eat')).toBe('美食')
  expect(await shown('mine')).toBe('咖啡')
  expect(await shown('mine-2')).toBe('吃')
})

it('在英文画面只换图标，回到中文还是「吃」', async () => {
  showLanguage('en')
  await updateCategory(db, 'expense-eat', { name: 'Food', icon: '🍔' })
  showLanguage('zh')
  expect(await shown('expense-eat')).toBe('吃')
  expect((await db.categories.get('expense-eat'))!.icon).toBe('🍔')
})

it('英文画面里不能再加一个 Food', async () => {
  showLanguage('en')
  await expect(createCategory(db, 'mine', 'expense', { name: 'Food', icon: '☕' }))
    .rejects.toThrow('There is already a category called “Food”')
  await createCategory(db, 'mine', 'income', { name: 'Food', icon: '☕' })
})

it('中文名字被自己加的分类用了，改回英文名时说明和哪个重复', async () => {
  showLanguage('en')
  await updateCategory(db, 'expense-eat', { name: 'Meals', icon: '🍜' })
  await createCategory(db, 'mine', 'expense', { name: '吃', icon: '☕' })
  await expect(updateCategory(db, 'expense-eat', { name: 'Food', icon: '🍜' }))
    .rejects.toThrow('There is already a category called “吃”')
  expect(await stored('expense-eat')).toBe('Meals')
})

it('英文画面导出的备份，中文画面照样能恢复，内容一样', async () => {
  await updateCategory(db, 'expense-play', { name: '玩乐', icon: '🎡' })
  await db.accounts.add({
    id: 'a', name: '台币现金', currency: 'TWD', openingBalanceSen: 100, openingDate: '2026-01-01', includeInDisposable: true,
    archivedAt: null, color: '', icon: '', sortOrder: 0, createdAt: 1, updatedAt: 1,
  })
  const before = await createBackup(db, 'test', 1_800_000_000_000)
  showLanguage('en')
  const english = await createBackup(db, 'test', 1_800_000_000_000)
  expect(english.text).toBe(before.text)
  showLanguage('zh')
  await restoreBackup(db, await readBackup(english.text))
  expect(await stored('expense-eat')).toBe('吃')
  expect(await stored('expense-play')).toBe('玩乐')
  expect(await db.accounts.toArray()).toHaveLength(1)
})
