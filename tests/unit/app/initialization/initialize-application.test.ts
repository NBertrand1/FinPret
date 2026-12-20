import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Budget } from '../../../../src/types/budget'
import type { Settings } from '../../../../src/types/settings'
import { createEntityId } from '../../../../src/types/ids'
import { parseCurrencyCode } from '../../../../src/utils/currency'
import type { BudgetService } from '../../../../src/services/budget.service'
import type { SettingsRepository } from '../../../../src/repositories/settings.repository'
import { initializeApplication } from '../../../../src/app/initialization/initialize-application'

const timestamp = '2026-01-01T00:00:00Z'

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    id: 'app',
    currency: parseCurrencyCode('XAF'),
    locale: 'fr-CM',
    updatedAt: timestamp,
    ...overrides,
  }
}

function makeBudget(seasonYear: number): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear,
    total: { amountMinor: 100_000, currency: parseCurrencyCode('XAF') },
    allocations: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

function makeDependencies(options: {
  settings?: Settings
  budgets?: Budget[]
  settingsError?: Error
  budgetsError?: Error
} = {}) {
  const settingsGet = vi.fn<SettingsRepository['get']>()
  const budgetGetAll = vi.fn<BudgetService['getAll']>()
  const settingsSave = vi.fn<SettingsRepository['save']>()
  const budgetCreate = vi.fn<BudgetService['create']>()

  settingsGet.mockResolvedValue(options.settings)
  budgetGetAll.mockResolvedValue(options.budgets ?? [])
  if (options.settingsError) settingsGet.mockRejectedValue(options.settingsError)
  if (options.budgetsError) budgetGetAll.mockRejectedValue(options.budgetsError)

  return {
    settingsRepository: { get: settingsGet, save: settingsSave },
    budgetService: { getAll: budgetGetAll, create: budgetCreate },
    settingsGet,
    budgetGetAll,
    settingsSave,
    budgetCreate,
  }
}

describe('initializeApplication', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('demande l’onboarding quand aucun paramètre ni budget n’existe', async () => {
    const dependencies = makeDependencies()

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'onboardingRequired',
      settings: undefined,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [],
        hasAnyBudget: false,
      },
    })
    expect(dependencies.settingsGet).toHaveBeenCalledTimes(1)
    expect(dependencies.budgetGetAll).toHaveBeenCalledTimes(1)
    expect(dependencies.settingsSave).not.toHaveBeenCalled()
    expect(dependencies.budgetCreate).not.toHaveBeenCalled()
  })

  it('retourne ready avec des paramètres valides et le budget de l’année courante', async () => {
    const currentYear = new Date().getFullYear()
    const settings = makeSettings()
    const budget = makeBudget(currentYear)
    const dependencies = makeDependencies({ settings, budgets: [budget] })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'ready',
      currentYear,
      settings,
      budgetAvailability: {
        currentYearBudget: budget,
        otherBudgets: [],
        hasAnyBudget: true,
      },
    })
    expect(result.status === 'ready' && result.settings).toBe(settings)
  })

  it('distingue le budget courant et les budgets des autres années simultanément', async () => {
    const currentYear = new Date().getFullYear()
    const settings = makeSettings()
    const previousBudget = makeBudget(currentYear - 1)
    const currentBudget = makeBudget(currentYear)
    const nextBudget = makeBudget(currentYear + 1)
    const dependencies = makeDependencies({
      settings,
      budgets: [previousBudget, currentBudget, nextBudget],
    })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'ready',
      currentYear,
      settings,
      budgetAvailability: {
        currentYearBudget: currentBudget,
        otherBudgets: [previousBudget, nextBudget],
        hasAnyBudget: true,
      },
    })
  })

  it('signale un budget manquant lorsque les paramètres existent seuls', async () => {
    const settings = makeSettings()
    const dependencies = makeDependencies({ settings })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'setupIncomplete',
      reason: 'budgetMissing',
      settings,
      budgetAvailability: { hasAnyBudget: false },
    })
  })

  it('démarre avec des budgets d’autres années sans prétendre que la base est vierge', async () => {
    const currentYear = new Date().getFullYear()
    const settings = makeSettings()
    const otherBudget = makeBudget(currentYear - 1)
    const dependencies = makeDependencies({ settings, budgets: [otherBudget] })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'ready',
      currentYear,
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [otherBudget],
        hasAnyBudget: true,
      },
    })
  })

  it('signale les paramètres manquants sans supprimer les budgets existants', async () => {
    const currentYear = new Date().getFullYear()
    const budget = makeBudget(currentYear - 1)
    const dependencies = makeDependencies({ budgets: [budget] })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'setupIncomplete',
      reason: 'settingsMissing',
      settings: undefined,
      budgetAvailability: { otherBudgets: [budget], hasAnyBudget: true },
    })
  })

  it('retourne les erreurs de validation des paramètres persistés', async () => {
    const invalidSettings = makeSettings({ locale: 'locale invalide' })
    const dependencies = makeDependencies({
      settings: invalidSettings as unknown as Settings,
      budgets: [makeBudget(new Date().getFullYear())],
    })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'invalidData',
      issues: [expect.objectContaining({ path: 'locale', code: 'invalid_locale' })],
      budgetAvailability: { hasAnyBudget: true },
    })
    expect(dependencies.settingsSave).not.toHaveBeenCalled()
    expect(dependencies.budgetCreate).not.toHaveBeenCalled()
  })

  it('retourne invalidData quand les paramètres sont invalides sans aucun budget', async () => {
    const invalidSettings = makeSettings({ locale: 'locale invalide' })
    const dependencies = makeDependencies({
      settings: invalidSettings as unknown as Settings,
      budgets: [],
    })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'invalidData',
      issues: [expect.objectContaining({ path: 'locale', code: 'invalid_locale' })],
      budgetAvailability: {
        currentYearBudget: undefined,
        otherBudgets: [],
        hasAnyBudget: false,
      },
    })
    expect(dependencies.settingsSave).not.toHaveBeenCalled()
    expect(dependencies.budgetCreate).not.toHaveBeenCalled()
  })

  it('retourne invalidData quand les paramètres persistés valent null', async () => {
    const dependencies = makeDependencies({
      settings: null as unknown as Settings,
      budgets: [],
    })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'invalidData',
      issues: [expect.objectContaining({ path: '', code: 'invalid_type' })],
      budgetAvailability: { hasAnyBudget: false },
    })
  })

  it('retourne une erreur technique de lecture des paramètres sans exposer son détail', async () => {
    const dependencies = makeDependencies({ settingsError: new Error('détail interne') })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'error',
      source: 'settings',
      message: expect.stringContaining('réessayer'),
    })
    expect(result.status === 'error' && result.message).not.toContain('détail interne')
    expect(dependencies.budgetGetAll).not.toHaveBeenCalled()
  })

  it('retourne une erreur technique de lecture des budgets sans exposer son détail', async () => {
    const dependencies = makeDependencies({
      settings: makeSettings(),
      budgetsError: new Error('détail interne'),
    })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'error',
      source: 'budgets',
      message: expect.stringContaining('réessayer'),
    })
    expect(result.status === 'error' && result.message).not.toContain('détail interne')
  })

  it('retourne une erreur de lecture des budgets si la réponse n’est pas un tableau', async () => {
    const dependencies = makeDependencies({ settings: makeSettings() })
    dependencies.budgetGetAll.mockResolvedValue(null as unknown as Budget[])

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result).toMatchObject({
      status: 'error',
      source: 'budgets',
      budgetAvailability: undefined,
      message: expect.stringContaining('réessayer'),
    })
  })

  it('calcule dynamiquement l’année courante', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2031-06-15T12:00:00Z'))
    const dependencies = makeDependencies({ settings: makeSettings() })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result.currentYear).toBe(2031)
  })

  it('ne modifie pas les données lues et n’exécute aucune écriture', async () => {
    const settings = makeSettings({ locale: 'fr-cm' })
    const otherBudget = makeBudget(new Date().getFullYear() + 1)
    const settingsBefore = structuredClone(settings)
    const budgetBefore = structuredClone(otherBudget)
    const dependencies = makeDependencies({ settings, budgets: [otherBudget] })

    const result = await initializeApplication(
      dependencies.settingsRepository,
      dependencies.budgetService,
    )

    expect(result.status).toBe('ready')
    expect(result.status === 'ready' && result.settings).toBe(settings)
    expect(settings).toEqual(settingsBefore)
    expect(otherBudget).toEqual(budgetBefore)
    expect(dependencies.settingsSave).not.toHaveBeenCalled()
    expect(dependencies.budgetCreate).not.toHaveBeenCalled()
  })
})
