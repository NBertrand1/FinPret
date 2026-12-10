import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import type { BudgetId, CategoryId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'

// Isolate this suite in its own in-memory IndexedDB registry.
Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { ExpenseRepository }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/expense.repository'),
])

const repository = new ExpenseRepository()
const XAF = parseCurrencyCode('XAF')
const EUR = parseCurrencyCode('EUR')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeBudget(options: { id?: Budget['id']; seasonYear?: number; currency?: typeof XAF | typeof EUR } = {}): Budget {
  return {
    id: options.id ?? createEntityId<'Budget'>(),
    seasonYear: options.seasonYear ?? 2026,
    total: { amountMinor: 100_000, currency: options.currency ?? XAF },
    allocations: [],
    createdAt,
    updatedAt,
  }
}

function makeCategory(options: { archived?: boolean; name?: string } = {}): Category {
  return {
    id: createEntityId<'Category'>(),
    name: options.name ?? 'Cadeaux',
    sortOrder: 0,
    ...(options.archived ? { archivedAt: '2026-02-01T00:00:00Z' } : {}),
    createdAt,
    updatedAt,
  }
}

function makeExpense(
  budget: Budget,
  category: Category,
  overrides: Partial<Expense> = {},
): Expense {
  return {
    id: createEntityId<'Expense'>(),
    budgetId: budget.id,
    categoryId: category.id,
    categoryNameSnapshot: 'Nom historique différent',
    amount: { amountMinor: 2_500, currency: budget.total.currency },
    spentOn: '2026-12-24',
    createdAt,
    updatedAt,
    ...overrides,
  }
}

async function persistContext(budget: Budget, ...categories: Category[]): Promise<void> {
  await db.transaction('rw', [db.budgets, db.categories], async () => {
    await db.budgets.add(budget)
    if (categories.length > 0) await db.categories.bulkAdd(categories)
  })
}

async function clearTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.expenses, db.budgets, db.categories, db.checklistTasks, db.settings],
    async () => {
      await db.expenses.clear()
      await db.budgets.clear()
      await db.categories.clear()
      await db.checklistTasks.clear()
      await db.settings.clear()
    },
  )
}

function expectIssue<T>(
  result: ValidationResult<T>,
  path: string,
  code: ValidationIssueCode,
): void {
  expect(result.valid).toBe(false)
  if (!result.valid) {
    expect(result.issues).toContainEqual(expect.objectContaining({ path, code }))
  }
}

describe('ExpenseRepository avec IndexedDB simulé', () => {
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

  describe('lectures', () => {
    it('retourne toutes les dépenses', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const first = makeExpense(budget, category)
      const second = makeExpense(budget, category, { spentOn: '2026-12-25' })
      await db.expenses.bulkAdd([first, second])

      await expect(repository.getAll()).resolves.toEqual(expect.arrayContaining([first, second]))
    })

    it('retourne une dépense par ID et undefined si elle est absente', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expense = makeExpense(budget, category)
      await db.expenses.add(expense)

      await expect(repository.getById(expense.id)).resolves.toEqual(expense)
      await expect(repository.getById(createEntityId<'Expense'>())).resolves.toBeUndefined()
    })

    it('recherche une dépense par ID sans tenir compte de la casse si la clé exacte est absente', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as Expense['id']
      const expense = makeExpense(budget, category, { id })
      await persistContext(budget, category)
      await db.expenses.add(expense)

      await expect(repository.getById(id.toUpperCase() as Expense['id'])).resolves.toEqual(expense)
    })

    it('filtre par budget sans distinction de casse et renvoie un tableau vide si absent', async () => {
      const firstBudget = makeBudget()
      const otherBudget = makeBudget({ seasonYear: 2027 })
      const category = makeCategory()
      const first = makeExpense(firstBudget, category)
      const other = makeExpense(otherBudget, category)
      await db.expenses.bulkAdd([first, other])

      await expect(repository.getByBudgetId(firstBudget.id.toUpperCase() as BudgetId))
        .resolves.toEqual([first])
      await expect(repository.getByBudgetId(createEntityId<'Budget'>())).resolves.toEqual([])
    })

    it('filtre par catégorie sans distinction de casse et renvoie un tableau vide si absente', async () => {
      const budget = makeBudget()
      const firstCategory = makeCategory()
      const otherCategory = makeCategory({ name: 'Repas' })
      const first = makeExpense(budget, firstCategory)
      const other = makeExpense(budget, otherCategory)
      await db.expenses.bulkAdd([first, other])

      await expect(repository.getByCategoryId(firstCategory.id.toUpperCase() as CategoryId))
        .resolves.toEqual([first])
      await expect(repository.getByCategoryId(createEntityId<'Category'>())).resolves.toEqual([])
    })

    it('retourne des tableaux vides lorsque la base ne contient aucune dépense', async () => {
      await expect(repository.getAll()).resolves.toEqual([])
      await expect(repository.getByBudgetId(createEntityId<'Budget'>())).resolves.toEqual([])
      await expect(repository.getByCategoryId(createEntityId<'Category'>())).resolves.toEqual([])
    })
  })

  describe('création', () => {
    it('crée une dépense valide avec un budget et une catégorie actifs', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expense = makeExpense(budget, category)
      await persistContext(budget, category)

      await expect(repository.create(expense)).resolves.toEqual({ valid: true, value: expense })
      await expect(db.expenses.get(expense.id)).resolves.toEqual(expense)
    })

    it('refuse une dépense individuellement invalide sans écriture', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expense = makeExpense(budget, category, {
        amount: { amountMinor: 1.5, currency: XAF },
      })
      await persistContext(budget, category)

      expectIssue(await repository.create(expense), 'amount.amountMinor', 'fractional_number')
      expect(await db.expenses.count()).toBe(0)
    })

    it('refuse un budget inexistant', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expense = makeExpense(budget, category)
      await db.categories.add(category)

      expectIssue(await repository.create(expense), 'budgetId', 'invalid_value')
      expect(await db.expenses.count()).toBe(0)
    })

    it('refuse une catégorie inexistante', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expense = makeExpense(budget, category)
      await db.budgets.add(budget)

      expectIssue(await repository.create(expense), 'categoryId', 'invalid_value')
      expect(await db.expenses.count()).toBe(0)
    })

    it('refuse une catégorie archivée', async () => {
      const budget = makeBudget()
      const category = makeCategory({ archived: true })
      const expense = makeExpense(budget, category)
      await persistContext(budget, category)

      expectIssue(await repository.create(expense), 'categoryId', 'invalid_value')
      expect(await db.expenses.count()).toBe(0)
    })

    it('refuse une devise différente de celle du budget', async () => {
      const budget = makeBudget({ currency: XAF })
      const category = makeCategory()
      const expense = makeExpense(budget, category, {
        amount: { amountMinor: 2_500, currency: EUR },
      })
      await persistContext(budget, category)

      expectIssue(await repository.create(expense), 'amount.currency', 'invalid_value')
      expect(await db.expenses.count()).toBe(0)
    })

    it('résout les UUID de budget et de catégorie sans tenir compte de la casse', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expense = makeExpense(budget, category, {
        budgetId: budget.id.toUpperCase() as BudgetId,
        categoryId: category.id.toUpperCase() as CategoryId,
      })
      await persistContext(budget, category)

      await expect(repository.create(expense)).resolves.toEqual({ valid: true, value: expense })
    })

    it('refuse une collision d’ID exacte sans écraser la dépense existante', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const existing = makeExpense(budget, category)
      await persistContext(budget, category)
      await db.expenses.add(existing)
      const duplicate = { ...existing, amount: { amountMinor: 5_000, currency: XAF } }

      expectIssue(await repository.create(duplicate), 'id', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
      expect(await db.expenses.count()).toBe(1)
    })

    it('refuse une création avec un ID équivalent sans tenir compte de la casse', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as Expense['id']
      const existing = makeExpense(budget, category, { id })
      await persistContext(budget, category)
      await db.expenses.add(existing)
      const duplicate = makeExpense(budget, category, {
        id: id.toUpperCase() as Expense['id'],
        amount: { amountMinor: 9_000, currency: XAF },
      })

      expectIssue(await repository.create(duplicate), 'id', 'invalid_value')
      expect(await db.expenses.count()).toBe(1)
      await expect(db.expenses.get(id)).resolves.toEqual(existing)
    })
  })

  describe('mise à jour', () => {
    it('met à jour une dépense existante', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const existing = makeExpense(budget, category)
      await persistContext(budget, category)
      await db.expenses.add(existing)
      const updated = { ...existing, amount: { amountMinor: 3_000, currency: XAF }, updatedAt: '2026-01-03T00:00:00Z' }

      await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
      await expect(db.expenses.get(existing.id)).resolves.toEqual(updated)
    })

    it('refuse une dépense inexistante sans la créer', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expense = makeExpense(budget, category)
      await persistContext(budget, category)

      expectIssue(await repository.update(expense.id, expense), 'id', 'invalid_value')
      expect(await db.expenses.count()).toBe(0)
    })

    it('refuse un identifiant de dépense absent', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const existing = makeExpense(budget, category)
      await persistContext(budget, category)
      await db.expenses.add(existing)
      const attempted = { ...existing, id: createEntityId<'Expense'>() }

      expectIssue(await repository.update(existing.id, attempted), 'id', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
      expect(await db.expenses.count()).toBe(1)
    })

    it('refuse les données de B si elles sont présentées pour mettre à jour A', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const expenseA = makeExpense(budget, category)
      const expenseB = makeExpense(budget, category, { spentOn: '2026-12-25' })
      await persistContext(budget, category)
      await db.expenses.bulkAdd([expenseA, expenseB])
      const dataFromB = { ...expenseB, amount: { amountMinor: 8_000, currency: XAF } }

      expectIssue(await repository.update(expenseA.id, dataFromB), 'id', 'invalid_value')
      await expect(db.expenses.get(expenseA.id)).resolves.toEqual(expenseA)
      await expect(db.expenses.get(expenseB.id)).resolves.toEqual(expenseB)
      expect(await db.expenses.count()).toBe(2)
    })

    it('accepte une casse différente pour l’ID et conserve la clé primaire canonique', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const existing = makeExpense(budget, category)
      await persistContext(budget, category)
      await db.expenses.add(existing)
      const uppercaseId = existing.id.toUpperCase() as Expense['id']
      const updated = { ...existing, id: uppercaseId, amount: { amountMinor: 3_500, currency: XAF } }
      const result = await repository.update(uppercaseId, updated)

      expect(result).toEqual({
        valid: true,
        value: { ...updated, id: existing.id },
      })
      await expect(db.expenses.get(existing.id)).resolves.toEqual({ ...updated, id: existing.id })
      expect(await db.expenses.count()).toBe(1)
      await expect(db.expenses.get(uppercaseId)).resolves.toBeUndefined()
    })

    it('refuse de déplacer la dépense vers un autre budget', async () => {
      const budget = makeBudget()
      const otherBudget = makeBudget({ seasonYear: 2027 })
      const category = makeCategory()
      const existing = makeExpense(budget, category)
      await db.transaction('rw', [db.budgets, db.categories, db.expenses], async () => {
        await db.budgets.bulkAdd([budget, otherBudget])
        await db.categories.add(category)
        await db.expenses.add(existing)
      })
      const attempted = { ...existing, budgetId: otherBudget.id }

      expectIssue(await repository.update(existing.id, attempted), 'budgetId', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
    })

    it('autorise les changements de montant, description et date avec une catégorie historique archivée', async () => {
      const budget = makeBudget()
      const archivedCategory = makeCategory({ archived: true })
      const existing = makeExpense(budget, archivedCategory)
      await persistContext(budget, archivedCategory)
      await db.expenses.add(existing)
      const updated = {
        ...existing,
        amount: { amountMinor: 4_000, currency: XAF },
        description: 'Ajustement du montant',
        spentOn: '2026-12-25',
        categoryNameSnapshot: 'Autre snapshot historique',
        updatedAt: '2026-01-03T00:00:00Z',
      }

      await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
      await expect(db.expenses.get(existing.id)).resolves.toEqual(updated)
    })

    it('autorise un changement vers une catégorie active avec un snapshot cohérent', async () => {
      const budget = makeBudget()
      const originalCategory = makeCategory()
      const destination = makeCategory({ name: 'Repas' })
      const existing = makeExpense(budget, originalCategory)
      await persistContext(budget, originalCategory, destination)
      await db.expenses.add(existing)
      const updated = {
        ...existing,
        categoryId: destination.id,
        categoryNameSnapshot: '  Repas  ',
        updatedAt: '2026-01-03T00:00:00Z',
      }

      await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
    })

    it('refuse un changement vers une catégorie archivée ou absente', async () => {
      const budget = makeBudget()
      const originalCategory = makeCategory()
      const archivedCategory = makeCategory({ archived: true })
      const existing = makeExpense(budget, originalCategory)
      await persistContext(budget, originalCategory, archivedCategory)
      await db.expenses.add(existing)
      const archivedAttempt = {
        ...existing,
        categoryId: archivedCategory.id,
        categoryNameSnapshot: archivedCategory.name,
      }

      expectIssue(await repository.update(existing.id, archivedAttempt), 'categoryId', 'invalid_value')

      const missingAttempt = {
        ...existing,
        categoryId: createEntityId<'Category'>(),
      }
      expectIssue(await repository.update(existing.id, missingAttempt), 'categoryId', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
    })

    it('refuse de mettre à jour une dépense si son budget historique est absent', async () => {
      const category = makeCategory()
      const absentBudget = makeBudget()
      const existing = makeExpense(absentBudget, category)
      await db.categories.add(category)
      await db.expenses.add(existing)
      const attempted = { ...existing, amount: { amountMinor: 4_000, currency: XAF } }

      expectIssue(await repository.update(existing.id, attempted), 'budgetId', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
    })

    it('refuse de mettre à jour une dépense si sa catégorie historique est absente', async () => {
      const budget = makeBudget()
      const absentCategory = makeCategory()
      const existing = makeExpense(budget, absentCategory)
      await db.budgets.add(budget)
      await db.expenses.add(existing)

      expectIssue(await repository.update(existing.id, existing), 'categoryId', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
    })

    it('refuse une devise incompatible avec le budget', async () => {
      const budget = makeBudget({ currency: XAF })
      const category = makeCategory()
      const existing = makeExpense(budget, category)
      await persistContext(budget, category)
      await db.expenses.add(existing)
      const attempted = { ...existing, amount: { amountMinor: 2_500, currency: EUR } }

      expectIssue(await repository.update(existing.id, attempted), 'amount.currency', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
    })

    it('refuse un snapshot incohérent lors du changement de catégorie', async () => {
      const budget = makeBudget()
      const originalCategory = makeCategory()
      const destination = makeCategory({ name: 'Repas' })
      const existing = makeExpense(budget, originalCategory)
      await persistContext(budget, originalCategory, destination)
      await db.expenses.add(existing)
      const attempted = { ...existing, categoryId: destination.id, categoryNameSnapshot: 'Cadeaux' }

      expectIssue(await repository.update(existing.id, attempted), 'categoryNameSnapshot', 'invalid_value')
      await expect(db.expenses.get(existing.id)).resolves.toEqual(existing)
    })

    it('préserve les autres dépenses, budgets et catégories', async () => {
      const budget = makeBudget()
      const category = makeCategory()
      const existing = makeExpense(budget, category)
      const unrelated = makeExpense(budget, category, { spentOn: '2026-12-25' })
      await persistContext(budget, category)
      await db.expenses.bulkAdd([existing, unrelated])
      const updated = { ...existing, amount: { amountMinor: 5_000, currency: XAF } }

      await repository.update(existing.id, updated)

      await expect(db.expenses.get(existing.id)).resolves.toEqual(updated)
      await expect(db.expenses.get(unrelated.id)).resolves.toEqual(unrelated)
      await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
      await expect(db.categories.get(category.id)).resolves.toEqual(category)
    })
  })
})
