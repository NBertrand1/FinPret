import type { Category } from '../types/category'
import type { ChecklistTask } from '../types/checklist-task'
import type { CategoryId, ChecklistTaskId } from '../types/ids'
import { db } from '../db/database'
import { validateChecklistTask } from '../validators/checklist-task'
import { validateNewChecklistTaskRelations } from '../validators/relations'
import {
  validationFailure,
  validationSuccess,
  validateIsoTimestamp,
  type ValidationIssue,
  type ValidationResult,
} from '../utils/validation'

function normalizeUuid(id: string): string {
  return id.toLowerCase()
}

async function findTaskById(id: ChecklistTaskId): Promise<ChecklistTask | undefined> {
  const exactMatch = await db.checklistTasks.get(id)
  if (exactMatch) return exactMatch

  const normalizedId = normalizeUuid(id)
  return (await db.checklistTasks.toArray()).find((task) => normalizeUuid(task.id) === normalizedId)
}

async function findCategoryById(id: CategoryId): Promise<Category | undefined> {
  const exactMatch = await db.categories.get(id)
  if (exactMatch) return exactMatch

  const normalizedId = normalizeUuid(id)
  return (await db.categories.toArray()).find((category) => normalizeUuid(category.id) === normalizedId)
}

function invalidTask(path: string, message: string): ValidationResult<ChecklistTask> {
  const issue: ValidationIssue = { path, code: 'invalid_value', message }
  return validationFailure([issue])
}

function isBefore(left: string, right: string): boolean {
  const leftMilliseconds = Date.parse(left)
  const rightMilliseconds = Date.parse(right)
  if (leftMilliseconds !== rightMilliseconds) return leftMilliseconds < rightMilliseconds

  const leftRemainder = getSubMillisecondFraction(left)
  const rightRemainder = getSubMillisecondFraction(right)
  const length = Math.max(leftRemainder.length, rightRemainder.length)
  for (let index = 0; index < length; index += 1) {
    const leftDigit = leftRemainder[index] ?? '0'
    const rightDigit = rightRemainder[index] ?? '0'
    if (leftDigit !== rightDigit) return leftDigit < rightDigit
  }
  return false
}

function getSubMillisecondFraction(value: string): string {
  return /\.(\d+)(?=Z|[+-]\d{2}:\d{2}$)/.exec(value)?.[1]?.slice(3).replace(/0+$/, '') ?? ''
}

/** Persists preparation tasks with logical deletion and category relation checks. */
export class ChecklistTaskRepository {
  async getAll(): Promise<ChecklistTask[]> {
    return (await db.checklistTasks.toArray()).filter((task) => !Object.hasOwn(task, 'deletedAt'))
  }

  async getById(id: ChecklistTaskId): Promise<ChecklistTask | undefined> {
    return findTaskById(id)
  }

  async getByCategoryId(categoryId: CategoryId): Promise<ChecklistTask[]> {
    const normalizedCategoryId = normalizeUuid(categoryId)
    return (await db.checklistTasks.toArray()).filter(
      (task) =>
        !Object.hasOwn(task, 'deletedAt') &&
        task.categoryId !== undefined &&
        normalizeUuid(task.categoryId) === normalizedCategoryId,
    )
  }

  async getDeleted(): Promise<ChecklistTask[]> {
    return (await db.checklistTasks.toArray()).filter((task) => {
      if (!Object.hasOwn(task, 'deletedAt')) return false
      return validateIsoTimestamp(task.deletedAt).valid
    })
  }

  create(task: ChecklistTask): Promise<ValidationResult<ChecklistTask>> {
    return db.transaction('rw', [db.checklistTasks, db.categories], async () => {
      if (Object.hasOwn(task, 'deletedAt')) {
        return invalidTask('deletedAt', 'Une nouvelle tâche ne peut pas être créée comme supprimée.')
      }

      const validation = validateChecklistTask(task)
      if (!validation.valid) return validation

      const categories = await db.categories.toArray()
      const relationValidation = validateNewChecklistTaskRelations(task, categories)
      if (!relationValidation.valid) return relationValidation

      const duplicateId = (await db.checklistTasks.toArray()).some(
        (existing) => normalizeUuid(existing.id) === normalizeUuid(task.id),
      )
      if (duplicateId) {
        return invalidTask('id', 'Une tâche de préparation avec cet identifiant existe déjà.')
      }

      await db.checklistTasks.add(task)
      return validationSuccess(task)
    })
  }

  update(id: ChecklistTaskId, task: ChecklistTask): Promise<ValidationResult<ChecklistTask>> {
    return db.transaction('rw', [db.checklistTasks, db.categories], async () => {
      const existing = await findTaskById(id)
      if (!existing) return invalidTask('id', 'La tâche à mettre à jour n’existe pas.')

      if (normalizeUuid(task.id) !== normalizeUuid(id)) {
        return invalidTask('id', 'L’identifiant de la tâche ne peut pas être modifié.')
      }
      if (Object.hasOwn(existing, 'deletedAt')) {
        return invalidTask('deletedAt', 'Une tâche supprimée doit être restaurée avant sa modification.')
      }
      if (Object.hasOwn(task, 'deletedAt')) {
        return invalidTask('deletedAt', 'Le statut de suppression doit être modifié avec delete() ou restore().')
      }

      const updatedTask = task.id === existing.id ? task : { ...task, id: existing.id }
      const validation = validateChecklistTask(updatedTask)
      if (!validation.valid) return validation

      if (updatedTask.categoryId !== undefined) {
        const selectedCategory = await findCategoryById(updatedTask.categoryId)
        if (!selectedCategory) {
          return invalidTask('categoryId', 'La tâche doit référencer une catégorie existante.')
        }

        const categoryUnchanged = existing.categoryId !== undefined &&
          normalizeUuid(existing.categoryId) === normalizeUuid(updatedTask.categoryId)
        if (selectedCategory.archivedAt === undefined || !categoryUnchanged) {
          const categories = await db.categories.toArray()
          const relationValidation = validateNewChecklistTaskRelations(updatedTask, categories)
          if (!relationValidation.valid) return relationValidation
        }
      }

      await db.checklistTasks.put(updatedTask)
      return validationSuccess(updatedTask)
    })
  }

  delete(id: ChecklistTaskId, timestamp: string): Promise<ValidationResult<ChecklistTask>> {
    return db.transaction('rw', db.checklistTasks, async () => {
      const timestampValidation = validateIsoTimestampForTask(timestamp)
      if (!timestampValidation.valid) return validationFailure(timestampValidation.issues)

      const existing = await findTaskById(id)
      if (!existing) return invalidTask('id', 'La tâche à supprimer n’existe pas.')
      if (Object.hasOwn(existing, 'deletedAt')) return validationSuccess(existing)

      const existingValidation = validateChecklistTask(existing)
      if (!existingValidation.valid) return existingValidation

      if (isBefore(timestamp, existing.updatedAt)) {
        return invalidTask('timestamp', 'La suppression ne peut pas précéder la dernière mise à jour.')
      }
      if (existing.isCompleted && existing.completedAt !== undefined && isBefore(timestamp, existing.completedAt)) {
        return invalidTask('timestamp', 'La suppression ne peut pas précéder la fin de la tâche.')
      }

      const deleted: ChecklistTask = { ...existing, deletedAt: timestamp, updatedAt: timestamp }
      const validation = validateChecklistTask(deleted)
      if (!validation.valid) return validation

      await db.checklistTasks.put(deleted)
      return validationSuccess(deleted)
    })
  }

  restore(id: ChecklistTaskId, timestamp: string): Promise<ValidationResult<ChecklistTask>> {
    return db.transaction('rw', db.checklistTasks, async () => {
      const timestampValidation = validateIsoTimestampForTask(timestamp)
      if (!timestampValidation.valid) return validationFailure(timestampValidation.issues)

      const existing = await findTaskById(id)
      if (!existing) return invalidTask('id', 'La tâche à restaurer n’existe pas.')
      if (!Object.hasOwn(existing, 'deletedAt')) return validationSuccess(existing)

      const existingValidation = validateChecklistTask(existing)
      if (!existingValidation.valid) return existingValidation
      if (isBefore(timestamp, existing.updatedAt)) {
        return invalidTask('timestamp', 'La restauration ne peut pas précéder la dernière mise à jour.')
      }

      const restored: ChecklistTask = { ...existing, updatedAt: timestamp }
      delete restored.deletedAt
      const validation = validateChecklistTask(restored)
      if (!validation.valid) return validation

      await db.checklistTasks.put(restored)
      return validationSuccess(restored)
    })
  }

  permanentlyDelete(id: ChecklistTaskId): Promise<ValidationResult<ChecklistTask>> {
    return db.transaction('rw', db.checklistTasks, async () => {
      const existing = await findTaskById(id)
      if (!existing) return invalidTask('id', 'La tâche à supprimer définitivement n’existe pas.')

      const validation = validateChecklistTask(existing)
      if (!validation.valid) return validation
      if (!Object.hasOwn(existing, 'deletedAt')) {
        return invalidTask('deletedAt', 'Une tâche active ne peut pas être supprimée définitivement.')
      }

      await db.checklistTasks.delete(existing.id)
      return validationSuccess(existing)
    })
  }
}

function validateIsoTimestampForTask(timestamp: string): ValidationResult<string> {
  return validateIsoTimestamp(timestamp, 'timestamp')
}
