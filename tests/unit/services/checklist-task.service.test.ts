import { describe, expect, it, vi } from 'vitest'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import { createEntityId } from '../../../src/types/ids'
import {
  validationFailure,
  validationSuccess,
  type ValidationResult,
} from '../../../src/utils/validation'
import {
  ChecklistTaskService,
  type ChecklistTaskServiceRepository,
} from '../../../src/services/checklist-task.service'

const task: ChecklistTask = {
  id: createEntityId<'ChecklistTask'>(),
  title: 'Préparer les cadeaux',
  sortOrder: 0,
  isCompleted: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
}

const deletedTask: ChecklistTask = { ...task, deletedAt: task.updatedAt }

function createRepository(
  overrides: Partial<ChecklistTaskServiceRepository> = {},
): ChecklistTaskServiceRepository {
  return {
    getAll: vi.fn(async () => []),
    getById: vi.fn(async () => undefined),
    getByCategoryId: vi.fn(async () => []),
    getDeleted: vi.fn(async () => []),
    create: vi.fn(async (value) => validationSuccess(value)),
    update: vi.fn(async (_id, value) => validationSuccess(value)),
    delete: vi.fn(async () => validationSuccess(task)),
    restore: vi.fn(async () => validationSuccess(task)),
    permanentlyDelete: vi.fn(async () => validationSuccess(deletedTask)),
    ...overrides,
  }
}

describe('ChecklistTaskService', () => {
  it('délègue les neuf méthodes et préserve leurs résultats et arguments', async () => {
    const createResult = validationSuccess(task)
    const updateResult: ValidationResult<ChecklistTask> = validationFailure([
      { path: 'title', code: 'too_short', message: 'Titre trop court.' },
    ])
    const categoryId = createEntityId<'Category'>()
    const absentId = createEntityId<'ChecklistTask'>()
    const repository = createRepository({
      getAll: vi.fn(async () => [task]),
      getById: vi.fn(async (id) => id === task.id ? deletedTask : undefined),
      getByCategoryId: vi.fn(async () => [task]),
      getDeleted: vi.fn(async () => [deletedTask]),
      create: vi.fn(async () => createResult),
      update: vi.fn(async () => updateResult),
      delete: vi.fn(async () => validationSuccess(deletedTask)),
      restore: vi.fn(async () => validationSuccess(task)),
      permanentlyDelete: vi.fn(async () => validationSuccess(deletedTask)),
    })
    const service = new ChecklistTaskService(repository)

    await expect(service.getAll()).resolves.toEqual([task])
    await expect(service.getById(task.id)).resolves.toBe(deletedTask)
    await expect(service.getById(absentId)).resolves.toBeUndefined()
    await expect(service.getByCategoryId(categoryId)).resolves.toEqual([task])
    await expect(service.getDeleted()).resolves.toEqual([deletedTask])
    await expect(service.create(task)).resolves.toBe(createResult)
    await expect(service.update(task.id, task)).resolves.toBe(updateResult)
    await expect(service.delete(task.id, '2026-01-03T00:00:00Z')).resolves.toEqual({
      valid: true,
      value: deletedTask,
    })
    await expect(service.restore(task.id, '2026-01-04T00:00:00Z')).resolves.toEqual({
      valid: true,
      value: task,
    })
    await expect(service.permanentlyDelete(task.id)).resolves.toEqual({
      valid: true,
      value: deletedTask,
    })

    expect(repository.getAll).toHaveBeenCalledOnce()
    expect(repository.getById).toHaveBeenCalledTimes(2)
    expect(repository.getById).toHaveBeenNthCalledWith(1, task.id)
    expect(repository.getById).toHaveBeenNthCalledWith(2, absentId)
    expect(repository.getByCategoryId).toHaveBeenCalledWith(categoryId)
    expect(repository.getDeleted).toHaveBeenCalledOnce()
    expect(repository.create).toHaveBeenCalledWith(task)
    expect(repository.update).toHaveBeenCalledWith(task.id, task)
    expect(repository.delete).toHaveBeenCalledWith(task.id, '2026-01-03T00:00:00Z')
    expect(repository.restore).toHaveBeenCalledWith(task.id, '2026-01-04T00:00:00Z')
    expect(repository.permanentlyDelete).toHaveBeenCalledWith(task.id)
  })

  it('propage les erreurs techniques rejetées par le repository', async () => {
    const error = new Error('IndexedDB indisponible')
    const repository = createRepository({
      delete: vi.fn(async () => { throw error }),
    })
    const service = new ChecklistTaskService(repository)

    await expect(service.delete(task.id, task.updatedAt)).rejects.toBe(error)
  })
})
