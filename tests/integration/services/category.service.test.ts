import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { CategoryRepository }, { CategoryService }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/category.repository'),
  import('../../../src/services/category.service'),
])

const service = new CategoryService(new CategoryRepository())
const currency = parseCurrencyCode('XAF')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
    createdAt,
    updatedAt,
    ...overrides,
  }
}

function makeBudget(category: Category): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear: 2026,
    total: { amountMinor: 100_000, currency },
    allocations: [{ categoryId: category.id, plannedAmountMinor: 25_000 }],
    createdAt,
    updatedAt,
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
    createdAt,
    updatedAt,
  }
}

function makeTask(category: Category): ChecklistTask {
  return {
    id: createEntityId<'ChecklistTask'>(),
    title: 'Préparer les cadeaux',
    sortOrder: 0,
    categoryId: category.id,
    isCompleted: false,
    createdAt,
    updatedAt,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.categories, db.budgets, db.expenses, db.checklistTasks],
    async () => {
      await db.categories.clear()
      await db.budgets.clear()
      await db.expenses.clear()
      await db.checklistTasks.clear()
    },
  )
}

describe('CategoryService avec IndexedDB simulé', () => {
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

  it('crée, consulte, modifie, archive et restaure une catégorie en préservant son historique', async () => {
    const category = makeCategory()
    await expect(service.create(category)).resolves.toEqual({ valid: true, value: category })
    await expect(service.getAll()).resolves.toEqual([category])
    await expect(service.getById(category.id)).resolves.toEqual(category)

    const updated: Category = { ...category, name: 'Repas', updatedAt: '2026-01-03T00:00:00Z' }
    await expect(service.update(category.id, updated)).resolves.toEqual({ valid: true, value: updated })
    await expect(db.categories.get(category.id)).resolves.toEqual(updated)

    const budget = makeBudget(updated)
    const expense = makeExpense(budget, updated)
    const task = makeTask(updated)
    await db.transaction('rw', [db.budgets, db.expenses, db.checklistTasks], async () => {
      await db.budgets.add(budget)
      await db.expenses.add(expense)
      await db.checklistTasks.add(task)
    })
    const budgetSnapshot = await db.budgets.toArray()
    const expenseSnapshot = await db.expenses.toArray()
    const taskSnapshot = await db.checklistTasks.toArray()

    const archivedAt = '2026-01-04T00:00:00Z'
    const archived = { ...updated, archivedAt, updatedAt: archivedAt }
    await expect(service.archive(category.id, archivedAt)).resolves.toEqual({ valid: true, value: archived })
    await expect(db.categories.get(category.id)).resolves.toEqual(archived)
    await expect(service.getAll()).resolves.toEqual([archived])
    await expect(service.getById(category.id)).resolves.toEqual(archived)
    await expect(service.archive(category.id, '2026-01-06T00:00:00Z'))
      .resolves.toEqual({ valid: true, value: archived })
    await expect(db.categories.get(category.id)).resolves.toEqual(archived)

    await expect(db.budgets.toArray()).resolves.toEqual(budgetSnapshot)
    await expect(db.expenses.toArray()).resolves.toEqual(expenseSnapshot)
    await expect(db.checklistTasks.toArray()).resolves.toEqual(taskSnapshot)

    const restoredAt = '2026-01-05T00:00:00Z'
    const restored: Category = { ...updated, updatedAt: restoredAt }
    await expect(service.restore(category.id, restoredAt)).resolves.toEqual({ valid: true, value: restored })
    await expect(db.categories.get(category.id)).resolves.toEqual(restored)
    expect(await db.categories.get(category.id)).not.toHaveProperty('archivedAt')
    await expect(service.restore(category.id, '2026-01-06T00:00:00Z'))
      .resolves.toEqual({ valid: true, value: restored })
    await expect(db.categories.get(category.id)).resolves.toEqual(restored)
  })

  it('refuse une création invalide sans modifier les catégories persistées', async () => {
    const existing = makeCategory()
    await db.categories.add(existing)
    const before = await db.categories.toArray()
    const invalid = makeCategory({ name: 'x' })

    const result = await service.create(invalid)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'name', code: 'too_short' })],
    })
    await expect(db.categories.toArray()).resolves.toEqual(before)
  })
})
