import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { CategoryId, ExpenseId } from '../../../src/types/ids'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { BudgetRepository }, { BudgetService }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/budget.repository'),
  import('../../../src/services/budget.service'),
])

const repository = new BudgetRepository()
const service = new BudgetService(repository)
const XAF = parseCurrencyCode('XAF')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeBudget(options: { id?: Budget['id']; seasonYear?: number } = {}): Budget {
  return {
    id: options.id ?? createEntityId<'Budget'>(),
    seasonYear: options.seasonYear ?? 2026,
    total: { amountMinor: 100_000, currency: XAF },
    allocations: [],
    createdAt,
    updatedAt,
  }
}

function makeExpense(budgetId: Budget['id'], amountMinor: number): Expense {
  return {
    id: createEntityId<'Expense'>() as ExpenseId,
    budgetId,
    categoryId: createEntityId<'Category'>() as CategoryId,
    categoryNameSnapshot: 'Cadeaux',
    amount: { amountMinor, currency: XAF },
    spentOn: '2026-12-24',
    createdAt,
    updatedAt,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction('rw', [db.budgets, db.expenses], async () => {
    await db.budgets.clear()
    await db.expenses.clear()
  })
}

describe('BudgetService avec IndexedDB simulé', () => {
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

  it('calcule le résumé à partir des seules dépenses du budget et ne modifie aucune donnée', async () => {
    const budgetId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as Budget['id']
    const budget = makeBudget({ id: budgetId })
    const otherBudget = makeBudget({ seasonYear: 2027 })
    const matchingExpense = makeExpense(budgetId.toUpperCase() as Budget['id'], 20_000)
    const unrelatedExpense = makeExpense(otherBudget.id, 90_000)
    await db.budgets.bulkAdd([budget, otherBudget])
    await db.expenses.bulkAdd([matchingExpense, unrelatedExpense])
    const budgetsBefore = await db.budgets.toArray()
    const expensesBefore = await db.expenses.toArray()

    const overview = await service.getOverview(budgetId.toUpperCase() as Budget['id'])

    expect(overview).toMatchObject({
      budget,
      totalSpent: { amountMinor: 20_000, currency: XAF },
      remainingBudget: { amountMinor: 80_000, currency: XAF },
      consumptionBasisPoints: 2_000n,
    })
    expect(overview?.spendingByCategory.size).toBe(1)
    expect(await db.budgets.toArray()).toEqual(budgetsBefore)
    expect(await db.expenses.toArray()).toEqual(expensesBefore)
  })

  it('retourne undefined pour un budget absent et ne modifie pas les données', async () => {
    const budget = makeBudget()
    const expense = makeExpense(budget.id, 1_000)
    await db.expenses.add(expense)
    const expensesBefore = await db.expenses.toArray()

    await expect(service.getOverview(budget.id)).resolves.toBeUndefined()
    expect(await db.expenses.toArray()).toEqual(expensesBefore)
    expect(await db.budgets.count()).toBe(0)
  })
})
