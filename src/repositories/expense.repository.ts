import type { Budget } from '../types/budget'
import type { Category } from '../types/category'
import type { Expense } from '../types/expense'
import type { BudgetId, CategoryId, ExpenseId } from '../types/ids'
import { db } from '../db/database'
import { validateExpense } from '../validators/expense'
import { validateNewExpenseRelations } from '../validators/relations'
import {
  validationFailure,
  validationSuccess,
  type ValidationIssue,
  type ValidationResult,
} from '../utils/validation'

function normalizeUuid(id: string): string {
  return id.toLowerCase()
}

async function findBudgetById(id: BudgetId): Promise<Budget | undefined> {
  const exactMatch = await db.budgets.get(id)
  if (exactMatch) return exactMatch

  const normalizedId = normalizeUuid(id)
  return (await db.budgets.toArray()).find((budget) => normalizeUuid(budget.id) === normalizedId)
}

async function findCategoryById(id: CategoryId): Promise<Category | undefined> {
  const exactMatch = await db.categories.get(id)
  if (exactMatch) return exactMatch

  const normalizedId = normalizeUuid(id)
  return (await db.categories.toArray()).find((category) => normalizeUuid(category.id) === normalizedId)
}

async function findExpenseById(id: ExpenseId): Promise<Expense | undefined> {
  const exactMatch = await db.expenses.get(id)
  if (exactMatch) return exactMatch

  const normalizedId = normalizeUuid(id)
  return (await db.expenses.toArray()).find((expense) => normalizeUuid(expense.id) === normalizedId)
}

function invalidExpense(path: string, message: string): ValidationResult<Expense> {
  const issue: ValidationIssue = { path, code: 'invalid_value', message }
  return validationFailure([issue])
}

/** Persists and retrieves expenses without coupling the data layer to React. */
export class ExpenseRepository {
  getAll(): Promise<Expense[]> {
    return db.expenses.toArray()
  }

  async getById(id: ExpenseId): Promise<Expense | undefined> {
    const exactMatch = await db.expenses.get(id)
    if (exactMatch) return exactMatch

    const normalizedId = normalizeUuid(id)
    return (await db.expenses.toArray()).find((expense) => normalizeUuid(expense.id) === normalizedId)
  }

  async getByBudgetId(budgetId: BudgetId): Promise<Expense[]> {
    const normalizedId = normalizeUuid(budgetId)
    return (await db.expenses.toArray())
      .filter((expense) => normalizeUuid(expense.budgetId) === normalizedId)
  }

  async getByCategoryId(categoryId: CategoryId): Promise<Expense[]> {
    const normalizedId = normalizeUuid(categoryId)
    return (await db.expenses.toArray())
      .filter((expense) => normalizeUuid(expense.categoryId) === normalizedId)
  }

  create(expense: Expense): Promise<ValidationResult<Expense>> {
    return db.transaction('rw', [db.expenses, db.budgets, db.categories], async () => {
      const validation = validateExpense(expense)
      if (!validation.valid) return validation

      const budget = await findBudgetById(expense.budgetId)
      const category = await findCategoryById(expense.categoryId)
      const relationValidation = validateNewExpenseRelations(expense, {
        budgets: budget ? [budget] : [],
        categories: category ? [category] : [],
      })
      if (!relationValidation.valid) return relationValidation

      const duplicateId = (await db.expenses.toArray()).some(
        (candidate) => normalizeUuid(candidate.id) === normalizeUuid(expense.id),
      )
      if (duplicateId) {
        return invalidExpense('id', 'Une dépense avec cet identifiant existe déjà.')
      }

      await db.expenses.add(expense)
      return validationSuccess(expense)
    })
  }

  update(id: ExpenseId, expense: Expense): Promise<ValidationResult<Expense>> {
    return db.transaction('rw', [db.expenses, db.budgets, db.categories], async () => {
      const existing = await findExpenseById(id)
      if (!existing) {
        return invalidExpense('id', 'La dépense à mettre à jour n’existe pas.')
      }

      if (normalizeUuid(expense.id) !== normalizeUuid(id)) {
        return invalidExpense('id', 'L’identifiant de la dépense ne peut pas être modifié.')
      }

      const validation = validateExpense(expense)
      if (!validation.valid) return validation

      if (normalizeUuid(existing.budgetId) !== normalizeUuid(expense.budgetId)) {
        return invalidExpense('budgetId', 'Une dépense ne peut pas être déplacée vers un autre budget.')
      }

      const budget = await findBudgetById(existing.budgetId)
      const originalCategory = await findCategoryById(existing.categoryId)
      const categoryChanged = normalizeUuid(existing.categoryId) !== normalizeUuid(expense.categoryId)
      const destinationCategory = categoryChanged
        ? await findCategoryById(expense.categoryId)
        : originalCategory
      const issues: ValidationIssue[] = []

      if (!budget) {
        issues.push({
          path: 'budgetId',
          code: 'invalid_value',
          message: 'La dépense doit référencer un budget existant.',
        })
      } else if (expense.amount.currency !== budget.total.currency) {
        issues.push({
          path: 'amount.currency',
          code: 'invalid_value',
          message: 'La devise de la dépense doit correspondre à celle de son budget.',
        })
      }

      if (!originalCategory) {
        issues.push({
          path: 'categoryId',
          code: 'invalid_value',
          message: 'La catégorie historique de la dépense n’existe plus.',
        })
      }

      if (categoryChanged && !destinationCategory) {
        issues.push({
          path: 'categoryId',
          code: 'invalid_value',
          message: 'La catégorie de destination n’existe pas.',
        })
      } else if (categoryChanged && destinationCategory) {
        if (destinationCategory.archivedAt !== undefined) {
          issues.push({
            path: 'categoryId',
            code: 'invalid_value',
            message: 'Une dépense ne peut pas être associée à une nouvelle catégorie archivée.',
          })
        }

        if (expense.categoryNameSnapshot.trim() !== destinationCategory.name.trim()) {
          issues.push({
            path: 'categoryNameSnapshot',
            code: 'invalid_value',
            message: 'Le snapshot doit correspondre au nom de la catégorie de destination.',
          })
        }
      }

      if (issues.length > 0) return validationFailure<Expense>(issues)

      const updatedExpense = expense.id === existing.id
        ? expense
        : { ...expense, id: existing.id }
      await db.expenses.put(updatedExpense)
      return validationSuccess(updatedExpense)
    })
  }
}
