import type { CurrencyCode, Money } from '../types/money'
import { getCurrencyFractionDigits, isSupportedCurrencyCode } from './currency'
import { canonicalizeLocale } from './locale'

export type MoneyErrorCode =
  | 'empty-input'
  | 'invalid-number'
  | 'negative-amount'
  | 'too-precise'
  | 'unsafe-integer'
  | 'invalid-currency'
  | 'invalid-locale'
  | 'currency-mismatch'

export class MoneyError extends Error {
  readonly code: MoneyErrorCode

  constructor(code: MoneyErrorCode, message: string) {
    super(message)
    this.name = 'MoneyError'
    this.code = code
  }
}

function assertValidMoney(money: Money): void {
  if (!Number.isSafeInteger(money.amountMinor)) {
    throw new MoneyError(
      'unsafe-integer',
      'Le montant doit être un entier sûr en unités mineures.',
    )
  }

  if (!isSupportedCurrencyCode(money.currency)) {
    throw new MoneyError(
      'invalid-currency',
      `Code devise invalide ou non pris en charge : « ${money.currency} ».`,
    )
  }
}

function validateMoneyLocale(locale: string): string {
  try {
    return canonicalizeLocale(locale)
  } catch {
    throw new MoneyError('invalid-locale', `Locale invalide : « ${locale} ».`)
  }
}

function createNumberFormatter(
  locale: string,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(locale, options)
  } catch {
    throw new MoneyError(
      'invalid-locale',
      `Impossible de formater le montant avec la locale « ${locale} ».`,
    )
  }
}

function getFractionDigits(currency: CurrencyCode): number {
  try {
    return getCurrencyFractionDigits(currency)
  } catch {
    throw new MoneyError(
      'invalid-currency',
      `Impossible de déterminer les décimales pour la devise « ${currency} ».`,
    )
  }
}

function isUnsignedNumericInput(value: string, decimalSeparator: string): boolean {
  const parts = value.split(decimalSeparator)
  return (
    parts.length <= 2 &&
    /^\d+$/.test(parts[0]) &&
    (parts[1] === undefined || /^\d+$/.test(parts[1]))
  )
}

/** Parses an ungrouped, locale-decimal input into exact integer minor units. */
export function parseMoneyInput(
  input: string,
  currency: CurrencyCode,
  locale: string,
): Money {
  const canonicalLocale = validateMoneyLocale(locale)

  if (!input.trim()) {
    throw new MoneyError('empty-input', 'Saisissez un montant.')
  }

  const value = input.trim()
  if (value.length > 64) {
    throw new MoneyError(
      'unsafe-integer',
      'Le montant dépasse la capacité maximale prise en charge.',
    )
  }

  const decimalSeparator = createNumberFormatter(canonicalLocale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
    .formatToParts(1n)
    .find((part) => part.type === 'decimal')?.value

  if (!decimalSeparator) {
    throw new MoneyError('invalid-number', 'Impossible de déterminer le séparateur décimal.')
  }

  if (value.startsWith('-')) {
    if (isUnsignedNumericInput(value.slice(1), decimalSeparator)) {
      throw new MoneyError('negative-amount', 'Le montant ne peut pas être négatif.')
    }
    throw new MoneyError(
      'invalid-number',
      'Saisissez un nombre non négatif avec le séparateur décimal de la locale.',
    )
  }

  const parts = value.split(decimalSeparator)
  if (parts.length > 2 || !/^\d+$/.test(parts[0])) {
    throw new MoneyError(
      'invalid-number',
      'Saisissez un nombre non négatif sans séparateur de milliers.',
    )
  }

  const fraction = parts[1]
  if (fraction !== undefined && !/^\d+$/.test(fraction)) {
    throw new MoneyError('invalid-number', 'La partie décimale du montant est invalide.')
  }

  const fractionDigits = getFractionDigits(currency)
  if (fraction !== undefined && fraction.length > fractionDigits) {
    throw new MoneyError(
      'too-precise',
      `Cette devise accepte au maximum ${fractionDigits} décimale(s). Aucun arrondi n'a été appliqué.`,
    )
  }

  const scale = 10n ** BigInt(fractionDigits)
  const wholeUnits = BigInt(parts[0]) * scale
  const fractionalUnits = BigInt((fraction ?? '').padEnd(fractionDigits, '0') || '0')
  const amountMinor = wholeUnits + fractionalUnits

  if (amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new MoneyError(
      'unsafe-integer',
      'Le montant dépasse la capacité maximale prise en charge.',
    )
  }

  return { amountMinor: Number(amountMinor), currency }
}

/** Formats a money value without using floating-point arithmetic on its amount. */
export function formatMoney(money: Money, locale: string): string {
  assertValidMoney(money)
  const canonicalLocale = validateMoneyLocale(locale)

  const fractionDigits = getFractionDigits(money.currency)
  const scale = 10n ** BigInt(fractionDigits)
  const amount = BigInt(money.amountMinor)
  const absoluteAmount = amount < 0n ? -amount : amount
  const wholeUnits = absoluteAmount / scale
  const fractionalUnits = absoluteAmount % scale

  const currencyFormatter = createNumberFormatter(canonicalLocale, {
    style: 'currency',
    currency: money.currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
  const template = currencyFormatter.formatToParts(amount < 0n ? -1n : 1n)
  const wholeParts = createNumberFormatter(canonicalLocale, {
    maximumFractionDigits: 0,
  })
    .formatToParts(wholeUnits)
    .filter((part) => part.type === 'integer' || part.type === 'group')
  const localizedFraction =
    fractionDigits === 0
      ? ''
      : createNumberFormatter(canonicalLocale, {
          useGrouping: false,
          minimumIntegerDigits: fractionDigits,
          maximumFractionDigits: 0,
        }).format(fractionalUnits)

  let insertedWholeParts = false
  return template
    .flatMap((part) => {
      if (part.type === 'integer') {
        if (insertedWholeParts) return []
        insertedWholeParts = true
        return wholeParts
      }

      if (part.type === 'group') return []
      if (part.type === 'fraction') return [{ ...part, value: localizedFraction }]
      return [part]
    })
    .map((part) => part.value)
    .join('')
}

/** Throws when money values use different currency codes. */
export function assertSameCurrency(left: Money, right: Money): void {
  assertValidMoney(left)
  assertValidMoney(right)

  if (left.currency !== right.currency) {
    throw new MoneyError(
      'currency-mismatch',
      `Opération impossible entre ${left.currency} et ${right.currency} sans conversion.`,
    )
  }
}

/** Adds integer minor units, rejecting currency mismatches and unsafe results. */
export function addMoney(left: Money, right: Money): Money {
  assertSameCurrency(left, right)
  const amountMinor = left.amountMinor + right.amountMinor

  if (!Number.isSafeInteger(amountMinor)) {
    throw new MoneyError('unsafe-integer', 'Le résultat dépasse la capacité maximale prise en charge.')
  }

  return { amountMinor, currency: left.currency }
}

/** Subtracts integer minor units; negative results are valid balances. */
export function subtractMoney(left: Money, right: Money): Money {
  assertSameCurrency(left, right)
  const amountMinor = left.amountMinor - right.amountMinor

  if (!Number.isSafeInteger(amountMinor)) {
    throw new MoneyError('unsafe-integer', 'Le résultat dépasse la capacité maximale prise en charge.')
  }

  return { amountMinor, currency: left.currency }
}
