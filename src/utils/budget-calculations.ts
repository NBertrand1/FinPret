import type { Budget, BudgetAllocation } from '../types/budget'
import type { CategoryId } from '../types/ids'
import type { Expense } from '../types/expense'
import type { Money } from '../types/money'
import { addMoney, assertSameCurrency, subtractMoney } from './money'

export interface CategoryBudgetSummary {
  categoryId: CategoryId
  planned: Money
  spent: Money
  /** Planned amount minus actual spending; negative values indicate an overrun. */
  variance: Money
  /** Positive overrun amount, or zero when spending is within the allocation. */
  overrun: Money
  isOverBudget: boolean
}

function normalizeUuid(id: string): string {
  return id.toLowerCase()
}

function assertValidBudgetTotal(budget: Budget): void {
  assertSameCurrency(budget.total, budget.total)

  if (budget.total.amountMinor <= 0) {
    throw new RangeError('Le montant global du budget doit être strictement positif.')
  }
}

function getValidatedBudgetExpenses(
  budget: Budget,
  expenses: readonly Expense[],
): Expense[] {
  assertValidBudgetTotal(budget)

  // Filter first so unrelated budget data is never validated as part of this calculation.
  const normalizedBudgetId = normalizeUuid(budget.id)
  const budgetExpenses = expenses.filter(
    (expense) =>
      !Object.hasOwn(expense, 'deletedAt') && normalizeUuid(expense.budgetId) === normalizedBudgetId,
  )

  for (const expense of budgetExpenses) {
    assertSameCurrency(expense.amount, budget.total)

    if (expense.amount.amountMinor <= 0) {
      throw new RangeError(
        `La dépense ${expense.id} doit avoir un montant strictement positif.`,
      )
    }
  }

  return budgetExpenses
}

function getValidatedAllocations(budget: Budget): BudgetAllocation[] {
  const categoryIds = new Set<string>()

  for (const allocation of budget.allocations) {
    const planned = {
      amountMinor: allocation.plannedAmountMinor,
      currency: budget.total.currency,
    }
    assertSameCurrency(planned, budget.total)

    if (allocation.plannedAmountMinor < 0) {
      throw new RangeError(
        `L'allocation de la catégorie ${allocation.categoryId} ne peut pas être négative.`,
      )
    }

    const normalizedCategoryId = normalizeUuid(allocation.categoryId)
    if (categoryIds.has(normalizedCategoryId)) {
      throw new RangeError(
        `Allocation dupliquée pour la catégorie ${allocation.categoryId}.`,
      )
    }

    categoryIds.add(normalizedCategoryId)
  }

  return budget.allocations
}

/** Sums only real expenses belonging to the given budget. */
export function getTotalSpent(budget: Budget, expenses: readonly Expense[]): Money {
  const budgetExpenses = getValidatedBudgetExpenses(budget, expenses)
  const zero = subtractMoney(budget.total, budget.total)

  return budgetExpenses.reduce((total, expense) => addMoney(total, expense.amount), zero)
}

/** Returns the global budget less actual spending; a negative balance is valid. */
export function getRemainingBudget(budget: Budget, expenses: readonly Expense[]): Money {
  const totalSpent = getTotalSpent(budget, expenses)
  return subtractMoney(budget.total, totalSpent)
}

/**
 * Returns the consumption rate in basis points (10,000 = 100%).
 * Integer division truncates fractions of one basis point; the rate is not capped.
 */
export function getConsumptionBasisPoints(
  budget: Budget,
  expenses: readonly Expense[],
): bigint {
  const totalSpent = getTotalSpent(budget, expenses)
  return (
    (BigInt(totalSpent.amountMinor) * 10_000n) /
    BigInt(budget.total.amountMinor)
  )
}

/** Groups actual spending by category, including categories that are archived. */
export function getSpendingByCategory(
  budget: Budget,
  expenses: readonly Expense[],
): Map<CategoryId, Money> {
  const budgetExpenses = getValidatedBudgetExpenses(budget, expenses)
  const spending = new Map<CategoryId, Money>()

  for (const expense of budgetExpenses) {
    const categoryId = normalizeUuid(expense.categoryId) as CategoryId
    const categoryTotal = spending.get(categoryId)
    const currentTotal = categoryTotal ?? subtractMoney(budget.total, budget.total)
    spending.set(categoryId, addMoney(currentTotal, expense.amount))
  }

  return spending
}

/**
 * Summarizes allocated categories only. Unallocated spending remains available
 * through getSpendingByCategory and is not treated as an allocation overrun.
 */
export function getCategoryBudgetSummaries(
  budget: Budget,
  expenses: readonly Expense[],
): CategoryBudgetSummary[] {
  assertValidBudgetTotal(budget)
  const allocations = getValidatedAllocations(budget)
  const spending = getSpendingByCategory(budget, expenses)

  return allocations.map((allocation) => {
    const planned: Money = {
      amountMinor: allocation.plannedAmountMinor,
      currency: budget.total.currency,
    }
    const spent =
      spending.get(normalizeUuid(allocation.categoryId) as CategoryId) ??
      subtractMoney(budget.total, budget.total)
    const variance = subtractMoney(planned, spent)
    const isOverBudget = spent.amountMinor > planned.amountMinor
    const overrun = isOverBudget ? subtractMoney(spent, planned) : subtractMoney(planned, planned)

    return {
      categoryId: allocation.categoryId,
      planned,
      spent,
      variance,
      overrun,
      isOverBudget,
    }
  })
}
