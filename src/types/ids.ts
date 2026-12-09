declare const entityIdBrand: unique symbol

export type EntityId<T extends string> = string & {
  readonly [entityIdBrand]: T
}

export type BudgetId = EntityId<'Budget'>
export type CategoryId = EntityId<'Category'>
export type ExpenseId = EntityId<'Expense'>
export type ChecklistTaskId = EntityId<'ChecklistTask'>

/** Creates a stable UUID for an entity in a secure browser context. */
export function createEntityId<T extends string>(): EntityId<T> {
  return crypto.randomUUID() as EntityId<T>
}
