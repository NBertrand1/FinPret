import { describe, expect, it } from 'vitest'
import type { Budget, BudgetAllocation } from '../../../src/types/budget'
import type { CategoryId } from '../../../src/types/ids'
import type { Expense } from '../../../src/types/expense'
import type { CurrencyCode } from '../../../src/types/money'
import { createEntityId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'
import {
  getCategoryBudgetSummaries,
  getConsumptionBasisPoints,
  getRemainingBudget,
  getSpendingByCategory,
  getTotalSpent,
} from '../../../src/utils/budget-calculations'
import { MoneyError } from '../../../src/utils/money'

const XAF = parseCurrencyCode('XAF')
const EUR = parseCurrencyCode('EUR')

function makeBudget(
  totalMinor = 100_000,
  allocations: BudgetAllocation[] = [],
  currency: CurrencyCode = XAF,
): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear: 2026,
    total: { amountMinor: totalMinor, currency },
    allocations,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function makeExpense(
  budget: Budget,
  amountMinor: number,
  categoryId: CategoryId = createEntityId<'Category'>(),
  currency: CurrencyCode = budget.total.currency,
): Expense {
  return {
    id: createEntityId<'Expense'>(),
    budgetId: budget.id,
    categoryId,
    categoryNameSnapshot: 'Catégorie de test',
    amount: { amountMinor, currency },
    spentOn: '2026-12-24',
    createdAt: '2026-12-24T12:00:00.000Z',
    updatedAt: '2026-12-24T12:00:00.000Z',
  }
}

function makeAllocation(categoryId: CategoryId, plannedAmountMinor: number): BudgetAllocation {
  return { categoryId, plannedAmountMinor }
}

describe('budget calculations', () => {
  describe('getTotalSpent', () => {
    it('sums only expenses for the selected budget', () => {
      const budget = makeBudget()
      const anotherBudget = makeBudget()
      const validExpense = makeExpense(budget, 12_500)
      const malformedOtherExpense = makeExpense(anotherBudget, Number.NaN, undefined, EUR)

      expect(getTotalSpent(budget, [validExpense, malformedOtherExpense])).toEqual({
        amountMinor: 12_500,
        currency: XAF,
      })
    })

    it('matches a budget UUID regardless of letter case', () => {
      const budget = makeBudget()
      const expense = {
        ...makeExpense(budget, 1_250),
        budgetId: budget.id.toUpperCase() as Budget['id'],
      }

      expect(getTotalSpent(budget, [expense])).toEqual({ amountMinor: 1_250, currency: XAF })
    })

    it('returns zero when the budget has no expenses', () => {
      const budget = makeBudget()

      expect(getTotalSpent(budget, [])).toEqual({ amountMinor: 0, currency: XAF })
    })

    it.each([0, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
      'rejects an invalid expense amount (%s)',
      (amountMinor) => {
        const budget = makeBudget()
        const calculate = () => getTotalSpent(budget, [makeExpense(budget, amountMinor)])

        if (amountMinor <= 0) {
          expect(calculate).toThrow(RangeError)
        } else {
          expect(calculate).toThrowError(
            expect.objectContaining({ code: 'unsafe-integer' }),
          )
        }
      },
    )

    it('rejects an expense amount with a fractional minor unit', () => {
      const budget = makeBudget()

      expect(() => getTotalSpent(budget, [makeExpense(budget, 1.5)])).toThrowError(
        expect.objectContaining({ code: 'unsafe-integer' }),
      )
    })

    it('rejects an expense whose currency differs from the budget', () => {
      const budget = makeBudget()

      expect(() => getTotalSpent(budget, [makeExpense(budget, 100, undefined, EUR)]))
        .toThrowError(expect.objectContaining({ code: 'currency-mismatch' }))
    })

    it('rejects an invalid global budget amount', () => {
      const zeroBudget = makeBudget(0)

      expect(() => getTotalSpent(zeroBudget, [])).toThrow(RangeError)
      expect(() => getTotalSpent(makeBudget(Number.MAX_SAFE_INTEGER + 1), [])).toThrowError(
        expect.objectContaining({ code: 'unsafe-integer' }),
      )
    })

    it('rejects an addition that exceeds the safe integer range', () => {
      const budget = makeBudget(Number.MAX_SAFE_INTEGER)
      const expenses = [makeExpense(budget, 5_000_000_000_000_000), makeExpense(budget, 5_000_000_000_000_000)]

      expect(() => getTotalSpent(budget, expenses)).toThrowError(
        expect.objectContaining({ code: 'unsafe-integer' }),
      )
    })
  })

  describe('getRemainingBudget and getConsumptionBasisPoints', () => {
    it('returns a positive remaining balance', () => {
      const budget = makeBudget(10_000)
      const expenses = [makeExpense(budget, 3_000)]

      expect(getRemainingBudget(budget, expenses)).toEqual({
        amountMinor: 7_000,
        currency: XAF,
      })
    })

    it('excludes logically deleted expenses before validating their amounts', () => {
      const budget = makeBudget()
      const deleted = {
        ...makeExpense(budget, 1.5),
        amount: { amountMinor: 1.5, currency: XAF },
        deletedAt: '2026-12-25T00:00:00Z',
      }

      expect(getTotalSpent(budget, [deleted])).toEqual({ amountMinor: 0, currency: XAF })
      expect(getRemainingBudget(budget, [deleted])).toEqual({ amountMinor: 100_000, currency: XAF })
      expect(getConsumptionBasisPoints(budget, [deleted])).toBe(0n)
      expect(getSpendingByCategory(budget, [deleted])).toEqual(new Map())
      expect(getCategoryBudgetSummaries(budget, [deleted])).toEqual([])
    })

    it('excludes a deleted expense from an allocated category summary', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(100_000, [makeAllocation(categoryId, 5_000)])
      const deleted = {
        ...makeExpense(budget, 3_000, categoryId),
        deletedAt: '2026-12-25T00:00:00Z',
      }

      expect(getCategoryBudgetSummaries(budget, [deleted])).toEqual([{
        categoryId,
        planned: { amountMinor: 5_000, currency: XAF },
        spent: { amountMinor: 0, currency: XAF },
        variance: { amountMinor: 5_000, currency: XAF },
        overrun: { amountMinor: 0, currency: XAF },
        isOverBudget: false,
      }])
    })

    it('returns a zero remaining balance when spending equals the budget', () => {
      const budget = makeBudget(10_000)
      const expenses = [makeExpense(budget, 10_000)]

      expect(getRemainingBudget(budget, expenses)).toEqual({
        amountMinor: 0,
        currency: XAF,
      })
    })

    it('allows a negative remaining balance and consumption above 100 percent', () => {
      const budget = makeBudget(12_000)
      const expenses = [makeExpense(budget, 15_000)]

      expect(getRemainingBudget(budget, expenses)).toEqual({
        amountMinor: -3_000,
        currency: XAF,
      })
      expect(getConsumptionBasisPoints(budget, expenses)).toBe(12_500n)
    })

    it('returns zero consumption when there are no expenses', () => {
      expect(getConsumptionBasisPoints(makeBudget(12_000), [])).toBe(0n)
    })

    it('returns exactly 10,000 basis points at 100 percent consumption', () => {
      const budget = makeBudget(10_000)
      const expenses = [makeExpense(budget, 10_000)]

      expect(getConsumptionBasisPoints(budget, expenses)).toBe(10_000n)
    })

    it('truncates fractional basis points without using floating-point arithmetic', () => {
      const budget = makeBudget(3)
      const expenses = [makeExpense(budget, 1)]

      expect(getConsumptionBasisPoints(budget, expenses)).toBe(3_333n)
    })
  })

  describe('getSpendingByCategory', () => {
    it('groups expenses by category and keeps spending without an allocation', () => {
      const allocatedCategory = createEntityId<'Category'>()
      const archivedCategory = createEntityId<'Category'>()
      const unallocatedCategory = createEntityId<'Category'>()
      const budget = makeBudget(100_000, [makeAllocation(allocatedCategory, 20_000)])
      const expenses = [
        makeExpense(budget, 1_000, allocatedCategory),
        makeExpense(budget, 2_000, allocatedCategory),
        makeExpense(budget, 3_000, archivedCategory),
        makeExpense(budget, 4_000, unallocatedCategory),
      ]

      const result = getSpendingByCategory(budget, expenses)

      expect(result).toEqual(
        new Map([
          [allocatedCategory, { amountMinor: 3_000, currency: XAF }],
          [archivedCategory, { amountMinor: 3_000, currency: XAF }],
          [unallocatedCategory, { amountMinor: 4_000, currency: XAF }],
        ]),
      )
    })

    it('groups category UUIDs regardless of letter case under a canonical key', () => {
      const categoryId = createEntityId<'Category'>()
      const uppercaseCategoryId = categoryId.toUpperCase() as CategoryId
      const budget = makeBudget()
      const expenses = [
        makeExpense(budget, 1_000, categoryId),
        makeExpense(budget, 2_000, uppercaseCategoryId),
      ]

      const result = getSpendingByCategory(budget, expenses)

      expect(result).toEqual(new Map([[categoryId, { amountMinor: 3_000, currency: XAF }]]))
    })
  })

  describe('getCategoryBudgetSummaries', () => {
    it('initializes an allocation with no spending to zero', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(100_000, [makeAllocation(categoryId, 0)])

      expect(getCategoryBudgetSummaries(budget, [])).toEqual([
        {
          categoryId,
          planned: { amountMinor: 0, currency: XAF },
          spent: { amountMinor: 0, currency: XAF },
          variance: { amountMinor: 0, currency: XAF },
          overrun: { amountMinor: 0, currency: XAF },
          isOverBudget: false,
        },
      ])
    })

    it('reports an allocation overrun and leaves unallocated spending out of summaries', () => {
      const allocatedCategory = createEntityId<'Category'>()
      const unallocatedCategory = createEntityId<'Category'>()
      const budget = makeBudget(100_000, [makeAllocation(allocatedCategory, 0)])
      const expenses = [
        makeExpense(budget, 2_500, allocatedCategory),
        makeExpense(budget, 7_500, unallocatedCategory),
      ]

      expect(getCategoryBudgetSummaries(budget, expenses)).toEqual([
        {
          categoryId: allocatedCategory,
          planned: { amountMinor: 0, currency: XAF },
          spent: { amountMinor: 2_500, currency: XAF },
          variance: { amountMinor: -2_500, currency: XAF },
          overrun: { amountMinor: 2_500, currency: XAF },
          isOverBudget: true,
        },
      ])
    })

    it('reports a positive variance when spending is below the planned amount', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(100_000, [makeAllocation(categoryId, 5_000)])
      const expenses = [makeExpense(budget, 3_000, categoryId)]

      expect(getCategoryBudgetSummaries(budget, expenses)).toEqual([
        {
          categoryId,
          planned: { amountMinor: 5_000, currency: XAF },
          spent: { amountMinor: 3_000, currency: XAF },
          variance: { amountMinor: 2_000, currency: XAF },
          overrun: { amountMinor: 0, currency: XAF },
          isOverBudget: false,
        },
      ])
    })

    it('reports no variance or overrun when spending equals the planned amount', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(100_000, [makeAllocation(categoryId, 5_000)])
      const expenses = [makeExpense(budget, 5_000, categoryId)]

      expect(getCategoryBudgetSummaries(budget, expenses)).toEqual([
        {
          categoryId,
          planned: { amountMinor: 5_000, currency: XAF },
          spent: { amountMinor: 5_000, currency: XAF },
          variance: { amountMinor: 0, currency: XAF },
          overrun: { amountMinor: 0, currency: XAF },
          isOverBudget: false,
        },
      ])
    })

    it('matches expense and allocation category UUIDs regardless of letter case', () => {
      const categoryId = createEntityId<'Category'>()
      const uppercaseCategoryId = categoryId.toUpperCase() as CategoryId
      const budget = makeBudget(100_000, [makeAllocation(categoryId, 5_000)])
      const expenses = [makeExpense(budget, 3_000, uppercaseCategoryId)]

      expect(getCategoryBudgetSummaries(budget, expenses)[0]?.spent).toEqual({
        amountMinor: 3_000,
        currency: XAF,
      })
    })

    it('allows planned allocations to exceed the global budget', () => {
      const firstCategory = createEntityId<'Category'>()
      const secondCategory = createEntityId<'Category'>()
      const budget = makeBudget(10_000, [
        makeAllocation(firstCategory, 8_000),
        makeAllocation(secondCategory, 8_000),
      ])

      expect(getCategoryBudgetSummaries(budget, [])).toHaveLength(2)
    })

    it('rejects a negative allocation', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(10_000, [makeAllocation(categoryId, -1)])

      expect(() => getCategoryBudgetSummaries(budget, [])).toThrow(RangeError)
    })

    it('rejects an allocation with a fractional minor unit', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(10_000, [makeAllocation(categoryId, 1.5)])

      expect(() => getCategoryBudgetSummaries(budget, [])).toThrowError(
        expect.objectContaining({ code: 'unsafe-integer' }),
      )
    })

    it('rejects a non-safe allocation amount', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(10_000, [
        makeAllocation(categoryId, Number.MAX_SAFE_INTEGER + 1),
      ])

      expect(() => getCategoryBudgetSummaries(budget, [])).toThrowError(
        expect.objectContaining({ code: 'unsafe-integer' }),
      )
    })

    it('rejects duplicate allocations with an explicit non-money error', () => {
      const categoryId = createEntityId<'Category'>()
      const budget = makeBudget(10_000, [
        makeAllocation(categoryId, 2_000),
        makeAllocation(categoryId, 3_000),
      ])

      try {
        getCategoryBudgetSummaries(budget, [])
        throw new Error('Expected duplicate allocation to throw')
      } catch (error) {
        expect(error).toBeInstanceOf(RangeError)
        expect(error).not.toBeInstanceOf(MoneyError)
        expect(error).toHaveProperty('message', expect.stringContaining(categoryId))
      }
    })

    it('rejects duplicate allocation UUIDs regardless of letter case', () => {
      const categoryId = createEntityId<'Category'>()
      const uppercaseCategoryId = categoryId.toUpperCase() as CategoryId
      const budget = makeBudget(10_000, [
        makeAllocation(categoryId, 2_000),
        makeAllocation(uppercaseCategoryId, 3_000),
      ])

      expect(() => getCategoryBudgetSummaries(budget, [])).toThrow(RangeError)
    })
  })
})
