import type { Settings } from '../types/settings'
import { db } from '../db/database'
import { validateSettings } from '../validators/settings'
import { canonicalizeLocale } from '../utils/locale'
import { validationSuccess, type ValidationResult } from '../utils/validation'

/** Reads and persists the application's singleton settings record. */
export class SettingsRepository {
  get(): Promise<Settings | undefined> {
    return db.settings.get('app')
  }

  async save(settings: Settings): Promise<ValidationResult<Settings>> {
    const validation = validateSettings(settings)
    if (!validation.valid) return validation

    const persistedSettings: Settings = {
      ...validation.value,
      id: 'app',
      locale: canonicalizeLocale(validation.value.locale),
    }

    await db.settings.put(persistedSettings)
    return validationSuccess(persistedSettings)
  }
}
