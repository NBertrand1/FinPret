import type { Budget } from '../types/budget'
import {
  combineValidationResults,
  validationFailure,
  validateCurrencyCode,
  validateIsoTimestamp,
  validateSafeInteger,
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

/** Validates a budget and its allocations without changing the received object. */
export function validateBudget(value: unknown): ValidationResult<Budget> {
  if (!isRecord(value)) {
    return invalidStructure('', 'Le budget doit être un objet.')
  }

  const results: ValidationResult<unknown>[] = []
  results.push(validateUuidV4(value.id, 'id'))
  results.push(validateSafeInteger(value.seasonYear, {
    path: 'seasonYear',
    min: 2000,
    max: 2100,
  }))
  results.push(validateIsoTimestamp(value.createdAt, 'createdAt'))
  results.push(validateIsoTimestamp(value.updatedAt, 'updatedAt'))

  if (!isRecord(value.total)) {
    results.push(invalidStructure('total', 'Le montant global doit être un objet monétaire.'))
  } else {
    results.push(validateSafeInteger(value.total.amountMinor, {
      path: 'total.amountMinor',
      min: 1,
    }))
    results.push(validateCurrencyCode(value.total.currency, 'total.currency'))
  }

  if (!Array.isArray(value.allocations)) {
    results.push(invalidStructure('allocations', 'Les allocations doivent être un tableau.'))
  } else {
    const seenCategoryIds = new Set<string>()
    for (let index = 0; index < value.allocations.length; index += 1) {
      const path = `allocations[${index}]`
      if (!Object.hasOwn(value.allocations, index)) {
        results.push(invalidStructure(path, 'Chaque allocation doit être présente.'))
        continue
      }

      const allocation: unknown = value.allocations[index]
      if (!isRecord(allocation)) {
        results.push(invalidStructure(path, 'Chaque allocation doit être un objet.'))
        continue
      }

      const categoryIdResult = validateUuidV4(allocation.categoryId, `${path}.categoryId`)
      results.push(categoryIdResult)
      results.push(validateSafeInteger(allocation.plannedAmountMinor, {
        path: `${path}.plannedAmountMinor`,
        min: 0,
      }))

      if (categoryIdResult.valid) {
        const normalizedCategoryId = categoryIdResult.value.toLowerCase()
        if (seenCategoryIds.has(normalizedCategoryId)) {
          results.push(validationFailure([{
            path: `${path}.categoryId`,
            code: 'invalid_value',
            message: 'Une seule allocation est autorisée par catégorie.',
          }]))
        } else {
          seenCategoryIds.add(normalizedCategoryId)
        }
      }
    }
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
      message: 'La mise à jour ne peut pas précéder la création du budget.',
    }]))
  }

  // The value is returned unchanged after every field has passed runtime validation.
  return combineValidationResults(value as unknown as Budget, results)
}
