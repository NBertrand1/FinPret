import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import type { Settings } from '../../../src/types/settings'
import { parseCurrencyCode } from '../../../src/utils/currency'

// Give this test file its own in-memory IndexedDB registry, separate from any real browser database.
Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const { db } = await import('../../../src/db/database')

const currency = parseCurrencyCode('XAF')
const timestamp = '2026-01-01T00:00:00Z'

function makeBudget(seasonYear = 2026): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear,
    total: { amountMinor: 100_000, currency },
    allocations: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

function makeCategory(): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

function makeExpense(budget: Budget, category: Category): Expense {
  return {
    id: createEntityId<'Expense'>(),
    budgetId: budget.id,
    categoryId: category.id,
    categoryNameSnapshot: category.name,
    amount: { amountMinor: 2_500, currency },
    spentOn: '2026-12-24',
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

function makeChecklistTask(category: Category): ChecklistTask {
  return {
    id: createEntityId<'ChecklistTask'>(),
    title: 'Préparer les cadeaux',
    categoryId: category.id,
    sortOrder: 0,
    isCompleted: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

function makeSettings(): Settings {
  return {
    id: 'app',
    currency,
    locale: 'fr-CM',
    updatedAt: timestamp,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.budgets, db.categories, db.expenses, db.checklistTasks, db.settings],
    async () => {
      await db.budgets.clear()
      await db.categories.clear()
      await db.expenses.clear()
      await db.checklistTasks.clear()
      await db.settings.clear()
    },
  )
}

describe('FinPretDatabase avec IndexedDB simulé', () => {
  beforeEach(async () => {
    await db.open()
    await clearTables()
  })

  afterEach(async () => {
    if (db.isOpen()) await clearTables()
  })

  afterAll(() => {
    db.close()
  })

  it('peut ouvrir la base', async () => {
    await db.open()

    expect(db.isOpen()).toBe(true)
  })

  it('déclare les cinq tables attendues', () => {
    expect(db.tables.map((table) => table.name).sort()).toEqual([
      'budgets',
      'categories',
      'checklistTasks',
      'expenses',
      'settings',
    ])
  })

  it('enregistre et relit un enregistrement valide dans chaque table', async () => {
    const budget = makeBudget()
    const category = makeCategory()
    const expense = makeExpense(budget, category)
    const task = makeChecklistTask(category)
    const settings = makeSettings()

    await db.budgets.add(budget)
    await db.categories.add(category)
    await db.expenses.add(expense)
    await db.checklistTasks.add(task)
    await db.settings.add(settings)

    await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
    await expect(db.categories.get(category.id)).resolves.toEqual(category)
    await expect(db.expenses.get(expense.id)).resolves.toEqual(expense)
    await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    await expect(db.settings.get('app')).resolves.toEqual(settings)
  })

  it('refuse deux budgets avec la même année de fêtes', async () => {
    await db.budgets.add(makeBudget(2026))

    await expect(db.budgets.add(makeBudget(2026))).rejects.toMatchObject({ name: 'ConstraintError' })
  })

  it('refuse deux paramètres portant l’identifiant app', async () => {
    await db.settings.add(makeSettings())

    await expect(db.settings.add(makeSettings())).rejects.toMatchObject({ name: 'ConstraintError' })
  })

  it('isole les écritures de chaque table', async () => {
    const category = makeCategory()

    await db.categories.add(category)

    expect(await db.categories.count()).toBe(1)
    expect(await db.budgets.count()).toBe(0)
    expect(await db.expenses.count()).toBe(0)
    expect(await db.checklistTasks.count()).toBe(0)
    expect(await db.settings.count()).toBe(0)
  })

  it('nettoie les données de test entre les cas', async () => {
    expect(await db.budgets.count()).toBe(0)
    expect(await db.categories.count()).toBe(0)
    expect(await db.expenses.count()).toBe(0)
    expect(await db.checklistTasks.count()).toBe(0)
    expect(await db.settings.count()).toBe(0)
  })
})
