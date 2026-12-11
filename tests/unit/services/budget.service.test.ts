import { describe, expect, it, vi } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { CategoryId } from '../../../src/types/ids'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import { MoneyError } from '../../../src/utils/money'
import { parseCurrencyCode } from '../../../src/utils/currency'
import { validationSuccess } from '../../../src/utils/validation'
import { BudgetService, type BudgetServiceRepository } from '../../../src/services/budget.service'

const XAF = parseCurrencyCode('XAF')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeBudget(): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear: 2026,
    total: { amountMinor: 10_000, currency: XAF },
    allocations: [],
    createdAt,
    updatedAt,
  }
}

function makeExpense(budget: Budget, categoryId: CategoryId, amountMinor = 2_500): Expense {
  return {
    id: createEntityId<'Expense'>(),
    budgetId: budget.id,
    categoryId,
    categoryNameSnapshot: 'Cadeaux',
    amount: { amountMinor, currency: XAF },
    spentOn: '2026-12-24',
    createdAt,
    updatedAt,
  }
}

function createRepository(
  overrides: Partial<BudgetServiceRepository> = {},
): BudgetServiceRepository {
  return {
    getAll: vi.fn(async () => []),
    getById: vi.fn(async () => undefined),
    getBySeasonYear: vi.fn(async () => undefined),
    getWithExpenses: vi.fn(async () => undefined),
    create: vi.fn(async (budget) => validationSuccess(budget)),
    update: vi.fn(async (_id, budget) => validationSuccess(budget)),
    ...overrides,
  }
}

describe('BudgetService', () => {
  it('délègue les lectures et écritures au repository injecté', async () => {
    const budget = makeBudget()
    const created = validationSuccess(budget)
    const repository = createRepository({
      getAll: vi.fn(async () => [budget]),
      getById: vi.fn(async () => budget),
      getBySeasonYear: vi.fn(async () => budget),
      getWithExpenses: vi.fn(async () => ({ budget, expenses: [] })),
      create: vi.fn(async () => created),
      update: vi.fn(async () => created),
    })
    const service = new BudgetService(repository)

    await expect(service.getAll()).resolves.toEqual([budget])
    await expect(service.getById(budget.id)).resolves.toEqual(budget)
    await expect(service.getBySeasonYear(budget.seasonYear)).resolves.toEqual(budget)
    await expect(service.create(budget)).resolves.toBe(created)
    await expect(service.update(budget.id, budget)).resolves.toBe(created)
    await expect(service.getOverview(budget.id)).resolves.toMatchObject({ budget })
    expect(repository.getAll).toHaveBeenCalledOnce()
    expect(repository.getById).toHaveBeenCalledOnce()
    expect(repository.getById).toHaveBeenCalledWith(budget.id)
    expect(repository.getBySeasonYear).toHaveBeenCalledOnce()
    expect(repository.getBySeasonYear).toHaveBeenCalledWith(budget.seasonYear)
    expect(repository.getWithExpenses).toHaveBeenCalledOnce()
    expect(repository.getWithExpenses).toHaveBeenCalledWith(budget.id)
    expect(repository.create).toHaveBeenCalledOnce()
    expect(repository.create).toHaveBeenCalledWith(budget)
    expect(repository.update).toHaveBeenCalledOnce()
    expect(repository.update).toHaveBeenCalledWith(budget.id, budget)
  })

  it('retourne undefined lorsque le repository ne trouve pas le budget', async () => {
    const repository = createRepository()
    const service = new BudgetService(repository)

    await expect(service.getOverview(createEntityId<'Budget'>())).resolves.toBeUndefined()
    expect(repository.getWithExpenses).toHaveBeenCalledOnce()
  })

  it('compose le résumé avec les dépenses réelles fournies par le repository', async () => {
    const categoryId = createEntityId<'Category'>()
    const budget = {
      ...makeBudget(),
      allocations: [{ categoryId, plannedAmountMinor: 3_000 }],
    }
    const expense = makeExpense(budget, categoryId)
    const repository = createRepository({
      getWithExpenses: vi.fn(async () => ({ budget, expenses: [expense] })),
    })
    const service = new BudgetService(repository)

    const overview = await service.getOverview(budget.id)

    expect(repository.getWithExpenses).toHaveBeenCalledWith(budget.id)
    expect(overview).toEqual({
      budget,
      totalSpent: { amountMinor: 2_500, currency: XAF },
      remainingBudget: { amountMinor: 7_500, currency: XAF },
      consumptionBasisPoints: 2_500n,
      spendingByCategory: new Map([[categoryId.toLowerCase() as CategoryId, { amountMinor: 2_500, currency: XAF }]]),
      categorySummaries: [{
        categoryId,
        planned: { amountMinor: 3_000, currency: XAF },
        spent: { amountMinor: 2_500, currency: XAF },
        variance: { amountMinor: 500, currency: XAF },
        overrun: { amountMinor: 0, currency: XAF },
        isOverBudget: false,
      }],
    })
  })

  it('résume un budget existant sans dépense', async () => {
    const budget = makeBudget()
    const repository = createRepository({
      getWithExpenses: vi.fn(async () => ({ budget, expenses: [] })),
    })
    const service = new BudgetService(repository)

    const overview = await service.getOverview(budget.id)

    expect(overview).toMatchObject({
      budget,
      totalSpent: { amountMinor: 0, currency: XAF },
      remainingBudget: { amountMinor: budget.total.amountMinor, currency: XAF },
      consumptionBasisPoints: 0n,
      categorySummaries: [],
    })
    expect(overview?.spendingByCategory.size).toBe(0)
  })

  it('préserve un solde négatif et une consommation supérieure à 100 %', async () => {
    const categoryId = createEntityId<'Category'>()
    const budget = {
      ...makeBudget(),
      allocations: [{ categoryId, plannedAmountMinor: 5_000 }],
    }
    const expense = makeExpense(budget, categoryId, 12_500)
    const repository = createRepository({
      getWithExpenses: vi.fn(async () => ({ budget, expenses: [expense] })),
    })
    const service = new BudgetService(repository)

    const overview = await service.getOverview(budget.id)

    expect(overview?.remainingBudget).toEqual({ amountMinor: -2_500, currency: XAF })
    expect(overview?.consumptionBasisPoints).toBe(12_500n)
    expect(overview?.consumptionBasisPoints).toBeGreaterThan(10_000n)
    expect(overview?.categorySummaries[0]).toMatchObject({
      isOverBudget: true,
      overrun: { amountMinor: 7_500, currency: XAF },
    })
  })

  it('inclut les dépenses sans allocation sans créer de résumé ni de dépassement artificiel', async () => {
    const allocatedCategoryId = createEntityId<'Category'>()
    const unallocatedCategoryId = createEntityId<'Category'>()
    const budget = {
      ...makeBudget(),
      allocations: [{ categoryId: allocatedCategoryId, plannedAmountMinor: 3_000 }],
    }
    const unallocatedExpense = makeExpense(budget, unallocatedCategoryId, 4_000)
    const repository = createRepository({
      getWithExpenses: vi.fn(async () => ({ budget, expenses: [unallocatedExpense] })),
    })
    const service = new BudgetService(repository)

    const overview = await service.getOverview(budget.id)

    expect(overview?.spendingByCategory.get(unallocatedCategoryId.toLowerCase() as CategoryId))
      .toEqual({ amountMinor: 4_000, currency: XAF })
    expect(overview?.categorySummaries).toEqual([{
      categoryId: allocatedCategoryId,
      planned: { amountMinor: 3_000, currency: XAF },
      spent: { amountMinor: 0, currency: XAF },
      variance: { amountMinor: 3_000, currency: XAF },
      overrun: { amountMinor: 0, currency: XAF },
      isOverBudget: false,
    }])
  })

  it('propage les erreurs produites par les fonctions de calcul', async () => {
    const budget = makeBudget()
    const expense = { ...makeExpense(budget, createEntityId<'Category'>()), amount: { amountMinor: 2_500, currency: parseCurrencyCode('EUR') } }
    const repository = createRepository({
      getWithExpenses: vi.fn(async () => ({ budget, expenses: [expense] })),
    })
    const service = new BudgetService(repository)

    await expect(service.getOverview(budget.id)).rejects.toBeInstanceOf(MoneyError)
  })
})
