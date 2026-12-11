import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import type { Settings } from '../../../src/types/settings'
import { parseCurrencyCode } from '../../../src/utils/currency'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const { db } = await import('../../../src/db/database')
const databaseOpen = vi.spyOn(db, 'open')
const [
  { SettingsRepository },
  { CategoryService },
  { BudgetService },
  { ExpenseService },
  { ChecklistTaskService },
  compositionModule,
] = await Promise.all([
  import('../../../src/repositories/settings.repository'),
  import('../../../src/services/category.service'),
  import('../../../src/services/budget.service'),
  import('../../../src/services/expense.service'),
  import('../../../src/services/checklist-task.service'),
  import('../../../src/app/composition'),
])

const timestamp = '2026-01-01T00:00:00Z'

function makeRecords(): {
  budget: Budget
  category: Category
  expense: Expense
  task: ChecklistTask
  settings: Settings
} {
  const currency = parseCurrencyCode('XAF')
  const category: Category = {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const budget: Budget = {
    id: createEntityId<'Budget'>(),
    seasonYear: 2026,
    total: { amountMinor: 100_000, currency },
    allocations: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const expense: Expense = {
    id: createEntityId<'Expense'>(),
    budgetId: budget.id,
    categoryId: category.id,
    categoryNameSnapshot: category.name,
    amount: { amountMinor: 2_500, currency },
    spentOn: '2026-12-24',
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const task: ChecklistTask = {
    id: createEntityId<'ChecklistTask'>(),
    title: 'Préparer les cadeaux',
    categoryId: category.id,
    sortOrder: 0,
    isCompleted: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const settings: Settings = {
    id: 'app',
    currency,
    locale: 'fr-CM',
    updatedAt: timestamp,
  }

  return { budget, category, expense, task, settings }
}

describe('appComposition', () => {
  afterAll(() => {
    vi.restoreAllMocks()
    db.close()
  })

  it('expose les quatre services et le repository Settings pour le démarrage', () => {
    const { appComposition } = compositionModule

    expect(Object.keys(appComposition).sort()).toEqual(['services', 'settingsRepository'])
    expect(Object.keys(appComposition.services).sort()).toEqual([
      'budget',
      'categories',
      'checklistTasks',
      'expenses',
    ])
    expect(appComposition.services.categories).toBeInstanceOf(CategoryService)
    expect(appComposition.services.budget).toBeInstanceOf(BudgetService)
    expect(appComposition.services.expenses).toBeInstanceOf(ExpenseService)
    expect(appComposition.services.checklistTasks).toBeInstanceOf(ChecklistTaskService)
    expect(appComposition.settingsRepository).toBeInstanceOf(SettingsRepository)
    expect(appComposition).not.toHaveProperty('db')
    expect(appComposition).not.toHaveProperty('repositories')
  })

  it('réutilise les mêmes références de composition et de services', async () => {
    const first = compositionModule.appComposition
    const importedAgain = await import('../../../src/app/composition')

    expect(importedAgain.appComposition).toBe(first)
    expect(importedAgain.appComposition.services).toBe(first.services)
    expect(importedAgain.appComposition.services.budget).toBe(first.services.budget)
    expect(importedAgain.appComposition.settingsRepository).toBe(first.settingsRepository)
  })

  it('n’ouvre pas IndexedDB et ne lance aucune opération au chargement de la composition', () => {
    expect(databaseOpen).not.toHaveBeenCalled()
    expect(db.isOpen()).toBe(false)
  })

  it('relie chaque service au repository correspondant sans exposer les repositories', async () => {
    await db.open()
    const { budget, category, expense, task, settings } = makeRecords()

    await db.budgets.add(budget)
    await db.categories.add(category)
    await db.expenses.add(expense)
    await db.checklistTasks.add(task)
    await db.settings.add(settings)

    const { appComposition } = compositionModule
    await expect(appComposition.services.budget.getAll()).resolves.toEqual([budget])
    await expect(appComposition.services.categories.getAll()).resolves.toEqual([category])
    await expect(appComposition.services.expenses.getAll()).resolves.toEqual([expense])
    await expect(appComposition.services.checklistTasks.getAll()).resolves.toEqual([task])
    await expect(appComposition.settingsRepository.get()).resolves.toEqual(settings)
  })
})
