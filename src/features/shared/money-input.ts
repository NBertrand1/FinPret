import type { CurrencyCode, Money } from '../../types/money'
import { getCurrencyFractionDigits, parseCurrencyCode } from '../../utils/currency'
import { MoneyError, parseMoneyInput } from '../../utils/money'

/** Outcome of parsing a user-typed amount, keeping the displayable message. */
export type AmountParseResult =
  | { ok: true; value: Money }
  | { ok: false; message: string }

/**
 * Parses a major-unit amount typed by the user (e.g. « 1500 » in XAF,
 * « 12,50 » in EUR for locale fr-CM) into minor units, without rounding.
 */
export function parseAmountInput(
  input: string,
  currency: CurrencyCode,
  locale: string,
): AmountParseResult {
  try {
    return { ok: true, value: parseMoneyInput(input, currency, locale) }
  } catch (error) {
    if (error instanceof MoneyError) {
      return { ok: false, message: error.message }
    }
    return { ok: false, message: 'Le montant saisi est invalide.' }
  }
}

/** Converts minor units back to an editable major-unit string (no grouping). */
export function amountMinorToInputValue(amountMinor: number, currency: CurrencyCode): string {
  const fractionDigits = getCurrencyFractionDigits(currency)
  const sign = amountMinor < 0 ? '-' : ''
  const absolute = Math.abs(amountMinor)
  if (fractionDigits === 0) {
    return `${sign}${absolute}`
  }
  const scale = 10 ** fractionDigits
  const whole = Math.floor(absolute / scale)
  const fraction = String(absolute % scale).padStart(fractionDigits, '0')
  return `${sign}${whole}.${fraction}`
}

/** Coerces an unknown stored currency code to a supported one, defaulting to XAF. */
export function toSupportedCurrency(value: string | undefined): CurrencyCode {
  if (value === undefined) return parseCurrencyCode('XAF')
  try {
    return parseCurrencyCode(value)
  } catch {
    return parseCurrencyCode('XAF')
  }
}

/** Local calendar date (YYYY-MM-DD) for `<input type="date">` defaults. */
export function todayLocalDate(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** Formats a YYYY-MM-DD local date without timezone shifting. */
export function formatLocalDate(value: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)
}