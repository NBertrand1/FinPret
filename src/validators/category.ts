import type { Category } from '../types/category'
import {
  combineValidationResults,
  validationFailure,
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

/** Validates a category, including archived categories used by historical data. */
export function validateCategory(value: unknown): ValidationResult<Category> {
  if (!isRecord(value)) {
    return invalidStructure('', 'La catégorie doit être un objet.')
  }

  const results: ValidationResult<unknown>[] = [
    validateUuidV4(value.id, 'id'),
    validateString(value.name, { path: 'name', required: true, minLength: 2, maxLength: 50 }),
    validateSafeInteger(value.sortOrder, { path: 'sortOrder', min: 0 }),
    validateIsoTimestamp(value.createdAt, 'createdAt'),
    validateIsoTimestamp(value.updatedAt, 'updatedAt'),
  ]

  if ('archivedAt' in value) {
    results.push(validateIsoTimestamp(value.archivedAt, 'archivedAt'))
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
      message: 'La mise à jour ne peut pas précéder la création de la catégorie.',
    }]))
  }

  if ('archivedAt' in value) {
    const archivedAtResult = validateIsoTimestamp(value.archivedAt, 'archivedAt')
    if (
      createdAtResult.valid && archivedAtResult.valid &&
      isBefore(archivedAtResult.value, createdAtResult.value)
    ) {
      results.push(validationFailure([{
        path: 'archivedAt',
        code: 'invalid_value',
        message: 'L’archivage ne peut pas précéder la création de la catégorie.',
      }]))
    }
  }

  return combineValidationResults(value as unknown as Category, results)
}
