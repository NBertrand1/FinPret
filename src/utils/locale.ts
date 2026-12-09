/** Returns one canonical BCP 47 locale or throws a clear RangeError. */
export function canonicalizeLocale(locale: string): string {
  try {
    const [canonicalLocale] = Intl.getCanonicalLocales(locale)
    if (!canonicalLocale) {
      throw new RangeError('Aucune locale n’a été fournie.')
    }

    return canonicalLocale
  } catch {
    throw new RangeError(`Locale invalide : « ${locale} ».`)
  }
}
