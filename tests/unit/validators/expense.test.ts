import { describe, expect, it } from 'vitest'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'
import { validateExpense } from '../../../src/validators/expense'

const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function validExpense() {
  return {
    id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
    budgetId: 'b47ac10b-58cc-4372-a567-0e02b2c3d479',
    categoryId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
    categoryNameSnapshot: 'Cadeaux',
    amount: { amountMinor: 2500, currency: 'XAF' },
    spentOn: '2026-12-10',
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

describe('validateExpense', () => {
  it('accepts valid expense data with an optional description omitted and preserves it', () => {
    const input = validExpense()
    const before = structuredClone(input)
    const result = validateExpense(input)

    expect(result.valid && result.value).toBe(input)
    expect(input).toEqual(before)
  })

  it.each([null, 7, 'expense', []])('rejects a non-object expense: %s', (value) => {
    expectIssue(validateExpense(value), '', 'invalid_type')
  })

  it('validates required fields, each identifier and nested Money shape', () => {
    const withoutBudgetId = {
      id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
      categoryId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
      categoryNameSnapshot: 'Cadeaux',
      amount: { amountMinor: 2500, currency: 'XAF' },
      spentOn: '2026-12-10',
      createdAt,
      updatedAt,
    }
    expectIssue(validateExpense(withoutBudgetId), 'budgetId', 'invalid_type')
    expectIssue(validateExpense({ ...validExpense(), id: 'bad' }), 'id', 'invalid_uuid_v4')
    expectIssue(validateExpense({ ...validExpense(), budgetId: 'bad' }), 'budgetId', 'invalid_uuid_v4')
    expectIssue(validateExpense({ ...validExpense(), categoryId: 'bad' }), 'categoryId', 'invalid_uuid_v4')
    expectIssue(validateExpense({ ...validExpense(), amount: null }), 'amount', 'invalid_type')
    expectIssue(validateExpense({ ...validExpense(), amount: { amountMinor: 10, currency: 'CAD' } }), 'amount.currency', 'unsupported_currency')
  })

  it('enforces category snapshot length limits', () => {
    expect(validateExpense({ ...validExpense(), categoryNameSnapshot: 'ab' }).valid).toBe(true)
    expect(validateExpense({ ...validExpense(), categoryNameSnapshot: 'a'.repeat(50) }).valid).toBe(true)
    expectIssue(validateExpense({ ...validExpense(), categoryNameSnapshot: 'a' }), 'categoryNameSnapshot', 'too_short')
    expectIssue(validateExpense({ ...validExpense(), categoryNameSnapshot: 'a'.repeat(51) }), 'categoryNameSnapshot', 'too_long')
  })

  it.each([
    [0, 'below_minimum'],
    [-1, 'negative_number'],
    [1.5, 'fractional_number'],
    [Number.MAX_SAFE_INTEGER + 1, 'unsafe_integer'],
  ] as const)('requires a positive safe amount: %s', (amountMinor, code) => {
    expectIssue(
      validateExpense({ ...validExpense(), amount: { amountMinor, currency: 'EUR' } }),
      'amount.amountMinor',
      code,
    )
  })

  it('accepts a 500-character description and rejects longer or wrongly typed descriptions', () => {
    expect(validateExpense({ ...validExpense(), description: 'd'.repeat(500) }).valid).toBe(true)
    expectIssue(validateExpense({ ...validExpense(), description: 'd'.repeat(501) }), 'description', 'too_long')
    expectIssue(validateExpense({ ...validExpense(), description: 10 }), 'description', 'invalid_type')
  })

  it('validates the civil spending date and timestamp ordering', () => {
    expectIssue(validateExpense({ ...validExpense(), spentOn: '2026-02-29' }), 'spentOn', 'invalid_date')
    expectIssue(validateExpense({ ...validExpense(), createdAt: 'yesterday' }), 'createdAt', 'invalid_timestamp')
    expectIssue(
      validateExpense({ ...validExpense(), updatedAt: '2025-12-31T23:59:59Z' }),
      'updatedAt',
      'invalid_value',
    )
    expectIssue(
      validateExpense({
        ...validExpense(),
        createdAt: '2026-01-01T00:00:00.1239Z',
        updatedAt: '2026-01-01T00:00:00.1231Z',
      }),
      'updatedAt',
      'invalid_value',
    )
  })

  it('accepts historical category references without checking archival status', () => {
    expect(validateExpense(validExpense()).valid).toBe(true)
  })

  it('keeps legacy expenses without deletedAt valid and accepts a valid deletion timestamp', () => {
    expect(validateExpense(validExpense()).valid).toBe(true)
    expect(validateExpense({ ...validExpense(), deletedAt: updatedAt }).valid).toBe(true)
  })

  it('validates deletedAt as a present ISO timestamp', () => {
    expectIssue(validateExpense({ ...validExpense(), deletedAt: 42 }), 'deletedAt', 'invalid_type')
    expectIssue(validateExpense({ ...validExpense(), deletedAt: 'not a timestamp' }), 'deletedAt', 'invalid_timestamp')

    const explicitUndefined = { ...validExpense(), deletedAt: undefined }
    expectIssue(validateExpense(explicitUndefined), 'deletedAt', 'invalid_type')
  })

  it('enforces deletedAt chronology and allows equal boundaries', () => {
    expectIssue(
      validateExpense({ ...validExpense(), deletedAt: '2025-12-31T23:59:59Z' }),
      'deletedAt',
      'invalid_value',
    )
    expectIssue(
      validateExpense({ ...validExpense(), deletedAt: '2026-01-03T00:00:00Z' }),
      'deletedAt',
      'invalid_value',
    )
    expect(validateExpense({ ...validExpense(), deletedAt: createdAt }).valid).toBe(true)
    expect(validateExpense({ ...validExpense(), deletedAt: updatedAt }).valid).toBe(true)
  })

  it('does not mutate an expense when validating deletedAt', () => {
    const input = { ...validExpense(), deletedAt: updatedAt }
    const before = structuredClone(input)

    expect(validateExpense(input).valid).toBe(true)
    expect(input).toEqual(before)
  })

  it('aggregates errors and never mutates invalid input', () => {
    const input = { ...validExpense(), id: 'bad', spentOn: 'bad', amount: { amountMinor: 0, currency: 'XAF' } }
    const before = structuredClone(input)
    const result = validateExpense(input)

    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.issues.length).toBeGreaterThanOrEqual(3)
    expect(input).toEqual(before)
  })
})
