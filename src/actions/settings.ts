import type { LedgerDB } from '../db/db'
import type { Settings } from '../db/types'
import type { Currency } from '../domain/currency'
import { ledgerWrite } from './core'

/** 显示偏好，不算账本改动。 */
export async function updatePreferences(
  db: LedgerDB, changes: Partial<Pick<Settings, 'hideAmounts' | 'openToEntry'>>,
): Promise<void> {
  await db.settings.update('main', changes)
}

/** 换主要货币。记录、账户和其他货币的预算都不动，所以换回来时，原来的预算还在。 */
export function setMainCurrency(db: LedgerDB, mainCurrency: Currency, now = Date.now()): Promise<void> {
  return ledgerWrite(db, now, async () => {
    await db.settings.update('main', { mainCurrency })
  })
}
