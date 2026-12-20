import { useState, type FormEvent } from 'react'
import { appComposition } from '../../app/composition'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import { useCategories, type CategoriesService } from '../categories/hooks/use-categories'
import type { BudgetService } from '../../services/budget.service'
import type { ExpenseService } from '../../services/expense.service'
import type { Expense } from '../../types/expense'
import type { Category } from '../../types/category'
import type { BudgetId, CategoryId, ExpenseId } from '../../types/ids'
import { createEntityId } from '../../types/ids'
import type { CurrencyCode } from '../../types/money'
import { INITIAL_CURRENCY } from '../../utils/currency'
import { formatMoney } from '../../utils/money'
import {
  amountMinorToInputValue,
  formatLocalDate,
  parseAmountInput,
  todayLocalDate,
} from '../shared/money-input'
import {
  loadLocaleSettings,
  type LocaleSettings,
  type SettingsReader,
} from '../shared/settings'
import { useLoadable } from '../shared/use-loadable'
import { FeedbackMessage, PageError, PageLoading } from '../shared/PageFeedback'
import '../shared/shared.css'

export interface ExpensesPageServices {
  expenseService: Pick<
    ExpenseService,
    'getAll' | 'getByBudgetId' | 'create' | 'update' | 'delete' | 'restore'
  >
  budgetService: Pick<BudgetService, 'getAll'>
  categoryService: CategoriesService
  settingsRepository: SettingsReader
}

const defaultServices: ExpensesPageServices = {
  expenseService: appComposition.services.expenses,
  budgetService: appComposition.services.budget,
  categoryService: appComposition.services.categories,
  settingsRepository: appComposition.settingsRepository,
}

interface ExpensesData {
  settings: LocaleSettings
  budgets: { id: BudgetId; seasonYear: number; total: { amountMinor: number; currency: CurrencyCode } }[]
  expenses: Expense[]
  categories: Category[]
}

export interface ExpensesPageProps {
  services?: ExpensesPageServices
}

function joinIssues(issues: readonly { message: string }[]): string {
  return issues.map((issue) => issue.message).join(' ')
}

function ExpensesPage({ services = defaultServices }: ExpensesPageProps) {
  const categories = useCategories(services.categoryService)

  const { state, reload } = useLoadable<ExpensesData>(async () => {
    const settings = await loadLocaleSettings(services.settingsRepository)
    const budgets = await services.budgetService.getAll()
    const expenses = await services.expenseService.getAll()
    const categoryList = await services.categoryService.getAll()
    return {
      settings,
      budgets: budgets.map((budget) => ({
        id: budget.id,
        seasonYear: budget.seasonYear,
        total: budget.total,
      })),
      expenses,
      categories: categoryList,
    }
  }, 'Les dépenses enregistrées n’ont pas pu être chargées. Vous pouvez réessayer.')

  const data = state.status === 'ready' ? state.data : undefined
  const settings = data?.settings
  const locale = settings?.locale ?? 'fr-CM'
  const currency: CurrencyCode = settings?.currency ?? INITIAL_CURRENCY
  const budgets = data?.budgets ?? []
  const allExpenses = data?.expenses ?? []
  const allCategories = data?.categories ?? []

  const activeCategories =
    categories.state.status === 'ready' ? categories.state.data.active : []

  const [selectedBudgetId, setSelectedBudgetId] = useState<BudgetId | undefined>(undefined)
  const [selectedCategoryId, setSelectedCategoryId] = useState<CategoryId | undefined>(undefined)
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const [amountInput, setAmountInput] = useState('')
  const [spentOn, setSpentOn] = useState(todayLocalDate())
  const [description, setDescription] = useState('')
  const [editingId, setEditingId] = useState<ExpenseId | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; message: string } | undefined>(undefined)

  const selectedBudget = budgets.find((budget) => budget.id === selectedBudgetId)
  const budgetCurrency = selectedBudget?.total.currency ?? currency

  const filteredExpenses = allExpenses
    .filter((expense) => expense.deletedAt === undefined)
    .filter((expense) => selectedBudgetId === undefined || expense.budgetId === selectedBudgetId)
    .filter((expense) => selectedCategoryId === undefined || expense.categoryId === selectedCategoryId)
    .filter((expense) => {
      if (fromDate !== '' && expense.spentOn < fromDate) return false
      if (toDate !== '' && expense.spentOn > toDate) return false
      return true
    })
    .sort((a, b) => {
      if (a.spentOn !== b.spentOn) return a.spentOn < b.spentOn ? 1 : -1
      return a.createdAt < b.createdAt ? 1 : -1
    })

  const totalSpent = filteredExpenses.reduce(
    (sum, expense) => sum + expense.amount.amountMinor,
    0,
  )

  const editingExpense = allExpenses.find((expense) => expense.id === editingId)

  async function handleCreateExpense(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (saving) return
    setFeedback(undefined)

    if (!selectedBudgetId) {
      setFeedback({ tone: 'error', message: 'Sélectionnez un budget avant de saisir une dépense.' })
      return
    }

    const parsed = parseAmountInput(amountInput, budgetCurrency, locale)
    if (!parsed.ok) {
      setFeedback({ tone: 'error', message: parsed.message })
      return
    }
    if (parsed.value.amountMinor <= 0) {
      setFeedback({ tone: 'error', message: 'Le montant doit être supérieur à zéro.' })
      return
    }

    const now = new Date().toISOString()
    const expense: Expense = {
      id: createEntityId<'Expense'>(),
      budgetId: selectedBudgetId,
      categoryId: selectedCategoryId ?? (activeCategories[0]?.id as CategoryId),
      categoryNameSnapshot:
        activeCategories.find((category) => category.id === selectedCategoryId)?.name ??
        allCategories.find((category) => category.id === selectedCategoryId)?.name ??
        'Sans catégorie',
      amount: parsed.value,
      spentOn,
      description: description.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    }

    setSaving(true)
    try {
      const result = await services.expenseService.create(expense)
      if (!result.valid) {
        setFeedback({ tone: 'error', message: joinIssues(result.issues) || 'La dépense est invalide.' })
        return
      }
      setFeedback({ tone: 'success', message: 'Dépense enregistrée.' })
      setAmountInput('')
      setDescription('')
      setSpentOn(todayLocalDate())
      await reload()
    } catch {
      setFeedback({ tone: 'error', message: 'La dépense n’a pas pu être enregistrée. Vous pouvez réessayer.' })
    } finally {
      setSaving(false)
    }
  }

  async function handleUpdateExpense(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!editingExpense || saving) return
    setFeedback(undefined)

    const parsed = parseAmountInput(amountInput, budgetCurrency, locale)
    if (!parsed.ok) {
      setFeedback({ tone: 'error', message: parsed.message })
      return
    }
    if (parsed.value.amountMinor <= 0) {
      setFeedback({ tone: 'error', message: 'Le montant doit être supérieur à zéro.' })
      return
    }

    const now = new Date().toISOString()
    const updated: Expense = {
      ...editingExpense,
      budgetId: selectedBudgetId ?? editingExpense.budgetId,
      categoryId: selectedCategoryId ?? editingExpense.categoryId,
      categoryNameSnapshot:
        activeCategories.find((category) => category.id === selectedCategoryId)?.name ??
        allCategories.find((category) => category.id === selectedCategoryId)?.name ??
        editingExpense.categoryNameSnapshot,
      amount: parsed.value,
      spentOn,
      description: description.trim() || undefined,
      updatedAt: now,
    }

    setSaving(true)
    try {
      const result = await services.expenseService.update(editingExpense.id, updated)
      if (!result.valid) {
        setFeedback({ tone: 'error', message: joinIssues(result.issues) || 'La dépense est invalide.' })
        return
      }
      setFeedback({ tone: 'success', message: 'Dépense modifiée.' })
      setEditingId(undefined)
      setAmountInput('')
      setDescription('')
      setSpentOn(todayLocalDate())
      setSelectedCategoryId(undefined)
      await reload()
    } catch {
      setFeedback({ tone: 'error', message: 'La dépense n’a pas pu être modifiée. Vous pouvez réessayer.' })
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteExpense(id: ExpenseId): Promise<void> {
    if (!window.confirm('Supprimer cette dépense ? Elle restera dans l’historique.')) return
    setFeedback(undefined)
    const now = new Date().toISOString()
    try {
      const result = await services.expenseService.delete(id, now)
      if (!result.valid) {
        setFeedback({ tone: 'error', message: joinIssues(result.issues) || 'La suppression a échoué.' })
        return
      }
      setFeedback({ tone: 'success', message: 'Dépense supprimée.' })
      await reload()
    } catch {
      setFeedback({ tone: 'error', message: 'La dépense n’a pas pu être supprimée. Vous pouvez réessayer.' })
    }
  }

  async function handleRestoreExpense(id: ExpenseId): Promise<void> {
    setFeedback(undefined)
    const now = new Date().toISOString()
    try {
      const result = await services.expenseService.restore(id, now)
      if (!result.valid) {
        setFeedback({ tone: 'error', message: joinIssues(result.issues) || 'La restauration a échoué.' })
        return
      }
      setFeedback({ tone: 'success', message: 'Dépense restaurée.' })
      await reload()
    } catch {
      setFeedback({ tone: 'error', message: 'La dépense n’a pas pu être restaurée. Vous pouvez réessayer.' })
    }
  }

  const categoryWriteError =
    categories.writeState.status === 'validationError'
      ? joinIssues(categories.writeState.issues)
      : categories.writeState.status === 'error'
        ? categories.writeState.message
        : undefined

  return (
    <section className="fp-page">
      <div className="fp-page__header">
        <div>
          <h1 tabIndex={-1}>Dépenses</h1>
          <p className="fp-page__intro">
            Saisissez et suivez vos dépenses par budget et par catégorie.
          </p>
        </div>
      </div>

      {state.status === 'loading' && <PageLoading label="Chargement des dépenses…" />}
      {state.status === 'error' && (
        <PageError message={state.message} onRetry={() => void reload()} />
      )}

      {state.status === 'ready' && (
        <>
          {feedback && (
            <FeedbackMessage tone={feedback.tone}>{feedback.message}</FeedbackMessage>
          )}

          <Card>
            <h2 className="fp-section-title">Filtres</h2>
            <div className="fp-form-grid">
              <label className="fp-field">
                <span>Budget</span>
                <select
                  className="fp-select"
                  value={selectedBudgetId ?? ''}
                  onChange={(event) => {
                    setSelectedBudgetId(
                      (event.target.value || undefined) as BudgetId | undefined,
                    )
                    setSelectedCategoryId(undefined)
                  }}
                >
                  <option value="">Tous les budgets</option>
                  {budgets.map((budget) => (
                    <option key={budget.id} value={budget.id}>
                      {budget.seasonYear} — {formatMoney(budget.total, locale)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="fp-field">
                <span>Catégorie</span>
                <select
                  className="fp-select"
                  value={selectedCategoryId ?? ''}
                  onChange={(event) =>
                    setSelectedCategoryId(
                      (event.target.value || undefined) as CategoryId | undefined,
                    )
                  }
                >
                  <option value="">Toutes les catégories</option>
                  {activeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="fp-field">
                <span>Du</span>
                <input
                  className="fp-input"
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                />
              </label>

              <label className="fp-field">
                <span>Au</span>
                <input
                  className="fp-input"
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                />
              </label>
            </div>
          </Card>

          <Card>
            <h2 className="fp-stat__label">Total de la sélection</h2>
            <p className="fp-stat__value">{formatMoney({ amountMinor: totalSpent, currency: budgetCurrency }, locale)}</p>
            <p className="fp-stat__hint">{filteredExpenses.length} dépense(s)</p>
          </Card>

          <Card>
            <h2 className="fp-section-title">
              {editingExpense ? 'Modifier une dépense' : 'Nouvelle dépense'}
            </h2>
            <form className="fp-form" onSubmit={editingExpense ? handleUpdateExpense : handleCreateExpense}>
              <label className="fp-field">
                <span>Montant ({budgetCurrency})</span>
                <input
                  className="fp-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={budgetCurrency === 'XAF' ? 'Ex. 50000' : 'Ex. 150,00'}
                  value={amountInput}
                  onChange={(event) => setAmountInput(event.target.value)}
                  required
                />
                <span className="fp-field__hint">
                  Sans séparateur de milliers ; virgule pour les décimales si la devise en accepte.
                </span>
              </label>

              <label className="fp-field">
                <span>Date</span>
                <input
                  className="fp-input"
                  type="date"
                  value={spentOn}
                  onChange={(event) => setSpentOn(event.target.value)}
                  required
                />
              </label>

              <label className="fp-field">
                <span>Catégorie</span>
                <select
                  className="fp-select"
                  value={selectedCategoryId ?? ''}
                  onChange={(event) =>
                    setSelectedCategoryId(
                      (event.target.value || undefined) as CategoryId | undefined,
                    )
                  }
                >
                  {activeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="fp-field">
                <span>Description</span>
                <input
                  className="fp-input"
                  type="text"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Ex. Courses hebdomadaires"
                />
              </label>

              <div className="fp-actions">
                <Button type="submit" disabled={saving}>
                  {saving
                    ? 'Enregistrement…'
                    : editingExpense
                      ? 'Enregistrer la modification'
                      : 'Ajouter la dépense'}
                </Button>
                {editingExpense && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setEditingId(undefined)
                      setAmountInput('')
                      setDescription('')
                      setSpentOn(todayLocalDate())
                      setSelectedCategoryId(undefined)
                    }}
                  >
                    Annuler
                  </Button>
                )}
              </div>
            </form>

            {categoryWriteError && (
              <FeedbackMessage tone="error">{categoryWriteError}</FeedbackMessage>
            )}
          </Card>

          <Card>
            <h2 className="fp-section-title">Dépenses</h2>
            {categories.state.status === 'loading' && (
              <p className="fp-muted" role="status">Chargement des catégories…</p>
            )}
            {categories.state.status === 'error' && (
              <div className="fp-actions">
                <p role="alert">{categories.state.message}</p>
                <Button type="button" variant="secondary" onClick={() => void categories.reload()}>
                  Réessayer
                </Button>
              </div>
            )}
            {categories.state.status === 'empty' && (
              <p className="fp-muted">Aucune catégorie pour le moment.</p>
            )}

            {categories.state.status === 'ready' && (
              <>
                {filteredExpenses.length === 0 ? (
                  <p className="fp-muted">
                    Aucune dépense ne correspond aux filtres sélectionnés.
                  </p>
                ) : (
                  <ul className="fp-list">
                    {filteredExpenses.map((expense) => (
                      <li key={expense.id} className="fp-row">
                        <div className="fp-row__main">
                          <p className="fp-row__title">
                            {expense.categoryNameSnapshot}
                          </p>
                          <p className="fp-row__meta">
                            {formatLocalDate(expense.spentOn, locale)}
                            {expense.description ? ` · ${expense.description}` : ''}
                          </p>
                        </div>
                        <div className="fp-actions">
                          <p className="fp-row__amount">{formatMoney(expense.amount, locale)}</p>
                          <Button
                            type="button"
                            variant="ghost"
                            size="small"
                            disabled={saving}
                            onClick={() => {
                              setEditingId(expense.id)
                              setAmountInput(amountMinorToInputValue(expense.amount.amountMinor, expense.amount.currency))
                              setSpentOn(expense.spentOn)
                              setDescription(expense.description ?? '')
                              setSelectedCategoryId(expense.categoryId)
                            }}
                          >
                            Modifier
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="small"
                            disabled={saving}
                            onClick={() => void handleDeleteExpense(expense.id)}
                          >
                            Supprimer
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {allExpenses.some((expense) => expense.deletedAt !== undefined) && (
                  <>
                    <h3>Dépenses supprimées</h3>
                    <ul className="fp-list">
                      {allExpenses
                        .filter((expense) => expense.deletedAt !== undefined)
                        .map((expense) => (
                          <li key={expense.id} className="fp-row">
                            <div className="fp-row__main">
                              <p className="fp-row__title">{expense.categoryNameSnapshot}</p>
                              <p className="fp-row__meta">{formatLocalDate(expense.spentOn, locale)}</p>
                            </div>
                            <div className="fp-actions">
                              <p className="fp-row__amount">{formatMoney(expense.amount, locale)}</p>
                              <Button
                                type="button"
                                variant="secondary"
                                size="small"
                                disabled={saving}
                                onClick={() => void handleRestoreExpense(expense.id)}
                              >
                                Restaurer
                              </Button>
                            </div>
                          </li>
                        ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </Card>
        </>
      )}
    </section>
  )
}

export default ExpensesPage