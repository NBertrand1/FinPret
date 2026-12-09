import type { BudgetId, CategoryId, ExpenseId } from './ids'
import type { Money } from './money'

export interface Expense {
  id: ExpenseId
  budgetId: BudgetId
  categoryId: CategoryId
  categoryNameSnapshot: string
  amount: Money
  /** Local calendar date in YYYY-MM-DD form. */
  spentOn: string
  description?: string
  createdAt: string
  updatedAt: string
}
