import { describe, expect, it } from 'vitest'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'
import { validateCategory } from '../../../src/validators/category'

const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function validCategory() {
  return {
    id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
    name: 'Cadeaux',
    sortOrder: 0,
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

describe('validateCategory', () => {
  it('accepts a valid category and preserves the original object', () => {
    const input = validCategory()
    const before = structuredClone(input)
    const result = validateCategory(input)

    expect(result.valid && result.value).toBe(input)
    expect(input).toEqual(before)
  })

  it.each([null, 7, 'category', []])('rejects a non-object category: %s', (value) => {
    expectIssue(validateCategory(value), '', 'invalid_type')
  })

  it('reports required fields, wrong types and malformed IDs', () => {
    const withoutName = {
      id: 'a47ac10b-58cc-4372-a567-0e02b2c3d479',
      sortOrder: 0,
      createdAt,
      updatedAt,
    }
    expectIssue(validateCategory(withoutName), 'name', 'invalid_type')
    expectIssue(validateCategory({ ...validCategory(), id: 'bad' }), 'id', 'invalid_uuid_v4')
    expectIssue(validateCategory({ ...validCategory(), sortOrder: 'first' }), 'sortOrder', 'invalid_type')
  })

  it('accepts names at both length boundaries and rejects out-of-range names', () => {
    expect(validateCategory({ ...validCategory(), name: 'ab' }).valid).toBe(true)
    expect(validateCategory({ ...validCategory(), name: 'a'.repeat(50) }).valid).toBe(true)
    expectIssue(validateCategory({ ...validCategory(), name: 'a' }), 'name', 'too_short')
    expectIssue(validateCategory({ ...validCategory(), name: 'a'.repeat(51) }), 'name', 'too_long')
    expectIssue(validateCategory({ ...validCategory(), name: '   ' }), 'name', 'required')
  })

  it('requires a non-negative safe integer sort order', () => {
    expectIssue(validateCategory({ ...validCategory(), sortOrder: -1 }), 'sortOrder', 'negative_number')
    expectIssue(validateCategory({ ...validCategory(), sortOrder: 1.5 }), 'sortOrder', 'fractional_number')
    expectIssue(validateCategory({ ...validCategory(), sortOrder: Number.MAX_SAFE_INTEGER + 1 }), 'sortOrder', 'unsafe_integer')
  })

  it('accepts a coherent archived category and rejects archival before creation', () => {
    expect(validateCategory({ ...validCategory(), archivedAt: '2026-01-01T00:00:00Z' }).valid).toBe(true)
    expectIssue(
      validateCategory({ ...validCategory(), archivedAt: '2025-12-31T23:59:59Z' }),
      'archivedAt',
      'invalid_value',
    )
    expectIssue(validateCategory({ ...validCategory(), archivedAt: 'not a timestamp' }), 'archivedAt', 'invalid_timestamp')
  })

  it('rejects an update before creation and aggregates independent errors', () => {
    expectIssue(
      validateCategory({ ...validCategory(), updatedAt: '2025-12-31T23:59:59Z' }),
      'updatedAt',
      'invalid_value',
    )
    expectIssue(
      validateCategory({
        ...validCategory(),
        createdAt: '2026-01-01T00:00:00.1239Z',
        updatedAt: '2026-01-01T00:00:00.1231Z',
      }),
      'updatedAt',
      'invalid_value',
    )
    const result = validateCategory({ ...validCategory(), id: 'bad', name: '', sortOrder: -2 })
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.issues.length).toBeGreaterThanOrEqual(3)
  })
})
