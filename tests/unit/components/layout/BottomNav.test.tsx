// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import BottomNav from '../../../../src/components/layout/BottomNav'

afterEach(() => {
  cleanup()
})

describe('BottomNav', () => {
  it('expose le landmark de navigation principale avec les quatre entrées dans l’ordre', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <BottomNav />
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