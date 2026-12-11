import type { Expense } from '../types/expense'
import {
  combineValidationResults,
  validationFailure,
  validateCivilDate,
  validateCurrencyCode,
  validateIsoTimestamp,
  validateSafeInteger,
  validateString,
  validateUuidV4,
  type ValidationIssue,
  type ValidationResult,
} from '../utils/validation'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBefore(left: string, right: string): boolean {
  const leftMilliseconds = Date.parse(left)
  const rightMilliseconds = Date.parse(right)
  if (leftMilliseconds !== rightMilliseconds) return leftMilliseconds < rightMilliseconds

  const leftRemainder = getSubMillisecondFraction(left)
  const rightRemainder = getSubMillisecondFraction(right)
  const length = Math.max(leftRemainder.length, rightRemainder.length)
  for (let index = 0; index < length; index += 1) {
    const leftDigit = leftRemainder[index] ?? '0'
    const rightDigit = rightRemainder[index] ?? '0'
    if (leftDigit !== rightDigit) return leftDigit < rightDigit
  }
  return false
}

function getSubMillisecondFraction(value: string): string {
  return /\.(\d+)(?=Z|[+-]\d{2}:\d{2}$)/.exec(value)?.[1]?.slice(3).replace(/0+$/, '') ?? ''
}

function invalidStructure(path: string, message: string): ValidationResult<never> {
  const issue: ValidationIssue = { path, code: 'invalid_type', message }
  return validationFailure([issue])
}

/** Validates an expense's shape and fields without resolving its related entities. */
export function validateExpense(value: unknown): ValidationResult<Expense> {
  if (!isRecord(value)) {
    return invalidStructure('', 'La dépense doit être un objet.')
  }

  const results: ValidationResult<unknown>[] = [
    validateUuidV4(value.id, 'id'),
    validateUuidV4(value.budgetId, 'budgetId'),
    validateUuidV4(value.categoryId, 'categoryId'),
    validateString(value.categoryNameSnapshot, {
      path: 'categoryNameSnapshot',
      required: true,
      minLength: 2,
      maxLength: 50,
    }),
    validateCivilDate(value.spentOn, 'spentOn'),
    validateIsoTimestamp(value.createdAt, 'createdAt'),
    validateIsoTimestamp(value.updatedAt, 'updatedAt'),
  ]

  if (!isRecord(value.amount)) {
    results.push(invalidStructure('amount', 'Le montant doit être un objet monétaire.'))
  } else {
    results.push(validateSafeInteger(value.amount.amountMinor, {
      path: 'amount.amountMinor',
      min: 1,
    }))
    results.push(validateCurrencyCode(value.amount.currency, 'amount.currency'))
  }

  if ('description' in value) {
    results.push(validateString(value.description, {
      path: 'description',
      maxLength: 500,
    }))
  }

  const hasDeletedAt = Object.hasOwn(value, 'deletedAt')
  let deletedAtResult: ValidationResult<string> | undefined
  if (hasDeletedAt) {
    deletedAtResult = validateIsoTimestamp(value.deletedAt, 'deletedAt')
    results.push(deletedAtResult)
  }

  const createdAtResult = validateIsoTimestamp(value.createdAt, 'createdAt')
  const updatedAtResult = validateIsoTimestamp(value.updatedAt, 'updatedAt')
  if (
    createdAtResult.valid && updatedAtResult.valid &&
    isBefore(updatedAtResult.value, createdAtResult.value)
  ) {
    results.push(validationFailure([{
      path: 'updatedAt',
      code: 'invalid_value',
      message: 'La mise à jour ne peut pas précéder la création de la dépense.',
    }]))
  }

  if (
    createdAtResult.valid && deletedAtResult?.valid &&
    isBefore(deletedAtResult.value, createdAtResult.value)
  ) {
    results.push(validationFailure([{
      path: 'deletedAt',
      code: 'invalid_value',
      message: 'La suppression ne peut pas précéder la création de la dépense.',
    }]))
  }

  if (
    updatedAtResult.valid && deletedAtResult?.valid &&
    isBefore(updatedAtResult.value, deletedAtResult.value)
  ) {
    results.push(validationFailure([{
      path: 'deletedAt',
      code: 'invalid_value',
      message: 'La suppression ne peut pas être postérieure à la dernière mise à jour.',
    }]))
  }

  return combineValidationResults(value as unknown as Expense, results)
}
