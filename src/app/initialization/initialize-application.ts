import type { Budget } from '../../types/budget'
import type { Settings } from '../../types/settings'
import type { BudgetService } from '../../services/budget.service'
import type { SettingsRepository } from '../../repositories/settings.repository'
import { validateSettings } from '../../validators/settings'
import type { ValidationIssue } from '../../utils/validation'

export interface BudgetAvailability {
  currentYearBudget: Budget | undefined
  otherBudgets: Budget[]
  hasAnyBudget: boolean
}

interface InitializationContext {
  currentYear: number
}

interface InitializedBudgetContext extends InitializationContext {
  budgetAvailability: BudgetAvailability
}

export type ApplicationInitializationResult =
  | (InitializedBudgetContext & {
      status: 'onboardingRequired'
      settings: undefined
    })
  | (InitializedBudgetContext & {
      status: 'setupIncomplete'
      reason: 'settingsMissing'
      settings: undefined
    })
  | (InitializedBudgetContext & {
      status: 'setupIncomplete'
      reason: 'budgetMissing'
      settings: Settings
    })
  | (InitializedBudgetContext & {
      status: 'ready'
      settings: Settings
    })
  | (InitializedBudgetContext & {
      status: 'invalidData'
      issues: ValidationIssue[]
    })
  | (InitializationContext & {
      status: 'error'
      source: 'settings' | 'budgets'
      message: string
      budgetAvailability: undefined
    })

export type ApplicationSettingsReader = Pick<SettingsRepository, 'get'>
export type ApplicationBudgetReader = Pick<BudgetService, 'getAll'>

function budgetsReadError(currentYear: number): ApplicationInitializationResult {
  return {
    status: 'error',
    source: 'budgets',
    message: 'Les budgets enregistrés n’ont pas pu être lus. Vous pouvez réessayer.',
    currentYear,
    budgetAvailability: undefined,
  }
}

/** Reads persisted startup data and classifies it without performing writes. */
export async function initializeApplication(
  settingsRepository: ApplicationSettingsReader,
  budgetService: ApplicationBudgetReader,
): Promise<ApplicationInitializationResult> {
  const currentYear = new Date().getFullYear()

  let persistedSettings: Settings | undefined
  try {
    persistedSettings = await settingsRepository.get()
  } catch {
    return {
      status: 'error',
      source: 'settings',
      message: 'Les paramètres enregistrés n’ont pas pu être lus. Vous pouvez réessayer.',
      currentYear,
      budgetAvailability: undefined,
    }
  }

  let budgets: Budget[]
  try {
    budgets = await budgetService.getAll()
  } catch {
    return budgetsReadError(currentYear)
  }

  if (!Array.isArray(budgets)) {
    return budgetsReadError(currentYear)
  }

  const currentYearBudget = budgets.find((budget) => budget.seasonYear === currentYear)
  const budgetAvailability: BudgetAvailability = {
    currentYearBudget,
    otherBudgets: budgets.filter((budget) => budget.seasonYear !== currentYear),
    hasAnyBudget: budgets.length > 0,
  }

  if (persistedSettings === undefined) {
    if (!budgetAvailability.hasAnyBudget) {
      return {
        status: 'onboardingRequired',
        settings: undefined,
        currentYear,
        budgetAvailability,
      }
    }

    return {
      status: 'setupIncomplete',
      reason: 'settingsMissing',
      settings: undefined,
      currentYear,
      budgetAvailability,
    }
  }

  const settingsValidation = validateSettings(persistedSettings)
  if (!settingsValidation.valid) {
    return {
      status: 'invalidData',
      issues: settingsValidation.issues,
      currentYear,
      budgetAvailability,
    }
  }

  if (!budgetAvailability.hasAnyBudget) {
    return {
      status: 'setupIncomplete',
      reason: 'budgetMissing',
      settings: settingsValidation.value,
      currentYear,
      budgetAvailability,
    }
  }

  return {
    status: 'ready',
    settings: settingsValidation.value,
    currentYear,
    budgetAvailability,
  }
}
