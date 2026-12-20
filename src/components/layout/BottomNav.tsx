import NavList from './NavList'
import './BottomNav.css'

function BottomNav() {
  return (
    <nav className="fp-bottom-nav" aria-label="Navigation principale">
      <NavList orientation="horizontal" />
    </nav>
  )
}

export default BottomNav