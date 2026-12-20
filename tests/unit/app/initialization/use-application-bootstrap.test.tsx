// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Budget } from '../../../../src/types/budget'
import type { Settings } from '../../../../src/types/settings'
import { createEntityId } from '../../../../src/types/ids'
import { parseCurrencyCode } from '../../../../src/utils/currency'
import type { ApplicationInitializationResult } from '../../../../src/app/initialization/initialize-application'
import { appComposition } from '../../../../src/app/composition'
import { useApplicationBootstrap } from '../../../../src/app/initialization/use-application-bootstrap'

const { initializeApplicationMock } = vi.hoisted(() => ({
  initializeApplicationMock: vi.fn(),
}))

vi.mock('../../../../src/app/initialization/initialize-application', () => ({
  initializeApplication: initializeApplicationMock,
}))

const timestamp = '2026-01-01T00:00:00Z'
const currentYear = new Date().getFullYear()

function makeSettings(): Settings {
  return {
    id: 'app',
    currency: parseCurrencyCode('XAF'),
    locale: 'fr-CM',
    updatedAt: timestamp,
  }
}

function makeBudget(seasonYear: number): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear,
    total: { amountMinor: 50_000, currency: parseCurrencyCode('XAF') },
    allocations: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

const terminalResults: ApplicationInitializationResult[] = [
  {
    status: 'onboardingRequired',
    settings: undefined,
    currentYear,
    budgetAvailability: {
      currentYearBudget: undefined,
      otherBudgets: [],
      hasAnyBudget: false,
    },
  },
  {
    status: 'setupIncomplete',
    reason: 'budgetMissing',
    settings: makeSettings(),
    currentYear,
    budgetAvailability: {
      currentYearBudget: undefined,
      otherBudgets: [],
      hasAnyBudget: false,
    },
  },
  {
    status: 'ready',
    settings: makeSettings(),
    currentYear,
    budgetAvailability: {
      currentYearBudget: makeBudget(currentYear),
      otherBudgets: [],
      hasAnyBudget: true,
    },
  },
  {
    status: 'invalidData',
    issues: [{ path: 'locale', code: 'invalid_locale', message: 'Locale invalide.' }],
    currentYear,
    budgetAvailability: {
      currentYearBudget: undefined,
      otherBudgets: [],
      hasAnyBudget: false,
    },
  },
  {
    status: 'error',
    source: 'settings',
    message: 'Les paramètres enregistrés n’ont pas pu être lus. Vous pouvez réessayer.',
    currentYear,
    budgetAvailability: undefined,
  },
]

function deferred<T>() {
  let resolvePromise: (value: T) => void = () => {
    throw new Error('La promesse différée n’a pas été initialisée.')
  }
  let rejectPromise: (reason?: unknown) => void = () => {
    throw new Error('La promesse différée n’a pas été initialisée.')
  }
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve
    rejectPromise = reject
  })

  return { promise, resolve: resolvePromise, reject: rejectPromise }
}

describe('useApplicationBootstrap', () => {
  beforeEach(() => {
    initializeApplicationMock.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('commence en loading et appelle l’initialiseur avec la composition existante', () => {
    const pending = deferred<ApplicationInitializationResult>()
    initializeApplicationMock.mockReturnValue(pending.promise)

    const { result } = renderHook(() => useApplicationBootstrap())

    expect(result.current.state).toEqual({ status: 'loading' })
    expect(initializeApplicationMock).toHaveBeenCalledTimes(1)
    expect(initializeApplicationMock).toHaveBeenCalledWith(
      appComposition.settingsRepository,
      appComposition.services.budget,
    )
  })

  it.each(terminalResults)('adopte le résultat $status sans le transformer', async (expected) => {
    initializeApplicationMock.mockResolvedValue(expected)

    const { result } = renderHook(() => useApplicationBootstrap())

    await waitFor(() => expect(result.current.state).toEqual(expected))
  })

  it('masque les détails d’une exception inattendue', async () => {
    initializeApplicationMock.mockRejectedValue(new Error('détail technique privé'))

    const { result } = renderHook(() => useApplicationBootstrap())

    await waitFor(() => expect(result.current.state.status).toBe('error'))
    expect(result.current.state).toMatchObject({
      source: 'bootstrap',
      message: 'FinPrêt n’a pas pu démarrer. Réessayez plus tard.',
    })
    expect(JSON.stringify(result.current.state)).not.toContain('détail technique privé')
  })

  it('ignore le résultat d’un effet démonté', async () => {
    const pending = deferred<ApplicationInitializationResult>()
    initializeApplicationMock.mockReturnValue(pending.promise)

    const { result, unmount } = renderHook(() => useApplicationBootstrap())
    expect(result.current.state).toEqual({ status: 'loading' })

    unmount()
    await act(async () => {
      const onboardingResult = terminalResults.find(
        (candidate) => candidate.status === 'onboardingRequired',
      )
      if (!onboardingResult) throw new Error('Résultat onboarding absent du jeu de tests.')
      pending.resolve(onboardingResult)
      await pending.promise
    })

    expect(result.current.state).toEqual({ status: 'loading' })
  })

  it('ignore le rejet d’un effet démonté', async () => {
    const pending = deferred<ApplicationInitializationResult>()
    initializeApplicationMock.mockReturnValue(pending.promise)

    const { result, unmount } = renderHook(() => useApplicationBootstrap())
    expect(result.current.state).toEqual({ status: 'loading' })

    unmount()
    await act(async () => {
      pending.reject(new Error('rejet tardif'))
      await pending.promise.catch(() => undefined)
    })

    expect(result.current.state).toEqual({ status: 'loading' })
  })

  it('termine son initialisation correctement sous StrictMode', async () => {
    const readyResult = terminalResults.find((candidate) => candidate.status === 'ready')
    if (!readyResult) throw new Error('Résultat ready absent du jeu de tests.')
    initializeApplicationMock.mockResolvedValue(readyResult)

    const { result } = renderHook(() => useApplicationBootstrap(), {
      reactStrictMode: true,
    })

    await waitFor(() => expect(initializeApplicationMock).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(result.current.state).toEqual(readyResult))
    expect(initializeApplicationMock).toHaveBeenCalled()
  })

  it('ignore la résolution tardive du premier effet sous StrictMode', async () => {
    const firstPending = deferred<ApplicationInitializationResult>()
    const secondPending = deferred<ApplicationInitializationResult>()
    const onboardingResult = terminalResults.find(
      (candidate) => candidate.status === 'onboardingRequired',
    )
    const readyResult = terminalResults.find((candidate) => candidate.status === 'ready')
    if (!onboardingResult || !readyResult) {
      throw new Error('Résultats de test manquants.')
    }

    initializeApplicationMock
      .mockReturnValueOnce(firstPending.promise)
      .mockReturnValueOnce(secondPending.promise)

    const { result } = renderHook(() => useApplicationBootstrap(), {
      reactStrictMode: true,
    })

    await waitFor(() => expect(initializeApplicationMock).toHaveBeenCalledTimes(2))
    expect(result.current.state).toEqual({ status: 'loading' })

    await act(async () => {
      secondPending.resolve(readyResult)
      await secondPending.promise
    })

    expect(result.current.state).toEqual(readyResult)

    await act(async () => {
      firstPending.resolve(onboardingResult)
      await firstPending.promise
    })

    expect(result.current.state).toEqual(readyResult)
  })

  it('relance l’initialisation après une erreur technique et revient au chargement', async () => {
    const pending = deferred<ApplicationInitializationResult>()
    const readyResult = terminalResults.find((candidate) => candidate.status === 'ready')
    if (!readyResult) {
      throw new Error('Résultat de test manquant.')
    }

    initializeApplicationMock
      .mockRejectedValueOnce(new Error('détail technique privé'))
      .mockReturnValueOnce(pending.promise)

    const { result } = renderHook(() => useApplicationBootstrap())

    await waitFor(() => expect(result.current.state.status).toBe('error'))

    await act(async () => {
      result.current.retry()
    })
    expect(result.current.state).toEqual({ status: 'loading' })

    await act(async () => {
      pending.resolve(readyResult)
      await pending.promise
    })

    expect(result.current.state).toEqual(readyResult)
    expect(initializeApplicationMock).toHaveBeenCalledTimes(2)
  })

  it('permet plusieurs tentatives successives après des erreurs répétées', async () => {
    const readyResult = terminalResults.find((candidate) => candidate.status === 'ready')
    if (!readyResult) {
      throw new Error('Résultat de test manquant.')
    }

    initializeApplicationMock
      .mockRejectedValueOnce(new Error('premier échec'))
      .mockRejectedValueOnce(new Error('second échec'))
      .mockResolvedValueOnce(readyResult)

    const { result } = renderHook(() => useApplicationBootstrap())

    await waitFor(() => expect(result.current.state.status).toBe('error'))

    await act(async () => {
      result.current.retry()
    })
    await waitFor(() => expect(result.current.state.status).toBe('error'))

    await act(async () => {
      result.current.retry()
    })
    await waitFor(() => expect(result.current.state).toEqual(readyResult))

    expect(initializeApplicationMock).toHaveBeenCalledTimes(3)
  })

  it('ignore la réponse obsolète d’une tentative remplacée par une reprise', async () => {
    const firstPending = deferred<ApplicationInitializationResult>()
    const secondPending = deferred<ApplicationInitializationResult>()
    const onboardingResult = terminalResults.find(
      (candidate) => candidate.status === 'onboardingRequired',
    )
    const readyResult = terminalResults.find((candidate) => candidate.status === 'ready')
    if (!onboardingResult || !readyResult) {
      throw new Error('Résultats de test manquants.')
    }

    initializeApplicationMock
      .mockReturnValueOnce(firstPending.promise)
      .mockReturnValueOnce(secondPending.promise)

    const { result } = renderHook(() => useApplicationBootstrap())
    expect(result.current.state).toEqual({ status: 'loading' })

    await act(async () => {
      result.current.retry()
    })
    expect(result.current.state).toEqual({ status: 'loading' })

    await act(async () => {
      secondPending.resolve(readyResult)
      await secondPending.promise
    })
    expect(result.current.state).toEqual(readyResult)

    await act(async () => {
      firstPending.resolve(onboardingResult)
      await firstPending.promise
    })
    expect(result.current.state).toEqual(readyResult)
  })
})
