import type { ChecklistTaskId } from './ids'

export interface ChecklistTask {
  id: ChecklistTaskId
  title: string
  sortOrder: number
  /** Optional local calendar date in YYYY-MM-DD form. */
  dueDate?: string
  isCompleted: boolean
  completedAt?: string
  createdAt: string
  updatedAt: string
}
