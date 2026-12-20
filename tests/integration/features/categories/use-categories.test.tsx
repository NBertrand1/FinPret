// @vitest-environment jsdom

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CategoryId } from '../../../../src/types/ids'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { CategoryRepository }, { CategoryService }, { useCategories }] =
  await Promise.all([
    import('../../../../src/db/database'),
    import('../../../../src/repositories/category.repository'),
    import('../../../../src/services/category.service'),
    import('../../../../src/features/categories/hooks/use-categories'),
  ])

const service = new CategoryService(new CategoryRepository())

async function clearTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.categories, db.budgets, db.expenses, db.checklistTasks],
    async () => {
      await db.categories.clear()
      await db.budgets.clear()
      await db.expenses.clear()
      await db.checklistTasks.clear()
    },
  )
}

describe('useCategories avec CategoryService et IndexedDB simulé', () => {
  beforeEach(async () => {
    await db.open()
    await clearTables()
  })

  afterEach(async () => {
    cleanup()
    if (db.isOpen()) await clearTables()
  })

  afterAll(() => {
    db.close()
  })

  it('crée une catégorie et la persiste réellement', async () => {
    const { result } = renderHook(() => useCategories(service))
    await waitFor(() => expect(result.current.state.status).toBe('empty'))

    let actionResult: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
    await act(async () => {
      actionResult = await result.current.createCategory({ name: 'Cadeaux' })
    })

    expect(actionResult?.ok).toBe(true)
    if (!actionResult?.ok) throw new Error('La création aurait dû réussir.')
    expect(actionResult.refreshed).toBe(true)
    expect(actionResult.value.sortOrder).toBe(0)
    await expect(db.categories.get(actionResult.value.id)).resolves.toEqual(actionResult.value)
    await expect(service.getAll()).resolves.toEqual([actionResult.value])
    expect(result.current.state).toMatchObject({
      status: 'ready',
      data: { active: [actionResult.value], archived: [] },
    })
  })

  it('modifie une catégorie en préservant identifiant et createdAt', async () => {
    const { result } = renderHook(() => useCategories(service))
    await waitFor(() => expect(result.current.state.status).toBe('empty'))

    let createdId: CategoryId | undefined
    let createdAt: string | undefined
    await act(async () => {
      const created = await result.current.createCategory({ name: 'Cadeaux' })
      if (!created.ok) throw new Error('La création aurait dû réussir.')
      createdId = created.value.id
      createdAt = created.value.createdAt
    })
    if (!createdId || !createdAt) throw new Error('Identifiant de création manquant.')

    let actionResult: Awaited<ReturnType<typeof result.current.updateCategory>> | undefined
    await act(async () => {
      actionResult = await result.current.updateCategory(createdId, {
        name: 'Repas de fête',
      })
    })

    expect(actionResult?.ok).toBe(true)
    const persisted = await db.categories.get(createdId)
    expect(persisted?.id).toBe(createdId)
    expect(persisted?.name).toBe('Repas de fête')
    expect(persisted?.createdAt).toBe(createdAt)
    expect(persisted?.updatedAt >= createdAt).toBe(true)
    expect(result.current.state).toMatchObject({
      status: 'ready',
      data: { active: [expect.objectContaining({ id: createdId, name: 'Repas de fête' })] },
    })
  })

  it('archive sans supprimer physiquement et exclut de la liste active', async () => {
    const { result } = renderHook(() => useCategories(service))
    await waitFor(() => expect(result.current.state.status).toBe('empty'))

    let createdId: CategoryId | undefined
    await act(async () => {
      const created = await result.current.createCategory({ name: 'Cadeaux' })
      if (!created.ok) throw new Error('La création aurait dû réussir.')
      createdId = created.value.id
    })
    if (!createdId) throw new Error('Identifiant de création manquant.')

    let actionResult: Awaited<ReturnType<typeof result.current.archiveCategory>> | undefined
    await act(async () => {
      actionResult = await result.current.archiveCategory(createdId)
    })

    expect(actionResult?.ok).toBe(true)
    const persisted = await db.categories.get(createdId)
    expect(persisted?.archivedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    await expect(db.categories.count()).resolves.toBe(1)
    await expect(service.getById(createdId)).resolves.toEqual(persisted)
    expect(result.current.state).toMatchObject({
      status: 'ready',
      data: { active: [], archived: [expect.objectContaining({ id: createdId })] },
    })
  })

  it('restaure une catégorie archivée dans la liste active', async () => {
    const { result } = renderHook(() => useCategories(service))
    await waitFor(() => expect(result.current.state.status).toBe('empty'))

    let createdId: CategoryId | undefined
    await act(async () => {
      const created = await result.current.createCategory({ name: 'Cadeaux' })
      if (!created.ok) throw new Error('La création aurait dû réussir.')
      createdId = created.value.id
    })
    if (!createdId) throw new Error('Identifiant de création manquant.')

    await act(async () => {
      await result.current.archiveCategory(createdId)
    })
    let actionResult: Awaited<ReturnType<typeof result.current.restoreCategory>> | undefined
    await act(async () => {
      actionResult = await result.current.restoreCategory(createdId)
    })

    expect(actionResult?.ok).toBe(true)
    const persisted = await db.categories.get(createdId)
    expect(persisted).not.toHaveProperty('archivedAt')
    await expect(db.categories.count()).resolves.toBe(1)
    expect(result.current.state).toMatchObject({
      status: 'ready',
      data: { active: [expect.objectContaining({ id: createdId })], archived: [] },
    })
  })

  it('attribue des sortOrder croissants même après archivage', async () => {
    const { result } = renderHook(() => useCategories(service))
    await waitFor(() => expect(result.current.state.status).toBe('empty'))

    const ids: CategoryId[] = []
    await act(async () => {
      for (const name of ['Cadeaux', 'Repas']) {
        const created = await result.current.createCategory({ name })
        if (!created.ok) throw new Error('La création aurait dû réussir.')
        ids.push(created.value.id)
      }
    })
    await act(async () => {
      await result.current.archiveCategory(ids[1])
    })
    await act(async () => {
      await result.current.createCategory({ name: 'Décoration' })
    })

    const persisted = await db.categories.toArray()
    const byName = new Map(persisted.map((category) => [category.name, category]))
    expect(byName.get('Cadeaux')?.sortOrder).toBe(0)
    expect(byName.get('Repas')?.sortOrder).toBe(1)
    expect(byName.get('Décoration')?.sortOrder).toBe(2)
  })

  it('refuse une création invalide sans rien persister', async () => {
    const { result } = renderHook(() => useCategories(service))
    await waitFor(() => expect(result.current.state.status).toBe('empty'))

    let actionResult: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
    await act(async () => {
      actionResult = await result.current.createCategory({ name: 'x' })
    })

    expect(actionResult?.ok).toBe(false)
    if (actionResult?.ok) throw new Error('La création aurait dû être refusée.')
    expect(actionResult.issues).toEqual([
      expect.objectContaining({ path: 'name', code: 'too_short' }),
    ])
    await expect(db.categories.count()).resolves.toBe(0)
    expect(result.current.state).toEqual({ status: 'empty' })
  })
})