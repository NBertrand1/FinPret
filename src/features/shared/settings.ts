import type { CurrencyCode } from '../../types/money'
import { toSupportedCurrency } from './money-input'

export interface LocaleSettings {
  readonly currency: CurrencyCode
  readonly locale: string
}

/** Narrow reader surface used by feature pages. */
export interface SettingsReader {
  get: () => Promise<{ currency: string; locale: string } | undefined>
}

export const DEFAULT_LOCALE = 'fr-CM'

/**
 * Reads persisted settings, falling back to XAF / fr-CM when they are absent
 * or unreadable so pages can still render amounts while the user retries.
 */
export async function loadLocaleSettings(
  reader: SettingsReader,
): Promise<LocaleSettings> {
  try {
    const settings = await reader.get()
    return {
      currency: toSupportedCurrency(settings?.currency),
      locale: settings?.locale ?? DEFAULT_LOCALE,
    }
  } catch {
    return { currency: toSupportedCurrency(undefined), locale: DEFAULT_LOCALE }
  }
}

/** Picks the budget for the current year, otherwise the most recent one. */
export function pickCurrentBudget<T extends { seasonYear: number }>(
  budgets: readonly T[],
  currentYear: number,
): T | undefined {
  return (
    budgets.find((budget) => budget.seasonYear === currentYear) ??
    [...budgets].sort((a, b) => b.seasonYear - a.seasonYear)[0]
  )
}