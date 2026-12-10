import type { CategoryId, ChecklistTaskId } from './ids'
import type { Money } from './money'

export interface ChecklistTask {
  id: ChecklistTaskId
  title: string
  sortOrder: number
  /** Optional local calendar date in YYYY-MM-DD form. */
  dueDate?: string
  description?: string
  categoryId?: CategoryId
  estimatedAmount?: Money
  isCompleted: boolean
  completedAt?: string
  createdAt: string
  updatedAt: string
}
