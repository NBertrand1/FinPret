import type { Budget } from '../types/budget'
import type { Expense } from '../types/expense'
import type { BudgetId } from '../types/ids'
import { db } from '../db/database'
import { validateBudget } from '../validators/budget'
import { validateNewAllocationsRelations } from '../validators/relations'
import {
  validationFailure,
  validationSuccess,
  type ValidationIssue,
  type ValidationResult,
} from '../utils/validation'

function normalizeUuid(id: string): string {
  return id.toLowerCase()
}

function invalidValue(path: string, message: string): ValidationResult<Budget> {
  const issue: ValidationIssue = { path, code: 'invalid_value', message }
  return validationFailure([issue])
}

export interface BudgetWithExpenses {
  budget: Budget
  expenses: Expense[]
}

async function findBudgetById(id: BudgetId): Promise<Budget | undefined> {
  const exactMatch = await db.budgets.get(id)
  if (exactMatch) return exactMatch

  const normalizedId = normalizeUuid(id)
  return (await db.budgets.toArray()).find((budget) => normalizeUuid(budget.id) === normalizedId)
}

/** Persists and retrieves budgets without coupling the data layer to React. */
export class BudgetRepository {
  getAll(): Promise<Budget[]> {
    return db.budgets.toArray()
  }

  getById(id: BudgetId): Promise<Budget | undefined> {
    return db.budgets.get(id)
  }

  getBySeasonYear(year: number): Promise<Budget | undefined> {
    return db.budgets.where('seasonYear').equals(year).first()
  }

  getWithExpenses(id: BudgetId): Promise<BudgetWithExpenses | undefined> {
    return db.transaction('r', [db.budgets, db.expenses], async () => {
      const budget = await findBudgetById(id)
      if (!budget) return undefined

      const expenses = (await db.expenses.where('budgetId').equalsIgnoreCase(budget.id).toArray())
        .filter((expense) => !Object.hasOwn(expense, 'deletedAt'))
      return { budget, expenses }
    })
  }

  create(budget: Budget): Promise<ValidationResult<Budget>> {
    return db.transaction('rw', [db.budgets, db.categories], async () => {
      const validation = validateBudget(budget)
      if (!validation.valid) return validation

      const duplicateId = (await db.budgets.toArray()).some(
        (candidate) => normalizeUuid(candidate.id) === normalizeUuid(budget.id),
      )
      if (duplicateId) return invalidValue('id', 'Un budget avec cet identifiant existe déjà.')

      const existing = await db.budgets.where('seasonYear').equals(budget.seasonYear).first()
      if (existing) {
        return invalidValue('seasonYear', 'Un budget existe déjà pour cette année de fêtes.')
      }

      const categories = await db.categories.toArray()
      const relationValidation = validateNewAllocationsRelations(budget.allocations, categories)
      if (!relationValidation.valid) return relationValidation

      await db.budgets.add(budget)
      return validationSuccess(budget)
    })
  }

  update(id: BudgetId, budget: Budget): Promise<ValidationResult<Budget>> {
    return db.transaction('rw', [db.budgets, db.categories, db.expenses], async () => {
      const existing = await findBudgetById(id)
      if (!existing) {
        return invalidValue('id', 'Le budget à mettre à jour n’existe pas.')
      }

      if (normalizeUuid(budget.id) !== normalizeUuid(id)) {
        return invalidValue('id', 'L’identifiant du budget ne peut pas être modifié.')
      }

      const validation = validateBudget(budget)
      if (!validation.valid) return validation

      const updatedBudget = budget.id === existing.id ? budget : { ...budget, id: existing.id }

      if (updatedBudget.total.currency !== existing.total.currency) {
        const normalizedBudgetId = normalizeUuid(existing.id)
        const hasExpenses = (await db.expenses.toArray()).some(
          (expense) => normalizeUuid(expense.budgetId) === normalizedBudgetId,
        )
        if (hasExpenses) {
          return invalidValue(
            'total.currency',
            'La devise du budget ne peut pas changer tant que des dépenses y sont associées.',
          )
        }
      }

      const budgetForYear = await db.budgets.where('seasonYear').equals(updatedBudget.seasonYear).first()
      if (budgetForYear && normalizeUuid(budgetForYear.id) !== normalizeUuid(existing.id)) {
        return invalidValue('seasonYear', 'Un autre budget existe déjà pour cette année de fêtes.')
      }

      const categories = await db.categories.toArray()
      const categoriesById = new Map(categories.map((category) => [normalizeUuid(category.id), category]))
      const previousCategoryIds = new Set(
        existing.allocations.map((allocation) => normalizeUuid(allocation.categoryId)),
      )
      const newAllocations = updatedBudget.allocations.filter(
        (allocation) => !previousCategoryIds.has(normalizeUuid(allocation.categoryId)),
      )
      const newAllocationValidation = validateNewAllocationsRelations(newAllocations, categories)
      const issues: ValidationIssue[] = newAllocationValidation.valid
        ? []
        : [...newAllocationValidation.issues]

      updatedBudget.allocations.forEach((allocation, index) => {
        if (
          previousCategoryIds.has(normalizeUuid(allocation.categoryId)) &&
          !categoriesById.has(normalizeUuid(allocation.categoryId))
        ) {
          issues.push({
            path: `allocations[${index}].categoryId`,
            code: 'invalid_value',
            message: 'L’allocation doit référencer une catégorie existante.',
          })
        }
      })

      if (issues.length > 0) return validationFailure<Budget>(issues)

      await db.budgets.put(updatedBudget)
      return validationSuccess(updatedBudget)
    })
  }
}
