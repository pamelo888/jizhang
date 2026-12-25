import type { ReactNode } from 'react'
import { useGoBack } from '../ui/navigation'
import { Icon } from './Icon'
import { t } from '../i18n/t'

export function Page({ title, back, action, children }: {
  title: string
  /** 填了就显示返回按钮；没有上一页时回到这个网址。 */
  back?: string
  action?: ReactNode
  children: ReactNode
}) {
  const goBack = useGoBack(back)
  return (
    <>
      <header className="page-header">
        {back !== undefined && (
          <button type="button" className="icon-button back" onClick={goBack} aria-label={t('返回')}><Icon name="back" /></button>
        )}
        <h1>{title}</h1>
        {action}
      </header>
      {children}
    </>
  )
}

export function FormError({ text }: { text: string | null }) {
  return <p className="form-error" role="alert">{text}</p>
}
