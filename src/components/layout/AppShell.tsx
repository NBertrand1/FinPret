import { useRef, type MouseEvent, type ReactNode } from 'react'
import BottomNav from './BottomNav'
import SidebarNav from './SidebarNav'
import SiteHeader from './SiteHeader'
import './AppShell.css'

export interface AppShellProps {
  children: ReactNode
  className?: string
}

function AppShell({ children, className }: AppShellProps) {
  const mainRef = useRef<HTMLElement>(null)

  const shellClasses = ['fp-app-shell', className].filter(Boolean).join(' ')

  function handleSkipLinkClick(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    mainRef.current?.focus()
  }

  return (
    <div className={shellClasses}>
      <a className="fp-skip-link" href="#contenu" onClick={handleSkipLinkClick}>
        Aller au contenu
      </a>
      <div className="fp-app-shell__header">
        <SiteHeader />
      </div>
      <div className="fp-app-shell__body">
        <div className="fp-app-shell__sidebar">
          <div className="fp-app-shell__sidebar-brand">
            <SiteHeader />
          </div>
          <SidebarNav />
        </div>
        <main id="contenu" tabIndex={-1} ref={mainRef} className="fp-app-shell__main">
          <div className="fp-app-shell__content">{children}</div>
        </main>
      </div>
      <div className="fp-app-shell__bottom-nav">
        <BottomNav />
      </div>
    </div>
  )
}

export default AppShell