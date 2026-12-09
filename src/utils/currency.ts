import type { CurrencyCode } from '../types/money'

export const SUPPORTED_CURRENCIES = ['XAF', 'EUR', 'USD'] as const

export function isSupportedCurrencyCode(value: string): value is CurrencyCode {
  return SUPPORTED_CURRENCIES.some((currency) => currency === value)
}

/** Validates a code against the currencies enabled for the initial release. */
export function parseCurrencyCode(value: string): CurrencyCode {
  if (!isSupportedCurrencyCode(value)) {
    throw new RangeError(
      `Devise non prise en charge : « ${value} ». Devises autorisées : ${SUPPORTED_CURRENCIES.join(', ')}.`,
    )
  }

  return value as CurrencyCode
}

export const INITIAL_CURRENCY = parseCurrencyCode('XAF')

/** Reads the currency's standard fraction digits from the runtime's Intl data. */
export function getCurrencyFractionDigits(currency: CurrencyCode): number {
  if (!isSupportedCurrencyCode(currency)) {
    throw new RangeError(`Code devise invalide ou non pris en charge : « ${currency} ».`)
  }

  const fractionDigits = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions().maximumFractionDigits

  if (fractionDigits === undefined) {
    throw new RangeError(`Impossible de déterminer les décimales de ${currency}.`)
  }

  return fractionDigits
}
