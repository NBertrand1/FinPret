import type { Settings } from '../types/settings'
import {
  combineValidationResults,
  validationFailure,
  validateCurrencyCode,
  validateIsoTimestamp,
  validateLocale,
  type ValidationIssue,
  type ValidationResult,
} from '../utils/validation'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Validates application settings without coupling them to stored budgets. */
export function validateSettings(value: unknown): ValidationResult<Settings> {
  if (!isRecord(value)) {
    const issue: ValidationIssue = {
      path: '',
      code: 'invalid_type',
      message: 'Les paramètres doivent être un objet.',
    }
    return validationFailure([issue])
  }

  const results: ValidationResult<unknown>[] = [
    validateCurrencyCode(value.currency, 'currency'),
    validateLocale(value.locale, 'locale'),
    validateIsoTimestamp(value.updatedAt, 'updatedAt'),
  ]

  if (typeof value.id !== 'string') {
    results.push(validationFailure([{
      path: 'id',
      code: 'invalid_type',
      message: 'L’identifiant des paramètres doit être une chaîne de caractères.',
    }]))
  } else if (value.id !== 'app') {
    results.push(validationFailure([{
      path: 'id',
      code: 'invalid_value',
      message: 'L’identifiant des paramètres doit être « app ».',
    }]))
  }

  return combineValidationResults(value as unknown as Settings, results)
}
