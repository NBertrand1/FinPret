import { BudgetRepository } from '../repositories/budget.repository'
import { CategoryRepository } from '../repositories/category.repository'
import { ChecklistTaskRepository } from '../repositories/checklist-task.repository'
import { ExpenseRepository } from '../repositories/expense.repository'
import { SettingsRepository } from '../repositories/settings.repository'
import { BudgetService } from '../services/budget.service'
import { CategoryService } from '../services/category.service'
import { ChecklistTaskService } from '../services/checklist-task.service'
import { ExpenseService } from '../services/expense.service'

export interface AppServices {
  readonly budget: BudgetService
  readonly categories: CategoryService
  readonly expenses: ExpenseService
  readonly checklistTasks: ChecklistTaskService
}

/** Application dependencies shared across renders and React providers. */
export interface AppComposition {
  readonly services: AppServices
  /** Reserved for startup orchestration; feature components should use services. */
  readonly settingsRepository: SettingsRepository
}

const categoryRepository = new CategoryRepository()
const budgetRepository = new BudgetRepository()
const expenseRepository = new ExpenseRepository()
const checklistTaskRepository = new ChecklistTaskRepository()
const settingsRepository = new SettingsRepository()

export const appComposition: AppComposition = Object.freeze({
  services: Object.freeze({
    categories: new CategoryService(categoryRepository),
    budget: new BudgetService(budgetRepository),
    expenses: new ExpenseService(expenseRepository),
    checklistTasks: new ChecklistTaskService(checklistTaskRepository),
  }),
  settingsRepository,
})
