import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { ExpenseRepository }, { ExpenseService }, { BudgetRepository }, { BudgetService }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/expense.repository'),
  import('../../../src/services/expense.service'),
  import('../../../src/repositories/budget.repository'),
  import('../../../src/services/budget.service'),
])

const expenseService = new ExpenseService(new ExpenseRepository())
const budgetService = new BudgetService(new BudgetRepository())
const XAF = parseCurrencyCode('XAF')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeBudget(): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear: 2026,
    total: { amountMinor: 10_000, currency: XAF },
    allocations: [],
    createdAt,
    updatedAt,
  }
}

function makeCategory(): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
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
    amount: { amountMinor: 2_500, currency: XAF },
    spentOn: '2026-12-24',
    createdAt,
    updatedAt,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction('rw', [db.expenses, db.budgets, db.categories], async () => {
    await db.expenses.clear()
    await db.budgets.clear()
    await db.categories.clear()
  })
}

describe('ExpenseService avec IndexedDB simulé', () => {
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

  it('répercute suppression et restauration dans les lectures et les agrégats du budget', async () => {
    const budget = makeBudget()
    const category = makeCategory()
    const expense = makeExpense(budget, category)
    await db.transaction('rw', [db.budgets, db.categories], async () => {
      await db.budgets.add(budget)
      await db.categories.add(category)
    })

    await expect(expenseService.create(expense)).resolves.toEqual({ valid: true, value: expense })
    await expect(budgetService.getOverview(budget.id)).resolves.toMatchObject({
      totalSpent: { amountMinor: 2_500, currency: XAF },
    })

    const deletedAt = '2026-01-03T00:00:00Z'
    const deleted = { ...expense, deletedAt, updatedAt: deletedAt }
    await expect(expenseService.delete(expense.id, deletedAt)).resolves.toEqual({ valid: true, value: deleted })
    await expect(expenseService.getAll()).resolves.toEqual([])
    await expect(expenseService.getById(expense.id)).resolves.toBeUndefined()
    await expect(expenseService.getByBudgetId(budget.id)).resolves.toEqual([])
    await expect(expenseService.getByCategoryId(category.id)).resolves.toEqual([])
    await expect(expenseService.getDeleted()).resolves.toEqual([deleted])
    await expect(budgetService.getOverview(budget.id)).resolves.toMatchObject({
      totalSpent: { amountMinor: 0, currency: XAF },
      remainingBudget: { amountMinor: 10_000, currency: XAF },
      consumptionBasisPoints: 0n,
    })

    const restoredAt = '2026-01-04T00:00:00Z'
    const restored = { ...expense, updatedAt: restoredAt }
    await expect(expenseService.restore(expense.id, restoredAt)).resolves.toEqual({ valid: true, value: restored })
    await expect(db.expenses.get(expense.id)).resolves.toEqual(restored)
    await expect(budgetService.getOverview(budget.id)).resolves.toMatchObject({
      totalSpent: { amountMinor: 2_500, currency: XAF },
    })

    await expect(expenseService.delete(expense.id, '2026-01-05T00:00:00Z')).resolves.toMatchObject({ valid: true })
    await expect(expenseService.permanentlyDelete(expense.id)).resolves.toMatchObject({ valid: true })
    await expect(db.expenses.get(expense.id)).resolves.toBeUndefined()
  })
})
