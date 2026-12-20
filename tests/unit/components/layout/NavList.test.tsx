// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import NavList from '../../../../src/components/layout/NavList'

function renderNavList(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <NavList />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
})

describe('NavList', () => {
  it('affiche les quatre liens dans l’ordre avec leurs destinations', () => {
    renderNavList('/budget')

    const links = screen.getAllByRole('link')

    expect(links.map((link) => link.textContent)).toEqual([
      'Accueil',
      'Budget',
      'Dépenses',
      'Préparatifs',
    ])
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/budget',
      '/depenses',
      '/preparatifs',
    ])
    expect(screen.getByRole('list')).toBeTruthy()
    expect(links.every((link) => link.tagName === 'A')).toBe(true)
  })

  it('marque uniquement la route active avec aria-current="page"', () => {
    renderNavList('/budget')

    expect(screen.getByRole('link', { name: 'Budget' }).getAttribute('aria-current')).toBe(
      'page',
    )
    expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBeNull()
    expect(screen.getByRole('link', { name: 'Dépenses' }).getAttribute('aria-current')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Préparatifs' }).getAttribute('aria-current'),
    ).toBeNull()
  })

  it('marque Accueil comme actif uniquement sur la racine', () => {
    renderNavList('/')

    expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBe(
      'page',
    )
    expect(screen.getByRole('link', { name: 'Budget' }).getAttribute('aria-current')).toBeNull()
  })

  it('n’utilise aucun bouton pour naviguer', () => {
    const { container } = renderNavList('/')

    expect(container.querySelectorAll('button')).toHaveLength(0)
  })

  it('est navigable au clavier avec Tab puis Entrée', async () => {
    const user = userEvent.setup()
    renderNavList('/')

    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Accueil' }))

    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Budget' }))

    await user.keyboard('{Enter}')

    expect(screen.getByRole('link', { name: 'Budget' }).getAttribute('aria-current')).toBe(
      'page',
    )
    expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBeNull()
  })
})