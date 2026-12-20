export type RouteId = 'dashboard' | 'budget' | 'expenses' | 'checklist'

export interface NavItem {
  id: RouteId
  label: string
  path: string
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'dashboard', label: 'Accueil', path: '/' },
  { id: 'budget', label: 'Budget', path: '/budget' },
  { id: 'expenses', label: 'Dépenses', path: '/depenses' },
  { id: 'checklist', label: 'Préparatifs', path: '/preparatifs' },
]