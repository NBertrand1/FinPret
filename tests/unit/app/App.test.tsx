// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApplicationBootstrapState } from '../../../src/app/initialization/use-application-bootstrap'
import { createEntityId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'
import App from '../../../src/App'

const { useApplicationBootstrapMock, retryMock } = vi.hoisted(() => ({
  useApplicationBootstrapMock: vi.fn(),
  retryMock: vi.fn(),
}))

vi.mock('../../../src/app/initialization/use-application-bootstrap', () => ({
  useApplicationBootstrap: useApplicationBootstrapMock,
}))

const currentYear = new Date().getFullYear()

function setBootstrapState(state: ApplicationBootstrapState): void {
  useApplicationBootstrapMock.mockReturnValue({ state, retry: retryMock })
}

beforeEach(() => {
  useApplicationBootstrapMock.mockReset()
  retryMock.mockReset()
  window.history.pushState(null, '', '/')
})

afterEach(() => {
  cleanup()
})

describe('App — états de démarrage', () => {
  it('annonce le chargement avec un statut accessible', () => {
    setBootstrapState({ status: 'loading' })

    render(<App />)

    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Chargement de FinPrêt' })).toBeTruthy()
  })

  it('affiche la préparation initiale requise', () => {
    setBootstrapState({
      status: 'onboardingRequired',
      settings: undefined,
      currentYear,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [],
        hasAnyBudget: false,
      },
    })

    render(<App />)

    expect(screen.getByRole('heading', { name: 'Préparation initiale nécessaire' })).toBeTruthy()
  })

  it('affiche une configuration incomplète sans lancer sa reprise quand le budget manque', () => {
    setBootstrapState({
      status: 'setupIncomplete',
      reason: 'budgetMissing',
      settings: {
        id: 'app',
        currency: parseCurrencyCode('XAF'),
        locale: 'fr-CM',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      currentYear,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [],
        hasAnyBudget: false,
      },
    })

    render(<App />)

    expect(screen.getByRole('heading', { name: 'Configuration à reprendre' })).toBeTruthy()
    expect(
      screen.getByText('Les paramètres sont enregistrés, mais aucun budget n’est encore présent.'),
    ).toBeTruthy()
    expect(screen.getByText('Aucune reprise ni écriture n’est lancée automatiquement.')).toBeTruthy()
  })

  it('affiche une configuration incomplète quand les paramètres manquent tout en conservant les budgets', () => {
    setBootstrapState({
      status: 'setupIncomplete',
      reason: 'settingsMissing',
      settings: undefined,
      currentYear,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [
          {
            id: createEntityId<'Budget'>(),
            seasonYear: currentYear - 1,
            total: { amountMinor: 50_000, currency: parseCurrencyCode('XAF') },
            allocations: [],
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        hasAnyBudget: true,
      },
    })

    render(<App />)

    expect(screen.getByRole('heading', { name: 'Configuration à reprendre' })).toBeTruthy()
    expect(
      screen.getByText('Les paramètres manquent. Les budgets déjà enregistrés sont conservés.'),
    ).toBeTruthy()
    expect(screen.getByText('Aucune reprise ni écriture n’est lancée automatiquement.')).toBeTruthy()
  })

  it('affiche le shell et l’accueil quand l’état est prêt avec un budget', () => {
    setBootstrapState({
      status: 'ready',
      settings: {
        id: 'app',
        currency: parseCurrencyCode('XAF'),
        locale: 'fr-CM',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      currentYear,
      budgetAvailability: {
        currentYearBudget: {
          id: createEntityId<'Budget'>(),
          seasonYear: currentYear,
          total: { amountMinor: 100_000, currency: parseCurrencyCode('XAF') },
          allocations: [],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
        otherBudgets: [],
        hasAnyBudget: true,
      },
    })

    render(<App />)

    expect(screen.getByRole('heading', { name: 'Accueil' })).toBeTruthy()
    expect(screen.getAllByRole('navigation', { name: 'Navigation principale' })).toHaveLength(2)
    expect(screen.queryByRole('heading', { name: 'Application initialisée' })).toBeNull()
    expect(
      screen.queryByText('Les données locales sont prêtes pour l’année sélectionnée.'),
    ).toBeNull()
  })

  it('affiche le shell et l’accueil quand l’état est prêt sans budget pour l’année courante', () => {
    setBootstrapState({
      status: 'ready',
      settings: {
        id: 'app',
        currency: parseCurrencyCode('XAF'),
        locale: 'fr-CM',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      currentYear,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [],
        hasAnyBudget: true,
      },
    })

    render(<App />)

    expect(screen.getByRole('heading', { name: 'Accueil' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Application initialisée' })).toBeNull()
    expect(
      screen.queryByText(
        `Aucun budget n’est disponible pour ${currentYear}. Les budgets des autres années restent conservés.`,
      ),
    ).toBeNull()
  })

  it('annonce les données invalides sans afficher leurs détails', () => {
    setBootstrapState({
      status: 'invalidData',
      issues: [{ path: 'locale', code: 'invalid_locale', message: 'Détail interne.' }],
      currentYear,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [],
        hasAnyBudget: false,
      },
    })

    render(<App />)

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Données enregistrées invalides' })).toBeTruthy()
    expect(screen.queryByText('Détail interne.')).toBeNull()
  })

  it('annonce une erreur technique sans stack trace', () => {
    setBootstrapState({
      status: 'error',
      source: 'settings',
      message: 'Les paramètres enregistrés n’ont pas pu être lus. Vous pouvez réessayer.',
      currentYear,
      budgetAvailability: undefined,
    })

    render(<App />)

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Impossible de charger les données' })).toBeTruthy()
    expect(screen.queryByText(/Error|stack/i)).toBeNull()
  })

  it('propose Réessayer sur l’erreur technique et appelle la reprise au clic', async () => {
    const user = userEvent.setup()
    setBootstrapState({
      status: 'error',
      source: 'bootstrap',
      message: 'FinPrêt n’a pas pu démarrer. Réessayez plus tard.',
    })

    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(retryMock).toHaveBeenCalledTimes(1)
  })

  it('fournit un lien d’évitement vers le contenu principal sans lien de marque redondant', () => {
    setBootstrapState({ status: 'loading' })

    render(<App />)

    const skipLink = screen.getByRole('link', { name: 'Aller au contenu principal' })
    expect(skipLink.getAttribute('href')).toBe('#contenu')
    expect(screen.getAllByRole('link')).toHaveLength(1)

    const main = screen.getByRole('main')
    expect(main.getAttribute('id')).toBe('contenu')
    expect(main.getAttribute('tabindex')).toBe('-1')
  })

  it('passe du chargement au shell sans déplacer le focus', () => {
    setBootstrapState({ status: 'loading' })

    const { rerender } = render(<App />)

    const main = screen.getByRole('main')
    const statusRegion = screen.getByRole('status')
    expect(statusRegion.getAttribute('aria-live')).toBe('polite')
    expect(statusRegion.getAttribute('aria-busy')).toBe('true')
    expect(main.getAttribute('aria-busy')).toBe('true')

    const initialFocus = document.activeElement

    setBootstrapState({
      status: 'ready',
      settings: {
        id: 'app',
        currency: parseCurrencyCode('XAF'),
        locale: 'fr-CM',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      currentYear,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [],
        hasAnyBudget: true,
      },
    })

    rerender(<App />)

    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Accueil' })).toBeTruthy()
    expect(document.activeElement).toBe(initialFocus)
  })

  it('n’imbrique pas role="alert" dans une région aria-live="polite"', () => {
    setBootstrapState({
      status: 'error',
      source: 'bootstrap',
      message: 'FinPrêt n’a pas pu démarrer. Réessayez plus tard.',
    })

    render(<App />)

    const alert = screen.getByRole('alert')
    expect(alert.closest('[aria-live="polite"]')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
