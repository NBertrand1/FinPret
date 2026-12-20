import { useCallback, useEffect, useRef, useState } from 'react'
import { appComposition } from '../../../app/composition'
import type { CategoryService } from '../../../services/category.service'
import type { Category } from '../../../types/category'
import { createEntityId, type CategoryId } from '../../../types/ids'
import {
  validationFailure,
  type ValidationIssue,
  type ValidationResult,
} from '../../../utils/validation'

/** Narrow service surface actually used by {@link useCategories}. */
export type CategoriesService = Pick<
  CategoryService,
  'getAll' | 'getById' | 'create' | 'update' | 'archive' | 'restore'
>

export interface CategoriesData {
  readonly active: readonly Category[]
  readonly archived: readonly Category[]
}

export type CategoriesLoadState =
  | { status: 'loading' }
  | { status: 'empty' }
  | {
      status: 'ready'
      data: CategoriesData
      refreshing: boolean
      /**
       * True when the last refresh failed while previous data stays displayed.
       * Set notably after a successful write whose refresh read failed.
       */
      refreshWarning: boolean
    }
  | { status: 'error'; message: string }

export type CategoriesWriteState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'validationError'; issues: ValidationIssue[] }
  | { status: 'error'; message: string }

/**
 * Outcome of a write action. `refreshed` is false when the write succeeded
 * but the following read failed: the write must not be retried blindly.
 * `stage: 'preparation'` means a read needed before the write failed, so
 * no write was attempted at all.
 */
export type CategoryActionResult =
  | { ok: true; value: Category; refreshed: boolean }
  | { ok: false; issues: ValidationIssue[] }
  | { ok: false; stage: 'preparation'; message: string }
  | { ok: false; message: string }

export interface CreateCategoryInput {
  readonly name: string
}

export interface UpdateCategoryInput {
  readonly name: string
  readonly sortOrder?: number
}

export interface UseCategories {
  readonly state: CategoriesLoadState
  readonly writeState: CategoriesWriteState
  reload: () => Promise<boolean>
  createCategory: (input: CreateCategoryInput) => Promise<CategoryActionResult>
  updateCategory: (id: CategoryId, input: UpdateCategoryInput) => Promise<CategoryActionResult>
  archiveCategory: (id: CategoryId) => Promise<CategoryActionResult>
  restoreCategory: (id: CategoryId) => Promise<CategoryActionResult>
}

const READ_ERROR_MESSAGE = 'Les catégories enregistrées n’ont pas pu être lues. Vous pouvez réessayer.'
const WRITE_ERROR_MESSAGE = 'La catégorie n’a pas pu être enregistrée. Vous pouvez réessayer.'
const PREPARATION_ERROR_MESSAGE =
  'Les catégories n’ont pas pu être consultées. La création n’a pas été effectuée. Vous pouvez réessayer.'
const BUSY_MESSAGE = 'Une opération est déjà en cours.'

/** Internal marker: a read required before writing failed; no write was attempted. */
class PreparationReadFailure extends Error {}

function bySortOrder(left: Category, right: Category): number {
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder
  if (left.createdAt !== right.createdAt) return left.createdAt < right.createdAt ? -1 : 1
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
}

function toLoadState(categories: readonly Category[]): CategoriesLoadState {
  if (categories.length === 0) return { status: 'empty' }

  const active: Category[] = []
  const archived: Category[] = []
  for (const category of categories) {
    if (category.archivedAt === undefined) active.push(category)
    else archived.push(category)
  }
  active.sort(bySortOrder)
  archived.sort(bySortOrder)

  return {
    status: 'ready',
    data: { active, archived },
    refreshing: false,
    refreshWarning: false,
  }
}

function nowIsoTimestamp(): string {
  return new Date().toISOString()
}

/**
 * Loads categories and exposes explicit write actions.
 *
 * Reads happen on mount and through `reload()` only; writes happen solely
 * through the returned actions. After a successful write the hook reloads:
 * if that read fails, previous data stays displayed with `refreshWarning`
 * and the action still reports success with `refreshed: false`.
 *
 * `sortOrder` for a new category is computed here as max(existing) + 1 over
 * active and archived categories (0 when none exists). The repository does
 * not guarantee `sortOrder` uniqueness.
 */
export function useCategories(
  categoryService: CategoriesService = appComposition.services.categories,
): UseCategories {
  const [state, setStateInternal] = useState<CategoriesLoadState>({ status: 'loading' })
  const [writeState, setWriteStateInternal] = useState<CategoriesWriteState>({ status: 'idle' })

  const stateRef = useRef<CategoriesLoadState>(state)
  const mountedRef = useRef(true)
  const loadSequenceRef = useRef(0)
  const writeLockRef = useRef(false)

  const applyLoadState = useCallback((next: CategoriesLoadState) => {
    stateRef.current = next
    setStateInternal(next)
  }, [])

  const applyWriteState = useCallback((next: CategoriesWriteState) => {
    setWriteStateInternal(next)
  }, [])

  const load = useCallback(
    async (options: { afterWrite: boolean }): Promise<boolean> => {
      const sequence = ++loadSequenceRef.current
      const prior = stateRef.current

      if (prior.status === 'ready') {
        applyLoadState({ ...prior, refreshing: true })
      } else if (!options.afterWrite) {
        applyLoadState({ status: 'loading' })
      }

      try {
        const categories = await categoryService.getAll()
        if (!mountedRef.current || sequence !== loadSequenceRef.current) return false
        applyLoadState(toLoadState(categories))
        return true
      } catch {
        if (!mountedRef.current || sequence !== loadSequenceRef.current) return false
        if (prior.status === 'ready') {
          applyLoadState({ ...prior, refreshing: false, refreshWarning: true })
        } else {
          applyLoadState({ status: 'error', message: READ_ERROR_MESSAGE })
        }
        return false
      }
    },
    [applyLoadState, categoryService],
  )

  useEffect(() => {
    mountedRef.current = true
    void load({ afterWrite: false })
    return () => {
      mountedRef.current = false
      loadSequenceRef.current += 1
    }
  }, [load])

  const reload = useCallback((): Promise<boolean> => load({ afterWrite: false }), [load])

  const runWrite = useCallback(
    async (
      operation: () => Promise<ValidationResult<Category>>,
    ): Promise<CategoryActionResult> => {
      if (writeLockRef.current) return { ok: false, message: BUSY_MESSAGE }

      writeLockRef.current = true
      if (mountedRef.current) applyWriteState({ status: 'saving' })

      try {
        const result = await operation()

        if (!result.valid) {
          if (mountedRef.current) {
            applyWriteState({ status: 'validationError', issues: result.issues })
          }
          return { ok: false, issues: result.issues }
        }

        const refreshed = await load({ afterWrite: true })
        if (mountedRef.current) applyWriteState({ status: 'idle' })
        return { ok: true, value: result.value, refreshed }
      } catch (error) {
        if (error instanceof PreparationReadFailure) {
          if (mountedRef.current) {
            applyWriteState({ status: 'error', message: PREPARATION_ERROR_MESSAGE })
          }
          return { ok: false, stage: 'preparation', message: PREPARATION_ERROR_MESSAGE }
        }
        if (mountedRef.current) {
          applyWriteState({ status: 'error', message: WRITE_ERROR_MESSAGE })
        }
        return { ok: false, message: WRITE_ERROR_MESSAGE }
      } finally {
        writeLockRef.current = false
      }
    },
    [applyWriteState, load],
  )

  const createCategory = useCallback(
    (input: CreateCategoryInput): Promise<CategoryActionResult> =>
      runWrite(async () => {
        let existing: Category[]
        try {
          existing = await categoryService.getAll()
        } catch {
          throw new PreparationReadFailure()
        }
        const sortOrder =
          existing.reduce((max, category) => Math.max(max, category.sortOrder), -1) + 1
        const timestamp = nowIsoTimestamp()
        const category: Category = {
          id: createEntityId<'Category'>(),
          name: input.name,
          sortOrder,
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        return categoryService.create(category)
      }),
    [categoryService, runWrite],
  )

  const updateCategory = useCallback(
    (id: CategoryId, input: UpdateCategoryInput): Promise<CategoryActionResult> =>
      runWrite(async () => {
        const existing = await categoryService.getById(id)
        if (existing === undefined) {
          return validationFailure<Category>([
            {
              path: 'id',
              code: 'invalid_value',
              message: 'La catégorie demandée n’existe pas.',
            },
          ])
        }

        const updated: Category = {
          ...existing,
          name: input.name,
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          updatedAt: nowIsoTimestamp(),
        }
        return categoryService.update(id, updated)
      }),
    [categoryService, runWrite],
  )

  const archiveCategory = useCallback(
    (id: CategoryId): Promise<CategoryActionResult> =>
      runWrite(() => categoryService.archive(id, nowIsoTimestamp())),
    [categoryService, runWrite],
  )

  const restoreCategory = useCallback(
    (id: CategoryId): Promise<CategoryActionResult> =>
      runWrite(() => categoryService.restore(id, nowIsoTimestamp())),
    [categoryService, runWrite],
  )

  return {
    state,
    writeState,
    reload,
    createCategory,
    updateCategory,
    archiveCategory,
    restoreCategory,
  }
}