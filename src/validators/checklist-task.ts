import type { ChecklistTask } from '../types/checklist-task'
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

/** Validates a preparation task and its completion timestamps without mutation. */
export function validateChecklistTask(value: unknown): ValidationResult<ChecklistTask> {
  if (!isRecord(value)) {
    return invalidStructure('', 'La tâche de préparation doit être un objet.')
  }

  const results: ValidationResult<unknown>[] = [
    validateUuidV4(value.id, 'id'),
    validateString(value.title, { path: 'title', required: true, minLength: 2, maxLength: 100 }),
    validateSafeInteger(value.sortOrder, { path: 'sortOrder', min: 0 }),
    validateIsoTimestamp(value.createdAt, 'createdAt'),
    validateIsoTimestamp(value.updatedAt, 'updatedAt'),
  ]

  if ('dueDate' in value) {
    results.push(validateCivilDate(value.dueDate, 'dueDate'))
  }

  if ('description' in value) {
    results.push(validateString(value.description, {
      path: 'description',
      maxLength: 500,
    }))
  }

  if ('categoryId' in value) {
    results.push(validateUuidV4(value.categoryId, 'categoryId'))
  }

  if ('estimatedAmount' in value) {
    if (!isRecord(value.estimatedAmount)) {
      results.push(invalidStructure('estimatedAmount', 'Le montant estimatif doit être un objet monétaire.'))
    } else {
      results.push(validateSafeInteger(value.estimatedAmount.amountMinor, {
        path: 'estimatedAmount.amountMinor',
        min: 1,
      }))
      results.push(validateCurrencyCode(value.estimatedAmount.currency, 'estimatedAmount.currency'))
    }
  }

  if (typeof value.isCompleted !== 'boolean') {
    results.push(validationFailure([{
      path: 'isCompleted',
      code: 'invalid_type',
      message: 'isCompleted doit être un booléen.',
    }]))
  }

  const hasCompletedAt = 'completedAt' in value
  let completedAtResult: ValidationResult<string> | undefined
  if (hasCompletedAt) {
    completedAtResult = validateIsoTimestamp(value.completedAt, 'completedAt')
    results.push(completedAtResult)
  }

  const hasDeletedAt = 'deletedAt' in value
  let deletedAtResult: ValidationResult<string> | undefined
  if (hasDeletedAt) {
    deletedAtResult = validateIsoTimestamp(value.deletedAt, 'deletedAt')
    results.push(deletedAtResult)
  }

  if (value.isCompleted === true && !hasCompletedAt) {
    results.push(validationFailure([{
      path: 'completedAt',
      code: 'required',
      message: 'Une tâche terminée doit avoir un horodatage de fin.',
    }]))
  }
  if (value.isCompleted === false && hasCompletedAt) {
    results.push(validationFailure([{
      path: 'completedAt',
      code: 'invalid_value',
      message: 'Une tâche non terminée ne doit pas avoir d’horodatage de fin.',
    }]))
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
      message: 'La mise à jour ne peut pas précéder la création de la tâche.',
    }]))
  }

  if (
    createdAtResult.valid && completedAtResult?.valid &&
    isBefore(completedAtResult.value, createdAtResult.value)
  ) {
    results.push(validationFailure([{
      path: 'completedAt',
      code: 'invalid_value',
      message: 'La fin de la tâche ne peut pas précéder sa création.',
    }]))
  }

  if (createdAtResult.valid && deletedAtResult?.valid && isBefore(deletedAtResult.value, createdAtResult.value)) {
    results.push(validationFailure([{
      path: 'deletedAt',
      code: 'invalid_value',
      message: 'La suppression ne peut pas précéder la création de la tâche.',
    }]))
  }

  if (updatedAtResult.valid && deletedAtResult?.valid && isBefore(updatedAtResult.value, deletedAtResult.value)) {
    results.push(validationFailure([{
      path: 'deletedAt',
      code: 'invalid_value',
      message: 'La suppression ne peut pas être postérieure à la dernière mise à jour.',
    }]))
  }

  if (
    value.isCompleted === true && completedAtResult?.valid && deletedAtResult?.valid &&
    isBefore(deletedAtResult.value, completedAtResult.value)
  ) {
    results.push(validationFailure([{
      path: 'deletedAt',
      code: 'invalid_value',
      message: 'La suppression ne peut pas précéder la fin de la tâche.',
    }]))
  }

  return combineValidationResults(value as unknown as ChecklistTask, results)
}
