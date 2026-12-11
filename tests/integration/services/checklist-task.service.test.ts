import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Category } from '../../../src/types/category'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import { createEntityId } from '../../../src/types/ids'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { ChecklistTaskRepository }, { ChecklistTaskService }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/checklist-task.repository'),
  import('../../../src/services/checklist-task.service'),
])

const service = new ChecklistTaskService(new ChecklistTaskRepository())
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeCategory(): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
    createdAt,
    updatedAt,
  }
}

function makeTask(categoryId: Category['id']): ChecklistTask {
  return {
    id: createEntityId<'ChecklistTask'>(),
    title: 'Préparer les cadeaux',
    sortOrder: 0,
    categoryId,
    isCompleted: false,
    createdAt,
    updatedAt,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction('rw', [db.checklistTasks, db.categories], async () => {
    await db.checklistTasks.clear()
    await db.categories.clear()
  })
}

describe('ChecklistTaskService avec IndexedDB simulé', () => {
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

  it('orchestre les lectures, la création, la suppression, la restauration et la suppression définitive', async () => {
    const category = makeCategory()
    const task = makeTask(category.id)
    await db.categories.add(category)

    await expect(service.create(task)).resolves.toEqual({ valid: true, value: task })
    await expect(service.getAll()).resolves.toEqual([task])
    await expect(service.getById(task.id)).resolves.toEqual(task)
    await expect(service.getByCategoryId(category.id)).resolves.toEqual([task])

    const deletedAt = '2026-01-03T00:00:00Z'
    const deleted = { ...task, deletedAt, updatedAt: deletedAt }
    await expect(service.delete(task.id, deletedAt)).resolves.toEqual({ valid: true, value: deleted })
    await expect(db.checklistTasks.get(task.id)).resolves.toEqual(deleted)
    await expect(service.getAll()).resolves.toEqual([])
    await expect(service.getByCategoryId(category.id)).resolves.toEqual([])
    await expect(service.getById(task.id)).resolves.toEqual(deleted)
    await expect(service.getDeleted()).resolves.toEqual([deleted])

    const restoredAt = '2026-01-04T00:00:00Z'
    const restored: ChecklistTask = { ...task, updatedAt: restoredAt }
    await expect(service.restore(task.id, restoredAt)).resolves.toEqual({ valid: true, value: restored })
    await expect(db.checklistTasks.get(task.id)).resolves.toEqual(restored)
    await expect(service.getAll()).resolves.toEqual([restored])
    await expect(service.getByCategoryId(category.id)).resolves.toEqual([restored])

    const deletedAgainAt = '2026-01-05T00:00:00Z'
    await expect(service.delete(task.id, deletedAgainAt)).resolves.toMatchObject({ valid: true })
    await expect(service.permanentlyDelete(task.id)).resolves.toMatchObject({ valid: true })
    await expect(db.checklistTasks.get(task.id)).resolves.toBeUndefined()
    expect(await db.checklistTasks.count()).toBe(0)
  })

  it('retourne un refus métier sans modifier les données persistées', async () => {
    const category = makeCategory()
    const task = makeTask(category.id)
    await db.categories.add(category)
    await db.checklistTasks.add(task)
    const tasksBefore = await db.checklistTasks.toArray()
    const categoriesBefore = await db.categories.toArray()
    const invalidTask = makeTask(createEntityId<'Category'>())

    const result = await service.create(invalidTask)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'categoryId', code: 'invalid_value' })],
    })
    await expect(db.checklistTasks.toArray()).resolves.toEqual(tasksBefore)
    await expect(db.categories.toArray()).resolves.toEqual(categoriesBefore)
  })
})
