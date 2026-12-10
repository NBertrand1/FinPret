import { describe, expect, it } from 'vitest'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'
import { validateBudget } from '../../../src/validators/budget'

const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'
const categoryOne = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'
const categoryTwo = 'b47ac10b-58cc-4372-a567-0e02b2c3d479'

function validBudget() {
  return {
    id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
    seasonYear: 2026,
    total: { amountMinor: 100_000, currency: 'XAF' },
    allocations: [{ categoryId: categoryOne, plannedAmountMinor: 20_000 }],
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

describe('validateBudget', () => {
  it('accepts a valid budget and returns the original object unchanged', () => {
    const input = validBudget()
    const before = structuredClone(input)
    const result = validateBudget(input)

    expect(result).toEqual({ valid: true, value: input })
    expect(result.valid && result.value).toBe(input)
    expect(input).toEqual(before)
  })

  it.each([null, 7, 'budget', []])('rejects a non-object budget: %s', (value) => {
    expectIssue(validateBudget(value), '', 'invalid_type')
  })

  it('reports missing required properties and malformed nested structure', () => {
    const withoutId = {
      seasonYear: 2026,
      total: { amountMinor: 100_000, currency: 'XAF' },
      allocations: [{ categoryId: categoryOne, plannedAmountMinor: 20_000 }],
      createdAt,
      updatedAt,
    }
    expectIssue(validateBudget(withoutId), 'id', 'invalid_type')
    expectIssue(validateBudget({ ...validBudget(), total: null }), 'total', 'invalid_type')
    expectIssue(validateBudget({ ...validBudget(), allocations: 'none' }), 'allocations', 'invalid_type')
  })

  it('rejects a sparse allocations array at the missing item path', () => {
    const allocations: unknown[] = []
    allocations.length = 1

    expectIssue(
      validateBudget({ ...validBudget(), allocations }),
      'allocations[0]',
      'invalid_type',
    )
  })

  it('validates the budget UUID, year bounds, total and currency', () => {
    expectIssue(validateBudget({ ...validBudget(), id: 'bad' }), 'id', 'invalid_uuid_v4')
    expect(validateBudget({ ...validBudget(), seasonYear: 2000 }).valid).toBe(true)
    expect(validateBudget({ ...validBudget(), seasonYear: 2100 }).valid).toBe(true)
    expectIssue(validateBudget({ ...validBudget(), seasonYear: 1999 }), 'seasonYear', 'below_minimum')
    expectIssue(validateBudget({ ...validBudget(), seasonYear: 2101 }), 'seasonYear', 'above_maximum')
    expectIssue(validateBudget({ ...validBudget(), seasonYear: 2026.5 }), 'seasonYear', 'fractional_number')
    expectIssue(validateBudget({ ...validBudget(), total: { amountMinor: 10, currency: 'CAD' } }), 'total.currency', 'unsupported_currency')
  })

  it.each([
    [0, 'below_minimum'],
    [-1, 'negative_number'],
    [1.5, 'fractional_number'],
    [Number.MAX_SAFE_INTEGER + 1, 'unsafe_integer'],
  ] as const)('rejects invalid global amount %s', (amountMinor, code) => {
    expectIssue(
      validateBudget({ ...validBudget(), total: { amountMinor, currency: 'XAF' } }),
      'total.amountMinor',
      code,
    )
  })

  it('accepts zero allocations and allows allocated totals above the global budget', () => {
    const input = {
      ...validBudget(),
      total: { amountMinor: 1, currency: 'XAF' },
      allocations: [
        { categoryId: categoryOne, plannedAmountMinor: 0 },
        { categoryId: categoryTwo, plannedAmountMinor: 2 },
      ],
    }
    expect(validateBudget(input).valid).toBe(true)
  })

  it('rejects malformed allocation IDs and invalid planned amounts with indexed paths', () => {
    expectIssue(
      validateBudget({ ...validBudget(), allocations: [{ categoryId: 'bad', plannedAmountMinor: 1 }] }),
      'allocations[0].categoryId',
      'invalid_uuid_v4',
    )
    expectIssue(
      validateBudget({ ...validBudget(), allocations: [{ categoryId: categoryOne, plannedAmountMinor: -1 }] }),
      'allocations[0].plannedAmountMinor',
      'negative_number',
    )
    expectIssue(
      validateBudget({ ...validBudget(), allocations: [{ categoryId: categoryOne, plannedAmountMinor: 1.5 }] }),
      'allocations[0].plannedAmountMinor',
      'fractional_number',
    )
    expectIssue(
      validateBudget({ ...validBudget(), allocations: [{ categoryId: categoryOne, plannedAmountMinor: Number.MAX_SAFE_INTEGER + 1 }] }),
      'allocations[0].plannedAmountMinor',
      'unsafe_integer',
    )
  })

  it('rejects duplicate category allocations as an invalid business value', () => {
    const input = {
      ...validBudget(),
      allocations: [
        { categoryId: categoryOne, plannedAmountMinor: 1 },
        { categoryId: categoryOne, plannedAmountMinor: 2 },
      ],
    }
    expectIssue(validateBudget(input), 'allocations[1].categoryId', 'invalid_value')
  })

  it('detects duplicate category UUIDs regardless of letter case', () => {
    const input = {
      ...validBudget(),
      allocations: [
        { categoryId: categoryOne, plannedAmountMinor: 1 },
        { categoryId: categoryOne.toUpperCase(), plannedAmountMinor: 2 },
      ],
    }

    expectIssue(validateBudget(input), 'allocations[1].categoryId', 'invalid_value')
  })

  it('rejects an update timestamp before creation and an invalid timestamp', () => {
    expectIssue(
      validateBudget({ ...validBudget(), updatedAt: '2025-12-31T23:59:59Z' }),
      'updatedAt',
      'invalid_value',
    )
    expectIssue(
      validateBudget({
        ...validBudget(),
        createdAt: '2026-01-01T00:00:00.1239Z',
        updatedAt: '2026-01-01T00:00:00.1231Z',
      }),
      'updatedAt',
      'invalid_value',
    )
    expectIssue(validateBudget({ ...validBudget(), createdAt: 'yesterday' }), 'createdAt', 'invalid_timestamp')
  })

  it('aggregates independent errors without mutating the source', () => {
    const input = {
      ...validBudget(),
      id: 'bad',
      seasonYear: 2200,
      total: { amountMinor: 0, currency: 'CAD' },
    }
    const before = structuredClone(input)
    const result = validateBudget(input)

    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.issues.length).toBeGreaterThanOrEqual(4)
    expect(input).toEqual(before)
  })
})
