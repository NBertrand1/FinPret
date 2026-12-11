import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import type { CategoryId, ChecklistTaskId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'
import type { ValidationIssueCode, ValidationResult } from '../../../src/utils/validation'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { ChecklistTaskRepository }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/checklist-task.repository'),
])

const repository = new ChecklistTaskRepository()
const XAF = parseCurrencyCode('XAF')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeTask(overrides: Partial<ChecklistTask> = {}): ChecklistTask {
  return {
    id: createEntityId<'ChecklistTask'>(),
    title: 'Préparer les cadeaux',
    sortOrder: 0,
    isCompleted: false,
    createdAt,
    updatedAt,
    ...overrides,
  }
}

function makeCategory(options: { archived?: boolean; name?: string } = {}): Category {
  return {
    id: createEntityId<'Category'>(),
    name: options.name ?? 'Cadeaux',
    sortOrder: 0,
    ...(options.archived ? { archivedAt: '2026-01-02T00:00:00Z' } : {}),
    createdAt,
    updatedAt,
  }
}

function makeBudget(category: Category): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear: 2026,
    total: { amountMinor: 100_000, currency: XAF },
    allocations: [{ categoryId: category.id, plannedAmountMinor: 25_000 }],
    createdAt,
    updatedAt,
  }
}

function makeExpense(budget: Budget, category: Category): Expense {
  return {
    id: createEntityId<'Expense'>(),
    budgetId: budget.id,
    categoryId: category.id,
    categoryNameSnapshot: category.name,
    amount: { amountMinor: 2_500, currency: XAF },
    spentOn: '2026-12-24',
    createdAt,
    updatedAt,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.checklistTasks, db.categories, db.budgets, db.expenses, db.settings],
    async () => {
      await db.checklistTasks.clear()
      await db.categories.clear()
      await db.budgets.clear()
      await db.expenses.clear()
      await db.settings.clear()
    },
  )
}

function expectIssue<T>(
  result: ValidationResult<T>,
  path: string,
  code: ValidationIssueCode,
): void {
  expect(result.valid).toBe(false)
  if (!result.valid) expect(result.issues).toContainEqual(expect.objectContaining({ path, code }))
}

describe('ChecklistTaskRepository avec IndexedDB simulé', () => {
  beforeEach(async () => {
    await db.open()
    await clearTables()
  })

  afterEach(async () => {
    if (db.isOpen()) await clearTables()
  })

  afterAll(() => {
    db.close()
  })

  describe('lectures', () => {
    it('retourne uniquement les tâches actives', async () => {
      const active = makeTask()
      const deleted = makeTask({ deletedAt: updatedAt })
      await db.checklistTasks.bulkAdd([active, deleted])

      await expect(repository.getAll()).resolves.toEqual([active])
    })

    it('recherche une tâche active ou supprimée par ID, sans distinction de casse', async () => {
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as ChecklistTaskId
      const deleted = makeTask({ id, deletedAt: updatedAt })
      await db.checklistTasks.add(deleted)

      await expect(repository.getById(id)).resolves.toEqual(deleted)
      await expect(repository.getById(id.toUpperCase() as ChecklistTaskId)).resolves.toEqual(deleted)
      await expect(repository.getById(createEntityId<'ChecklistTask'>())).resolves.toBeUndefined()
    })

    it('retourne uniquement les tâches actives de la catégorie, sans distinction de casse', async () => {
      const category = makeCategory()
      const otherCategory = makeCategory({ name: 'Repas' })
      const active = makeTask({ categoryId: category.id })
      const deleted = makeTask({ categoryId: category.id, deletedAt: updatedAt })
      const other = makeTask({ categoryId: otherCategory.id })
      await db.checklistTasks.bulkAdd([active, deleted, other])

      await expect(repository.getByCategoryId(category.id.toUpperCase() as CategoryId)).resolves.toEqual([active])
      await expect(repository.getByCategoryId(createEntityId<'Category'>())).resolves.toEqual([])
    })

    it('retourne les tâches supprimées dont deletedAt est un timestamp valide sans modifier les données', async () => {
      const active = makeTask()
      const deleted = makeTask({ deletedAt: updatedAt })
      const invalidDeleted = makeTask({ deletedAt: 'pas-un-timestamp' })
      await db.checklistTasks.bulkAdd([active, deleted, invalidDeleted])

      await expect(repository.getDeleted()).resolves.toEqual([deleted])
      await expect(db.checklistTasks.get(invalidDeleted.id)).resolves.toEqual(invalidDeleted)
    })
  })

  describe('création', () => {
    it('crée et persiste une tâche valide sans muter l’objet fourni', async () => {
      const category = makeCategory()
      const task = makeTask({ categoryId: category.id, description: 'Préparer un paquet' })
      const before = structuredClone(task)
      await db.categories.add(category)

      await expect(repository.create(task)).resolves.toEqual({ valid: true, value: task })
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
      expect(task).toEqual(before)
    })

    it('crée une tâche sans catégorie', async () => {
      const task = makeTask()

      await expect(repository.create(task)).resolves.toEqual({ valid: true, value: task })
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    })

    it('refuse une catégorie inexistante ou archivée sans écriture', async () => {
      const missingTask = makeTask({ categoryId: createEntityId<'Category'>() })
      expectIssue(await repository.create(missingTask), 'categoryId', 'invalid_value')
      await expect(db.checklistTasks.get(missingTask.id)).resolves.toBeUndefined()

      const archived = makeCategory({ archived: true })
      await db.categories.add(archived)
      const archivedTask = makeTask({ categoryId: archived.id })
      expectIssue(await repository.create(archivedTask), 'categoryId', 'invalid_value')
      await expect(db.checklistTasks.get(archivedTask.id)).resolves.toBeUndefined()
      expect(await db.checklistTasks.count()).toBe(0)
    })

    it('refuse les UUID dupliqués, y compris avec une casse différente', async () => {
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as ChecklistTaskId
      const existing = makeTask({ id })
      await db.checklistTasks.add(existing)
      const duplicate = makeTask({ id: id.toUpperCase() as ChecklistTaskId, title: 'Autre tâche' })

      expectIssue(await repository.create(duplicate), 'id', 'invalid_value')
      expect(await db.checklistTasks.count()).toBe(1)
      await expect(db.checklistTasks.get(id)).resolves.toEqual(existing)
    })

    it('refuse une propriété propre deletedAt même si sa valeur est undefined', async () => {
      const task = makeTask()
      Object.defineProperty(task, 'deletedAt', { configurable: true, enumerable: true, value: undefined })

      expectIssue(await repository.create(task), 'deletedAt', 'invalid_value')
      await expect(db.checklistTasks.get(task.id)).resolves.toBeUndefined()
    })
  })

  describe('modification', () => {
    it('met à jour et persiste une tâche active', async () => {
      const task = makeTask()
      await db.checklistTasks.add(task)
      const updated = { ...task, title: 'Préparer les repas', updatedAt: '2026-01-03T00:00:00Z' }

      await expect(repository.update(task.id, updated)).resolves.toEqual({ valid: true, value: updated })
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(updated)
    })

    it('refuse une tâche inexistante ou un ID incohérent sans écriture', async () => {
      const task = makeTask()
      expectIssue(await repository.update(task.id, task), 'id', 'invalid_value')
      await expect(db.checklistTasks.get(task.id)).resolves.toBeUndefined()

      const target = makeTask()
      const other = makeTask({ title: 'Autre tâche' })
      await db.checklistTasks.bulkAdd([target, other])
      expectIssue(await repository.update(target.id, { ...other, title: 'Tentative' }), 'id', 'invalid_value')
      await expect(db.checklistTasks.get(target.id)).resolves.toEqual(target)
      await expect(db.checklistTasks.get(other.id)).resolves.toEqual(other)
    })

    it('préserve l’ID canonique lors d’une mise à jour avec une casse différente', async () => {
      const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as ChecklistTaskId
      const task = makeTask({ id })
      await db.checklistTasks.add(task)
      const uppercaseId = id.toUpperCase() as ChecklistTaskId
      const updated = { ...task, id: uppercaseId, title: 'Préparer les repas' }
      const result = await repository.update(uppercaseId, updated)
      const canonical = { ...updated, id }

      expect(result).toEqual({ valid: true, value: canonical })
      await expect(db.checklistTasks.get(id)).resolves.toEqual(canonical)
      await expect(db.checklistTasks.get(uppercaseId)).resolves.toBeUndefined()
      expect(await db.checklistTasks.count()).toBe(1)
    })

    it('refuse une tâche supprimée ou une propriété deletedAt directe sans la modifier', async () => {
      const deleted = makeTask({ deletedAt: updatedAt })
      await db.checklistTasks.add(deleted)
      expectIssue(await repository.update(deleted.id, { ...deleted, title: 'Modification interdite' }), 'deletedAt', 'invalid_value')
      await expect(db.checklistTasks.get(deleted.id)).resolves.toEqual(deleted)

      const active = makeTask()
      await db.checklistTasks.add(active)
      const attempted = { ...active, deletedAt: '2026-01-03T00:00:00Z' }
      expectIssue(await repository.update(active.id, attempted), 'deletedAt', 'invalid_value')
      await expect(db.checklistTasks.get(active.id)).resolves.toEqual(active)
    })

    it('conserve une catégorie archivée déjà associée et refuse une nouvelle association archivée', async () => {
      const archived = makeCategory({ archived: true })
      const otherArchived = makeCategory({ archived: true, name: 'Repas' })
      await db.categories.bulkAdd([archived, otherArchived])
      const existing = makeTask({ categoryId: archived.id })
      await db.checklistTasks.add(existing)
      const updated = { ...existing, title: 'Tâche modifiée' }

      await expect(repository.update(existing.id, updated)).resolves.toEqual({ valid: true, value: updated })
      await expect(db.checklistTasks.get(existing.id)).resolves.toEqual(updated)

      const attempt = { ...updated, categoryId: otherArchived.id }
      expectIssue(await repository.update(existing.id, attempt), 'categoryId', 'invalid_value')
      await expect(db.checklistTasks.get(existing.id)).resolves.toEqual(updated)
    })

    it('permet une catégorie active ou le retrait de la catégorie', async () => {
      const archived = makeCategory({ archived: true })
      const active = makeCategory({ name: 'Repas' })
      await db.categories.bulkAdd([archived, active])
      const existing = makeTask({ categoryId: archived.id })
      await db.checklistTasks.add(existing)

      const reassigned = { ...existing, categoryId: active.id }
      await expect(repository.update(existing.id, reassigned)).resolves.toEqual({ valid: true, value: reassigned })
      await expect(db.checklistTasks.get(existing.id)).resolves.toEqual(reassigned)

      const removed: ChecklistTask = { ...reassigned }
      delete removed.categoryId
      await expect(repository.update(existing.id, removed)).resolves.toEqual({ valid: true, value: removed })
      await expect(db.checklistTasks.get(existing.id)).resolves.toEqual(removed)
    })
  })

  describe('suppression logique', () => {
    it('marque logiquement la tâche et conserve ses autres champs, dont completedAt', async () => {
      const completedAt = '2026-01-02T12:00:00Z'
      const task = makeTask({
        description: 'Emballer le cadeau',
        categoryId: createEntityId<'Category'>(),
        estimatedAmount: { amountMinor: 2_500, currency: XAF },
        dueDate: '2026-12-24',
        isCompleted: true,
        completedAt,
      })
      await db.checklistTasks.add(task)
      const timestamp = '2026-01-03T00:00:00Z'

      const result = await repository.delete(task.id, timestamp)
      const expected = { ...task, deletedAt: timestamp, updatedAt: timestamp }
      expect(result).toEqual({ valid: true, value: expected })
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(expected)
    })

    it('refuse un timestamp invalide ou antérieur à updatedAt sans écrire', async () => {
      const task = makeTask()
      await db.checklistTasks.add(task)

      expectIssue(await repository.delete(task.id, 'invalid'), 'timestamp', 'invalid_timestamp')
      expectIssue(await repository.delete(task.id, '2026-01-01T12:00:00Z'), 'timestamp', 'invalid_value')
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    })

    it('refuse une suppression antérieure à completedAt sans écrire', async () => {
      const task = makeTask({ isCompleted: true, completedAt: '2026-01-02T12:00:00Z' })
      await db.checklistTasks.add(task)

      expectIssue(await repository.delete(task.id, '2026-01-02T11:59:59Z'), 'timestamp', 'invalid_value')
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    })

    it('est idempotente et conserve exactement la tâche déjà supprimée', async () => {
      const task = makeTask({ deletedAt: updatedAt })
      await db.checklistTasks.add(task)

      await expect(repository.delete(task.id, '2026-01-04T00:00:00Z')).resolves.toEqual({ valid: true, value: task })
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    })

    it('refuse une tâche déjà supprimée mais corrompue sans la modifier', async () => {
      const corrupt = makeTask({ title: 'x', deletedAt: updatedAt })
      await db.checklistTasks.add(corrupt)

      expectIssue(await repository.delete(corrupt.id, '2026-01-04T00:00:00Z'), 'title', 'too_short')
      await expect(db.checklistTasks.get(corrupt.id)).resolves.toEqual(corrupt)
    })
  })

  describe('restauration', () => {
    it('restaure la tâche, retire deletedAt et conserve les autres champs', async () => {
      const task = makeTask({ description: 'Préparer la table', deletedAt: updatedAt })
      await db.checklistTasks.add(task)
      const timestamp = '2026-01-03T00:00:00Z'

      const result = await repository.restore(task.id, timestamp)
      const restored: ChecklistTask = { ...task, updatedAt: timestamp }
      delete restored.deletedAt
      expect(result).toEqual({ valid: true, value: restored })
      const persisted = await db.checklistTasks.get(task.id)
      expect(persisted).toEqual(restored)
      expect(persisted && Object.hasOwn(persisted, 'deletedAt')).toBe(false)
    })

    it('refuse un timestamp invalide ou antérieur à updatedAt sans écrire', async () => {
      const task = makeTask({ deletedAt: '2026-01-03T00:00:00Z', updatedAt: '2026-01-03T00:00:00Z' })
      await db.checklistTasks.add(task)

      expectIssue(await repository.restore(task.id, 'invalid'), 'timestamp', 'invalid_timestamp')
      expectIssue(await repository.restore(task.id, '2026-01-02T12:00:00Z'), 'timestamp', 'invalid_value')
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    })

    it('est idempotente pour une tâche active', async () => {
      const task = makeTask()
      await db.checklistTasks.add(task)

      await expect(repository.restore(task.id, '2026-01-04T00:00:00Z')).resolves.toEqual({ valid: true, value: task })
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    })

    it('refuse une tâche active mais corrompue sans la modifier', async () => {
      const corrupt = makeTask({ title: 'x' })
      await db.checklistTasks.add(corrupt)

      expectIssue(await repository.restore(corrupt.id, '2026-01-04T00:00:00Z'), 'title', 'too_short')
      await expect(db.checklistTasks.get(corrupt.id)).resolves.toEqual(corrupt)
    })
  })

  describe('suppression définitive', () => {
    it('supprime physiquement une tâche supprimée et retourne son état', async () => {
      const task = makeTask({ deletedAt: updatedAt })
      await db.checklistTasks.add(task)

      await expect(repository.permanentlyDelete(task.id)).resolves.toEqual({ valid: true, value: task })
      await expect(db.checklistTasks.get(task.id)).resolves.toBeUndefined()
      expect(await db.checklistTasks.count()).toBe(0)
    })

    it('refuse la suppression physique d’une tâche active ou absente', async () => {
      const active = makeTask()
      await db.checklistTasks.add(active)

      expectIssue(await repository.permanentlyDelete(active.id), 'deletedAt', 'invalid_value')
      await expect(db.checklistTasks.get(active.id)).resolves.toEqual(active)
      expectIssue(await repository.permanentlyDelete(createEntityId<'ChecklistTask'>()), 'id', 'invalid_value')
      await expect(db.checklistTasks.get(active.id)).resolves.toEqual(active)
      expect(await db.checklistTasks.count()).toBe(1)
    })

    it('refuse une tâche avec deletedAt propre mais invalide sans la supprimer', async () => {
      const task = makeTask()
      Object.defineProperty(task, 'deletedAt', { configurable: true, enumerable: true, value: undefined })
      await db.checklistTasks.add(task)

      expectIssue(await repository.permanentlyDelete(task.id), 'deletedAt', 'invalid_type')
      await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    })
  })

  it('ne modifie ni budgets, ni dépenses, ni catégories pendant les opérations sur les tâches', async () => {
    const category = makeCategory()
    const budget = makeBudget(category)
    const expense = makeExpense(budget, category)
    const task = makeTask({ categoryId: category.id })
    await db.transaction('rw', [db.categories, db.budgets, db.expenses, db.checklistTasks], async () => {
      await db.categories.add(category)
      await db.budgets.add(budget)
      await db.expenses.add(expense)
      await db.checklistTasks.add(task)
    })

    const updated = { ...task, title: 'Tâche mise à jour' }
    await repository.update(task.id, updated)
    await repository.delete(task.id, '2026-01-03T00:00:00Z')
    await repository.restore(task.id, '2026-01-04T00:00:00Z')
    await repository.delete(task.id, '2026-01-05T00:00:00Z')
    await repository.permanentlyDelete(task.id)

    await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
    await expect(db.expenses.get(expense.id)).resolves.toEqual(expense)
    await expect(db.categories.get(category.id)).resolves.toEqual(category)
  })
})
