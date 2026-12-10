import type { CurrencyCode } from '../types/money'
import { isSupportedCurrencyCode } from './currency'
import { canonicalizeLocale } from './locale'

export type ValidationIssueCode =
  | 'invalid_type'
  | 'required'
  | 'too_short'
  | 'too_long'
  | 'non_finite_number'
  | 'fractional_number'
  | 'negative_number'
  | 'below_minimum'
  | 'above_maximum'
  | 'unsafe_integer'
  | 'invalid_options'
  | 'invalid_value'
  | 'invalid_uuid_v4'
  | 'invalid_date'
  | 'invalid_timestamp'
  | 'unsupported_currency'
  | 'invalid_locale'

export interface ValidationIssue {
  path: string
  code: ValidationIssueCode
  message: string
}

export type ValidationResult<T> =
  | { valid: true; value: T }
  | { valid: false; issues: ValidationIssue[] }

export interface StringValidationOptions {
  path?: string
  minLength?: number
  maxLength?: number
  required?: boolean
}

export interface SafeIntegerValidationOptions {
  path?: string
  min?: number
  max?: number
  allowNegative?: boolean
}

/** Builds a successful validation result. */
export function validationSuccess<T>(value: T): ValidationResult<T> {
  return { valid: true, value }
}

/** Builds a failed validation result from one or more issues. */
export function validationFailure<T = never>(
  issues: readonly ValidationIssue[],
): ValidationResult<T> {
  return { valid: false, issues: [...issues] }
}

/** Combines field checks into one result and keeps every reported issue. */
export function combineValidationResults<T>(
  value: T,
  results: readonly ValidationResult<unknown>[],
): ValidationResult<T> {
  const issues = results.flatMap((result) =>
    result.valid ? [] : result.issues,
  )

  return issues.length > 0
    ? validationFailure<T>(issues)
    : validationSuccess(value)
}

/** Validates a string using its trimmed length while returning the original value. */
export function validateString(
  value: unknown,
  options: StringValidationOptions = {},
): ValidationResult<string> {
  const path = options.path ?? ''
  if (typeof value !== 'string') {
    return validationFailure([
      { path, code: 'invalid_type', message: 'La valeur doit être une chaîne de caractères.' },
    ])
  }

  const trimmed = value.trim()
  const trimmedLength = Array.from(trimmed).length
  const issues: ValidationIssue[] = []

  if (options.required && trimmedLength === 0) {
    issues.push({ path, code: 'required', message: 'Cette valeur est obligatoire.' })
  }
  if (options.minLength !== undefined && trimmedLength < options.minLength) {
    issues.push({
      path,
      code: 'too_short',
      message: `La longueur minimale est de ${options.minLength} caractères.`,
    })
  }
  if (options.maxLength !== undefined && trimmedLength > options.maxLength) {
    issues.push({
      path,
      code: 'too_long',
      message: `La longueur maximale est de ${options.maxLength} caractères.`,
    })
  }

  return issues.length > 0
    ? validationFailure<string>(issues)
    : validationSuccess(value)
}

/** Validates an integer without allowing imprecise JavaScript number values. */
export function validateSafeInteger(
  value: unknown,
  options: SafeIntegerValidationOptions = {},
): ValidationResult<number> {
  const path = options.path ?? ''
  if (
    (options.min !== undefined && !Number.isSafeInteger(options.min)) ||
    (options.max !== undefined && !Number.isSafeInteger(options.max)) ||
    (options.min !== undefined && options.min > (options.max ?? Number.MAX_SAFE_INTEGER))
  ) {
    return validationFailure([
      {
        path,
        code: 'invalid_options',
        message: 'Les bornes doivent être des entiers sûrs et la borne minimale ne peut pas dépasser la maximale.',
      },
    ])
  }
  if (typeof value !== 'number') {
    return validationFailure([
      { path, code: 'invalid_type', message: 'La valeur doit être un nombre.' },
    ])
  }
  if (!Number.isFinite(value)) {
    return validationFailure([
      { path, code: 'non_finite_number', message: 'La valeur doit être un nombre fini.' },
    ])
  }
  if (!Number.isInteger(value)) {
    return validationFailure([
      { path, code: 'fractional_number', message: 'La valeur doit être un nombre entier.' },
    ])
  }
  if (!Number.isSafeInteger(value)) {
    return validationFailure([
      { path, code: 'unsafe_integer', message: 'Le nombre dépasse la précision entière sûre.' },
    ])
  }

  const issues: ValidationIssue[] = []
  if (value < 0 && options.allowNegative !== true) {
    issues.push({ path, code: 'negative_number', message: 'La valeur ne peut pas être négative.' })
  }
  if (options.min !== undefined && value < options.min) {
    issues.push({
      path,
      code: 'below_minimum',
      message: `La valeur doit être supérieure ou égale à ${options.min}.`,
    })
  }
  if (options.max !== undefined && value > options.max) {
    issues.push({
      path,
      code: 'above_maximum',
      message: `La valeur doit être inférieure ou égale à ${options.max}.`,
    })
  }

  return issues.length > 0
    ? validationFailure<number>(issues)
    : validationSuccess(value)
}

/** Validates a canonical UUID v4 string, accepting either hexadecimal case. */
export function validateUuidV4(
  value: unknown,
  path = '',
): ValidationResult<string> {
  if (typeof value !== 'string') {
    return validationFailure([
      { path, code: 'invalid_type', message: 'L’identifiant doit être une chaîne de caractères.' },
    ])
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    return validationFailure([
      { path, code: 'invalid_uuid_v4', message: 'L’identifiant doit être un UUID v4 canonique.' },
    ])
  }
  return validationSuccess(value)
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function isValidCivilDate(year: number, month: number, day: number): boolean {
  if (year < 1 || month < 1 || month > 12 || day < 1) return false

  const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  const monthLength = daysInMonth[month - 1]
  return monthLength !== undefined && day <= monthLength
}

function parseCivilDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  return isValidCivilDate(year, month, day) ? { year, month, day } : null
}

/** Validates a Gregorian civil date without parsing it through a time zone. */
export function validateCivilDate(
  value: unknown,
  path = '',
): ValidationResult<string> {
  if (typeof value !== 'string') {
    return validationFailure([
      { path, code: 'invalid_type', message: 'La date doit être une chaîne de caractères.' },
    ])
  }
  if (!parseCivilDate(value)) {
    return validationFailure([
      { path, code: 'invalid_date', message: 'La date doit être une date réelle au format AAAA-MM-JJ.' },
    ])
  }
  return validationSuccess(value)
}

/** Validates an ISO 8601 date-time with seconds and an explicit time zone. */
export function validateIsoTimestamp(
  value: unknown,
  path = '',
): ValidationResult<string> {
  if (typeof value !== 'string') {
    return validationFailure([
      { path, code: 'invalid_type', message: 'L’horodatage doit être une chaîne de caractères.' },
    ])
  }

  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value)
  if (!match || !parseCivilDate(match[1] ?? '')) {
    return validationFailure([
      { path, code: 'invalid_timestamp', message: 'L’horodatage ISO 8601 avec fuseau est invalide.' },
    ])
  }

  const hour = Number(match[2])
  const minute = Number(match[3])
  const second = Number(match[4])
  const offsetHour = match[7] === undefined ? 0 : Number(match[7])
  const offsetMinute = match[8] === undefined ? 0 : Number(match[8])
  if (
    hour > 23 || minute > 59 || second > 59 ||
    offsetHour > 14 || offsetMinute > 59 ||
    (offsetHour === 14 && offsetMinute !== 0) ||
    (match[6] === '-' && offsetHour === 0 && offsetMinute === 0)
  ) {
    return validationFailure([
      { path, code: 'invalid_timestamp', message: 'L’horodatage ISO 8601 avec fuseau est invalide.' },
    ])
  }
  return validationSuccess(value)
}

/** Validates a currency code using the application's supported currency list. */
export function validateCurrencyCode(
  value: unknown,
  path = '',
): ValidationResult<CurrencyCode> {
  if (typeof value !== 'string') {
    return validationFailure([
      { path, code: 'invalid_type', message: 'Le code devise doit être une chaîne de caractères.' },
    ])
  }
  if (!isSupportedCurrencyCode(value)) {
    return validationFailure([
      { path, code: 'unsupported_currency', message: 'Cette devise n’est pas prise en charge.' },
    ])
  }
  return validationSuccess(value)
}

/** Canonicalizes a valid BCP 47 locale or returns a structured validation issue. */
export function validateLocale(
  value: unknown,
  path = '',
): ValidationResult<string> {
  if (typeof value !== 'string') {
    return validationFailure([
      { path, code: 'invalid_type', message: 'La locale doit être une chaîne de caractères.' },
    ])
  }
  try {
    return validationSuccess(canonicalizeLocale(value))
  } catch {
    return validationFailure([
      { path, code: 'invalid_locale', message: 'La locale doit être une locale BCP 47 valide.' },
    ])
  }
}
