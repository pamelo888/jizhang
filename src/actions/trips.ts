import type { LedgerDB } from '../db/db'
import { cleanName, ledgerWrite, rule } from './core'

export function renameTrip(db: LedgerDB, id: string, newName: string, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    const name = cleanName(newName, '出行')
    const same = await db.trips.where('name').equals(name).first()
    rule(!same || same.id === id, `已经有叫「${name}」的出行`)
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
