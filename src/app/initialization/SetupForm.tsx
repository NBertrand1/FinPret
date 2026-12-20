import { useState, type FormEvent } from 'react'
import Button from '../../components/ui/Button'
import { appComposition } from '../composition'
import { DEFAULT_LOCALE } from '../../features/shared/settings'
import {
  parseAmountInput,
  toSupportedCurrency,
} from '../../features/shared/money-input'
import { createEntityId } from '../../types/ids'
import type { CurrencyCode } from '../../types/money'
import type { Budget } from '../../types/budget'
import type { Settings } from '../../types/settings'
import { SUPPORTED_CURRENCIES } from '../../utils/currency'
import type { ValidationResult } from '../../utils/validation'
import { FeedbackMessage } from '../../features/shared/PageFeedback'

/** Narrow write surface used by the setup form; injectable for tests. */
export interface SetupFormDependencies {
  saveSettings: (settings: Settings) => Promise<ValidationResult<Settings>>
  createBudget: (budget: Budget) => Promise<ValidationResult<Budget>>
}

const defaultDependencies: SetupFormDependencies = {
  saveSettings: (settings) => appComposition.settingsRepository.save(settings),
  createBudget: (budget) => appComposition.services.budget.create(budget),
}

const CURRENCY_LABELS: Record<string, string> = {
  XAF: 'XAF — Franc CFA (BEAC)',
  EUR: 'EUR — Euro',
  USD: 'USD — Dollar américain',
}

const LOCALE_OPTIONS = [
  { value: 'fr-CM', label: 'Français (Cameroun)' },
  { value: 'fr-FR', label: 'Français (France)' },
  { value: 'en-US', label: 'English (United States)' },
] as const

export interface SetupFormProps {
  /** True when settings are missing and must be created first. */
  needsSettings: boolean
  /** True when no budget exists yet and one must be created for `year`. */
  needsBudget: boolean
  year: number
  /** Currency already stored in settings; used when `needsSettings` is false. */
  existingCurrency?: CurrencyCode
  existingLocale?: string
  onCompleted: () => void
  dependencies?: SetupFormDependencies
}

function issuesMessage(result: ValidationResult<unknown>): string {
  if (result.valid) return ''
  return result.issues.map((issue) => issue.message).join(' ')
}

/**
 * Manual first-run form: nothing is written until the user submits.
 * Settings are saved before the budget, so a failure on the budget leaves
 * the app in the `budgetMissing` state where only the budget is asked next.
 */
function SetupForm({
  needsSettings,
  needsBudget,
  year,
  existingCurrency,
  existingLocale,
  onCompleted,
  dependencies = defaultDependencies,
}: SetupFormProps) {
  const [currency, setCurrency] = useState<CurrencyCode>(
    existingCurrency ?? toSupportedCurrency(undefined),
  )
  const [locale, setLocale] = useState(existingLocale ?? DEFAULT_LOCALE)
  const [amount, setAmount] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const budgetCurrency = needsSettings ? currency : (existingCurrency ?? currency)

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (submitting) return
    setError(undefined)
    setSubmitting(true)

    try {
      const now = new Date().toISOString()

      if (needsSettings) {
        const settingsResult = await dependencies.saveSettings({
          id: 'app',
          currency,
          locale,
          updatedAt: now,
        })
        if (!settingsResult.valid) {
          setError(issuesMessage(settingsResult) || 'Les paramètres sont invalides.')
          return
        }
      }

      if (needsBudget) {
        const parsed = parseAmountInput(amount, budgetCurrency, locale)
        if (!parsed.ok) {
          setError(parsed.message)
          return
        }
        if (parsed.value.amountMinor <= 0) {
          setError('Le montant du budget doit être supérieur à zéro.')
          return
        }

        const budgetResult = await dependencies.createBudget({
          id: createEntityId<'Budget'>(),
          seasonYear: year,
          total: parsed.value,
          allocations: [],
          createdAt: now,
          updatedAt: now,
        })
        if (!budgetResult.valid) {
          setError(issuesMessage(budgetResult) || 'Le budget est invalide.')
          return
        }
      }

      onCompleted()
    } catch {
      setError('La configuration n’a pas pu être enregistrée. Vous pouvez réessayer.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="setup-form" onSubmit={(event) => void handleSubmit(event)}>
      <h2>Terminer la configuration</h2>

      {error !== undefined && (
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
      )}

      {needsSettings && (
        <div className="fp-form-grid">
          <label className="fp-field">
            <span>Devise</span>
            <select
              className="fp-select"
              value={currency}
              onChange={(event) =>
                setCurrency(toSupportedCurrency(event.target.value))
              }
            >
              {SUPPORTED_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_LABELS[code] ?? code}
                </option>
              ))}
            </select>
          </label>

          <label className="fp-field">
            <span>Langue et format des montants</span>
            <select
              className="fp-select"
              value={locale}
              onChange={(event) => setLocale(event.target.value)}
            >
              {LOCALE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {needsBudget && (
        <label className="fp-field">
          <span>Budget total pour {year} ({budgetCurrency})</span>
          <input
            className="fp-input"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={budgetCurrency === 'XAF' ? 'Ex. 500000' : 'Ex. 1500,00'}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
          <span className="fp-field__hint">
            Sans séparateur de milliers ; utilisez la virgule pour les décimales
            si la devise en accepte.
          </span>
        </label>
      )}

      <div className="fp-actions">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Enregistrement…' : 'Enregistrer et continuer'}
        </Button>
      </div>
    </form>
  )
}

export default SetupForm