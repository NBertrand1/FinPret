import { describe, expect, it } from 'vitest'
import {
  combineValidationResults,
  validateCivilDate,
  validateCurrencyCode,
  validateIsoTimestamp,
  validateLocale,
  validateSafeInteger,
  validateString,
  validateUuidV4,
  validationFailure,
  validationSuccess,
} from '../../../src/utils/validation'

describe('validation result helpers', () => {
  it('creates a successful result carrying the value', () => {
    expect(validationSuccess('ok')).toEqual({ valid: true, value: 'ok' })
  })

  it('creates a failed result carrying structured issues', () => {
    const issue = { path: 'name', code: 'required' as const, message: 'Champ requis.' }
    expect(validationFailure([issue])).toEqual({ valid: false, issues: [issue] })
  })

  it('aggregates issues from multiple failed field validations', () => {
    const result = combineValidationResults(
      { name: '', count: -1 },
      [
        validateString('', { path: 'name', required: true }),
        validateSafeInteger(-1, { path: 'count' }),
      ],
    )

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues.map(({ path, code }) => [path, code])).toEqual([
        ['name', 'required'],
        ['count', 'negative_number'],
      ])
    }
  })
})

describe('validateString', () => {
  it('rejects empty and whitespace-only required strings', () => {
    expect(validateString('', { required: true }).issues?.[0]?.code).toBe('required')
    expect(validateString('  \t ', { required: true }).issues?.[0]?.code).toBe('required')
  })

  it('checks minimum and maximum lengths using trimmed text', () => {
    expect(validateString(' a ', { minLength: 2 }).issues?.[0]?.code).toBe('too_short')
    expect(validateString('abcd', { maxLength: 3 }).issues?.[0]?.code).toBe('too_long')
    expect(validateString(' ab ', { minLength: 2, maxLength: 2 }).valid).toBe(true)
  })

  it('counts Unicode code points rather than UTF-16 code units', () => {
    expect(validateString(' 🚀 ', { minLength: 1, maxLength: 1 })).toEqual({
      valid: true,
      value: ' 🚀 ',
    })
    expect(validateString('🚀🚀', { maxLength: 1 }).issues?.[0]?.code).toBe('too_long')
  })

  it('keeps the original value instead of returning its trimmed form', () => {
    expect(validateString('  nom  ', { required: true })).toEqual({
      valid: true,
      value: '  nom  ',
    })
  })

  it('reports the expected issue for a non-string value', () => {
    expect(validateString(12).issues?.[0]?.code).toBe('invalid_type')
  })
})

describe('validateSafeInteger', () => {
  it.each([1, 0])('accepts non-negative safe integer %i', (value) => {
    expect(validateSafeInteger(value)).toEqual({ valid: true, value })
  })

  it('rejects negative integers by default and can allow them explicitly', () => {
    expect(validateSafeInteger(-1).issues?.[0]?.code).toBe('negative_number')
    expect(validateSafeInteger(-1, { allowNegative: true, min: -2 })).toEqual({
      valid: true,
      value: -1,
    })
  })

  it('distinguishes fractional and unsafe integer values', () => {
    expect(validateSafeInteger(1.5).issues?.[0]?.code).toBe('fractional_number')
    expect(validateSafeInteger(Number.MAX_SAFE_INTEGER + 1).issues?.[0]?.code).toBe('unsafe_integer')
    expect(validateSafeInteger(Infinity).issues?.[0]?.code).toBe('non_finite_number')
  })

  it('enforces minimum and maximum bounds', () => {
    expect(validateSafeInteger(2, { min: 3 }).issues?.[0]?.code).toBe('below_minimum')
    expect(validateSafeInteger(5, { max: 4 }).issues?.[0]?.code).toBe('above_maximum')
    expect(validateSafeInteger(3, { min: 3, max: 3 }).valid).toBe(true)
  })

  it.each([
    { min: 1.5 },
    { max: Number.MAX_SAFE_INTEGER + 1 },
    { min: Infinity },
    { min: 3, max: 2 },
  ])('rejects invalid bound configuration %#', (options) => {
    expect(validateSafeInteger('not a number', options).issues?.[0]?.code)
      .toBe('invalid_options')
  })

  it('rejects values that are not numbers', () => {
    expect(validateSafeInteger('2').issues?.[0]?.code).toBe('invalid_type')
  })
})

describe('validateUuidV4', () => {
  it('accepts a canonical UUID v4', () => {
    expect(validateUuidV4('f47ac10b-58cc-4372-a567-0e02b2c3d479').valid).toBe(true)
  })

  it('rejects a different UUID version', () => {
    expect(validateUuidV4('f47ac10b-58cc-1372-a567-0e02b2c3d479').issues?.[0]?.code)
      .toBe('invalid_uuid_v4')
  })

  it.each(['not-an-id', 'f47ac10b58cc4372a5670e02b2c3d479', ''])('rejects malformed UUID %s', (value) => {
    expect(validateUuidV4(value).issues?.[0]?.code).toBe('invalid_uuid_v4')
  })
})

describe('validateCivilDate', () => {
  it('accepts a real date in the strict civil-date format', () => {
    expect(validateCivilDate('2026-12-10')).toEqual({ valid: true, value: '2026-12-10' })
  })

  it('handles Gregorian leap years correctly', () => {
    expect(validateCivilDate('2024-02-29').valid).toBe(true)
    expect(validateCivilDate('1900-02-29').issues?.[0]?.code).toBe('invalid_date')
    expect(validateCivilDate('2000-02-29').valid).toBe(true)
  })

  it.each(['2026-02-29', '2026-04-31', '0000-01-01', '2026-2-01', '2026-13-01'])(
    'rejects impossible or malformed date %s',
    (value) => {
      expect(validateCivilDate(value).issues?.[0]?.code).toBe('invalid_date')
    },
  )
})

describe('validateIsoTimestamp', () => {
  it.each([
    '2026-12-10T09:30:00Z',
    '2026-12-10T09:30:00+01:00',
    '2026-12-10T09:30:00-05:00',
    '2024-02-29T23:59:59.123Z',
  ])('accepts timestamp %s', (value) => {
    expect(validateIsoTimestamp(value)).toEqual({ valid: true, value })
  })

  it.each([
    '2026-12-10T09:30:00+14:00',
    '2026-12-10T09:30:00-14:00',
    '2026-12-10T09:30:00+13:59',
  ])('accepts offsets within the allowed range %s', (value) => {
    expect(validateIsoTimestamp(value)).toEqual({ valid: true, value })
  })

  it.each([
    '2026-12-10T09:30:00',
    '2026-02-29T09:30:00Z',
    '2026-12-10T24:00:00Z',
    '2026-12-10T09:60:00Z',
    '2026-12-10T09:30:60Z',
    '2026-12-10T09:30:00+25:00',
    '2026-12-10T09:30:00+14:01',
    '2026-12-10T09:30:00-14:01',
    '2026-12-10T09:30:00+15:00',
    '2026-12-10T09:30:00-15:00',
    '2026-12-10T09:30:00-00:00',
    '2026-12-10 09:30:00Z',
  ])('rejects malformed timestamp %s', (value) => {
    expect(validateIsoTimestamp(value).issues?.[0]?.code).toBe('invalid_timestamp')
  })
})

describe('validateCurrencyCode', () => {
  it.each(['XAF', 'EUR', 'USD'])('accepts supported currency %s', (value) => {
    expect(validateCurrencyCode(value)).toEqual({ valid: true, value })
  })

  it('rejects unsupported currency codes', () => {
    expect(validateCurrencyCode('CAD').issues?.[0]?.code).toBe('unsupported_currency')
  })
})

describe('validateLocale', () => {
  it.each(['fr-CM', 'fr-FR', 'en-US'])('accepts locale %s through canonicalization', (value) => {
    expect(validateLocale(value)).toEqual({ valid: true, value })
  })

  it('rejects invalid locales with a stable issue code', () => {
    expect(validateLocale('not_a_locale').issues?.[0]?.code).toBe('invalid_locale')
  })
})
