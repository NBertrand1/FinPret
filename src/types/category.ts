import type { CategoryId } from './ids'

export interface Category {
  id: CategoryId
  name: string
  sortOrder: number
  archivedAt?: string
  createdAt: string
  updatedAt: string
}
