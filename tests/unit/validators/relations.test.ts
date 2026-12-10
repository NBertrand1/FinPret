import { describe, expect, it } from 'vitest'
import type { Budget, BudgetAllocation } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import type { Expense } from '../../../src/types/expense'
import type { BudgetId, CategoryId } from '../../../src/types/ids'
import { createEntityId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'
import {
  validateDatasetRelations,
  validateNewAllocationsRelations,
  validateNewChecklistTaskRelations,
  validateNewExpenseRelations,
  type RelationalData,
} from '../../../src/validators/relations'

const XAF = parseCurrencyCode('XAF')
const EUR = parseCurrencyCode('EUR')

function makeBudget(
  options: { seasonYear?: number; allocations?: BudgetAllocation[]; currency?: typeof XAF | typeof EUR } = {},
): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear: options.seasonYear ?? 2026,
    total: { amountMinor: 100_000, currency: options.currency ?? XAF },
    allocations: options.allocations ?? [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }
}

function makeCategory(archived = false): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Nom courant de catégorie',
    sortOrder: 0,
    ...(archived ? { archivedAt: '2026-02-01T00:00:00Z' } : {}),
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-02-01T00:00:00Z',
  }
}

function makeExpense(
  budget: Budget,
  category: Category,
  options: { budgetId?: BudgetId; categoryId?: CategoryId; currency?: typeof XAF | typeof EUR } = {},
): Expense {
  return {
    id: createEntityId<'Expense'>(),
    budgetId: options.budgetId ?? budget.id,
    categoryId: options.categoryId ?? category.id,
    categoryNameSnapshot: 'Nom historique différent',
    amount: { amountMinor: 2_500, currency: options.currency ?? budget.total.currency },
    spentOn: '2026-12-24',
    createdAt: '2026-12-24T12:00:00Z',
    updatedAt: '2026-12-24T12:00:00Z',
  }
}

function makeChecklistTask(categoryId?: CategoryId): ChecklistTask {
  return {
    id: createEntityId<'ChecklistTask'>(),
    title: 'Préparer les cadeaux',
    sortOrder: 0,
    ...(categoryId === undefined ? {} : { categoryId }),
    isCompleted: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  }
}

function makeData(
  budget: Budget,
  category: Category,
  expense = makeExpense(budget, category),
): RelationalData {
  return { budgets: [budget], categories: [category], expenses: [expense] }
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

describe('validateDatasetRelations', () => {
  it('accepts coherent data and preserves its object and nested entities', () => {
    const category = makeCategory()
    const budget = makeBudget({ allocations: [{ categoryId: category.id, plannedAmountMinor: 20_000 }] })
    const data = makeData(budget, category)
    const before = structuredClone(data)

    const result = validateDatasetRelations(data)

    expect(result).toEqual({ valid: true, value: data })
    expect(result.valid && result.value).toBe(data)
    expect(data).toEqual(before)
  })

  it('rejects repeated season years at the later budget path', () => {
    const data = {
      budgets: [makeBudget({ seasonYear: 2026 }), makeBudget({ seasonYear: 2026 })],
      categories: [],
      expenses: [],
    }

    expectIssue(validateDatasetRelations(data), 'budgets[1].seasonYear', 'invalid_value')
  })

  it('reports duplicate IDs independently in all collections using normalized IDs', () => {
    const budget = makeBudget({ seasonYear: 2026 })
    const secondBudget = { ...makeBudget({ seasonYear: 2027 }), id: budget.id.toUpperCase() as BudgetId }
    const category = makeCategory()
    const secondCategory = { ...makeCategory(), id: category.id.toUpperCase() as CategoryId }
    const expense = makeExpense(budget, category)
    const secondExpense = { ...makeExpense(budget, category), id: expense.id.toUpperCase() }
    const data = {
      budgets: [budget, secondBudget],
      categories: [category, secondCategory],
      expenses: [expense, secondExpense],
    }
    const before = structuredClone(data)

    const result = validateDatasetRelations(data)

    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ path: 'budgets[1].id', code: 'invalid_value' }),
        expect.objectContaining({ path: 'categories[1].id', code: 'invalid_value' }),
        expect.objectContaining({ path: 'expenses[1].id', code: 'invalid_value' }),
      ]))
      expect(result.issues).toHaveLength(3)
    }
    expect(data).toEqual(before)
  })

  it('allows the same UUID in different entity collections', () => {
    const sharedId = createEntityId<'Budget'>()
    const budget = { ...makeBudget(), id: sharedId }
    const category = { ...makeCategory(), id: sharedId as unknown as CategoryId }
    const expense = { ...makeExpense(budget, category), id: sharedId as unknown as Expense['id'] }

    expect(validateDatasetRelations({ budgets: [budget], categories: [category], expenses: [expense] }).valid)
      .toBe(true)
  })

  it('reports missing allocation categories, expense budgets, and expense categories', () => {
    const category = makeCategory()
    const missingAllocationCategory = createEntityId<'Category'>()
    const budget = makeBudget({
      allocations: [{ categoryId: missingAllocationCategory, plannedAmountMinor: 10_000 }],
    })
    const missingBudgetId = createEntityId<'Budget'>()
    const missingExpenseCategoryId = createEntityId<'Category'>()
    const expense = makeExpense(budget, category, {
      budgetId: missingBudgetId,
      categoryId: missingExpenseCategoryId,
    })

    const result = validateDatasetRelations({
      budgets: [budget],
      categories: [category],
      expenses: [expense],
    })

    expectIssue(result, 'budgets[0].allocations[0].categoryId', 'invalid_value')
    expectIssue(result, 'expenses[0].budgetId', 'invalid_value')
    expectIssue(result, 'expenses[0].categoryId', 'invalid_value')
    if (!result.valid) expect(result.issues).toHaveLength(3)
  })

  it('rejects expense currency mismatches against the referenced budget', () => {
    const category = makeCategory()
    const budget = makeBudget({ currency: XAF })
    const expense = makeExpense(budget, category, { currency: EUR })

    expectIssue(
      validateDatasetRelations(makeData(budget, category, expense)),
      'expenses[0].amount.currency',
      'invalid_value',
    )
  })

  it('resolves references case-insensitively for budget, category and allocation IDs', () => {
    const category = makeCategory()
    const upperCategoryId = category.id.toUpperCase() as CategoryId
    const budget = makeBudget({
      allocations: [{ categoryId: upperCategoryId, plannedAmountMinor: 10_000 }],
    })
    const upperBudgetId = budget.id.toUpperCase() as BudgetId
    const expense = makeExpense(budget, category, {
      budgetId: upperBudgetId,
      categoryId: upperCategoryId,
    })

    expect(validateDatasetRelations(makeData(budget, category, expense)).valid).toBe(true)
  })

  it('keeps archived categories and their historical allocations and expenses valid', () => {
    const archivedCategory = makeCategory(true)
    const budget = makeBudget({
      allocations: [{ categoryId: archivedCategory.id, plannedAmountMinor: 5_000 }],
    })
    const expense = makeExpense(budget, archivedCategory)

    expect(validateDatasetRelations(makeData(budget, archivedCategory, expense)).valid).toBe(true)
  })

  it('does not compare the historical category name snapshot with the current name', () => {
    const category = makeCategory()
    const budget = makeBudget()
    const expense = makeExpense(budget, category)

    expect(expense.categoryNameSnapshot).not.toBe(category.name)
    expect(validateDatasetRelations(makeData(budget, category, expense)).valid).toBe(true)
  })

  it('aggregates independent relational issues without mutating input data', () => {
    const category = makeCategory()
    const firstBudget = makeBudget({
      seasonYear: 2026,
      allocations: [{ categoryId: createEntityId<'Category'>(), plannedAmountMinor: 1 }],
    })
    const secondBudget = makeBudget({ seasonYear: 2026 })
    const expense = makeExpense(firstBudget, category, {
      budgetId: createEntityId<'Budget'>(),
      categoryId: createEntityId<'Category'>(),
    })
    const data = {
      budgets: [firstBudget, secondBudget],
      categories: [category],
      expenses: [expense],
    }
    const before = structuredClone(data)

    const result = validateDatasetRelations(data)

    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.issues.length).toBeGreaterThanOrEqual(4)
    expect(data).toEqual(before)
  })
})

describe('validateNewExpenseRelations', () => {
  it('accepts a new expense linked to an existing budget and active category', () => {
    const category = makeCategory()
    const budget = makeBudget()
    const expense = makeExpense(budget, category)

    expect(validateNewExpenseRelations(expense, { budgets: [budget], categories: [category] }))
      .toEqual({ valid: true, value: expense })
  })

  it('reports missing budget and missing category independently', () => {
    const category = makeCategory()
    const budget = makeBudget({ currency: XAF })
    const expense = makeExpense(budget, category, {
      budgetId: createEntityId<'Budget'>(),
      categoryId: createEntityId<'Category'>(),
      currency: EUR,
    })

    const result = validateNewExpenseRelations(expense, { budgets: [budget], categories: [category] })

    expectIssue(result, 'budgetId', 'invalid_value')
    expectIssue(result, 'categoryId', 'invalid_value')
    if (!result.valid) expect(result.issues).toHaveLength(2)
  })

  it('rejects a new expense whose currency differs from its existing budget', () => {
    const category = makeCategory()
    const budget = makeBudget({ currency: XAF })
    const expense = makeExpense(budget, category, { currency: EUR })

    expectIssue(
      validateNewExpenseRelations(expense, { budgets: [budget], categories: [category] }),
      'amount.currency',
      'invalid_value',
    )
  })

  it('rejects a new expense using an archived category', () => {
    const category = makeCategory(true)
    const budget = makeBudget()
    const expense = makeExpense(budget, category)

    expectIssue(
      validateNewExpenseRelations(expense, { budgets: [budget], categories: [category] }),
      'categoryId',
      'invalid_value',
    )
  })

  it('matches relation IDs case-insensitively and preserves the category name snapshot', () => {
    const category = makeCategory()
    const budget = makeBudget()
    const expense = makeExpense(budget, category, {
      budgetId: budget.id.toUpperCase() as BudgetId,
      categoryId: category.id.toUpperCase() as CategoryId,
    })
    const before = structuredClone(expense)

    const result = validateNewExpenseRelations(expense, { budgets: [budget], categories: [category] })

    expect(result.valid && result.value).toBe(expense)
    expect(expense).toEqual(before)
  })
})

describe('validateNewAllocationsRelations', () => {
  it('accepts allocations to existing active categories', () => {
    const category = makeCategory()
    const allocations: BudgetAllocation[] = [{ categoryId: category.id, plannedAmountMinor: 0 }]

    expect(validateNewAllocationsRelations(allocations, [category]))
      .toEqual({ valid: true, value: allocations })
  })

  it('rejects a missing category', () => {
    const allocations: BudgetAllocation[] = [{
      categoryId: createEntityId<'Category'>(),
      plannedAmountMinor: 1_000,
    }]

    expectIssue(validateNewAllocationsRelations(allocations, []), 'allocations[0].categoryId', 'invalid_value')
  })

  it('rejects a new allocation targeting an archived category', () => {
    const category = makeCategory(true)
    const allocations: BudgetAllocation[] = [{ categoryId: category.id, plannedAmountMinor: 1_000 }]

    expectIssue(
      validateNewAllocationsRelations(allocations, [category]),
      'allocations[0].categoryId',
      'invalid_value',
    )
  })

  it('matches category IDs case-insensitively and leaves allocations unchanged', () => {
    const category = makeCategory()
    const allocations: BudgetAllocation[] = [{
      categoryId: category.id.toUpperCase() as CategoryId,
      plannedAmountMinor: 1_000,
    }]
    const before = structuredClone(allocations)

    const result = validateNewAllocationsRelations(allocations, [category])

    expect(result.valid && result.value).toBe(allocations)
    expect(allocations).toEqual(before)
  })
})

describe('validateNewChecklistTaskRelations', () => {
  it('accepts a new task without a category', () => {
    const task = makeChecklistTask()

    expect(validateNewChecklistTaskRelations(task, [])).toEqual({ valid: true, value: task })
  })

  it('accepts a new task linked to an active category', () => {
    const category = makeCategory()
    const task = makeChecklistTask(category.id)

    expect(validateNewChecklistTaskRelations(task, [category])).toEqual({ valid: true, value: task })
  })

  it('rejects a missing or archived category', () => {
    const missingTask = makeChecklistTask(createEntityId<'Category'>())
    const archivedCategory = makeCategory(true)
    const archivedTask = makeChecklistTask(archivedCategory.id)

    expectIssue(validateNewChecklistTaskRelations(missingTask, []), 'categoryId', 'invalid_value')
    expectIssue(validateNewChecklistTaskRelations(archivedTask, [archivedCategory]), 'categoryId', 'invalid_value')
  })

  it('matches category IDs case-insensitively and does not mutate task or categories', () => {
    const category = makeCategory()
    const task = makeChecklistTask(category.id.toUpperCase() as CategoryId)
    const taskBefore = structuredClone(task)
    const categoriesBefore = structuredClone([category])

    const result = validateNewChecklistTaskRelations(task, [category])

    expect(result.valid && result.value).toBe(task)
    expect(task).toEqual(taskBefore)
    expect([category]).toEqual(categoriesBefore)
  })
})
