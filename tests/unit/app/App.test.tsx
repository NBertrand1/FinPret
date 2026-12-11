// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApplicationBootstrapState } from '../../../src/app/initialization/use-application-bootstrap'
import { parseCurrencyCode } from '../../../src/utils/currency'
import App from '../../../src/App'

const { useApplicationBootstrapMock } = vi.hoisted(() => ({
  useApplicationBootstrapMock: vi.fn(),
}))

vi.mock('../../../src/app/initialization/use-application-bootstrap', () => ({
  useApplicationBootstrap: useApplicationBootstrapMock,
}))

const currentYear = new Date().getFullYear()

function setBootstrapState(state: ApplicationBootstrapState): void {
  useApplicationBootstrapMock.mockReturnValue(state)
}

beforeEach(() => {
  useApplicationBootstrapMock.mockReset()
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

  it('affiche une configuration incomplète sans lancer sa reprise', () => {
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
    expect(screen.getByText('Aucune reprise ni écriture n’est lancée automatiquement.')).toBeTruthy()
  })

  it('affiche l’état prêt et signale l’absence de budget pour l’année courante', () => {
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

    expect(screen.getByRole('heading', { name: 'Application initialisée' })).toBeTruthy()
    expect(screen.getByText(`Aucun budget n’est disponible pour ${currentYear}. Les budgets des autres années restent conservés.`)).toBeTruthy()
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
})
