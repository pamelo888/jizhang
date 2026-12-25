import { useState, type ChangeEvent } from 'react'
import { explainError, RuleError } from '../actions/core'
import { compressPhoto } from '../photos/compress'
import { MAX_PHOTOS, type NewPhoto } from '../photos/photos'
import { PhotoThumb, Thumb } from '../ui/photos'
import { FormError } from './Page'
import { t } from '../i18n/t'

/** 表单里的照片：已保存的只有编号，新加的还带着内容。 */
export interface PhotoDraft {
  ids: string[]
  added: NewPhoto[]
}

export function PhotoPicker({ photos, onChange, onBusy }: {
  photos: PhotoDraft
  onChange: (update: (before: PhotoDraft) => PhotoDraft) => void
  onBusy: (busy: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const left = MAX_PHOTOS - photos.ids.length

  const add = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length === 0) return
    setError(files.length > left ? t('每笔最多 {max} 张，只加了前 {left} 张', { max: MAX_PHOTOS, left }) : null)
    setBusy(true)
    onBusy(true)
    try {
      for (const file of files.slice(0, left)) {
        const photo = await compressPhoto(file)
        onChange((before) => ({ ids: [...before.ids, photo.id], added: [...before.added, photo] }))
      }
    } catch (cause) {
      if (!(cause instanceof RuleError)) console.error(cause)
      setError(cause instanceof RuleError ? explainError(cause) : t('照片没有加成功，请再试一次'))
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }

  const remove = (id: string) => {
    setError(null)
    onChange((before) => ({ ids: before.ids.filter((each) => each !== id), added: before.added.filter((p) => p.id !== id) }))
  }

  return (
    <fieldset>
      <legend>{t('照片（选填，最多 {max} 张）', { max: MAX_PHOTOS })}</legend>
      <div className="photo-picker">
        {photos.ids.map((id, index) => {
          const added = photos.added.find((p) => p.id === id)
          const label = t('第 {number} 张照片', { number: index + 1 })
          return (
            <div key={id} className="photo-item">
              {added ? <Thumb data={added.thumb} alt={label} /> : <PhotoThumb id={id} alt={label} />}
              <button type="button" aria-label={t('拿掉第 {number} 张照片', { number: index + 1 })} onClick={() => remove(id)}>×</button>
            </div>
          )
        })}
        {left > 0 && (busy ? <span className="muted">{t('正在压缩…')}</span> : (
          <>
            {/* 分成两个按钮：有些安卓手机的相册画面里没有拍照。 */}
            <label className="button file-button">{t('拍照')}
              <input type="file" accept="image/*" capture="environment" onChange={(event) => void add(event)} />
            </label>
            <label className="button file-button">{t('相册')}
              <input type="file" accept="image/*" multiple onChange={(event) => void add(event)} />
            </label>
          </>
        ))}
      </div>
      <FormError text={error} />
    </fieldset>
  )
}
