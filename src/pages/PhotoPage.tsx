import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams } from 'react-router'
import { Icon } from '../components/Icon'
import { Page } from '../components/Page'
import { db } from '../db/db'
import { describe } from '../ui/describe'
import { useLedger } from '../ui/LedgerContext'
import { useGoBack } from '../ui/navigation'
import { useImageUrl } from '../ui/photos'
import { dayLabel } from '../ui/text'
import { t } from '../i18n/t'

/** 看大图。换张时取代网址，所以按一次返回就能离开。 */
export function PhotoPage() {
  const { id, photoId } = useParams()
  const ledger = useLedger()
  const goBack = useGoBack(`/records/${id}`)
  const file = useLiveQuery(async () => (await db.photoFiles.get(photoId!)) ?? null, [photoId])
  const url = useImageUrl(file?.data)
  const tx = ledger.transactionById.get(id!)
  const index = tx?.photoIds.indexOf(photoId!) ?? -1
  if (!tx || index < 0) return <Page title={t('照片')} back="/records"><p className="empty">{t('这张照片已经不在了。')}</p></Page>

  const link = (offset: number, label: string) => {
    const next = tx.photoIds[index + offset]
    return next
      ? <Link className="button" replace to={`/records/${tx.id}/photos/${next}`}>{label}</Link>
      : <span />
  }
  return (
    <div className="viewer">
      <header>
        <button type="button" className="icon-button" onClick={goBack} aria-label={t('关闭')}><Icon name="close" /></button>
        <p>{dayLabel(tx.date)}{t('，')}{tx.note || describe(tx, ledger).title} {ledger.money(tx.amountSen, tx.currency)}</p>
      </header>
      {url && <img src={url} alt={t('第 {number} 张照片', { number: index + 1 })} />}
      {file === null && <p className="viewer-missing">{t('这张照片不在这台设备上。到「设置」→「备份与恢复」可以从备份找回。')}</p>}
      {tx.photoIds.length > 1 && (
        <footer>{link(-1, t('上一张'))}<span>{index + 1} / {tx.photoIds.length}</span>{link(1, t('下一张'))}</footer>
      )}
    </div>
  )
}
