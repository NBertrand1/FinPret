// @vitest-environment jsdom

import { StrictMode } from 'react'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import AppRouter from '../../../../src/app/router/AppRouter'

const ROUTE_CASES = [
  { path: '/', hash: '#/', heading: 'Accueil' },
  { path: '/budget', hash: '#/budget', heading: 'Budget' },
  { path: '/depenses', hash: '#/depenses', heading: 'Dépenses' },
  { path: '/preparatifs', hash: '#/preparatifs', heading: 'Préparatifs' },
] as const

beforeEach(() => {
  window.history.pushState(null, '', '/')
})

afterEach(() => {
  cleanup()
  window.history.pushState(null, '', '/')
})

describe('AppRouter', () => {
  it('affiche l’accueil par défaut dans le shell sans voler le focus initial', () => {
    render(<AppRouter />)

    expect(screen.getByRole('heading', { name: 'Accueil' })).toBeTruthy()
    expect(screen.getAllByRole('navigation', { name: 'Navigation principale' })).toHaveLength(2)
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(document.activeElement).toBe(document.body)
  })

  it.each(ROUTE_CASES)(
    'affiche $heading sur $path avec le shell et la navigation active',
    ({ hash, heading }) => {
      window.location.hash = hash

      render(<AppRouter />)

      const title = screen.getByRole('heading', { name: heading })
      expect(title.getAttribute('tabindex')).toBe('-1')

      // Shell présent : landmarks de navigation, main unique, banners du DOM.
      const navigations = screen.getAllByRole('navigation', {
        name: 'Navigation principale',
      })
      expect(navigations).toHaveLength(2)
      expect(screen.getAllByRole('main')).toHaveLength(1)
      expect(screen.getAllByRole('banner')).toHaveLength(2)

      // Aucun titre des autres pages n’est rendu.
      for (const other of ROUTE_CASES) {
        if (other.heading !== heading) {
          expect(screen.queryByRole('heading', { name: other.heading })).toBeNull()
        }
      }

      // Les quatre destinations, dans l’ordre, avec des liens natifs.
      const links = within(navigations[0]).getAllByRole('link')
      expect(links.map((link) => link.textContent)).toEqual([
        'Accueil',
        'Budget',
        'Dépenses',
        'Préparatifs',
      ])
      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        '#/',
        '#/budget',
        '#/depenses',
        '#/preparatifs',
      ])
      expect(links.every((link) => link.tagName === 'A')).toBe(true)

      // aria-current="page" uniquement sur la route active (les deux variantes).
      for (const link of screen.getAllByRole('link', { name: heading })) {
        expect(link.getAttribute('aria-current')).toBe('page')
      }
      for (const other of ROUTE_CASES) {
        if (other.heading !== heading) {
          for (const link of screen.getAllByRole('link', { name: other.heading })) {
            expect(link.getAttribute('aria-current')).toBeNull()
          }
        }
      }
    },
  )

  it('navigue vers Budget, déplace le focus sur son titre et marque la route active', async () => {
    const user = userEvent.setup()
    render(<AppRouter />)

    const budgetLinks = screen.getAllByRole('link', { name: 'Budget' })
    await user.click(budgetLinks[0])

    const budgetHeading = screen.getByRole('heading', { name: 'Budget' })
    expect(budgetHeading).toBeTruthy()
    expect(document.activeElement).toBe(budgetHeading)
    expect(window.location.hash).toBe('#/budget')
    for (const link of budgetLinks) {
      expect(link.getAttribute('aria-current')).toBe('page')
    }
    for (const link of screen.getAllByRole('link', { name: 'Accueil' })) {
      expect(link.getAttribute('aria-current')).toBeNull()
    }
  })

  it('restaure Accueil puis Budget avec précédent/suivant et déplace le focus', async () => {
    const user = userEvent.setup()
    render(
      <StrictMode>
        <AppRouter />
      </StrictMode>,
    )

    // Chargement initial : aucun vol de focus.
    expect(screen.getByRole('heading', { name: 'Accueil' })).toBeTruthy()
    expect(document.activeElement).toBe(document.body)

    await user.click(screen.getAllByRole('link', { name: 'Budget' })[0])
    expect(window.location.hash).toBe('#/budget')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Budget' }))

    await act(async () => {
      window.history.back()
    })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Accueil' })).toBeTruthy()
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Accueil' }))
    })
    expect(['', '#/']).toContain(window.location.hash)

    await act(async () => {
      window.history.forward()
    })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Budget' })).toBeTruthy()
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Budget' }))
    })
    expect(window.location.hash).toBe('#/budget')
  })

  it('redirige une route inconnue vers l’accueil', () => {
    window.location.hash = '#/inconnu'

    render(<AppRouter />)

    expect(screen.getByRole('heading', { name: 'Accueil' })).toBeTruthy()
  })
})