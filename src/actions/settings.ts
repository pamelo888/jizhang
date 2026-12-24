import type { LedgerDB } from '../db/db'
import type { Settings } from '../db/types'

/** 显示偏好，不算账本改动。 */
export async function updatePreferences(
  db: LedgerDB, changes: Partial<Pick<Settings, 'hideAmounts' | 'openToEntry'>>,
): Promise<void> {
  await db.settings.update('main', changes)
}
