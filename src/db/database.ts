import Dexie, { type Table } from 'dexie'
import type { Budget } from '../types/budget'
import type { Category } from '../types/category'
import type { ChecklistTask } from '../types/checklist-task'
import type { BudgetId, CategoryId, ChecklistTaskId, ExpenseId } from '../types/ids'
import type { Expense } from '../types/expense'
import type { Settings } from '../types/settings'
import { DATABASE_NAME, DATABASE_SCHEMA, DATABASE_VERSION } from './schema'

/** Local IndexedDB database and typed tables used by FinPrêt. */
export class FinPretDatabase extends Dexie {
  budgets!: Table<Budget, BudgetId>
  categories!: Table<Category, CategoryId>
  expenses!: Table<Expense, ExpenseId>
  checklistTasks!: Table<ChecklistTask, ChecklistTaskId>
  settings!: Table<Settings, 'app'>

  constructor() {
    super(DATABASE_NAME)
    this.version(DATABASE_VERSION).stores(DATABASE_SCHEMA)
  }
}

/** Shared application database instance. */
export const db = new FinPretDatabase()
