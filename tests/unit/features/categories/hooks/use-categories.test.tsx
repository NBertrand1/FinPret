// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../../../../../src/types/category'
import { createEntityId } from '../../../../../src/types/ids'
import type { ValidationResult } from '../../../../../src/utils/validation'
import {
  useCategories,
  type CategoriesService,
} from '../../../../../src/features/categories/hooks/use-categories'

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const READ_ERROR = 'Les catégories enregistrées n’ont pas pu être lues. Vous pouvez réessayer.'
const WRITE_ERROR = 'La catégorie n’a pas pu être enregistrée. Vous pouvez réessayer.'
const PREPARATION_ERROR =
  'Les catégories n’ont pas pu être consultées. La création n’a pas été effectuée. Vous pouvez réessayer.'

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function makeArchivedCategory(overrides: Partial<Category> = {}): Category {
  return makeCategory({
    archivedAt: '2026-01-02T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    ...overrides,
  })
}

function deferred<T>() {
  let resolvePromise: (value: T) => void = () => {
    throw new Error('La promesse différée n’a pas été initialisée.')
  }
  let rejectPromise: (reason?: unknown) => void = () => {
    throw new Error('La promesse différée n’a pas été initialisée.')
  }
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve
    rejectPromise = reject
  })
  return { promise, resolve: resolvePromise, reject: rejectPromise }
}

function makeService(): CategoriesService {
  return {
    getAll: vi.fn<CategoriesService['getAll']>(async () => []),
    getById: vi.fn<CategoriesService['getById']>(async () => undefined),
    create: vi.fn<CategoriesService['create']>(async (category) => ({
      valid: true,
      value: category,
    })),
    update: vi.fn<CategoriesService['update']>(async (_id, category) => ({
      valid: true,
      value: category,
    })),
    archive: vi.fn<CategoriesService['archive']>(async (id, timestamp) => ({
      valid: true,
      value: makeArchivedCategory({ id, archivedAt: timestamp, updatedAt: timestamp }),
    })),
    restore: vi.fn<CategoriesService['restore']>(async (id, timestamp) => ({
      valid: true,
      value: makeCategory({ id, updatedAt: timestamp }),
    })),
  }
}

function validationFailureFor(issues: ValidationResult<Category> extends { issues: infer I } ? I : never): ValidationResult<Category> {
  return { valid: false, issues } as ValidationResult<Category>
}

describe('useCategories', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  describe('chargement', () => {
    it('commence en loading et n’écrit rien au montage', async () => {
      const service = makeService()
      const pending = deferred<Category[]>()
      vi.mocked(service.getAll).mockReturnValue(pending.promise)

      const { result } = renderHook(() => useCategories(service))

      expect(result.current.state).toEqual({ status: 'loading' })
      expect(result.current.writeState).toEqual({ status: 'idle' })
      expect(service.getAll).toHaveBeenCalledTimes(1)
      expect(service.create).not.toHaveBeenCalled()
      expect(service.update).not.toHaveBeenCalled()
      expect(service.archive).not.toHaveBeenCalled()
      expect(service.restore).not.toHaveBeenCalled()

      await act(async () => {
        pending.resolve([])
      })
      expect(result.current.state).toEqual({ status: 'empty' })
    })

    it('expose les catégories actives triées par sortOrder', async () => {
      const service = makeService()
      const second = makeCategory({ name: 'Repas', sortOrder: 2 })
      const first = makeCategory({ name: 'Cadeaux', sortOrder: 1 })
      vi.mocked(service.getAll).mockResolvedValue([second, first])

      const { result } = renderHook(() => useCategories(service))

      await waitFor(() => expect(result.current.state.status).toBe('ready'))
      expect(result.current.state).toEqual({
        status: 'ready',
        data: { active: [first, second], archived: [] },
        refreshing: false,
        refreshWarning: false,
      })
    })

    it('distingue actives et archivées sans exclure les archivées', async () => {
      const service = makeService()
      const active = makeCategory()
      const archived = makeArchivedCategory({ name: 'Ancienne' })
      vi.mocked(service.getAll).mockResolvedValue([archived, active])

      const { result } = renderHook(() => useCategories(service))

      await waitFor(() => expect(result.current.state.status).toBe('ready'))
      expect(result.current.state).toMatchObject({
        status: 'ready',
        data: { active: [active], archived: [archived] },
      })
    })

    it('représente l’absence totale de catégories par empty', async () => {
      const service = makeService()
      vi.mocked(service.getAll).mockResolvedValue([])

      const { result } = renderHook(() => useCategories(service))

      await waitFor(() => expect(result.current.state.status).toBe('empty'))
    })

    it('reste en ready quand seules des catégories archivées existent', async () => {
      const service = makeService()
      const archived = makeArchivedCategory()
      vi.mocked(service.getAll).mockResolvedValue([archived])

      const { result } = renderHook(() => useCategories(service))

      await waitFor(() => expect(result.current.state.status).toBe('ready'))
      expect(result.current.state).toMatchObject({
        status: 'ready',
        data: { active: [], archived: [archived] },
      })
    })

    it('traduit une erreur technique de lecture en message générique', async () => {
      const service = makeService()
      vi.mocked(service.getAll).mockRejectedValue(new Error('DexieError: base fermée'))

      const { result } = renderHook(() => useCategories(service))

      await waitFor(() =>
        expect(result.current.state).toEqual({ status: 'error', message: READ_ERROR }),
      )
    })

    it('recharge explicitement les données avec refreshing', async () => {
      const service = makeService()
      const first = makeCategory({ name: 'Cadeaux' })
      const second = makeCategory({ name: 'Repas', sortOrder: 1 })
      vi.mocked(service.getAll).mockResolvedValueOnce([first])

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      const pending = deferred<Category[]>()
      vi.mocked(service.getAll).mockReturnValueOnce(pending.promise)

      let reloadPromise: Promise<boolean> | undefined
      act(() => {
        reloadPromise = result.current.reload()
      })
      expect(result.current.state).toMatchObject({ status: 'ready', refreshing: true })

      await act(async () => {
        pending.resolve([first, second])
      })
      await expect(reloadPromise).resolves.toBe(true)
      expect(result.current.state).toMatchObject({
        status: 'ready',
        refreshing: false,
        refreshWarning: false,
        data: { active: [first, second] },
      })
    })
  })

  describe('création', () => {
    it('crée une catégorie avec identifiant, timestamps et sortOrder initial', async () => {
      const service = makeService()
      vi.mocked(service.getAll).mockResolvedValue([])

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('empty'))

      let actionResult: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.createCategory({ name: 'Cadeaux' })
      })

      expect(service.create).toHaveBeenCalledTimes(1)
      const created = vi.mocked(service.create).mock.calls[0]?.[0] as Category
      expect(created.id).toMatch(UUID_V4)
      expect(created.name).toBe('Cadeaux')
      expect(created.sortOrder).toBe(0)
      expect(created.createdAt).toMatch(ISO_TIMESTAMP)
      expect(created.updatedAt).toBe(created.createdAt)
      expect(created).not.toHaveProperty('archivedAt')
      expect(actionResult).toEqual({ ok: true, value: created, refreshed: true })
      expect(result.current.writeState).toEqual({ status: 'idle' })
    })

    it('calcule le prochain sortOrder au-delà du maximum, archivées comprises', async () => {
      const service = makeService()
      const existing = [
        makeCategory({ sortOrder: 0 }),
        makeCategory({ sortOrder: 2 }),
        makeArchivedCategory({ sortOrder: 5 }),
      ]
      vi.mocked(service.getAll).mockResolvedValue(existing)

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      await act(async () => {
        await result.current.createCategory({ name: 'Nouvelle' })
      })

      const created = vi.mocked(service.create).mock.calls[0]?.[0] as Category
      expect(created.sortOrder).toBe(6)
    })

    it('propage un refus de validation sans recharger', async () => {
      const service = makeService()
      const issues = [{ path: 'name', code: 'too_short' as const, message: 'Nom trop court.' }]
      vi.mocked(service.getAll).mockResolvedValue([])
      vi.mocked(service.create).mockResolvedValue(validationFailureFor(issues))

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('empty'))
      const getAllCallsBefore = vi.mocked(service.getAll).mock.calls.length

      let actionResult: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.createCategory({ name: 'x' })
      })

      expect(actionResult).toEqual({ ok: false, issues })
      expect(result.current.writeState).toEqual({ status: 'validationError', issues })
      // Seul l’appel de préparation (calcul du sortOrder) a lu ; aucun rechargement.
      expect(vi.mocked(service.getAll).mock.calls.length).toBe(getAllCallsBefore + 1)
      expect(result.current.state).toEqual({ status: 'empty' })
    })

    it('traduit une erreur technique d’écriture en message générique', async () => {
      const service = makeService()
      vi.mocked(service.getAll).mockResolvedValue([])
      vi.mocked(service.create).mockRejectedValue(new Error('QuotaExceededError'))

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('empty'))

      let actionResult: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.createCategory({ name: 'Cadeaux' })
      })

      expect(actionResult).toEqual({ ok: false, message: WRITE_ERROR })
      expect(result.current.writeState).toEqual({ status: 'error', message: WRITE_ERROR })
    })

    it('signale un échec de préparation sans tenter l’écriture, puis réussit après rétablissement', async () => {
      const service = makeService()
      vi.mocked(service.getAll).mockResolvedValue([])

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('empty'))

      vi.mocked(service.getAll).mockRejectedValueOnce(new Error('DexieError: lecture impossible'))

      let failed: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
      await act(async () => {
        failed = await result.current.createCategory({ name: 'Cadeaux' })
      })

      expect(failed).toEqual({ ok: false, stage: 'preparation', message: PREPARATION_ERROR })
      expect(service.create).not.toHaveBeenCalled()
      expect(result.current.writeState).toEqual({ status: 'error', message: PREPARATION_ERROR })
      expect(result.current.state).toEqual({ status: 'empty' })

      // Service rétabli : le verrou est libéré et une nouvelle tentative réussit.
      let retried: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
      await act(async () => {
        retried = await result.current.createCategory({ name: 'Cadeaux' })
      })

      expect(retried).toMatchObject({ ok: true, refreshed: true })
      expect(service.create).toHaveBeenCalledTimes(1)
      expect(result.current.writeState).toEqual({ status: 'idle' })
    })
  })

  describe('modification', () => {
    it('préserve identifiant, createdAt et archivedAt en mettant à jour updatedAt', async () => {
      const service = makeService()
      const existing = makeArchivedCategory({ name: 'Ancien nom' })
      vi.mocked(service.getAll).mockResolvedValue([existing])
      vi.mocked(service.getById).mockResolvedValue(existing)

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      let actionResult: Awaited<ReturnType<typeof result.current.updateCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.updateCategory(existing.id, { name: 'Nouveau nom' })
      })

      const updated = vi.mocked(service.update).mock.calls[0]?.[1] as Category
      expect(updated.id).toBe(existing.id)
      expect(updated.createdAt).toBe(existing.createdAt)
      expect(updated.archivedAt).toBe(existing.archivedAt)
      expect(updated.name).toBe('Nouveau nom')
      expect(updated.sortOrder).toBe(existing.sortOrder)
      expect(updated.updatedAt).toMatch(ISO_TIMESTAMP)
      expect(actionResult?.ok).toBe(true)
    })

    it('applique un sortOrder explicite lorsqu’il est fourni', async () => {
      const service = makeService()
      const existing = makeCategory()
      vi.mocked(service.getAll).mockResolvedValue([existing])
      vi.mocked(service.getById).mockResolvedValue(existing)

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      await act(async () => {
        await result.current.updateCategory(existing.id, { name: 'Cadeaux', sortOrder: 7 })
      })

      const updated = vi.mocked(service.update).mock.calls[0]?.[1] as Category
      expect(updated.sortOrder).toBe(7)
    })

    it('signale une catégorie introuvable sans appeler update', async () => {
      const service = makeService()
      vi.mocked(service.getAll).mockResolvedValue([])
      vi.mocked(service.getById).mockResolvedValue(undefined)

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('empty'))

      let actionResult: Awaited<ReturnType<typeof result.current.updateCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.updateCategory(createEntityId<'Category'>(), {
          name: 'Fantôme',
        })
      })

      expect(actionResult).toEqual({
        ok: false,
        issues: [
          { path: 'id', code: 'invalid_value', message: 'La catégorie demandée n’existe pas.' },
        ],
      })
      expect(service.update).not.toHaveBeenCalled()
    })

    it('propage un refus de validation de modification sans recharger', async () => {
      const service = makeService()
      const existing = makeCategory()
      const issues = [{ path: 'name', code: 'too_short' as const, message: 'Nom trop court.' }]
      vi.mocked(service.getAll).mockResolvedValue([existing])
      vi.mocked(service.getById).mockResolvedValue(existing)
      vi.mocked(service.update).mockResolvedValue(validationFailureFor(issues))

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))
      const getAllCallsBefore = vi.mocked(service.getAll).mock.calls.length

      let actionResult: Awaited<ReturnType<typeof result.current.updateCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.updateCategory(existing.id, { name: 'x' })
      })

      expect(actionResult).toEqual({ ok: false, issues })
      expect(result.current.writeState).toEqual({ status: 'validationError', issues })
      expect(vi.mocked(service.getAll).mock.calls.length).toBe(getAllCallsBefore)
    })

    it('traduit une erreur technique de modification en message générique', async () => {
      const service = makeService()
      const existing = makeCategory()
      vi.mocked(service.getAll).mockResolvedValue([existing])
      vi.mocked(service.getById).mockResolvedValue(existing)
      vi.mocked(service.update).mockRejectedValue(new Error('DexieError'))

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      let actionResult: Awaited<ReturnType<typeof result.current.updateCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.updateCategory(existing.id, { name: 'Nouveau' })
      })

      expect(actionResult).toEqual({ ok: false, message: WRITE_ERROR })
      expect(result.current.writeState).toEqual({ status: 'error', message: WRITE_ERROR })
    })
  })

  describe('archivage et restauration', () => {
    it('archive avec un timestamp généré et actualise les listes', async () => {
      const service = makeService()
      const existing = makeCategory()
      const archived = makeArchivedCategory({ id: existing.id })
      vi.mocked(service.getAll)
        .mockResolvedValueOnce([existing])
        .mockResolvedValue([archived])
      vi.mocked(service.archive).mockResolvedValue({ valid: true, value: archived })

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      let actionResult: Awaited<ReturnType<typeof result.current.archiveCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.archiveCategory(existing.id)
      })

      const archiveCall = vi.mocked(service.archive).mock.calls[0]
      expect(archiveCall?.[0]).toBe(existing.id)
      expect(archiveCall?.[1]).toMatch(ISO_TIMESTAMP)
      expect(actionResult).toEqual({ ok: true, value: archived, refreshed: true })
      expect(result.current.state).toMatchObject({
        status: 'ready',
        data: { active: [], archived: [archived] },
      })
    })

    it('restaure avec un timestamp généré et actualise les listes', async () => {
      const service = makeService()
      const existing = makeArchivedCategory()
      const restored = makeCategory({ id: existing.id })
      vi.mocked(service.getAll)
        .mockResolvedValueOnce([existing])
        .mockResolvedValue([restored])
      vi.mocked(service.restore).mockResolvedValue({ valid: true, value: restored })

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      let actionResult: Awaited<ReturnType<typeof result.current.restoreCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.restoreCategory(existing.id)
      })

      const restoreCall = vi.mocked(service.restore).mock.calls[0]
      expect(restoreCall?.[0]).toBe(existing.id)
      expect(restoreCall?.[1]).toMatch(ISO_TIMESTAMP)
      expect(actionResult).toEqual({ ok: true, value: restored, refreshed: true })
      expect(result.current.state).toMatchObject({
        status: 'ready',
        data: { active: [restored], archived: [] },
      })
    })

    it('accepte le résultat idempotent du service pour un archivage déjà effectif', async () => {
      const service = makeService()
      const existing = makeArchivedCategory()
      vi.mocked(service.getAll).mockResolvedValue([existing])
      vi.mocked(service.archive).mockResolvedValue({ valid: true, value: existing })

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      let actionResult: Awaited<ReturnType<typeof result.current.archiveCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.archiveCategory(existing.id)
      })

      expect(actionResult).toEqual({ ok: true, value: existing, refreshed: true })
    })
  })

  describe('concurrence et cycle de vie', () => {
    it('ignore une réponse de rechargement obsolète arrivée après la récente', async () => {
      const service = makeService()
      const initial = makeCategory({ name: 'Initiale' })
      const recent = makeCategory({ name: 'Récente', sortOrder: 1 })
      const stale = makeCategory({ name: 'Obsolète', sortOrder: 2 })
      vi.mocked(service.getAll).mockResolvedValueOnce([initial])

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      const firstPending = deferred<Category[]>()
      const secondPending = deferred<Category[]>()
      vi.mocked(service.getAll)
        .mockReturnValueOnce(firstPending.promise)
        .mockReturnValueOnce(secondPending.promise)

      let firstReload: Promise<boolean> | undefined
      let secondReload: Promise<boolean> | undefined
      act(() => {
        firstReload = result.current.reload()
        secondReload = result.current.reload()
      })

      await act(async () => {
        secondPending.resolve([recent])
      })
      await expect(secondReload).resolves.toBe(true)
      expect(result.current.state).toMatchObject({ status: 'ready', data: { active: [recent] } })

      await act(async () => {
        firstPending.resolve([stale])
      })
      await expect(firstReload).resolves.toBe(false)
      expect(result.current.state).toMatchObject({ status: 'ready', data: { active: [recent] } })
    })

    it('ne met pas à jour l’état après démontage pendant une lecture', async () => {
      const service = makeService()
      const pending = deferred<Category[]>()
      vi.mocked(service.getAll).mockReturnValue(pending.promise)

      const { result, unmount } = renderHook(() => useCategories(service))
      expect(result.current.state).toEqual({ status: 'loading' })

      unmount()
      await act(async () => {
        pending.resolve([makeCategory()])
      })

      expect(result.current.state).toEqual({ status: 'loading' })
    })

    it('ne met pas à jour l’état après démontage pendant une écriture', async () => {
      const service = makeService()
      vi.mocked(service.getAll).mockResolvedValue([])
      const pendingCreate = deferred<ValidationResult<Category>>()
      vi.mocked(service.create).mockReturnValue(pendingCreate.promise)

      const { result, unmount } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('empty'))

      let actionPromise: Promise<Awaited<ReturnType<typeof result.current.createCategory>>> | undefined
      act(() => {
        actionPromise = result.current.createCategory({ name: 'Cadeaux' })
      })
      expect(result.current.writeState).toEqual({ status: 'saving' })

      unmount()
      const created = makeCategory()
      await act(async () => {
        pendingCreate.resolve({ valid: true, value: created })
      })

      await expect(actionPromise).resolves.toEqual({ ok: true, value: created, refreshed: false })
      expect(result.current.writeState).toEqual({ status: 'saving' })
    })

    it('refuse une seconde écriture pendant saving sans appeler le service', async () => {
      const service = makeService()
      const existing = makeCategory()
      vi.mocked(service.getAll).mockResolvedValue([existing])
      const pendingCreate = deferred<ValidationResult<Category>>()
      vi.mocked(service.create).mockReturnValue(pendingCreate.promise)

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      let firstWrite: Promise<Awaited<ReturnType<typeof result.current.createCategory>>> | undefined
      act(() => {
        firstWrite = result.current.createCategory({ name: 'Nouvelle' })
      })
      expect(result.current.writeState).toEqual({ status: 'saving' })

      let secondResult: Awaited<ReturnType<typeof result.current.archiveCategory>> | undefined
      await act(async () => {
        secondResult = await result.current.archiveCategory(existing.id)
      })
      expect(secondResult).toEqual({ ok: false, message: 'Une opération est déjà en cours.' })
      expect(service.archive).not.toHaveBeenCalled()

      const created = makeCategory({ name: 'Nouvelle', sortOrder: 1 })
      await act(async () => {
        pendingCreate.resolve({ valid: true, value: created })
      })
      await expect(firstWrite).resolves.toMatchObject({ ok: true, refreshed: true })
      expect(result.current.writeState).toEqual({ status: 'idle' })
    })

    it('conserve la réussite d’écriture quand l’actualisation échoue, puis permet reload', async () => {
      const service = makeService()
      const existing = makeCategory({ name: 'Cadeaux' })
      const created = makeCategory({ name: 'Repas', sortOrder: 1 })
      vi.mocked(service.getAll).mockResolvedValueOnce([existing])
      vi.mocked(service.create).mockResolvedValue({ valid: true, value: created })

      const { result } = renderHook(() => useCategories(service))
      await waitFor(() => expect(result.current.state.status).toBe('ready'))

      // La lecture de préparation (calcul du sortOrder) réussit, celle de rafraîchissement échoue.
      vi.mocked(service.getAll)
        .mockResolvedValueOnce([existing])
        .mockRejectedValueOnce(new Error('DexieError: lecture impossible'))

      let actionResult: Awaited<ReturnType<typeof result.current.createCategory>> | undefined
      await act(async () => {
        actionResult = await result.current.createCategory({ name: 'Repas' })
      })

      expect(actionResult).toEqual({ ok: true, value: created, refreshed: false })
      expect(result.current.writeState).toEqual({ status: 'idle' })
      expect(result.current.state).toEqual({
        status: 'ready',
        data: { active: [existing], archived: [] },
        refreshing: false,
        refreshWarning: true,
      })

      vi.mocked(service.getAll).mockResolvedValue([existing, created])
      let reloaded: boolean | undefined
      await act(async () => {
        reloaded = await result.current.reload()
      })

      expect(reloaded).toBe(true)
      expect(result.current.state).toEqual({
        status: 'ready',
        data: { active: [existing, created], archived: [] },
        refreshing: false,
        refreshWarning: false,
      })
    })
  })
})