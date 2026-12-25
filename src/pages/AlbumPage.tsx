import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Page } from '../components/Page'
import type { Transaction } from '../db/types'
import { newestFirst } from '../domain/ledger'
import { describe } from '../ui/describe'
import { useLedger } from '../ui/LedgerContext'
import { PhotoThumb } from '../ui/photos'
import { dayLabel } from '../ui/text'
import { t } from '../i18n/t'

const PAGE_SIZE = 60

/** 按日期看照片，默认只看「吃」。选择放在网址里，看完大图返回时不会变。 */
export function AlbumPage() {
  const ledger = useLedger()
  const { transactions, categoryById, money } = ledger
  const [params, setParams] = useSearchParams()
  const [limit, setLimit] = useState(PAGE_SIZE)
  const all = params.get('show') === 'all'

  const shown = useMemo(() => transactions
    .filter((t) => t.photoIds.length > 0 && (all || categoryById.get(t.categoryId!)?.systemKey === 'eat'))
    .sort(newestFirst), [transactions, categoryById, all])
  const days = new Map<string, Transaction[]>()
  for (const tx of shown.slice(0, limit)) days.set(tx.date, [...(days.get(tx.date) ?? []), tx])

  return (
    <Page title={t('美食相册')} back="/records">
      <div className="chips" role="group" aria-label={t('显示哪些照片')}>
        <button type="button" aria-pressed={!all} onClick={() => setParams({}, { replace: true })}>{t('只看吃')}</button>
        <button type="button" aria-pressed={all} onClick={() => setParams({ show: 'all' }, { replace: true })}>{t('全部照片')}</button>
      </div>
      {shown.length === 0 && (
        <p className="empty">{all ? t('还没有照片。') : t('还没有吃的照片。')}<br />{t('记支出时点「拍照」或「相册」就能加。')}</p>
      )}
      {[...days].map(([date, items]) => (
        <section key={date} className="day">
          <h2>{dayLabel(date)}</h2>
          <ul className="album">
            {items.flatMap((tx) => tx.photoIds.map((photoId) => {
              const title = tx.note || describe(tx, ledger).title
              return (
                <li key={photoId}>
                  <Link to={`/records/${tx.id}/photos/${photoId}`}>
                    <PhotoThumb id={photoId} alt="" />
                    <span className="album-title">{title}</span> <span>{money(tx.amountSen, tx.currency)}</span>
                  </Link>
                </li>
              )
            }))}
          </ul>
        </section>
      ))}
      {shown.length > limit && (
        <button type="button" className="wide" onClick={() => setLimit(limit + PAGE_SIZE)}>{t('显示更早的照片')}</button>
      )}
    </Page>
  )
}
