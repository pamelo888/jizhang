import { NavLink } from 'react-router'
import { Icon, type IconName } from './Icon'
import { t, type TextKey } from '../i18n/t'

const ITEMS: { to: string; label: TextKey; icon: IconName; primary?: boolean }[] = [
  { to: '/', label: '首页', icon: 'home' },
  { to: '/records', label: '明细', icon: 'records' },
  { to: '/new', label: '记一笔', icon: 'plus', primary: true },
  { to: '/budget', label: '预算', icon: 'budget' },
  { to: '/stats', label: '统计', icon: 'stats' },
]

export function Navigation() {
  return (
    <nav className="nav" aria-label={t('主导航')}>
      {ITEMS.map(({ to, label, icon, primary }) => (
        <NavLink key={to} to={to} end className={primary ? 'nav-item nav-primary' : 'nav-item'}>
          <span className="nav-icon"><Icon name={icon} /></span>
          <span>{t(label)}</span>
        </NavLink>
      ))}
    </nav>
  )
}
