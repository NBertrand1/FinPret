import type { Budget } from '../types/budget'
import type { BudgetId, CategoryId } from '../types/ids'
import type { Money } from '../types/money'
import type { BudgetRepository, BudgetWithExpenses } from '../repositories/budget.repository'
import type { CategoryBudgetSummary } from '../utils/budget-calculations'
import {
  getCategoryBudgetSummaries,
  getConsumptionBasisPoints,
  getRemainingBudget,
  getSpendingByCategory,
  getTotalSpent,
} from '../utils/budget-calculations'
import type { ValidationResult } from '../utils/validation'

export type BudgetServiceRepository = Pick<
  BudgetRepository,
  'getAll' | 'getById' | 'getBySeasonYear' | 'getWithExpenses' | 'create' | 'update'
>

export interface BudgetOverview {
  budget: Budget
  totalSpent: Money
  remainingBudget: Money
  consumptionBasisPoints: bigint
  spendingByCategory: ReadonlyMap<CategoryId, Money>
  categorySummaries: readonly CategoryBudgetSummary[]
}

/** Orchestrates budget use cases without depending on React or Dexie. */
export class BudgetService {
  private readonly repository: BudgetServiceRepository

  constructor(repository: BudgetServiceRepository) {
    this.repository = repository
  }

  getAll(): Promise<Budget[]> {
    return this.repository.getAll()
  }

  getById(id: BudgetId): Promise<Budget | undefined> {
    return this.repository.getById(id)
  }

  getBySeasonYear(year: number): Promise<Budget | undefined> {
    return this.repository.getBySeasonYear(year)
  }

  create(budget: Budget): Promise<ValidationResult<Budget>> {
    return this.repository.create(budget)
  }

  update(id: BudgetId, budget: Budget): Promise<ValidationResult<Budget>> {
    return this.repository.update(id, budget)
  }

  async getOverview(id: BudgetId): Promise<BudgetOverview | undefined> {
    const result: BudgetWithExpenses | undefined = await this.repository.getWithExpenses(id)
    if (!result) return undefined

    const { budget, expenses } = result
    return {
      budget,
      totalSpent: getTotalSpent(budget, expenses),
      remainingBudget: getRemainingBudget(budget, expenses),
      consumptionBasisPoints: getConsumptionBasisPoints(budget, expenses),
      spendingByCategory: getSpendingByCategory(budget, expenses),
      categorySummaries: getCategoryBudgetSummaries(budget, expenses),
    }
  }
}
