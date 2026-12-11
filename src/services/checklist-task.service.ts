import type { ChecklistTask } from '../types/checklist-task'
import type { CategoryId, ChecklistTaskId } from '../types/ids'
import type { ChecklistTaskRepository } from '../repositories/checklist-task.repository'
import type { ValidationResult } from '../utils/validation'

export type ChecklistTaskServiceRepository = Pick<
  ChecklistTaskRepository,
  | 'getAll'
  | 'getById'
  | 'getByCategoryId'
  | 'getDeleted'
  | 'create'
  | 'update'
  | 'delete'
  | 'restore'
  | 'permanentlyDelete'
>

/** Application-facing task operations delegated to an injected repository. */
export class ChecklistTaskService {
  private readonly repository: ChecklistTaskServiceRepository

  constructor(repository: ChecklistTaskServiceRepository) {
    this.repository = repository
  }

  getAll(): Promise<ChecklistTask[]> {
    return this.repository.getAll()
  }

  getById(id: ChecklistTaskId): Promise<ChecklistTask | undefined> {
    return this.repository.getById(id)
  }

  getByCategoryId(categoryId: CategoryId): Promise<ChecklistTask[]> {
    return this.repository.getByCategoryId(categoryId)
  }

  getDeleted(): Promise<ChecklistTask[]> {
    return this.repository.getDeleted()
  }

  create(task: ChecklistTask): Promise<ValidationResult<ChecklistTask>> {
    return this.repository.create(task)
  }

  update(id: ChecklistTaskId, task: ChecklistTask): Promise<ValidationResult<ChecklistTask>> {
    return this.repository.update(id, task)
  }

  delete(id: ChecklistTaskId, timestamp: string): Promise<ValidationResult<ChecklistTask>> {
    return this.repository.delete(id, timestamp)
  }

  restore(id: ChecklistTaskId, timestamp: string): Promise<ValidationResult<ChecklistTask>> {
    return this.repository.restore(id, timestamp)
  }

  permanentlyDelete(id: ChecklistTaskId): Promise<ValidationResult<ChecklistTask>> {
    return this.repository.permanentlyDelete(id)
  }
}
