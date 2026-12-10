/** IndexedDB database name used by FinPrêt. */
export const DATABASE_NAME = 'finpret'

/** Initial database schema version. */
export const DATABASE_VERSION = 1

/** Dexie table and index declarations for the initial schema. */
export const DATABASE_SCHEMA = {
  budgets: 'id,&seasonYear',
  categories: 'id,sortOrder',
  expenses: 'id,budgetId,categoryId,spentOn,[budgetId+spentOn],[budgetId+categoryId]',
  checklistTasks: 'id,sortOrder,dueDate,isCompleted,categoryId,[isCompleted+sortOrder]',
  settings: 'id',
}
