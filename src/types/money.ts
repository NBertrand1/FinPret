declare const currencyCodeBrand: unique symbol

/** A currency code validated against the application's supported currencies. */
export type CurrencyCode = string & {
  readonly [currencyCodeBrand]: true
}

/** Integer amount in the currency's smallest unit. Negative values are useful for balances. */
export type MinorUnits = number

export interface Money {
  amountMinor: MinorUnits
  currency: CurrencyCode
}
