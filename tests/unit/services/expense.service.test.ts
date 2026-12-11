import { describe, expect, it, vi } from 'vitest'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import { validationSuccess } from '../../../src/utils/validation'
import { ExpenseService, type ExpenseServiceRepository } from '../../../src/services/expense.service'

const expense: Expense = {
  id: createEntityId<'Expense'>(),
  budgetId: createEntityId<'Budget'>(),
  categoryId: createEntityId<'Category'>(),
  categoryNameSnapshot: 'Cadeaux',
  amount: { amountMinor: 2500, currency: 'XAF' as Expense['amount']['currency'] },
  spentOn: '2026-12-24',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
}

function createRepository(overrides: Partial<ExpenseServiceRepository> = {}): ExpenseServiceRepository {
  return {
    getAll: vi.fn(async () => []),
    getById: vi.fn(async () => undefined),
    getByBudgetId: vi.fn(async () => []),
    getByCategoryId: vi.fn(async () => []),
    getDeleted: vi.fn(async () => []),
    create: vi.fn(async (value) => validationSuccess(value)),
    update: vi.fn(async (_id, value) => validationSuccess(value)),
    delete: vi.fn(async () => validationSuccess(expense)),
    restore: vi.fn(async () => validationSuccess(expense)),
    permanentlyDelete: vi.fn(async () => validationSuccess(expense)),
    ...overrides,
  }
}

describe('ExpenseService', () => {
  it('délègue les dix opérations au repository injecté', async () => {
    const result = validationSuccess(expense)
    const repository = createRepository({
      getAll: vi.fn(async () => [expense]),
      getById: vi.fn(async () => expense),
      getByBudgetId: vi.fn(async () => [expense]),
      getByCategoryId: vi.fn(async () => [expense]),
      getDeleted: vi.fn(async () => [expense]),
      create: vi.fn(async () => result),
      update: vi.fn(async () => result),
      delete: vi.fn(async () => result),
      restore: vi.fn(async () => result),
      permanentlyDelete: vi.fn(async () => result),
    })
    const service = new ExpenseService(repository)

    await expect(service.getAll()).resolves.toEqual([expense])
    await expect(service.getById(expense.id)).resolves.toBe(expense)
    await expect(service.getByBudgetId(expense.budgetId)).resolves.toEqual([expense])
    await expect(service.getByCategoryId(expense.categoryId)).resolves.toEqual([expense])
    await expect(service.getDeleted()).resolves.toEqual([expense])
    await expect(service.create(expense)).resolves.toBe(result)
    await expect(service.update(expense.id, expense)).resolves.toBe(result)
    await expect(service.delete(expense.id, expense.updatedAt)).resolves.toBe(result)
    await expect(service.restore(expense.id, expense.updatedAt)).resolves.toBe(result)
    await expect(service.permanentlyDelete(expense.id)).resolves.toBe(result)

    expect(repository.getAll).toHaveBeenCalledOnce()
    expect(repository.getById).toHaveBeenCalledWith(expense.id)
    expect(repository.getByBudgetId).toHaveBeenCalledWith(expense.budgetId)
    expect(repository.getByCategoryId).toHaveBeenCalledWith(expense.categoryId)
    expect(repository.getDeleted).toHaveBeenCalledOnce()
    expect(repository.create).toHaveBeenCalledWith(expense)
    expect(repository.update).toHaveBeenCalledWith(expense.id, expense)
    expect(repository.delete).toHaveBeenCalledWith(expense.id, expense.updatedAt)
    expect(repository.restore).toHaveBeenCalledWith(expense.id, expense.updatedAt)
    expect(repository.permanentlyDelete).toHaveBeenCalledWith(expense.id)
  })

  it('propage les erreurs techniques du repository', async () => {
    const error = new Error('IndexedDB indisponible')
    const repository = createRepository({
      delete: vi.fn(async () => { throw error }),
    })
    const service = new ExpenseService(repository)

    await expect(service.delete(expense.id, expense.updatedAt)).rejects.toBe(error)
  })
})
