import { describe, expect, it } from 'vitest'
import { NAV_ITEMS } from '../../../../src/app/router/navigation'

describe('NAV_ITEMS', () => {
  it('contient les quatre sections dans l’ordre attendu', () => {
    expect(NAV_ITEMS.map((item) => item.id)).toEqual([
      'dashboard',
      'budget',
      'expenses',
      'checklist',
    ])
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      'Accueil',
      'Budget',
      'Dépenses',
      'Préparatifs',
    ])
    expect(NAV_ITEMS.map((item) => item.path)).toEqual([
      '/',
      '/budget',
      '/depenses',
      '/preparatifs',
    ])
  })

  it('expose des identifiants et des chemins uniques', () => {
    const ids = NAV_ITEMS.map((item) => item.id)
    const paths = NAV_ITEMS.map((item) => item.path)

    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(paths).size).toBe(paths.length)
    expect(NAV_ITEMS).toHaveLength(4)
  })
})