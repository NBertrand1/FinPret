import NavList from './NavList'
import './SidebarNav.css'

function SidebarNav() {
  return (
    <nav className="fp-sidebar-nav" aria-label="Navigation principale">
      <NavList orientation="vertical" />
    </nav>
  )
}

export default SidebarNav