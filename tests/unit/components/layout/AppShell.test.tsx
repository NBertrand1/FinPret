// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import AppShell from '../../../../src/components/layout/AppShell'

function renderAppShell() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AppShell>
        <h1>Contenu de test</h1>
      </AppShell>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
})

describe('AppShell', () => {
  it('affiche le lien d’évitement, le header et le contenu enfant', () => {
    renderAppShell()

    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toBeTruthy()
    // Deux banners dans le DOM (mobile + sidebar desktop) : les media
    // queries n’en exposent qu’un seul par breakpoint, ce que jsdom ne
    // peut pas vérifier (validation visuelle après intégration).
    const banners = screen.getAllByRole('banner')
    expect(banners).toHaveLength(2)
    for (const banner of banners) {
      expect(banner.textContent).toContain('FinPrêt')
    }
    expect(screen.getByRole('heading', { name: 'Contenu de test' })).toBeTruthy()
  })

  it('expose un seul landmark main avec id="contenu" et tabIndex={-1}', () => {
    renderAppShell()

    const mains = screen.getAllByRole('main')

    expect(mains).toHaveLength(1)
    expect(mains[0].id).toBe('contenu')
    expect(mains[0].getAttribute('tabindex')).toBe('-1')
  })

  it('rend les deux variantes de navigation dans le DOM avec le même nom accessible', () => {
    renderAppShell()

    const navigations = screen.getAllByRole('navigation', {
      name: 'Navigation principale',
    })

    expect(navigations).toHaveLength(2)
    for (const navigation of navigations) {
      expect(navigation.querySelectorAll('a')).toHaveLength(4)
    }
  })

  it('déplace le focus vers le main au clic sur le skip-link sans modifier le hash', async () => {
    const user = userEvent.setup()
    renderAppShell()
    const main = screen.getByRole('main')
    const hashBefore = window.location.hash

    await user.click(screen.getByRole('link', { name: 'Aller au contenu' }))

    expect(document.activeElement).toBe(main)
    expect(main.getAttribute('tabindex')).toBe('-1')
    expect(window.location.hash).toBe(hashBefore)
  })

  it('conserve un vrai lien avec href="#contenu" sur le skip-link', () => {
    renderAppShell()

    const skipLink = screen.getByRole('link', { name: 'Aller au contenu' })

    expect(skipLink.tagName).toBe('A')
    expect(skipLink.getAttribute('href')).toBe('#contenu')
  })

  it('n’ajoute aucun élément interactif inutile', () => {
    const { container } = renderAppShell()

    expect(container.querySelectorAll('button')).toHaveLength(0)
    // 1 skip-link + 4 entrées sidebar + 4 entrées bottom-nav
    expect(screen.getAllByRole('link')).toHaveLength(9)
  })
})