import { describe, expect, it } from 'vitest'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'
import { validateChecklistTask } from '../../../src/validators/checklist-task'

const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function validTask() {
  return {
    id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
    title: 'Préparer les cadeaux',
    sortOrder: 0,
    isCompleted: false,
    createdAt,
    updatedAt,
  }
}

function expectIssue<T>(result: ValidationResult<T>, path: string, code: ValidationIssueCode) {
  expect(result.valid).toBe(false)
  if (!result.valid) {
    expect(result.issues).toContainEqual(expect.objectContaining({ path, code }))
  }
}

describe('validateChecklistTask', () => {
  it('accepts a valid incomplete task and preserves the original object', () => {
    const input = validTask()
    const before = structuredClone(input)
    const result = validateChecklistTask(input)

    expect(result.valid && result.value).toBe(input)
    expect(input).toEqual(before)
  })

  it.each([null, 7, 'task', []])('rejects a non-object task: %s', (value) => {
    expectIssue(validateChecklistTask(value), '', 'invalid_type')
  })

  it('validates required fields, title bounds, ID and field types', () => {
    const withoutTitle = {
      id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
      sortOrder: 0,
      isCompleted: false,
      createdAt,
      updatedAt,
    }
    expectIssue(validateChecklistTask(withoutTitle), 'title', 'invalid_type')
    expectIssue(validateChecklistTask({ ...validTask(), id: 'bad' }), 'id', 'invalid_uuid_v4')
    expect(validateChecklistTask({ ...validTask(), title: 'ab' }).valid).toBe(true)
    expect(validateChecklistTask({ ...validTask(), title: 't'.repeat(100) }).valid).toBe(true)
    expectIssue(validateChecklistTask({ ...validTask(), title: 'a' }), 'title', 'too_short')
    expectIssue(validateChecklistTask({ ...validTask(), title: 't'.repeat(101) }), 'title', 'too_long')
    expectIssue(validateChecklistTask({ ...validTask(), sortOrder: -1 }), 'sortOrder', 'negative_number')
    expectIssue(validateChecklistTask({ ...validTask(), isCompleted: 'false' }), 'isCompleted', 'invalid_type')
  })

  it('validates optional due dates and integer safety', () => {
    expect(validateChecklistTask({ ...validTask(), dueDate: '2024-02-29' }).valid).toBe(true)
    expectIssue(validateChecklistTask({ ...validTask(), dueDate: '2026-02-29' }), 'dueDate', 'invalid_date')
    expectIssue(validateChecklistTask({ ...validTask(), sortOrder: 1.5 }), 'sortOrder', 'fractional_number')
    expectIssue(validateChecklistTask({ ...validTask(), sortOrder: Number.MAX_SAFE_INTEGER + 1 }), 'sortOrder', 'unsafe_integer')
  })

  it('accepts the new optional preparation fields when valid', () => {
    const task = {
      ...validTask(),
      description: 'Acheter le cadeau et préparer son emballage.',
      categoryId: 'a47ac10b-58cc-4372-a567-0e02b2c3d480',
      estimatedAmount: { amountMinor: 12_500, currency: 'XAF' },
    }

    expect(validateChecklistTask(task)).toEqual({ valid: true, value: task })
  })

  it('validates the optional description and category ID', () => {
    expectIssue(
      validateChecklistTask({ ...validTask(), description: 'd'.repeat(501) }),
      'description',
      'too_long',
    )
    expectIssue(validateChecklistTask({ ...validTask(), description: 42 }), 'description', 'invalid_type')
    expectIssue(validateChecklistTask({ ...validTask(), categoryId: 'not-an-id' }), 'categoryId', 'invalid_uuid_v4')
  })

  it('validates the optional estimated amount structure and fields', () => {
    expectIssue(validateChecklistTask({ ...validTask(), estimatedAmount: null }), 'estimatedAmount', 'invalid_type')
    expectIssue(
      validateChecklistTask({ ...validTask(), estimatedAmount: { amountMinor: 0, currency: 'XAF' } }),
      'estimatedAmount.amountMinor',
      'below_minimum',
    )
    expectIssue(
      validateChecklistTask({ ...validTask(), estimatedAmount: { amountMinor: -1, currency: 'XAF' } }),
      'estimatedAmount.amountMinor',
      'negative_number',
    )
    expectIssue(
      validateChecklistTask({ ...validTask(), estimatedAmount: { amountMinor: 1.5, currency: 'XAF' } }),
      'estimatedAmount.amountMinor',
      'fractional_number',
    )
    expectIssue(
      validateChecklistTask({ ...validTask(), estimatedAmount: { amountMinor: Number.MAX_SAFE_INTEGER + 1, currency: 'XAF' } }),
      'estimatedAmount.amountMinor',
      'unsafe_integer',
    )
    expectIssue(
      validateChecklistTask({ ...validTask(), estimatedAmount: { amountMinor: 100, currency: 'GBP' } }),
      'estimatedAmount.currency',
      'unsupported_currency',
    )
  })

  it('aggregates new-field errors and does not mutate the supplied task', () => {
    const task = {
      ...validTask(),
      description: 42,
      categoryId: 'bad-id',
      estimatedAmount: { amountMinor: 1.5, currency: 'GBP' },
    }
    const before = structuredClone(task)

    const result = validateChecklistTask(task)

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ path: 'description', code: 'invalid_type' }),
        expect.objectContaining({ path: 'categoryId', code: 'invalid_uuid_v4' }),
        expect.objectContaining({ path: 'estimatedAmount.amountMinor', code: 'fractional_number' }),
        expect.objectContaining({ path: 'estimatedAmount.currency', code: 'unsupported_currency' }),
      ]))
      expect(result.issues).toHaveLength(4)
    }
    expect(task).toEqual(before)
  })

  it('requires a valid completion timestamp for completed tasks', () => {
    expectIssue(
      validateChecklistTask({ ...validTask(), isCompleted: true }),
      'completedAt',
      'required',
    )
    const completed = {
      ...validTask(),
      isCompleted: true,
      completedAt: '2026-01-02T00:00:00Z',
    }
    expect(validateChecklistTask(completed).valid).toBe(true)
    expectIssue(
      validateChecklistTask({ ...completed, completedAt: 'not a timestamp' }),
      'completedAt',
      'invalid_timestamp',
    )
  })

  it('rejects completion metadata on an incomplete task and completion before creation', () => {
    expectIssue(
      validateChecklistTask({ ...validTask(), completedAt: updatedAt }),
      'completedAt',
      'invalid_value',
    )
    expectIssue(
      validateChecklistTask({
        ...validTask(),
        isCompleted: true,
        completedAt: '2025-12-31T23:59:59Z',
      }),
      'completedAt',
      'invalid_value',
    )
  })

  it('rejects updates before creation and aggregates errors without mutation', () => {
    expectIssue(
      validateChecklistTask({ ...validTask(), updatedAt: '2025-12-31T23:59:59Z' }),
      'updatedAt',
      'invalid_value',
    )
    expectIssue(
      validateChecklistTask({
        ...validTask(),
        createdAt: '2026-01-01T00:00:00.1239Z',
        updatedAt: '2026-01-01T00:00:00.1231Z',
      }),
      'updatedAt',
      'invalid_value',
    )
    const input = { ...validTask(), id: 'bad', title: '', dueDate: 'tomorrow' }
    const before = structuredClone(input)
    const result = validateChecklistTask(input)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.issues.length).toBeGreaterThanOrEqual(3)
    expect(input).toEqual(before)
  })

  it('keeps legacy tasks without deletedAt valid', () => {
    expect(validateChecklistTask(validTask()).valid).toBe(true)
  })

  it('accepts a valid deletedAt timestamp', () => {
    const task = { ...validTask(), deletedAt: '2026-01-01T12:00:00Z' }

    expect(validateChecklistTask(task)).toEqual({ valid: true, value: task })
  })

  it('validates the deletedAt type and timestamp format', () => {
    expectIssue(validateChecklistTask({ ...validTask(), deletedAt: 42 }), 'deletedAt', 'invalid_type')
    expectIssue(
      validateChecklistTask({ ...validTask(), deletedAt: 'not a timestamp' }),
      'deletedAt',
      'invalid_timestamp',
    )
  })

  it('rejects deletedAt before creation or after the last update', () => {
    expectIssue(
      validateChecklistTask({ ...validTask(), deletedAt: '2025-12-31T23:59:59Z' }),
      'deletedAt',
      'invalid_value',
    )
    expectIssue(
      validateChecklistTask({ ...validTask(), deletedAt: '2026-01-03T00:00:00Z' }),
      'deletedAt',
      'invalid_value',
    )
  })

  it('allows deletedAt equal to creation or last update', () => {
    expect(validateChecklistTask({ ...validTask(), deletedAt: createdAt }).valid).toBe(true)
    expect(validateChecklistTask({ ...validTask(), deletedAt: updatedAt }).valid).toBe(true)
  })

  it('does not allow deletion before completion and allows equal timestamps', () => {
    const completedAt = '2026-01-01T12:00:00Z'
    const completedTask = { ...validTask(), isCompleted: true, completedAt }

    expectIssue(
      validateChecklistTask({ ...completedTask, deletedAt: '2026-01-01T11:59:59Z' }),
      'deletedAt',
      'invalid_value',
    )
    expect(validateChecklistTask({ ...completedTask, deletedAt: completedAt }).valid).toBe(true)
  })

  it('does not mutate the task when validating deletedAt', () => {
    const task = { ...validTask(), deletedAt: '2026-01-01T12:00:00Z' }
    const before = structuredClone(task)

    validateChecklistTask(task)

    expect(task).toEqual(before)
  })
})
