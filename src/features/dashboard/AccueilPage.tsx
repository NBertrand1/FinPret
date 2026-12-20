import { Link } from 'react-router'
import { appComposition } from '../../app/composition'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import type { BudgetService, BudgetOverview } from '../../services/budget.service'
import type { CategoryService } from '../../services/category.service'
import type { ChecklistTaskService } from '../../services/checklist-task.service'
import type { ExpenseService } from '../../services/expense.service'
import type { Budget } from '../../types/budget'
import type { Category } from '../../types/category'
import type { ChecklistTask } from '../../types/checklist-task'
import type { Expense } from '../../types/expense'
import { formatMoney } from '../../utils/money'
import {
  formatLocalDate,
  todayLocalDate,
} from '../shared/money-input'
import { loadLocaleSettings, pickCurrentBudget, type LocaleSettings, type SettingsReader } from '../shared/settings'
import { useLoadable } from '../shared/use-loadable'
import { PageEmpty, PageError, PageLoading } from '../shared/PageFeedback'
import '../shared/shared.css'

export interface AccueilPageServices {
  budgetService: Pick<BudgetService, 'getAll' | 'getOverview'>
  expenseService: Pick<ExpenseService, 'getByBudgetId'>
  checklistTasks: Pick<ChecklistTaskService, 'getAll'>
  categoryService: Pick<CategoryService, 'getAll'>
  settingsRepository: SettingsReader
}

const defaultServices: AccueilPageServices = {
  budgetService: appComposition.services.budget,
  expenseService: appComposition.services.expenses,
  checklistTasks: appComposition.services.checklistTasks,
  categoryService: appComposition.services.categories,
  settingsRepository: appComposition.settingsRepository,
}

interface DashboardData {
  settings: LocaleSettings
  currentYear: number
  budget: Budget | undefined
  overview: BudgetOverview | undefined
  recentExpenses: Expense[]
  categories: Category[]
  upcomingTasks: ChecklistTask[]
  completedCount: number
  totalTaskCount: number
}

function byUpcomingDueDate(left: ChecklistTask, right: ChecklistTask): number {
  if (left.dueDate !== right.dueDate) {
    if (left.dueDate === undefined) return 1
    if (right.dueDate === undefined) return -1
    return left.dueDate < right.dueDate ? -1 : 1
  }
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder
  return left.createdAt < right.createdAt ? -1 : 1
}

function formatPercent(basisPoints: bigint): string {
  return `${(Number(basisPoints) / 100).toFixed(1).replace('.', ',')} %`
}

export interface AccueilPageProps {
  services?: AccueilPageServices
}

function AccueilPage({ services = defaultServices }: AccueilPageProps) {
  const { state, reload } = useLoadable<DashboardData>(async () => {
    const currentYear = new Date().getFullYear()
    const settings = await loadLocaleSettings(services.settingsRepository)
    const budgets = await services.budgetService.getAll()
    const budget = pickCurrentBudget(budgets, currentYear)
    const overview = budget
      ? await services.budgetService.getOverview(budget.id)
      : undefined
    const expenses = budget
      ? await services.expenseService.getByBudgetId(budget.id)
      : []
    const recentExpenses = expenses
      .filter((expense) => expense.deletedAt === undefined)
      .sort((a, b) => {
        if (a.spentOn !== b.spentOn) return a.spentOn < b.spentOn ? 1 : -1
        return a.createdAt < b.createdAt ? 1 : -1
      })
      .slice(0, 5)
    const categories = await services.categoryService.getAll()
    const tasks = (await services.checklistTasks.getAll()).filter(
      (task) => task.deletedAt === undefined,
    )
    const upcomingTasks = tasks
      .filter((task) => !task.isCompleted)
      .sort(byUpcomingDueDate)
      .slice(0, 5)

    return {
      settings,
      currentYear,
      budget,
      overview,
      recentExpenses,
      categories,
      upcomingTasks,
      completedCount: tasks.filter((task) => task.isCompleted).length,
      totalTaskCount: tasks.length,
    }
  }, 'Le tableau de bord n’a pas pu être chargé. Vous pouvez réessayer.')

  const today = todayLocalDate()

  return (
    <section className="fp-page">
      <div className="fp-page__header">
        <div>
          <h1 tabIndex={-1}>Accueil</h1>
          <p className="fp-page__intro">
            Vue d’ensemble de votre budget, de vos dépenses et de vos préparatifs.
          </p>
        </div>
        {state.status === 'ready' && state.refreshing && (
          <span className="fp-badge fp-badge--info">Actualisation…</span>
        )}
      </div>

      {state.status === 'loading' && <PageLoading label="Chargement du tableau de bord…" />}
      {state.status === 'error' && (
        <PageError message={state.message} onRetry={() => void reload()} />
      )}

      {state.status === 'ready' && (
        <DashboardContent data={state.data} today={today} />
      )}
    </section>
  )
}

function DashboardContent({ data, today }: { data: DashboardData; today: string }) {
  const { settings, budget, overview } = data
  const locale = settings.locale
  const categoryName = (id: string) =>
    data.categories.find((category) => category.id === id)?.name ?? 'Catégorie supprimée'

  const consumptionPercent = overview
    ? Math.min(100, Number(overview.consumptionBasisPoints) / 100)
    : 0
  const progressTone =
    overview && overview.remainingBudget.amountMinor < 0
      ? 'fp-progress__bar--danger'
      : consumptionPercent >= 80
        ? 'fp-progress__bar--warning'
        : ''
  const allocatedIds = new Set(
    (overview?.categorySummaries ?? []).map((summary) =>
      summary.categoryId.toLowerCase(),
    ),
  )
  const unallocatedSpending = overview
    ? [...overview.spendingByCategory.entries()].filter(
        ([categoryId]) => !allocatedIds.has(categoryId.toLowerCase()),
      )
    : []

  return (
    <>
      {budget === undefined || overview === undefined ? (
        <PageEmpty>
          <p>
            Aucun budget n’est encore défini pour {data.currentYear}. Créez-en un
            pour suivre vos dépenses et vos enveloppes par catégorie.
          </p>
          <p>
            <Link to="/budget">Créer le budget {data.currentYear}</Link>
          </p>
        </PageEmpty>
      ) : (
        <>
          <div className="fp-grid">
            <Card>
              <p className="fp-stat__label">Budget {budget.seasonYear}</p>
              <p className="fp-stat__value">{formatMoney(budget.total, locale)}</p>
              <p className="fp-stat__hint">
                {budget.seasonYear === data.currentYear
                  ? 'Année en cours'
                  : 'Aucun budget pour l’année en cours : dernier budget connu'}
              </p>
            </Card>

            <Card>
              <p className="fp-stat__label">Dépensé</p>
              <p className="fp-stat__value">{formatMoney(overview.totalSpent, locale)}</p>
              <p className="fp-stat__hint">
                {formatPercent(overview.consumptionBasisPoints)} du budget consommé
              </p>
              <div
                className="fp-progress"
                role="progressbar"
                aria-label="Consommation du budget"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(consumptionPercent)}
              >
                <div
                  className={`fp-progress__bar ${progressTone}`}
                  style={{ width: `${consumptionPercent}%` }}
                />
              </div>
            </Card>

            <Card>
              <p className="fp-stat__label">Restant</p>
              <p className="fp-stat__value">
                {formatMoney(overview.remainingBudget, locale)}
              </p>
              <p className="fp-stat__hint">
                {overview.remainingBudget.amountMinor < 0
                  ? 'Budget dépassé'
                  : 'Disponible pour la suite des préparatifs'}
              </p>
            </Card>
          </div>

          {(overview.categorySummaries.length > 0 || unallocatedSpending.length > 0) && (
            <Card>
              <h2 className="fp-section-title">Enveloppes par catégorie</h2>
              <ul className="fp-list">
                {overview.categorySummaries.map((summary) => {
                  const percent =
                    summary.planned.amountMinor > 0
                      ? Math.min(
                          100,
                          (summary.spent.amountMinor / summary.planned.amountMinor) * 100,
                        )
                      : 0
                  return (
                    <li key={summary.categoryId} className="fp-row">
                      <div className="fp-row__main">
                        <p className="fp-row__title">
                          {categoryName(summary.categoryId)}{' '}
                          {summary.isOverBudget && (
                            <span className="fp-badge fp-badge--danger">Dépassement</span>
                          )}
                        </p>
                        <p className="fp-row__meta">
                          Prévu {formatMoney(summary.planned, locale)} · Dépensé{' '}
                          {formatMoney(summary.spent, locale)} · Reste{' '}
                          {formatMoney(summary.variance, locale)}
                        </p>
                        <div
                          className="fp-progress"
                          role="progressbar"
                          aria-label={`Consommation de ${categoryName(summary.categoryId)}`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(percent)}
                        >
                          <div
                            className={`fp-progress__bar ${summary.isOverBudget ? 'fp-progress__bar--danger' : percent >= 80 ? 'fp-progress__bar--warning' : ''}`}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  )
                })}
                {unallocatedSpending.map(([categoryId, spent]) => (
                  <li key={categoryId} className="fp-row">
                    <div className="fp-row__main">
                      <p className="fp-row__title">
                        {categoryName(categoryId)}{' '}
                        <span className="fp-badge fp-badge--warning">
                          Sans allocation planifiée
                        </span>
                      </p>
                      <p className="fp-row__meta">
                        Dépensé {formatMoney(spent, locale)} sans enveloppe prévue
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <div className="fp-grid">
        <Card>
          <h2 className="fp-section-title">Préparatifs</h2>
          {data.totalTaskCount === 0 ? (
            <p className="fp-muted">
              Aucun préparatif pour le moment. <Link to="/preparatifs">Ajouter une tâche</Link>
            </p>
          ) : (
            <>
              <p className="fp-muted">
                {data.completedCount} tâche(s) terminée(s) sur {data.totalTaskCount}
              </p>
              {data.upcomingTasks.length > 0 ? (
                <ul className="fp-list">
                  {data.upcomingTasks.map((task) => (
                    <li key={task.id} className="fp-row">
                      <div className="fp-row__main">
                        <p className="fp-row__title">
                          {task.title}{' '}
                          {task.dueDate !== undefined && task.dueDate < today && (
                            <span className="fp-badge fp-badge--danger">En retard</span>
                          )}
                        </p>
                        <p className="fp-row__meta">
                          {task.dueDate !== undefined
                            ? `Échéance : ${formatLocalDate(task.dueDate, locale)}`
                            : 'Sans échéance'}
                          {task.estimatedAmount !== undefined &&
                            ` · Estimé ${formatMoney(task.estimatedAmount, locale)}`}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="fp-muted">Tous les préparatifs sont terminés.</p>
              )}
              <p>
                <Link to="/preparatifs">Voir les préparatifs</Link>
              </p>
            </>
          )}
        </Card>

        <Card>
          <h2 className="fp-section-title">Dépenses récentes</h2>
          {data.recentExpenses.length === 0 ? (
            <p className="fp-muted">
              Aucune dépense enregistrée pour ce budget.{' '}
              <Link to="/depenses">Ajouter une dépense</Link>
            </p>
          ) : (
            <>
              <ul className="fp-list">
                {data.recentExpenses.map((expense) => (
                  <li key={expense.id} className="fp-row">
                    <div className="fp-row__main">
                      <p className="fp-row__title">{expense.categoryNameSnapshot}</p>
                      <p className="fp-row__meta">
                        {formatLocalDate(expense.spentOn, locale)}
                        {expense.description ? ` · ${expense.description}` : ''}
                      </p>
                    </div>
                    <p className="fp-row__amount">
                      {formatMoney(expense.amount, locale)}
                    </p>
                  </li>
                ))}
              </ul>
              <p>
                <Link to="/depenses">Voir toutes les dépenses</Link>
              </p>
            </>
          )}
        </Card>
      </div>

      <div className="fp-actions">
        <Link to="/budget">
          <Button type="button" variant="secondary">
            Gérer le budget
          </Button>
        </Link>
        <Link to="/depenses">
          <Button type="button" variant="ghost">
            Saisir une dépense
          </Button>
        </Link>
      </div>
    </>
  )
}

export default AccueilPage