import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import type { CategoryId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'

// Isolate the singleton database in a fresh in-memory IndexedDB registry.
Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { BudgetRepository }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/budget.repository'),
])

const repository = new BudgetRepository()
const currency = parseCurrencyCode('XAF')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeCategory(archived = false): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
    ...(archived ? { archivedAt: '2026-02-01T00:00:00Z' } : {}),
    createdAt,
    updatedAt,
  }
}

function makeBudget(
  options: {
    id?: Budget['id']
    seasonYear?: number
    allocations?: Budget['allocations']
    amountMinor?: number
  } = {},
): Budget {
  return {
    id: options.id ?? createEntityId<'Budget'>(),
    seasonYear: options.seasonYear ?? 2026,
    total: { amountMinor: options.amountMinor ?? 100_000, currency },
    allocations: options.allocations ?? [],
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

describe('BudgetRepository avec IndexedDB simulé', () => {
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

  it('retourne tous les budgets', async () => {
    const first = makeBudget({ seasonYear: 2026 })
    const second = makeBudget({ seasonYear: 2027 })
    await db.budgets.bulkAdd([first, second])

    await expect(repository.getAll()).resolves.toEqual(expect.arrayContaining([first, second]))
  })

  it('recherche un budget par ID et retourne undefined si absent', async () => {
    const budget = makeBudget()
    await db.budgets.add(budget)

    await expect(repository.getById(budget.id)).resolves.toEqual(budget)
    await expect(repository.getById(createEntityId<'Budget'>())).resolves.toBeUndefined()
  })

  it('recherche un budget sans tenir compte de la casse et préserve son ID canonique', async () => {
    const budget = makeBudget({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })
    await db.budgets.add(budget)
    const uppercaseId = budget.id.toUpperCase() as Budget['id']

    await expect(repository.getById(uppercaseId)).resolves.toEqual(budget)
    await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
    await expect(db.budgets.get(uppercaseId)).resolves.toBeUndefined()
    expect(await db.budgets.count()).toBe(1)
  })

  it('recherche un budget par année et retourne undefined si absente', async () => {
    const budget = makeBudget({ seasonYear: 2028 })
    await db.budgets.add(budget)

    await expect(repository.getBySeasonYear(2028)).resolves.toEqual(budget)
    await expect(repository.getBySeasonYear(2029)).resolves.toBeUndefined()
  })

  it('retourne le budget et uniquement ses dépenses dans une lecture insensible à la casse', async () => {
    const budgetId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as Budget['id']
    const budget = makeBudget({ id: budgetId })
    const otherBudget = makeBudget({ seasonYear: 2027 })
    const category = makeCategory()
    const exactExpense = makeExpense(budget, category)
    const differentlyCasedExpense = {
      ...makeExpense(budget, category),
      budgetId: budgetId.toUpperCase() as Expense['budgetId'],
    }
    const deletedExpense = { ...makeExpense(budget, category), deletedAt: updatedAt }
    const otherExpense = makeExpense(otherBudget, category)
    await db.budgets.bulkAdd([budget, otherBudget])
    await db.expenses.bulkAdd([exactExpense, differentlyCasedExpense, deletedExpense, otherExpense])
    const budgetsBefore = await db.budgets.toArray()
    const expensesBefore = await db.expenses.toArray()

    const result = await repository.getWithExpenses(budgetId.toUpperCase() as Budget['id'])

    expect(result?.budget).toEqual(budget)
    expect(result?.expenses).toHaveLength(2)
    expect(result?.expenses).toEqual(expect.arrayContaining([exactExpense, differentlyCasedExpense]))
    expect(result?.expenses).not.toContainEqual(deletedExpense)
    await expect(db.budgets.toArray()).resolves.toEqual(budgetsBefore)
    await expect(db.expenses.toArray()).resolves.toEqual(expensesBefore)
  })

  it('retourne undefined si le budget demandé est absent', async () => {
    await expect(repository.getWithExpenses(createEntityId<'Budget'>())).resolves.toBeUndefined()
  })

  it('crée un budget valide avec une allocation vers une catégorie active', async () => {
    const category = makeCategory()
    await db.categories.add(category)
    const budget = makeBudget({ allocations: [{ categoryId: category.id, plannedAmountMinor: 25_000 }] })

    await expect(repository.create(budget)).resolves.toEqual({ valid: true, value: budget })
    await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
  })

  it('refuse un budget invalide sans écriture', async () => {
    const budget = makeBudget({ amountMinor: 0 })

    const result = await repository.create(budget)

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues).toContainEqual(expect.objectContaining({ path: 'total.amountMinor' }))
    }
    expect(await db.budgets.count()).toBe(0)
  })

  it('ne remplace pas un ID existant lors de la création', async () => {
    const existing = makeBudget({ seasonYear: 2026 })
    await db.budgets.add(existing)
    const replacement = makeBudget({ id: existing.id, seasonYear: 2027 })

    const result = await repository.create(replacement)

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })] })
    await expect(db.budgets.get(existing.id)).resolves.toEqual(existing)
  })

  it('refuse une création avec un ID équivalent sans tenir compte de la casse', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as Budget['id']
    const existing = makeBudget({ id })
    await db.budgets.add(existing)
    const duplicate = makeBudget({ id: id.toUpperCase() as Budget['id'], seasonYear: 2027 })

    const result = await repository.create(duplicate)

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })] })
    expect(await db.budgets.count()).toBe(1)
    await expect(db.budgets.get(id)).resolves.toEqual(existing)
  })

  it('refuse une année déjà utilisée sans modifier le budget existant', async () => {
    const existing = makeBudget({ seasonYear: 2026 })
    await db.budgets.add(existing)
    const duplicateYear = makeBudget({ seasonYear: 2026 })

    const result = await repository.create(duplicateYear)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'seasonYear', code: 'invalid_value' })],
    })
    await expect(db.budgets.get(existing.id)).resolves.toEqual(existing)
    expect(await db.budgets.count()).toBe(1)
  })

  it('refuse une allocation vers une catégorie inexistante', async () => {
    const budget = makeBudget({
      allocations: [{ categoryId: createEntityId<'Category'>(), plannedAmountMinor: 10_000 }],
    })

    const result = await repository.create(budget)

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues).toContainEqual(expect.objectContaining({
        path: 'allocations[0].categoryId',
        code: 'invalid_value',
      }))
    }
    expect(await db.budgets.count()).toBe(0)
  })

  it('refuse une nouvelle allocation vers une catégorie archivée', async () => {
    const category = makeCategory(true)
    await db.categories.add(category)
    const budget = makeBudget({ allocations: [{ categoryId: category.id, plannedAmountMinor: 10_000 }] })

    const result = await repository.create(budget)

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues).toContainEqual(expect.objectContaining({
        path: 'allocations[0].categoryId',
        code: 'invalid_value',
      }))
    }
    expect(await db.budgets.count()).toBe(0)
  })

  it('accepte une référence de catégorie dont la casse diffère', async () => {
    const category = makeCategory()
    await db.categories.add(category)
    const budget = makeBudget({
      allocations: [{ categoryId: category.id.toUpperCase() as CategoryId, plannedAmountMinor: 5_000 }],
    })

    await expect(repository.create(budget)).resolves.toEqual({ valid: true, value: budget })
  })

  it('met à jour un budget existant sans le recréer', async () => {
    const existing = makeBudget()
    await db.budgets.add(existing)
    const updated = { ...existing, total: { ...existing.total, amountMinor: 120_000 }, updatedAt: '2026-01-03T00:00:00Z' }

    await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
    await expect(db.budgets.get(existing.id)).resolves.toEqual(updated)
    expect(await db.budgets.count()).toBe(1)
  })

  it('refuse de mettre à jour un budget inexistant', async () => {
    const missing = makeBudget()
    const result = await repository.update(missing.id, missing)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })],
    })
    expect(await db.budgets.count()).toBe(0)
  })

  it('refuse les données d’un autre budget et préserve les deux enregistrements', async () => {
    const budgetA = makeBudget({ seasonYear: 2026 })
    const budgetB = makeBudget({ seasonYear: 2027 })
    await db.budgets.bulkAdd([budgetA, budgetB])

    const result = await repository.update(budgetA.id, { ...budgetB, total: { ...budgetB.total, amountMinor: 250_000 } })

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })] })
    await expect(db.budgets.get(budgetA.id)).resolves.toEqual(budgetA)
    await expect(db.budgets.get(budgetB.id)).resolves.toEqual(budgetB)
    expect(await db.budgets.count()).toBe(2)
  })

  it('accepte une différence de casse sur l’ID et conserve la clé canonique', async () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as Budget['id']
    const existing = makeBudget({ id })
    await db.budgets.add(existing)
    const uppercaseId = id.toUpperCase() as Budget['id']
    const updated = { ...existing, id: uppercaseId, total: { ...existing.total, amountMinor: 120_000 } }

    const result = await repository.update(uppercaseId, updated)

    const canonical = { ...updated, id }
    expect(result).toEqual({ valid: true, value: canonical })
    await expect(db.budgets.get(id)).resolves.toEqual(canonical)
    await expect(db.budgets.get(uppercaseId)).resolves.toBeUndefined()
    expect(await db.budgets.count()).toBe(1)
  })

  it('refuse une mise à jour vers l’année d’un autre budget', async () => {
    const first = makeBudget({ seasonYear: 2026 })
    const second = makeBudget({ seasonYear: 2027 })
    await db.budgets.bulkAdd([first, second])
    const attempted = { ...first, seasonYear: second.seasonYear }

    const result = await repository.update(first.id, attempted)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'seasonYear', code: 'invalid_value' })],
    })
    await expect(db.budgets.get(first.id)).resolves.toEqual(first)
    await expect(db.budgets.get(second.id)).resolves.toEqual(second)
  })

  it('conserve une allocation existante vers une catégorie archivée', async () => {
    const category = makeCategory(true)
    await db.categories.add(category)
    const existing = makeBudget({ allocations: [{ categoryId: category.id, plannedAmountMinor: 10_000 }] })
    await db.budgets.add(existing)
    const updated = { ...existing, updatedAt: '2026-01-03T00:00:00Z' }

    await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
  })

  it('autorise à modifier le montant prévu d’une allocation existante archivée', async () => {
    const category = makeCategory(true)
    await db.categories.add(category)
    const existing = makeBudget({ allocations: [{ categoryId: category.id, plannedAmountMinor: 10_000 }] })
    await db.budgets.add(existing)
    const updated = {
      ...existing,
      allocations: [{ categoryId: category.id, plannedAmountMinor: 15_000 }],
      updatedAt: '2026-01-03T00:00:00Z',
    }

    await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
    await expect(db.budgets.get(existing.id)).resolves.toEqual(updated)
  })

  it('refuse d’ajouter une allocation vers une catégorie archivée à la mise à jour', async () => {
    const category = makeCategory(true)
    await db.categories.add(category)
    const existing = makeBudget()
    await db.budgets.add(existing)
    const updated = {
      ...existing,
      allocations: [{ categoryId: category.id, plannedAmountMinor: 10_000 }],
      updatedAt: '2026-01-03T00:00:00Z',
    }

    const result = await repository.update(existing.id, updated)

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues).toContainEqual(expect.objectContaining({
        path: 'allocations[0].categoryId',
        code: 'invalid_value',
      }))
    }
    await expect(db.budgets.get(existing.id)).resolves.toEqual(existing)
  })

  it('refuse une allocation inexistante même si elle figurait dans le budget précédent', async () => {
    const missingCategoryId = createEntityId<'Category'>()
    const existing = makeBudget({
      allocations: [{ categoryId: missingCategoryId, plannedAmountMinor: 10_000 }],
    })
    await db.budgets.add(existing)
    const updated = { ...existing, updatedAt: '2026-01-03T00:00:00Z' }

    const result = await repository.update(existing.id, updated)

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues).toContainEqual(expect.objectContaining({
        path: 'allocations[0].categoryId',
        code: 'invalid_value',
      }))
    }
    await expect(db.budgets.get(existing.id)).resolves.toEqual(existing)
  })

  it('compare les IDs de catégorie sans tenir compte de la casse lors des mises à jour', async () => {
    const category = makeCategory(true)
    await db.categories.add(category)
    const existing = makeBudget({ allocations: [{ categoryId: category.id, plannedAmountMinor: 10_000 }] })
    await db.budgets.add(existing)
    const updated = {
      ...existing,
      allocations: [{ categoryId: category.id.toUpperCase() as CategoryId, plannedAmountMinor: 12_000 }],
      updatedAt: '2026-01-03T00:00:00Z',
    }

    await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
  })

  it('préserve les dépenses liées au budget après sa mise à jour', async () => {
    const category = makeCategory()
    const budget = makeBudget({ allocations: [{ categoryId: category.id, plannedAmountMinor: 20_000 }] })
    const expense = makeExpense(budget, category)
    await db.transaction('rw', [db.categories, db.budgets, db.expenses], async () => {
      await db.categories.add(category)
      await db.budgets.add(budget)
      await db.expenses.add(expense)
    })
    const updated = { ...budget, total: { ...budget.total, amountMinor: 150_000 }, updatedAt: '2026-01-03T00:00:00Z' }

    await expect(repository.update(budget.id, updated)).resolves.toEqual({ valid: true, value: updated })
    await expect(db.expenses.get(expense.id)).resolves.toEqual(expense)
  })

  it('refuse le changement de devise si une dépense référence le budget', async () => {
    const category = makeCategory()
    const budget = makeBudget()
    const expense = makeExpense(budget, category)
    await db.transaction('rw', [db.categories, db.budgets, db.expenses], async () => {
      await db.categories.add(category)
      await db.budgets.add(budget)
      await db.expenses.add(expense)
    })
    const attempted = {
      ...budget,
      total: { ...budget.total, currency: parseCurrencyCode('EUR') },
      updatedAt: '2026-01-03T00:00:00Z',
    }

    const result = await repository.update(budget.id, attempted)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'total.currency', code: 'invalid_value' })],
    })
    await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
    await expect(db.expenses.get(expense.id)).resolves.toEqual(expense)
  })

  it('détecte une référence de dépense au budget sans tenir compte de la casse UUID', async () => {
    const category = makeCategory()
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as Budget['id']
    const budget = makeBudget({ id })
    const expense = { ...makeExpense(budget, category), budgetId: id.toUpperCase() as Expense['budgetId'] }
    await db.transaction('rw', [db.categories, db.budgets, db.expenses], async () => {
      await db.categories.add(category)
      await db.budgets.add(budget)
      await db.expenses.add(expense)
    })
    const attempted = { ...budget, total: { ...budget.total, currency: parseCurrencyCode('EUR') } }

    const result = await repository.update(id, attempted)

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'total.currency', code: 'invalid_value' })] })
    await expect(db.budgets.get(id)).resolves.toEqual(budget)
    await expect(db.expenses.get(expense.id)).resolves.toEqual(expense)
  })

  it('autorise le changement de devise sans dépense liée', async () => {
    const budget = makeBudget()
    await db.budgets.add(budget)
    const updated = { ...budget, total: { ...budget.total, currency: parseCurrencyCode('EUR') } }

    await expect(repository.update(budget.id, updated)).resolves.toEqual({ valid: true, value: updated })
    await expect(db.budgets.get(budget.id)).resolves.toEqual(updated)
  })

  it('refuse le changement de devise lorsqu’une dépense supprimée référence le budget', async () => {
    const category = makeCategory()
    const budget = makeBudget()
    const deletedExpense = { ...makeExpense(budget, category), deletedAt: updatedAt }
    await db.transaction('rw', [db.categories, db.budgets, db.expenses], async () => {
      await db.categories.add(category)
      await db.budgets.add(budget)
      await db.expenses.add(deletedExpense)
    })
    const attempted = {
      ...budget,
      total: { ...budget.total, currency: parseCurrencyCode('EUR') },
      updatedAt: '2026-01-03T00:00:00Z',
    }

    const result = await repository.update(budget.id, attempted)

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'total.currency', code: 'invalid_value' })] })
    await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
    await expect(db.expenses.get(deletedExpense.id)).resolves.toEqual(deletedExpense)
  })
})
