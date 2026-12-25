import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { archiveAccount, createAccount, moveAccount, restoreAccount, setUpAccounts } from '../../src/actions/accounts'
import { createBackup, readBackup, restoreBackup } from '../../src/backup/backup'
import { LedgerDB } from '../../src/db/db'
import { accountBalances, disposableTotal } from '../../src/domain/ledger'

const NOW = Date.parse('2027-01-10T04:00:00Z')

let db: LedgerDB
beforeEach(async () => {
  db = new LedgerDB(`t-${Math.random()}`)
  await setUpAccounts(db, [
    { name: 'TNG', openingBalanceSen: 6000 },
    { name: 'Grab', openingBalanceSen: 0 },
    { name: '现金', openingBalanceSen: 10000 },
  ], NOW)
})
afterEach(() => db.delete())

const idOf = async (name: string) => (await db.accounts.where('name').equals(name).first())!.id
const move = async (name: string, direction: 'up' | 'down') => moveAccount(db, await idOf(name), direction, NOW)
/** 画面上看到的顺序：不含已归档。 */
const order = async () =>
  (await db.accounts.orderBy('sortOrder').toArray()).filter((a) => a.archivedAt === null).map((a) => a.name)

it('往上移一格，余额和总额不变', async () => {
  await move('现金', 'up')
  expect(await order()).toEqual(['TNG', '现金', 'Grab'])
  const accounts = await db.accounts.toArray()
  const balances = accountBalances(accounts, [])
  expect(balances.get(await idOf('现金'))).toBe(10000)
  expect(balances.get(await idOf('TNG'))).toBe(6000)
  expect(disposableTotal(accounts, balances, 'MYR')).toBe(16000)
})

it('连按两下往上，移两格', async () => {
  await Promise.all([move('现金', 'up'), move('现金', 'up')])
  expect(await order()).toEqual(['现金', 'TNG', 'Grab'])
})

it('已经在最上或最下时，顺序不变', async () => {
  await move('TNG', 'up')
  await move('现金', 'down')
  expect(await order()).toEqual(['TNG', 'Grab', '现金'])
})

it('中间隔着已归档的账户，按一下也会移动', async () => {
  await archiveAccount(db, await idOf('Grab'), NOW)
  await move('现金', 'up')
  expect(await order()).toEqual(['现金', 'TNG'])
  await restoreAccount(db, await idOf('Grab'), NOW)
  expect((await order()).sort()).toEqual(['Grab', 'TNG', '现金'])
})

it('调过顺序后，新账户仍排最后', async () => {
  await move('现金', 'up')
  await createAccount(db, 'new', {
    name: 'Maybank', openingBalanceSen: 0, openingDate: '2027-01-10', includeInDisposable: true, color: '#1f6fb5',
  }, NOW)
  expect(await order()).toEqual(['TNG', '现金', 'Grab', 'Maybank'])
})

it('备份再恢复，顺序还在', async () => {
  await move('现金', 'up')
  const { text } = await createBackup(db, 'test', NOW)
  await move('现金', 'down')
  await restoreBackup(db, await readBackup(text))
  expect(await order()).toEqual(['TNG', '现金', 'Grab'])
})
