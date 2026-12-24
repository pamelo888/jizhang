import { NavLink } from 'react-router'
import { Icon, type IconName } from './Icon'

const ITEMS: { to: string; label: string; icon: IconName; primary?: boolean }[] = [
  { to: '/', label: '首页', icon: 'home' },
  { to: '/records', label: '明细', icon: 'records' },
  { to: '/new', label: '记一笔', icon: 'plus', primary: true },
  { to: '/budget', label: '预算', icon: 'budget' },
  { to: '/stats', label: '统计', icon: 'stats' },
]

export function Navigation() {
  return (
    <nav className="nav" aria-label="主导航">
      {ITEMS.map(({ to, label, icon, primary }) => (
        <NavLink key={to} to={to} end className={primary ? 'nav-item nav-primary' : 'nav-item'}>
          <span className="nav-icon"><Icon name={icon} /></span>
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
