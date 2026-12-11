import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '../../../src/types/settings'
import { parseCurrencyCode } from '../../../src/utils/currency'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { SettingsRepository }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/settings.repository'),
])

const repository = new SettingsRepository()

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    id: 'app',
    currency: parseCurrencyCode('XAF'),
    locale: 'fr-CM',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

async function clearSettings(): Promise<void> {
  await db.settings.clear()
}

describe('SettingsRepository avec IndexedDB simulé', () => {
  beforeEach(async () => {
    await db.open()
    await clearSettings()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    if (db.isOpen()) await clearSettings()
  })

  afterAll(() => {
    db.close()
  })

  it('retourne undefined lorsque les paramètres sont absents', async () => {
    await expect(repository.get()).resolves.toBeUndefined()
  })

  it('retourne les paramètres enregistrés sous la clé app', async () => {
    const settings = makeSettings()
    await db.settings.add(settings)

    await expect(repository.get()).resolves.toEqual(settings)
  })

  it('insère des paramètres valides et retourne les valeurs persistées', async () => {
    const settings = makeSettings()

    await expect(repository.save(settings)).resolves.toEqual({ valid: true, value: settings })
    await expect(db.settings.get('app')).resolves.toEqual(settings)
    expect(await db.settings.count()).toBe(1)
  })

  it('met à jour les paramètres avec un upsert sans créer de doublon', async () => {
    const initial = makeSettings()
    const updated = makeSettings({ currency: parseCurrencyCode('EUR'), updatedAt: '2026-01-02T00:00:00Z' })
    await repository.save(initial)

    await expect(repository.save(updated)).resolves.toEqual({ valid: true, value: updated })
    await expect(db.settings.get('app')).resolves.toEqual(updated)
    expect(await db.settings.count()).toBe(1)
  })

  it('canonicalise la locale avant persistance et retourne la forme persistée', async () => {
    const input = makeSettings({ locale: 'fr-cm' })
    const persisted = { ...input, locale: 'fr-CM' }

    await expect(repository.save(input)).resolves.toEqual({ valid: true, value: persisted })
    await expect(db.settings.get('app')).resolves.toEqual(persisted)
    expect(await db.settings.count()).toBe(1)
  })

  it.each([
    ['identifiant', { id: 'other' }],
    ['devise', { currency: 'CAD' }],
    ['locale', { locale: 'not_a_locale' }],
    ['horodatage', { updatedAt: 'not-a-timestamp' }],
  ])('refuse des paramètres avec %s invalide sans créer de ligne', async (_label, overrides) => {
    const invalidSettings = { ...makeSettings(), ...overrides }
    const result = await repository.save(invalidSettings as unknown as Settings)

    expect(result.valid).toBe(false)
    expect(await db.settings.toArray()).toEqual([])
  })

  it('ne modifie pas les paramètres existants lorsque la validation échoue', async () => {
    const existing = makeSettings()
    await db.settings.add(existing)
    const invalidSettings = { ...makeSettings(), locale: 'not_a_locale' }

    const result = await repository.save(invalidSettings as Settings)

    expect(result.valid).toBe(false)
    await expect(db.settings.toArray()).resolves.toEqual([existing])
  })

  it('propage les erreurs Dexie de get()', async () => {
    const error = new Error('Lecture IndexedDB impossible')
    vi.spyOn(db.settings, 'get').mockRejectedValue(error)

    await expect(repository.get()).rejects.toBe(error)
  })

  it('propage les erreurs Dexie de save()', async () => {
    const error = new Error('Écriture IndexedDB impossible')
    vi.spyOn(db.settings, 'put').mockRejectedValue(error)

    await expect(repository.save(makeSettings())).rejects.toBe(error)
    expect(await db.settings.count()).toBe(0)
  })
})
