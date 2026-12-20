import { NavLink } from 'react-router'
import { NAV_ITEMS } from '../../app/router/navigation'
import './NavList.css'

export type NavListOrientation = 'vertical' | 'horizontal'

export interface NavListProps {
  orientation?: NavListOrientation
  className?: string
}

function NavList({ orientation = 'vertical', className }: NavListProps) {
  const classes = ['fp-nav-list', `fp-nav-list--${orientation}`, className]
    .filter(Boolean)
    .join(' ')

  return (
    <ul className={classes}>
      {NAV_ITEMS.map((item) => (
        <li key={item.id} className="fp-nav-list__item">
          <NavLink
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              isActive
                ? 'fp-nav-list__link fp-nav-list__link--active'
                : 'fp-nav-list__link'
            }
          >
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

export default NavList