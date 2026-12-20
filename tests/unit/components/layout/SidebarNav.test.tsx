// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import SidebarNav from '../../../../src/components/layout/SidebarNav'

afterEach(() => {
  cleanup()
})

describe('SidebarNav', () => {
  it('expose le landmark de navigation principale avec les quatre entrées dans l’ordre', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <SidebarNav />
      </MemoryRouter>,
    )

    const navigation = screen.getByRole('navigation', { name: 'Navigation principale' })
    const links = within(navigation).getAllByRole('link')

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
  })
})