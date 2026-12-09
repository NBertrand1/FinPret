import type { BudgetId, CategoryId } from './ids'
import type { Money } from './money'

/** Planned amount for one category, expressed in the budget's currency. */
export interface BudgetAllocation {
  categoryId: CategoryId
  plannedAmountMinor: number
}

export interface Budget {
  id: BudgetId
  seasonYear: number
  total: Money
  allocations: BudgetAllocation[]
  createdAt: string
  updatedAt: string
}
