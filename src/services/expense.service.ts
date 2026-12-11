import type { BudgetId, CategoryId, ExpenseId } from '../types/ids'
import type { Expense } from '../types/expense'
import type { ExpenseRepository } from '../repositories/expense.repository'
import type { ValidationResult } from '../utils/validation'

export type ExpenseServiceRepository = Pick<
  ExpenseRepository,
  | 'getAll'
  | 'getById'
  | 'getByBudgetId'
  | 'getByCategoryId'
  | 'getDeleted'
  | 'create'
  | 'update'
  | 'delete'
  | 'restore'
  | 'permanentlyDelete'
>

/** Orchestrates expense use cases without depending on React or Dexie. */
export class ExpenseService {
  private readonly repository: ExpenseServiceRepository

  constructor(repository: ExpenseServiceRepository) {
    this.repository = repository
  }

  getAll(): Promise<Expense[]> {
    return this.repository.getAll()
  }

  getById(id: ExpenseId): Promise<Expense | undefined> {
    return this.repository.getById(id)
  }

  getByBudgetId(budgetId: BudgetId): Promise<Expense[]> {
    return this.repository.getByBudgetId(budgetId)
  }

  getByCategoryId(categoryId: CategoryId): Promise<Expense[]> {
    return this.repository.getByCategoryId(categoryId)
  }

  getDeleted(): Promise<Expense[]> {
    return this.repository.getDeleted()
  }

  create(expense: Expense): Promise<ValidationResult<Expense>> {
    return this.repository.create(expense)
  }

  update(id: ExpenseId, expense: Expense): Promise<ValidationResult<Expense>> {
    return this.repository.update(id, expense)
  }

  delete(id: ExpenseId, timestamp: string): Promise<ValidationResult<Expense>> {
    return this.repository.delete(id, timestamp)
  }

  restore(id: ExpenseId, timestamp: string): Promise<ValidationResult<Expense>> {
    return this.repository.restore(id, timestamp)
  }

  permanentlyDelete(id: ExpenseId): Promise<ValidationResult<Expense>> {
    return this.repository.permanentlyDelete(id)
  }
}
