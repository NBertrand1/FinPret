import type { Budget, BudgetAllocation } from '../types/budget'
import type { Category } from '../types/category'
import type { Expense } from '../types/expense'
import {
  combineValidationResults,
  validationFailure,
  type ValidationResult,
} from '../utils/validation'

export interface RelationalData {
  budgets: readonly Budget[]
  categories: readonly Category[]
  expenses: readonly Expense[]
}

interface IndexedExpenseRelationContext {
  budgetsById: Map<string, Budget>
  categoriesById: Map<string, Category>
}

function normalizeUuid(id: string): string {
  return id.toLowerCase()
}

function indexById<T>(items: readonly T[], getId: (item: T) => string): Map<string, T> {
  return new Map(items.map((item) => [normalizeUuid(getId(item)), item]))
}

function addRelationIssue(
  results: ValidationResult<unknown>[],
  path: string,
  message: string,
): void {
  results.push(validationFailure([{
    path,
    code: 'invalid_value',
    message,
  }]))
}

function addExpenseRelations(
  expense: Expense,
  index: number | undefined,
  context: IndexedExpenseRelationContext,
  allowArchivedCategory: boolean,
  results: ValidationResult<unknown>[],
): void {
  const prefix = index === undefined ? '' : `expenses[${index}].`
  const budget = context.budgetsById.get(normalizeUuid(expense.budgetId))

  if (!budget) {
    addRelationIssue(
      results,
      `${prefix}budgetId`,
      'La dépense doit référencer un budget existant.',
    )
  } else if (expense.amount.currency !== budget.total.currency) {
    addRelationIssue(
      results,
      `${prefix}amount.currency`,
      'La devise de la dépense doit correspondre à celle de son budget.',
    )
  }

  const category = context.categoriesById.get(normalizeUuid(expense.categoryId))

  if (!category) {
    addRelationIssue(
      results,
      `${prefix}categoryId`,
      'La dépense doit référencer une catégorie existante.',
    )
  } else if (!allowArchivedCategory && category.archivedAt !== undefined) {
    addRelationIssue(
      results,
      `${prefix}categoryId`,
      'Une nouvelle dépense ne peut pas utiliser une catégorie archivée.',
    )
  }
}

/** Validates references and collection-wide budget uniqueness for existing data. */
export function validateDatasetRelations(
  data: RelationalData,
): ValidationResult<RelationalData> {
  const results: ValidationResult<unknown>[] = []
  const seenSeasonYears = new Set<number>()
  const categoriesById = indexById(data.categories, (category) => category.id)

  data.budgets.forEach((budget, budgetIndex) => {
    if (seenSeasonYears.has(budget.seasonYear)) {
      addRelationIssue(
        results,
        `budgets[${budgetIndex}].seasonYear`,
        'Un seul budget est autorisé par année de fêtes.',
      )
    } else {
      seenSeasonYears.add(budget.seasonYear)
    }

    budget.allocations.forEach((allocation, allocationIndex) => {
      if (!categoriesById.has(normalizeUuid(allocation.categoryId))) {
        addRelationIssue(
          results,
          `budgets[${budgetIndex}].allocations[${allocationIndex}].categoryId`,
          'L’allocation doit référencer une catégorie existante.',
        )
      }
    })
  })

  const expenseContext: IndexedExpenseRelationContext = {
    budgetsById: indexById(data.budgets, (budget) => budget.id),
    categoriesById,
  }
  data.expenses.forEach((expense, expenseIndex) => {
    addExpenseRelations(expense, expenseIndex, expenseContext, true, results)
  })

  return combineValidationResults(data, results)
}

/** Checks that a newly recorded expense refers to existing, active relations. */
export function validateNewExpenseRelations(
  expense: Expense,
  context: Pick<RelationalData, 'budgets' | 'categories'>,
): ValidationResult<Expense> {
  const results: ValidationResult<unknown>[] = []
  addExpenseRelations(expense, undefined, {
    budgetsById: indexById(context.budgets, (budget) => budget.id),
    categoriesById: indexById(context.categories, (category) => category.id),
  }, false, results)
  return combineValidationResults(expense, results)
}

/** Checks that newly added allocations refer only to existing, active categories. */
export function validateNewAllocationsRelations(
  allocations: readonly BudgetAllocation[],
  categories: readonly Category[],
): ValidationResult<readonly BudgetAllocation[]> {
  const results: ValidationResult<unknown>[] = []
  const categoriesById = indexById(categories, (category) => category.id)

  allocations.forEach((allocation, index) => {
    const path = `allocations[${index}].categoryId`
    const category = categoriesById.get(normalizeUuid(allocation.categoryId))

    if (!category) {
      addRelationIssue(results, path, 'L’allocation doit référencer une catégorie existante.')
    } else if (category.archivedAt !== undefined) {
      addRelationIssue(results, path, 'Une nouvelle allocation ne peut pas cibler une catégorie archivée.')
    }
  })

  return combineValidationResults(allocations, results)
}
