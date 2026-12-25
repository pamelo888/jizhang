import type { LedgerDB } from '../db/db'
import { cleanName, ledgerWrite, rule } from './core'
import { t } from '../i18n/t'

/** 要在账本的事务里调用。 */
export async function findOrCreatePerson(db: LedgerDB, personName: string, now: number): Promise<string> {
  const name = cleanName(personName, t('朋友@word'))
  const existing = await db.people.where('name').equals(name).first()
  if (existing) return existing.id
  const id = crypto.randomUUID()
  await db.people.add({ id, name, createdAt: now, updatedAt: now })
  return id
}

export function renamePerson(db: LedgerDB, id: string, newName: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const name = cleanName(newName, t('朋友@word'))
    const same = await db.people.where('name').equals(name).first()
    rule(!same || same.id === id, t('已经有叫「{name}」的朋友', { name }))
    await db.people.update(id, { name, updatedAt: now })
  })
}

/** 回收站里的记录也算，否则恢复后会不知道是谁欠的。 */
export function deletePerson(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const used = await db.transactions.where('personId').equals(id).count()
    rule(used === 0, t('这位朋友有欠款记录（包括已结清和回收站里的），不能删除'))
    await db.people.delete(id)
  })
}
