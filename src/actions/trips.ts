import type { LedgerDB } from '../db/db'
import { cleanName, ledgerWrite, rule } from './core'
import { t } from '../i18n/t'

export function renameTrip(db: LedgerDB, id: string, newName: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const name = cleanName(newName, t('出行@word'))
    const same = await db.trips.where('name').equals(name).first()
    rule(!same || same.id === id, t('已经有叫「{name}」的出行', { name }))
    await db.trips.update(id, { name, updatedAt: now })
  })
}

/** 只去掉名称，支出（包括回收站里的）都保留。 */
export function deleteTrip(db: LedgerDB, id: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    await db.transactions.where('tripId').equals(id).modify({ tripId: null, updatedAt: now })
    await db.trips.delete(id)
  })
}
