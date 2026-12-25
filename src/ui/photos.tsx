import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from '../db/db'
import { t } from '../i18n/t'

/** 把照片数据变成可以显示的网址，不用时收回。 */
export function useImageUrl(data: ArrayBuffer | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!data) return
    const next = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }))
    setUrl(next)
    return () => {
      URL.revokeObjectURL(next)
      setUrl(null)
    }
  }, [data])
  return url
}

/** 已保存的小图。这台设备上没有这张照片时，显示灰色占位图。 */
export function PhotoThumb({ id, alt }: { id: string; alt: string }) {
  const photo = useLiveQuery(async () => (await db.photos.get(id)) ?? null, [id])
  return <Thumb data={photo?.thumb} alt={photo === null ? t('照片还没找回') : alt} missing={photo === null} />
}

export function Thumb({ data, alt, missing = false }: { data: ArrayBuffer | undefined; alt: string; missing?: boolean }) {
  const url = useImageUrl(data)
  return url
    ? <img className="thumb" src={url} alt={alt} />
    : <span className="thumb" role={missing ? 'img' : undefined} aria-label={missing ? alt : undefined}>{missing && '🖼️'}</span>
}
