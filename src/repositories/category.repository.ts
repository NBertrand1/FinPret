import type { Category } from '../types/category'
import type { CategoryId } from '../types/ids'
import { db } from '../db/database'
import { validateCategory } from '../validators/category'
import {
  validationFailure,
  validationSuccess,
  type ValidationIssue,
  type ValidationResult,
} from '../utils/validation'

function missingCategory(): ValidationResult<Category> {
  const issue: ValidationIssue = {
    path: 'id',
    code: 'invalid_value',
    message: 'La catégorie demandée n’existe pas.',
  }
  return validationFailure([issue])
}

function normalizeUuid(id: string): string {
  return id.toLowerCase()
}

async function findCategoryById(id: CategoryId): Promise<Category | undefined> {
  const exactMatch = await db.categories.get(id)
  if (exactMatch) return exactMatch

  const normalizedId = normalizeUuid(id)
  return (await db.categories.toArray()).find((category) => normalizeUuid(category.id) === normalizedId)
}

function invalidCategoryId(message: string): ValidationResult<Category> {
  return validationFailure([{
    path: 'id',
    code: 'invalid_value',
    message,
  }])
}

/** Persists and retrieves categories without coupling the data layer to React. */
export class CategoryRepository {
  getAll(): Promise<Category[]> {
    return db.categories.toArray()
  }

  getById(id: CategoryId): Promise<Category | undefined> {
    return findCategoryById(id)
  }

  create(category: Category): Promise<ValidationResult<Category>> {
    return db.transaction('rw', db.categories, async () => {
      const result = validateCategory(category)
      if (!result.valid) return result

      const existing = (await db.categories.toArray()).some(
        (candidate) => normalizeUuid(candidate.id) === normalizeUuid(category.id),
      )
      if (existing) return invalidCategoryId('Une catégorie avec cet identifiant existe déjà.')

      await db.categories.add(category)
      return validationSuccess(category)
    })
  }

  update(id: CategoryId, category: Category): Promise<ValidationResult<Category>> {
    return db.transaction('rw', db.categories, async () => {
      const exactMatch = await db.categories.get(id)
      const existing = exactMatch ?? (await db.categories.toArray()).find(
        (candidate) => normalizeUuid(candidate.id) === normalizeUuid(id),
      )
      if (!existing) return missingCategory()

      if (normalizeUuid(category.id) !== normalizeUuid(id)) {
        return invalidCategoryId('L’identifiant de la catégorie ne peut pas être modifié.')
      }

      if (Object.hasOwn(existing, 'archivedAt') !== Object.hasOwn(category, 'archivedAt')) {
        return validationFailure([{
          path: 'archivedAt',
          code: 'invalid_value',
          message: 'Le statut d’archivage doit être modifié avec archive() ou restore().',
        }])
      }

      const updatedCategory = category.id === existing.id ? category : { ...category, id: existing.id }
      const result = validateCategory(updatedCategory)
      if (!result.valid) return result

      await db.categories.put(updatedCategory)
      return validationSuccess(updatedCategory)
    })
  }

  archive(id: CategoryId, timestamp: string): Promise<ValidationResult<Category>> {
    return db.transaction('rw', db.categories, async () => {
      const category = await findCategoryById(id)
      if (!category) return missingCategory()

      const existingValidation = validateCategory(category)
      if (!existingValidation.valid) return existingValidation
      if (category.archivedAt !== undefined) return validationSuccess(category)

      const archived: Category = { ...category, archivedAt: timestamp, updatedAt: timestamp }
      const result = validateCategory(archived)
      if (!result.valid) return result

      await db.categories.put(archived)
      return validationSuccess(archived)
    })
  }

  restore(id: CategoryId, timestamp: string): Promise<ValidationResult<Category>> {
    return db.transaction('rw', db.categories, async () => {
      const category = await findCategoryById(id)
      if (!category) return missingCategory()

      const existingValidation = validateCategory(category)
      if (!existingValidation.valid) return existingValidation
      if (category.archivedAt === undefined) return validationSuccess(category)

      const restored: Category = { ...category, updatedAt: timestamp }
      delete restored.archivedAt
      const result = validateCategory(restored)
      if (!result.valid) return result

      await db.categories.put(restored)
      return validationSuccess(restored)
    })
  }
}
