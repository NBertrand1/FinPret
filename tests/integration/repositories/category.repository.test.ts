import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Budget } from '../../../src/types/budget'
import type { Category } from '../../../src/types/category'
import type { ChecklistTask } from '../../../src/types/checklist-task'
import type { Expense } from '../../../src/types/expense'
import { createEntityId } from '../../../src/types/ids'
import { parseCurrencyCode } from '../../../src/utils/currency'

// Isolate the singleton database in a fresh in-memory IndexedDB registry.
Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const [{ db }, { CategoryRepository }] = await Promise.all([
  import('../../../src/db/database'),
  import('../../../src/repositories/category.repository'),
])

const repository = new CategoryRepository()
const currency = parseCurrencyCode('XAF')
const createdAt = '2026-01-01T00:00:00Z'
const updatedAt = '2026-01-02T00:00:00Z'

function makeCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: createEntityId<'Category'>(),
    name: 'Cadeaux',
    sortOrder: 0,
    createdAt,
    updatedAt,
    ...overrides,
  }
}

function makeBudget(category: Category): Budget {
  return {
    id: createEntityId<'Budget'>(),
    seasonYear: 2026,
    total: { amountMinor: 100_000, currency },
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
    amount: { amountMinor: 2_500, currency },
    spentOn: '2026-12-24',
    createdAt,
    updatedAt,
  }
}

function makeTask(category: Category): ChecklistTask {
  return {
    id: createEntityId<'ChecklistTask'>(),
    title: 'Préparer les cadeaux',
    categoryId: category.id,
    sortOrder: 0,
    isCompleted: false,
    createdAt,
    updatedAt,
  }
}

async function clearTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.budgets, db.categories, db.expenses, db.checklistTasks, db.settings],
    async () => {
      await db.budgets.clear()
      await db.categories.clear()
      await db.expenses.clear()
      await db.checklistTasks.clear()
      await db.settings.clear()
    },
  )
}

describe('CategoryRepository avec IndexedDB simulé', () => {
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

  it('retourne toutes les catégories, y compris les catégories archivées', async () => {
    const active = makeCategory()
    const archived = makeCategory({
      name: 'Repas',
      archivedAt: '2026-02-01T00:00:00Z',
    })
    await db.categories.bulkAdd([active, archived])

    await expect(repository.getAll()).resolves.toEqual(expect.arrayContaining([active, archived]))
  })

  it('retourne une catégorie par identifiant ou undefined si elle est absente', async () => {
    const category = makeCategory()
    await db.categories.add(category)

    await expect(repository.getById(category.id)).resolves.toEqual(category)
    await expect(repository.getById(createEntityId<'Category'>())).resolves.toBeUndefined()
  })

  it('recherche une catégorie par UUID sans tenir compte de la casse', async () => {
    const category = makeCategory({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })
    await db.categories.add(category)

    await expect(repository.getById(category.id.toUpperCase() as Category['id'])).resolves.toEqual(category)
  })

  it('crée une catégorie valide', async () => {
    const category = makeCategory()

    await expect(repository.create(category)).resolves.toEqual({ valid: true, value: category })
    await expect(db.categories.get(category.id)).resolves.toEqual(category)
  })

  it('refuse une création invalide sans persister la catégorie', async () => {
    const category = makeCategory({ name: 'x' })

    const result = await repository.create(category)

    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.issues).toContainEqual(expect.objectContaining({ path: 'name', code: 'too_short' }))
    await expect(db.categories.get(category.id)).resolves.toBeUndefined()
  })

  it('ne remplace pas une catégorie existante lors de la création', async () => {
    const existing = makeCategory()
    await db.categories.add(existing)
    const replacement = { ...existing, name: 'Nom remplacé' }

    const result = await repository.create(replacement)

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })] })
    await expect(db.categories.get(existing.id)).resolves.toEqual(existing)
  })

  it('refuse une création avec un ID équivalent sans tenir compte de la casse', async () => {
    const existing = makeCategory({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })
    await db.categories.add(existing)
    const duplicate = { ...makeCategory(), id: existing.id.toUpperCase() as Category['id'] }

    const result = await repository.create(duplicate)

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })] })
    expect(await db.categories.count()).toBe(1)
    await expect(db.categories.get(existing.id)).resolves.toEqual(existing)
  })

  it('met à jour une catégorie existante', async () => {
    const category = makeCategory()
    await db.categories.add(category)
    const updated = { ...category, name: 'Repas', updatedAt: '2026-01-03T00:00:00Z' }

    await expect(repository.update(category.id, updated)).resolves.toEqual({ valid: true, value: updated })
    await expect(db.categories.get(category.id)).resolves.toEqual(updated)
  })

  it('refuse de mettre à jour une catégorie inexistante', async () => {
    const missing = makeCategory()
    const result = await repository.update(missing.id, missing)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })],
    })
    expect(await db.categories.count()).toBe(0)
  })

  it('refuse les données d’une autre catégorie et préserve les deux enregistrements', async () => {
    const categoryA = makeCategory()
    const categoryB = makeCategory({ name: 'Repas' })
    await db.categories.bulkAdd([categoryA, categoryB])

    const result = await repository.update(categoryA.id, { ...categoryB, name: 'Tentative' })

    expect(result).toEqual({ valid: false, issues: [expect.objectContaining({ path: 'id', code: 'invalid_value' })] })
    await expect(db.categories.get(categoryA.id)).resolves.toEqual(categoryA)
    await expect(db.categories.get(categoryB.id)).resolves.toEqual(categoryB)
    expect(await db.categories.count()).toBe(2)
  })

  it('accepte une différence de casse sur l’ID et conserve la clé canonique', async () => {
    const category = makeCategory({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })
    await db.categories.add(category)
    const uppercaseId = category.id.toUpperCase() as Category['id']
    const updated = { ...category, id: uppercaseId, name: 'Repas' }

    const result = await repository.update(uppercaseId, updated)

    const canonical = { ...updated, id: category.id }
    expect(result).toEqual({ valid: true, value: canonical })
    await expect(db.categories.get(category.id)).resolves.toEqual(canonical)
    await expect(db.categories.get(uppercaseId)).resolves.toBeUndefined()
    expect(await db.categories.count()).toBe(1)
  })

  it('refuse d’ajouter archivedAt via update sur une catégorie active', async () => {
    const active = makeCategory()
    await db.categories.add(active)
    const attempted = { ...active, archivedAt: '2026-02-01T00:00:00Z' }

    const result = await repository.update(active.id, attempted)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'archivedAt', code: 'invalid_value' })],
    })
    await expect(db.categories.get(active.id)).resolves.toEqual(active)
  })

  it('refuse de retirer archivedAt via update sur une catégorie archivée', async () => {
    const archived = makeCategory({ archivedAt: '2026-02-01T00:00:00Z' })
    await db.categories.add(archived)
    const attempted: Category = { ...archived, updatedAt: '2026-03-01T00:00:00Z' }
    delete attempted.archivedAt

    const result = await repository.update(archived.id, attempted)

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'archivedAt', code: 'invalid_value' })],
    })
    await expect(db.categories.get(archived.id)).resolves.toEqual(archived)
  })

  it('archive une catégorie sans la supprimer', async () => {
    const category = makeCategory()
    await db.categories.add(category)
    const timestamp = '2026-02-01T00:00:00Z'

    const result = await repository.archive(category.id, timestamp)

    expect(result).toEqual({
      valid: true,
      value: { ...category, archivedAt: timestamp, updatedAt: timestamp },
    })
    expect(await db.categories.count()).toBe(1)
    expect(await db.categories.get(category.id)).toMatchObject({ archivedAt: timestamp, updatedAt: timestamp })
  })

  it('ne modifie pas updatedAt lors d’un archivage répété', async () => {
    const category = makeCategory({ archivedAt: '2026-02-01T00:00:00Z' })
    await db.categories.add(category)

    await expect(repository.archive(category.id, '2026-03-01T00:00:00Z'))
      .resolves.toEqual({ valid: true, value: category })
    await expect(db.categories.get(category.id)).resolves.toEqual(category)
  })

  it('archive avec un UUID de casse différente en conservant la clé canonique', async () => {
    const category = makeCategory({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })
    await db.categories.add(category)
    const uppercaseId = category.id.toUpperCase() as Category['id']
    const timestamp = '2026-02-01T00:00:00Z'

    const result = await repository.archive(uppercaseId, timestamp)
    const archived = { ...category, archivedAt: timestamp, updatedAt: timestamp }

    expect(result).toEqual({ valid: true, value: archived })
    await expect(db.categories.get(category.id)).resolves.toEqual(archived)
    await expect(db.categories.get(uppercaseId)).resolves.toBeUndefined()
    expect(await db.categories.count()).toBe(1)
  })

  it('refuse archive sur une catégorie déjà archivée mais corrompue', async () => {
    const corrupt = makeCategory({ name: 'x', archivedAt: '2026-01-02T00:00:00Z' })
    await db.categories.add(corrupt)

    const result = await repository.archive(corrupt.id, '2026-02-01T00:00:00Z')

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'name', code: 'too_short' })],
    })
    await expect(db.categories.get(corrupt.id)).resolves.toEqual(corrupt)
  })

  it('restaure une catégorie archivée et retire archivedAt', async () => {
    const category = makeCategory({ archivedAt: '2026-02-01T00:00:00Z' })
    await db.categories.add(category)
    const timestamp = '2026-03-01T00:00:00Z'

    const result = await repository.restore(category.id, timestamp)

    expect(result.valid).toBe(true)
    if (result.valid) {
      expect(result.value).toEqual({
        id: category.id,
        name: category.name,
        sortOrder: category.sortOrder,
        createdAt: category.createdAt,
        updatedAt: timestamp,
      })
      expect('archivedAt' in result.value).toBe(false)
    }
    const restored = await db.categories.get(category.id)
    expect(restored).toBeDefined()
    expect(restored && 'archivedAt' in restored).toBe(false)
    expect(restored?.updatedAt).toBe(timestamp)
  })

  it('ne modifie pas updatedAt lors de la restauration répétée', async () => {
    const category = makeCategory()
    await db.categories.add(category)

    await expect(repository.restore(category.id, '2026-03-01T00:00:00Z'))
      .resolves.toEqual({ valid: true, value: category })
    await expect(db.categories.get(category.id)).resolves.toEqual(category)
  })

  it('restaure avec un UUID de casse différente en conservant la clé canonique', async () => {
    const category = makeCategory({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      archivedAt: '2026-02-01T00:00:00Z',
    })
    await db.categories.add(category)
    const uppercaseId = category.id.toUpperCase() as Category['id']
    const timestamp = '2026-03-01T00:00:00Z'

    const result = await repository.restore(uppercaseId, timestamp)
    const restored: Category = { ...category, updatedAt: timestamp }
    delete restored.archivedAt

    expect(result).toEqual({ valid: true, value: restored })
    await expect(db.categories.get(category.id)).resolves.toEqual(restored)
    await expect(db.categories.get(uppercaseId)).resolves.toBeUndefined()
    expect(await db.categories.count()).toBe(1)
  })

  it('refuse restore sur une catégorie active mais corrompue', async () => {
    const corrupt = makeCategory({ name: 'x' })
    await db.categories.add(corrupt)

    const result = await repository.restore(corrupt.id, '2026-02-01T00:00:00Z')

    expect(result).toEqual({
      valid: false,
      issues: [expect.objectContaining({ path: 'name', code: 'too_short' })],
    })
    await expect(db.categories.get(corrupt.id)).resolves.toEqual(corrupt)
  })

  it.each([
    ['not-a-timestamp', 'invalid_timestamp'],
    ['2025-12-31T23:59:59Z', 'invalid_value'],
  ] as const)(
    'refuse pour archive et restore un timestamp invalide ou antérieur à la création (%s)',
    async (timestamp, code) => {
      const active = makeCategory()
      const archived = makeCategory({ archivedAt: '2026-02-01T00:00:00Z' })
      await db.categories.bulkAdd([active, archived])

      const archiveResult = await repository.archive(active.id, timestamp)
      const restoreResult = await repository.restore(archived.id, timestamp)

      expect(archiveResult.valid).toBe(false)
      expect(restoreResult.valid).toBe(false)
      if (!archiveResult.valid) {
        expect(archiveResult.issues).toContainEqual(expect.objectContaining({ code }))
      }
      if (!restoreResult.valid) {
        expect(restoreResult.issues).toContainEqual(expect.objectContaining({ code }))
      }
      await expect(db.categories.get(active.id)).resolves.toEqual(active)
      await expect(db.categories.get(archived.id)).resolves.toEqual(archived)
    },
  )

  it('retourne une erreur si archive ou restore cible une catégorie absente', async () => {
    const id = createEntityId<'Category'>()

    const archived = await repository.archive(id, '2026-02-01T00:00:00Z')
    const restored = await repository.restore(id, '2026-02-01T00:00:00Z')

    expect(archived.valid).toBe(false)
    expect(restored.valid).toBe(false)
    if (!archived.valid) expect(archived.issues).toContainEqual(expect.objectContaining({ path: 'id', code: 'invalid_value' }))
    if (!restored.valid) expect(restored.issues).toContainEqual(expect.objectContaining({ path: 'id', code: 'invalid_value' }))
  })

  it('préserve les références historiques lors de l’archivage', async () => {
    const category = makeCategory()
    const budget = makeBudget(category)
    const expense = makeExpense(budget, category)
    const task = makeTask(category)
    await db.transaction('rw', [db.categories, db.budgets, db.expenses, db.checklistTasks], async () => {
      await db.categories.add(category)
      await db.budgets.add(budget)
      await db.expenses.add(expense)
      await db.checklistTasks.add(task)
    })

    const result = await repository.archive(category.id, '2026-02-01T00:00:00Z')

    expect(result.valid).toBe(true)
    await expect(db.budgets.get(budget.id)).resolves.toEqual(budget)
    await expect(db.expenses.get(expense.id)).resolves.toEqual(expense)
    await expect(db.checklistTasks.get(task.id)).resolves.toEqual(task)
    expect(await db.categories.get(category.id)).toMatchObject({ archivedAt: '2026-02-01T00:00:00Z' })
  })
})
