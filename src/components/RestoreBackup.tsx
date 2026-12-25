import { useState, type ChangeEvent } from 'react'
import { rule } from '../actions/core'
import { readBackup, restoreBackup, type Backup } from '../backup/backup'
import { channel } from '../channel'
import { db } from '../db/db'
import { todayInMalaysia } from '../domain/date'
import { accountBalances, disposableTotal } from '../domain/ledger'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { sortCurrencies, type Currency } from '../domain/currency'
import { FormError } from './Page'
import { rich, t } from '../i18n/t'

const countRecords = (transactions: { deletedAt: number | null }[]) =>
  transactions.filter((t) => t.deletedAt === null).length

/** 选文件 → 检查并显示摘要 → 确认覆盖。 */
export function RestoreBackup({ onExportFirst, onDone }: { onExportFirst?: () => void; onDone: () => void }) {
  const { accounts, transactions, moneyList } = useLedger()
  const [backup, setBackup] = useState<Backup | null>(null)
  const { busy, error, run } = useAction({ mayBeSlow: true })
  const toast = useToast()

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBackup(null)
    void run(async () => {
      rule(file.size < 100_000_000, t('文件太大了，不是记账 App 的备份'))
      setBackup(await readBackup(await file.text()))
    })
  }

  const restore = async () => {
    if (await run(() => restoreBackup(db, backup!))) {
      toast({ text: t('已恢复') })
      onDone()
    }
  }

  if (!backup) {
    return (
      <>
        <label className={busy ? 'button wide file-button busy' : 'button wide file-button'}>
          {busy ? t('正在检查…') : t('选择备份文件')}
          {/* 不限制文件类型：有些手机会把从 Drive 下载的 .json 显示成不能选。 */}
          <input type="file" disabled={busy} onChange={choose} />
        </label>
        <FormError text={error} />
      </>
    )
  }

  const { data, exportedAt } = backup
  const balances = accountBalances(data.accounts, data.transactions)
  const { mainCurrency } = data.settings
  const totals = sortCurrencies([mainCurrency, ...data.accounts.map((a) => a.currency)], mainCurrency)
    .map((currency): [Currency, number] => [currency, disposableTotal(data.accounts, balances, currency)])
  return (
    <div className="restore-summary">
      <dl className="status-list">
        <div><dt>{t('备份日期')}</dt><dd>{dayLabel(todayInMalaysia(exportedAt))}</dd></div>
        <div><dt>{t('账户')}</dt><dd>{t('{count} 个', { count: data.accounts.length })}</dd></div>
        <div><dt>{t('记录@many')}</dt><dd>{t('{count} 笔', { count: countRecords(data.transactions) })}</dd></div>
        <div><dt>{t('可支配总额')}</dt><dd>{moneyList(totals)}</dd></div>
      </dl>
      {backup.channel !== channel && (
        <p className="hint-box" role="note">
          {t(backup.channel === 'test'
            ? '这份备份来自测试版，里面可能不是真账，请确认没有选错文件。' : '这份备份来自正式版，请确认没有选错文件。')}
        </p>
      )}
      {accounts.length > 0 && (
        <div className="hint-box" role="note">
          <p>{rich('恢复会{overwrite}现在的整本账（{count} 笔记录），不会合并。', { overwrite: <strong>{t('覆盖')}</strong>, count: countRecords(transactions) })}</p>
          {onExportFirst && <p><button type="button" onClick={onExportFirst}>{t('先导出现在的账')}</button></p>}
        </div>
      )}
      <FormError text={error} />
      <div className="button-row">
        <button type="button" className={accounts.length > 0 ? 'button-danger' : 'primary'} disabled={busy}
          onClick={() => void restore()}>{accounts.length > 0 ? t('确认覆盖') : t('恢复这份备份')}</button>
        <button type="button" disabled={busy} onClick={() => setBackup(null)}>{t('取消')}</button>
      </div>
    </div>
  )
}
