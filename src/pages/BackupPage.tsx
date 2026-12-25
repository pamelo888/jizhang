import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { createBackup, markBackedUp } from '../backup/backup'
import { createCsv } from '../backup/csv'
import { channel } from '../channel'
import { FormError, Page } from '../components/Page'
import { PhotoBackup } from '../components/PhotoBackup'
import { RestoreBackup } from '../components/RestoreBackup'
import { db } from '../db/db'
import { todayInMalaysia } from '../domain/date'
import { downloadFile, keepStorage } from '../ui/files'
import { useLedger } from '../ui/LedgerContext'
import { dayLabel } from '../ui/text'
import { useAction, useToast } from '../ui/Toast'
import { rich, t } from '../i18n/t'

export function BackupPage() {
  const { settings, accounts, categories, transactions, allTransactions, trips } = useLedger()
  const { busy, error, run } = useAction({ mayBeSlow: true })
  const [kept, setKept] = useState<boolean | null>(null)
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => { void keepStorage().then(setKept) }, [])

  const exportBackup = () => void run(async () => {
    const now = Date.now()
    const { fileName, text } = await createBackup(db, channel, now)
    downloadFile(fileName, text, 'application/json')
    await markBackedUp(db, now)
    toast({ text: t('已导出「{fileName}」，请到「下载」里确认', { fileName }) })
  })

  const exportCsv = () => void run(async () => {
    const people = await db.people.toArray()
    const text = createCsv({ accounts, categories, transactions: allTransactions, trips, people })
    downloadFile(t('记账明细-{date}.csv', { date: todayInMalaysia() }), text, 'text/csv;charset=utf-8')
  })

  return (
    <Page title={t('备份与恢复')} back="/settings">
      <section className="backup-section">
        <h2>{t('导出备份')}</h2>
        <p className="muted">
          {rich('账本存在这台设备上。手机丢了或清除了浏览器数据，只能靠备份找回，所以导出后请再存一份到手机以外的地方。不想每次动手，可以设置{drive}。', { drive: <Link to="/drive">{t('自动备份@word')}</Link> })}
        </p>
        <dl className="status-list">
          <div>
            <dt>{t('上次备份')}</dt>
            <dd>{settings.lastBackupAt === null ? t('还没有备份过') : dayLabel(todayInMalaysia(settings.lastBackupAt))}</dd>
          </div>
          {kept !== null && (
            <div>
              <dt>{t('防止浏览器自动清理')}</dt>
              <dd data-status={kept ? 'ready' : undefined}>{kept ? t('已开启') : t('未开启，请把 App 添加到桌面')}</dd>
            </div>
          )}
        </dl>
        <button type="button" className="primary wide" disabled={busy} onClick={exportBackup}>{t('导出备份')}</button>
        <p className="muted">{t('备份文件没有加密，拿到文件的人可以看到你的账目，请不要传给别人。')}</p>
        <FormError text={error} />
      </section>

      <section className="backup-section">
        <h2>{t('从备份恢复')}</h2>
        <RestoreBackup onExportFirst={exportBackup} onDone={() => void navigate('/', { replace: true })} />
      </section>

      <section className="backup-section">
        <h2>{t('照片@many')}</h2>
        <PhotoBackup />
      </section>

      <section className="backup-section">
        <h2>{t('导出 CSV')}</h2>
        <p className="muted">{t('用 Excel 查看明细，不包含回收站，也不能用来恢复。')}</p>
        <button type="button" className="wide" disabled={busy || transactions.length === 0} onClick={exportCsv}>
          {transactions.length === 0 ? t('还没有记录可以导出') : t('导出 CSV')}
        </button>
      </section>
    </Page>
  )
}
