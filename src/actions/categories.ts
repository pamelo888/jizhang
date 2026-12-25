import type { LedgerDB } from '../db/db'
import type { CategoryKind } from '../db/types'
import { cleanName, ledgerWrite, rule } from './core'
import { categoryName, nameToStore } from '../i18n/categoryName'
import { t } from '../i18n/t'

export interface CategoryInput {
  name: string
  icon: string
}

/** 返回要存进账本的名字。 */
async function checkNameFree(db: LedgerDB, kind: CategoryKind, name: string, ownId = '') {
  const stored = nameToStore(ownId, name)
  // 也要和画面上显示的名字比，否则英文画面里会出现两个 Food。
  const same = await db.categories
    .filter((c) => c.kind === kind && c.id !== ownId && (c.name === name || c.name === stored || categoryName(c) === name)).first()
  // 说出画面上看得到的那个名字，它可能和刚输入的不同。
  rule(!same, same ? t(same.archivedAt ? '「{name}」已停用，恢复它就能用' : '已经有叫「{name}」的分类', { name: categoryName(same) }) : '')
  return stored
}

export function createCategory(
  db: LedgerDB, id: string, kind: CategoryKind, input: CategoryInput, now = Date.now(),
): Promise<void> {
  return ledgerWrite(db, now, async () => {
    if (await db.categories.get(id)) return
    const name = cleanName(input.name, t('分类@word'))
    await checkNameFree(db, kind, name)
    const last = await db.categories.orderBy('sortOrder').last()
    await db.categories.add({
      id, kind, name, icon: input.icon, color: '#7d8791', systemKey: null, archivedAt: null,
      sortOrder: (last?.sortOrder ?? -1) + 1, createdAt: now, updatedAt: now,
    })
  })
}

export function updateCategory(db: LedgerDB, id: string, input: CategoryInput, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const category = await db.categories.get(id)
    rule(category, t('这个分类已经不存在'))
    const name = cleanName(input.name, t('分类@word'))
    const stored = await checkNameFree(db, category.kind, name, id)
    await db.categories.update(id, { name: stored, icon: input.icon, updatedAt: now })
  })
}

async function checkRemovable(db: LedgerDB, id: string) {
  const category = await db.categories.get(id)
  rule(category, t('这个分类已经不存在'))
  rule(category.systemKey === null, t('「{category}」可以改名，但不能停用或删除', { category: categoryName(category) }))
  const others = await db.categories
    .filter((c) => c.kind === category.kind && c.id !== id && c.archivedAt === null).count()
  rule(others > 0, t('至少要保留一个分类'))
}

export function archiveCategory(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    await checkRemovable(db, id)
    await db.categories.update(id, { archivedAt: now, updatedAt: now })
  })
}

export function restoreCategory(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    await db.categories.update(id, { archivedAt: null, updatedAt: now })
  })
}

export function deleteCategory(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    await checkRemovable(db, id)
    const used = await db.transactions.where('categoryId').equals(id).count()
    rule(used === 0, t('这个分类有记录（包括回收站里的），只能停用'))
    await db.categories.delete(id)
  })
}
