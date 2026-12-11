import type { Category } from '../types/category'
import type { CategoryId } from '../types/ids'
import type { CategoryRepository } from '../repositories/category.repository'
import type { ValidationResult } from '../utils/validation'

export type CategoryServiceRepository = Pick<
  CategoryRepository,
  'getAll' | 'getById' | 'create' | 'update' | 'archive' | 'restore'
>

/** Application-facing category operations delegated to an injected repository. */
export class CategoryService {
  private readonly repository: CategoryServiceRepository

  constructor(repository: CategoryServiceRepository) {
    this.repository = repository
  }

  getAll(): Promise<Category[]> {
    return this.repository.getAll()
  }

  getById(id: CategoryId): Promise<Category | undefined> {
    return this.repository.getById(id)
  }

  create(category: Category): Promise<ValidationResult<Category>> {
    return this.repository.create(category)
  }

  update(id: CategoryId, category: Category): Promise<ValidationResult<Category>> {
    return this.repository.update(id, category)
  }

  archive(id: CategoryId, timestamp: string): Promise<ValidationResult<Category>> {
    return this.repository.archive(id, timestamp)
  }

  restore(id: CategoryId, timestamp: string): Promise<ValidationResult<Category>> {
    return this.repository.restore(id, timestamp)
  }
}
