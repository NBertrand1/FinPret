import { useEffect, useRef, type ComponentType } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import AppShell from '../../components/layout/AppShell'
import AccueilPage from '../../features/dashboard/AccueilPage'
import BudgetPage from '../../features/budget/BudgetPage'
import DepensesPage from '../../features/expenses/DepensesPage'
import PreparatifsPage from '../../features/checklist/PreparatifsPage'
import { NAV_ITEMS, type RouteId } from './navigation'

const PAGE_COMPONENTS: Record<RouteId, ComponentType> = {
  dashboard: AccueilPage,
  budget: BudgetPage,
  expenses: DepensesPage,
  checklist: PreparatifsPage,
}

function RouteFocusManager() {
  const location = useLocation()
  const previousPathRef = useRef(location.pathname)

  useEffect(() => {
    if (previousPathRef.current === location.pathname) {
      return
    }
    previousPathRef.current = location.pathname
    document.querySelector<HTMLElement>('#contenu h1')?.focus()
  }, [location.pathname])

  return null
}

function AppRouter() {
  return (
    <HashRouter>
      <RouteFocusManager />
      <AppShell>
        <Routes>
          {NAV_ITEMS.map((item) => {
            const Page = PAGE_COMPONENTS[item.id]
            return <Route key={item.id} path={item.path} element={<Page />} />
          })}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </HashRouter>
  )
}

export default AppRouter