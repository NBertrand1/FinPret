import type { CurrencyCode } from './money'

export interface Settings {
  id: 'app'
  currency: CurrencyCode
  /** BCP 47 locale used for monetary and date formatting. */
  locale: string
  updatedAt: string
}
