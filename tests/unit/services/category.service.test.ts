import { describe, expect, it, vi } from 'vitest'
import type { Category } from '../../../src/types/category'
import { createEntityId } from '../../../src/types/ids'
import {
  validationFailure,
  validationSuccess,
  type ValidationResult,
} from '../../../src/utils/validation'
import {
  CategoryService,
  type CategoryServiceRepository,
} from '../../../src/services/category.service'

const category: Category = {
  id: createEntityId<'Category'>(),
  name: 'Cadeaux',
  sortOrder: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
}

const archivedCategory: Category = { ...category, archivedAt: '2026-01-03T00:00:00Z' }

function createRepository(
  overrides: Partial<CategoryServiceRepository> = {},
): CategoryServiceRepository {
  return {
    getAll: vi.fn(async () => []),
    getById: vi.fn(async () => undefined),
    create: vi.fn(async (value) => validationSuccess(value)),
    update: vi.fn(async (_id, value) => validationSuccess(value)),
    archive: vi.fn(async () => validationSuccess(archivedCategory)),
    restore: vi.fn(async () => validationSuccess(category)),
    ...overrides,
  }
}

describe('CategoryService', () => {
  it('délègue les six méthodes en transmettant arguments et résultats', async () => {
    const createResult = validationSuccess(category)
    const updateResult: ValidationResult<Category> = validationFailure([
      { path: 'name', code: 'too_short', message: 'Le nom est trop court.' },
    ])
    const absentId = createEntityId<'Category'>()
    const repository = createRepository({
      getAll: vi.fn(async () => [category, archivedCategory]),
      getById: vi.fn(async (id) => id === category.id ? category : undefined),
      create: vi.fn(async () => createResult),
      update: vi.fn(async () => updateResult),
      archive: vi.fn(async () => validationSuccess(archivedCategory)),
      restore: vi.fn(async () => validationSuccess(category)),
    })
    const service = new CategoryService(repository)

    await expect(service.getAll()).resolves.toEqual([category, archivedCategory])
    await expect(service.getById(category.id)).resolves.toBe(category)
    await expect(service.getById(absentId)).resolves.toBeUndefined()
    await expect(service.create(category)).resolves.toBe(createResult)
    await expect(service.update(category.id, category)).resolves.toBe(updateResult)
    await expect(service.archive(category.id, archivedCategory.archivedAt!))
      .resolves.toEqual({ valid: true, value: archivedCategory })
    await expect(service.restore(category.id, '2026-01-04T00:00:00Z'))
      .resolves.toEqual({ valid: true, value: category })

    expect(repository.getAll).toHaveBeenCalledOnce()
    expect(repository.getById).toHaveBeenCalledTimes(2)
    expect(repository.getById).toHaveBeenNthCalledWith(1, category.id)
    expect(repository.getById).toHaveBeenNthCalledWith(2, absentId)
    expect(repository.create).toHaveBeenCalledOnce()
    expect(repository.create).toHaveBeenCalledWith(category)
    expect(repository.update).toHaveBeenCalledOnce()
    expect(repository.update).toHaveBeenCalledWith(category.id, category)
    expect(repository.archive).toHaveBeenCalledOnce()
    expect(repository.archive).toHaveBeenCalledWith(category.id, archivedCategory.archivedAt)
    expect(repository.restore).toHaveBeenCalledOnce()
    expect(repository.restore).toHaveBeenCalledWith(category.id, '2026-01-04T00:00:00Z')
  })

  it('propage les erreurs techniques du repository', async () => {
    const error = new Error('IndexedDB indisponible')
    const repository = createRepository({
      archive: vi.fn(async () => { throw error }),
    })
    const service = new CategoryService(repository)

    await expect(service.archive(category.id, '2026-01-03T00:00:00Z')).rejects.toBe(error)
  })
})
