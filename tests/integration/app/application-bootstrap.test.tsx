// @vitest-environment jsdom

import 'fake-indexeddb/auto'
import type { Table } from 'dexie'
import { StrictMode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import { createEntityId } from '../../../src/types/ids'
import type { Settings } from '../../../src/types/settings'
import { parseCurrencyCode } from '../../../src/utils/currency'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const { db } = await import('../../../src/db/database')

function spyOnTableWrites<T, TKey>(table: Table<T, TKey>) {
  return [
    vi.spyOn(table, 'add'),
    vi.spyOn(table, 'put'),
    vi.spyOn(table, 'update'),
    vi.spyOn(table, 'delete'),
    vi.spyOn(table, 'clear'),
    vi.spyOn(table, 'bulkAdd'),
    vi.spyOn(table, 'bulkPut'),
    vi.spyOn(table, 'bulkDelete'),
  ]
}

const writeSpies = [
  ...spyOnTableWrites(db.settings),
  ...spyOnTableWrites(db.budgets),
  ...spyOnTableWrites(db.categories),
  ...spyOnTableWrites(db.expenses),
  ...spyOnTableWrites(db.checklistTasks),
]
const { default: App } = await import('../../../src/App')

const BOOTSTRAP_WAIT_OPTIONS = { timeout: 5000 }
const timestamp = '2026-01-01T00:00:00Z'

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    id: 'app',
    currency: parseCurrencyCode('XAF'),
    locale: 'fr-CM',
    updatedAt: timestamp,
    ...overrides,
  }
}

function makeBudget(seasonYear: number): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear,
    total: { amountMinor: 100_000, currency: parseCurrencyCode('XAF') },
    allocations: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.settings, db.budgets, db.categories, db.expenses, db.checklistTasks],
    async () => {
      await db.settings.clear()
      await db.budgets.clear()
      await db.categories.clear()
      await db.expenses.clear()
      await db.checklistTasks.clear()
    },
  )
}

function clearWriteSpies(): void {
  writeSpies.forEach((spy) => spy.mockClear())
}

function expectNoDatabaseWrites(): void {
  expect(writeSpies.every((spy) => spy.mock.calls.length === 0)).toBe(true)
}

async function snapshotDatabase() {
  return {
    settings: await db.settings.toArray(),
    budgets: await db.budgets.toArray(),
    categories: await db.categories.toArray(),
    expenses: await db.expenses.toArray(),
    checklistTasks: await db.checklistTasks.toArray(),
  }
}

describe('bootstrap applicatif avec IndexedDB isolée', () => {
  afterEach(async () => {
    cleanup()
    if (db.isOpen()) await clearTables()
    clearWriteSpies()
  })

  afterAll(() => {
    vi.restoreAllMocks()
    db.close()
  })

  it('reste en lecture seule sous StrictMode et signale une base vierge', async () => {
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(
      await screen.findByRole(
        'heading',
        { name: 'Préparation initiale nécessaire' },
        BOOTSTRAP_WAIT_OPTIONS,
      ),
    ).toBeTruthy()

    expect(await snapshotDatabase()).toEqual({
      settings: [],
      budgets: [],
      categories: [],
      expenses: [],
      checklistTasks: [],
    })
    expectNoDatabaseWrites()
  })

  it('démarre en état ready avec paramètres valides et budget existant sans écriture', async () => {
    await db.open()
    const settings = makeSettings()
    const budget = makeBudget(new Date().getFullYear())
    await db.settings.add(settings)
    await db.budgets.add(budget)
    const beforeSnapshot = structuredClone(await snapshotDatabase())
    clearWriteSpies()

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(
      await screen.findByRole('heading', { name: 'Accueil' }, BOOTSTRAP_WAIT_OPTIONS),
    ).toBeTruthy()
    expect(screen.getAllByRole('navigation', { name: 'Navigation principale' })).toHaveLength(2)
    expect(screen.queryByText('Les données locales sont prêtes pour l’année sélectionnée.')).toBeNull()

    expect(await snapshotDatabase()).toEqual(beforeSnapshot)
    expectNoDatabaseWrites()
  })

  it('signale settingsMissing quand un budget existe sans paramètres et conserve le budget', async () => {
    await db.open()
    const budget = makeBudget(new Date().getFullYear())
    await db.budgets.add(budget)
    const beforeSnapshot = structuredClone(await snapshotDatabase())
    clearWriteSpies()

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(
      await screen.findByRole(
        'heading',
        { name: 'Configuration à reprendre' },
        BOOTSTRAP_WAIT_OPTIONS,
      ),
    ).toBeTruthy()
    expect(
      screen.getByText('Les paramètres manquent. Les budgets déjà enregistrés sont conservés.'),
    ).toBeTruthy()

    expect(await snapshotDatabase()).toEqual(beforeSnapshot)
    expectNoDatabaseWrites()
  })

  it('signale budgetMissing quand les paramètres existent sans budget et conserve les paramètres', async () => {
    await db.open()
    const settings = makeSettings()
    await db.settings.add(settings)
    const beforeSnapshot = structuredClone(await snapshotDatabase())
    clearWriteSpies()

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(
      await screen.findByRole(
        'heading',
        { name: 'Configuration à reprendre' },
        BOOTSTRAP_WAIT_OPTIONS,
      ),
    ).toBeTruthy()
    expect(
      screen.getByText('Les paramètres sont enregistrés, mais aucun budget n’est encore présent.'),
    ).toBeTruthy()

    expect(await snapshotDatabase()).toEqual(beforeSnapshot)
    expectNoDatabaseWrites()
  })

  it('signale invalidData sur paramètres invalides sans écraser ni supprimer les données préexistantes', async () => {
    await db.open()
    const invalidSettings = makeSettings({ locale: 'locale invalide' })
    const budget = makeBudget(new Date().getFullYear())
    await db.settings.add(invalidSettings)
    await db.budgets.add(budget)
    const beforeSnapshot = structuredClone(await snapshotDatabase())
    clearWriteSpies()

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(
      await screen.findByRole(
        'heading',
        { name: 'Données enregistrées invalides' },
        BOOTSTRAP_WAIT_OPTIONS,
      ),
    ).toBeTruthy()
    expect(
      screen.getByText(
        'Les paramètres ne peuvent pas être utilisés. Aucune valeur n’a été remplacée.',
      ),
    ).toBeTruthy()

    expect(await snapshotDatabase()).toEqual(beforeSnapshot)
    expectNoDatabaseWrites()
  })

  it('relance le bootstrap après une erreur technique de lecture sans écriture', async () => {
    await db.open()
    const settings = makeSettings()
    const budget = makeBudget(new Date().getFullYear())
    await db.settings.add(settings)
    await db.budgets.add(budget)
    const beforeSnapshot = structuredClone(await snapshotDatabase())
    clearWriteSpies()

    const readSpy = vi
      .spyOn(db.settings, 'get')
      .mockRejectedValue(new Error('lecture impossible'))
    const user = userEvent.setup()

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(
      await screen.findByRole(
        'heading',
        { name: 'Impossible de charger les données' },
        BOOTSTRAP_WAIT_OPTIONS,
      ),
    ).toBeTruthy()
    // Ni routeur monté prématurément, ni secours d’ErrorBoundary : il s’agit
    // bien de l’erreur asynchrone du bootstrap.
    expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'FinPrêt n’a pas pu s’afficher' })).toBeNull()

    readSpy.mockRestore()
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(
      await screen.findByRole('heading', { name: 'Accueil' }, BOOTSTRAP_WAIT_OPTIONS),
    ).toBeTruthy()
    expect(screen.getAllByRole('navigation', { name: 'Navigation principale' })).toHaveLength(2)
    expect(await snapshotDatabase()).toEqual(beforeSnapshot)
    expectNoDatabaseWrites()
  })
})
