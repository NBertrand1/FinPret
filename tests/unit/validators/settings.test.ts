import { describe, expect, it } from 'vitest'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'
import { validateSettings } from '../../../src/validators/settings'

function validSettings() {
  return {
    id: 'app',
    currency: 'XAF',
    locale: 'fr-CM',
    updatedAt: '2026-01-01T00:00:00Z',
  }
}

function expectIssue<T>(result: ValidationResult<T>, path: string, code: ValidationIssueCode) {
  expect(result.valid).toBe(false)
  if (!result.valid) {
    expect(result.issues).toContainEqual(expect.objectContaining({ path, code }))
  }
}

describe('validateSettings', () => {
  it('accepts valid settings and preserves the original object', () => {
    const input = validSettings()
    const before = structuredClone(input)
    const result = validateSettings(input)

    expect(result.valid && result.value).toBe(input)
    expect(input).toEqual(before)
  })

  it.each([null, 7, 'settings', []])('rejects a non-object settings value: %s', (value) => {
    expectIssue(validateSettings(value), '', 'invalid_type')
  })

  it('requires id app and distinguishes a wrong type from a wrong value', () => {
    const withoutId = {
      currency: 'XAF',
      locale: 'fr-CM',
      updatedAt: '2026-01-01T00:00:00Z',
    }
    expectIssue(validateSettings(withoutId), 'id', 'invalid_type')
    expectIssue(validateSettings({ ...validSettings(), id: 7 }), 'id', 'invalid_type')
    expectIssue(validateSettings({ ...validSettings(), id: 'other' }), 'id', 'invalid_value')
  })

  it.each(['XAF', 'EUR', 'USD'])('accepts supported currency %s', (currency) => {
    expect(validateSettings({ ...validSettings(), currency }).valid).toBe(true)
  })

  it('rejects unsupported currencies and invalid locales', () => {
    expectIssue(validateSettings({ ...validSettings(), currency: 'CAD' }), 'currency', 'unsupported_currency')
    expectIssue(validateSettings({ ...validSettings(), locale: 'not_a_locale' }), 'locale', 'invalid_locale')
    expectIssue(validateSettings({ ...validSettings(), updatedAt: 'not a timestamp' }), 'updatedAt', 'invalid_timestamp')
  })

  it('aggregates errors and does not mutate invalid input', () => {
    const input = { ...validSettings(), id: 'wrong', currency: 'CAD', locale: 'invalid_locale', updatedAt: 'bad' }
    const before = structuredClone(input)
    const result = validateSettings(input)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.issues.length).toBe(4)
    expect(input).toEqual(before)
  })
})
