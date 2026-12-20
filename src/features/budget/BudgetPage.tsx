import { useEffect, useRef, useState, type FormEvent } from 'react'
import { appComposition } from '../../app/composition'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import { useCategories, type CategoriesService } from '../categories/hooks/use-categories'
import type { BudgetService, BudgetOverview } from '../../services/budget.service'
import type { Budget, BudgetAllocation } from '../../types/budget'
import type { CategoryId } from '../../types/ids'
import { createEntityId } from '../../types/ids'
import type { CurrencyCode } from '../../types/money'
import { INITIAL_CURRENCY } from '../../utils/currency'
import { formatMoney } from '../../utils/money'
import {
  amountMinorToInputValue,
  parseAmountInput,
} from '../shared/money-input'
import {
  loadLocaleSettings,
  type LocaleSettings,
  type SettingsReader,
} from '../shared/settings'
import { useLoadable } from '../shared/use-loadable'
import {
  FeedbackMessage,
  PageError,
  PageLoading,
} from '../shared/PageFeedback'
import '../shared/shared.css'

export interface BudgetPageServices {
  budgetService: Pick<BudgetService, 'getAll' | 'getOverview' | 'create' | 'update'>
  categoryService: CategoriesService
  settingsRepository: SettingsReader
}

const defaultServices: BudgetPageServices = {
  budgetService: appComposition.services.budget,
  categoryService: appComposition.services.categories,
  settingsRepository: appComposition.settingsRepository,
}

interface BudgetData {
  settings: LocaleSettings
  budgets: Budget[]
  overviews: Record<string, BudgetOverview>
}

type Feedback = { tone: 'error' | 'success'; message: string } | undefined

export interface BudgetPageProps {
  services?: BudgetPageServices
}

function joinIssues(issues: readonly { message: string }[]): string {
  return issues.map((issue) => issue.message).join(' ')
}

function BudgetPage({ services = defaultServices }: BudgetPageProps) {
  const currentYear = new Date().getFullYear()
  const categories = useCategories(services.categoryService)

  const { state, reload } = useLoadable<BudgetData>(async () => {
    const settings = await loadLocaleSettings(services.settingsRepository)
    const budgets = await services.budgetService.getAll()
    const overviews: Record<string, BudgetOverview> = {}
    for (const budget of budgets) {
      const overview = await services.budgetService.getOverview(budget.id)
      if (overview) overviews[budget.id] = overview
    }
    return { settings, budgets, overviews }
  }, 'Les budgets enregistrés n’ont pas pu être chargés. Vous pouvez réessayer.')

  const [selectedYear, setSelectedYear] = useState(currentYear)
  const [totalInput, setTotalInput] = useState('')
  const [allocationsInput, setAllocationsInput] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(undefined)
  const [newCategoryName, setNewCategoryName] = useState('')

  const data = state.status === 'ready' ? state.data : undefined
  const settings = data?.settings
  const budgets = data?.budgets ?? []
  const selectedBudget = budgets.find((budget) => budget.seasonYear === selectedYear)
  const currency: CurrencyCode =
    selectedBudget?.total.currency ?? settings?.currency ?? INITIAL_CURRENCY

  const activeCategories =
    categories.state.status === 'ready' ? categories.state.data.active : []
  const archivedCategories =
    categories.state.status === 'ready' ? categories.state.data.archived : []
  const allCategories = [...activeCategories, ...archivedCategories]
  const categoryName = (id: string) =>
    allCategories.find((category) => category.id === id)?.name ?? 'Catégorie supprimée'

  const yearOptions = [...new Set([currentYear, ...budgets.map((b) => b.seasonYear)])].sort(
    (a, b) => b - a,
  )

  // Sync total once per selected budget (or new year).
  const syncedBudgetKeyRef = useRef<string | undefined>(undefined)
  const budgetSyncKey = selectedBudget ? `budget:${selectedBudget.id}` : `new:${selectedYear}`
  useEffect(() => {
    if (state.status !== 'ready') return
    if (syncedBudgetKeyRef.current === budgetSyncKey) return
    syncedBudgetKeyRef.current = budgetSyncKey
    setTotalInput(
      selectedBudget
        ? amountMinorToInputValue(selectedBudget.total.amountMinor, selectedBudget.total.currency)
        : '',
    )
    const initial: Record<string, string> = {}
    for (const allocation of selectedBudget?.allocations ?? []) {
      initial[allocation.categoryId] = amountMinorToInputValue(
        allocation.plannedAmountMinor,
        currency,
      )
    }
    setAllocationsInput(initial)
    // currency is derived from selectedBudget/settings at sync time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, budgetSyncKey])

  // Seed allocation inputs for categories appearing after the budget sync.
  useEffect(() => {
    if (activeCategories.length === 0) return
    setAllocationsInput((previous) => {
      const next = { ...previous }
      let changed = false
      for (const category of activeCategories) {
        if (!(category.id in next)) {
          const allocation = selectedBudget?.allocations.find(
            (item) => item.categoryId === category.id,
          )
          next[category.id] = allocation
            ? amountMinorToInputValue(allocation.plannedAmountMinor, currency)
            : ''
          changed = true
        }
      }
      return changed ? next : previous
    })
  }, [activeCategories, selectedBudget, currency])

  async function handleSaveBudget(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (saving) return
    setFeedback(undefined)

    const parsedTotal = parseAmountInput(totalInput, currency, settings?.locale ?? 'fr-CM')
    if (!parsedTotal.ok) {
      setFeedback({ tone: 'error', message: parsedTotal.message })
      return
    }
    if (parsedTotal.value.amountMinor <= 0) {
      setFeedback({
        tone: 'error',
        message: 'Le montant global du budget doit être supérieur à zéro.',
      })
      return
    }

    const allocations: BudgetAllocation[] = []
    let allocationsTotal = 0
    for (const category of activeCategories) {
      const raw = allocationsInput[category.id]?.trim() ?? ''
      if (raw === '') continue
      const parsed = parseAmountInput(raw, currency, settings?.locale ?? 'fr-CM')
      if (!parsed.ok) {
        setFeedback({
          tone: 'error',
          message: `Allocation « ${category.name} » : ${parsed.message}`,
        })
        return
      }
      allocationsTotal += parsed.value.amountMinor
      if (parsed.value.amountMinor > 0) {
        allocations.push({
          categoryId: category.id as CategoryId,
          plannedAmountMinor: parsed.value.amountMinor,
        })
      }
    }

    if (allocationsTotal > parsedTotal.value.amountMinor) {
      setFeedback({
        tone: 'error',
        message: `La somme des allocations (${formatMoney({ amountMinor: allocationsTotal, currency }, settings?.locale ?? 'fr-CM')}) dépasse le budget total (${formatMoney(parsedTotal.value, settings?.locale ?? 'fr-CM')}).`,
      })
      return
    }

    const now = new Date().toISOString()
    const budget: Budget = selectedBudget
      ? {
          ...selectedBudget,
          total: parsedTotal.value,
          allocations,
          updatedAt: now,
        }
      : {
          id: createEntityId<'Budget'>(),
          seasonYear: selectedYear,
          total: parsedTotal.value,
          allocations,
          createdAt: now,
          updatedAt: now,
        }

    setSaving(true)
    try {
      const result = selectedBudget
        ? await services.budgetService.update(selectedBudget.id, budget)
        : await services.budgetService.create(budget)
      if (!result.valid) {
        setFeedback({
          tone: 'error',
          message: joinIssues(result.issues) || 'Le budget est invalide.',
        })
        return
      }
      setFeedback({
        tone: 'success',
        message: `Budget ${selectedYear} enregistré.`,
      })
      syncedBudgetKeyRef.current = undefined
      await reload()
    } catch {
      setFeedback({
        tone: 'error',
        message: 'Le budget n’a pas pu être enregistré. Vous pouvez réessayer.',
      })
    } finally {
      setSaving(false)
    }
  }

  async function handleCreateCategory(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const result = await categories.createCategory({ name: newCategoryName })
    if (result.ok) {
      setNewCategoryName('')
    }
  }

  const overview = selectedBudget ? data?.overviews[selectedBudget.id] : undefined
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
          <h1 tabIndex={-1}>Budget</h1>
          <p className="fp-page__intro">
            Définissez le montant global de l’année et répartissez-le en enveloppes
            par catégorie.
          </p>
        </div>
        {state.status === 'ready' && (
          <label className="fp-field">
            <span>Année</span>
            <select
              className="fp-select"
              value={selectedYear}
              onChange={(event) => {
                setSelectedYear(Number(event.target.value))
                setFeedback(undefined)
              }}
            >
              {yearOptions.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {state.status === 'loading' && <PageLoading label="Chargement du budget…" />}
      {state.status === 'error' && (
        <PageError message={state.message} onRetry={() => void reload()} />
      )}

      {state.status === 'ready' && (
        <>
          {feedback && (
            <FeedbackMessage tone={feedback.tone}>{feedback.message}</FeedbackMessage>
          )}

          {overview && settings && selectedBudget && (
            <div className="fp-grid">
              <Card>
                <p className="fp-stat__label">Dépensé</p>
                <p className="fp-stat__value">
                  {formatMoney(overview.totalSpent, settings.locale)}
                </p>
              </Card>
              <Card>
                <p className="fp-stat__label">Restant</p>
                <p className="fp-stat__value">
                  {formatMoney(overview.remainingBudget, settings.locale)}
                </p>
                <p className="fp-stat__hint">
                  {(Number(overview.consumptionBasisPoints) / 100)
                    .toFixed(1)
                    .replace('.', ',')}{' '}
                  % du budget consommé
                </p>
              </Card>
              <Card>
                <p className="fp-stat__label">Non alloué</p>
                <p className="fp-stat__value">
                  {formatMoney(
                    {
                      amountMinor:
                        selectedBudget.total.amountMinor -
                        selectedBudget.allocations.reduce(
                          (sum, allocation) => sum + allocation.plannedAmountMinor,
                          0,
                        ),
                      currency,
                    },
                    settings.locale,
                  )}
                </p>
                <p className="fp-stat__hint">Budget total moins les enveloppes prévues</p>
              </Card>
            </div>
          )}

          <Card>
            <h2 className="fp-section-title">
              {selectedBudget ? `Budget ${selectedYear}` : `Créer le budget ${selectedYear}`}
            </h2>
            <form className="fp-form" onSubmit={(event) => void handleSaveBudget(event)}>
              <label className="fp-field">
                <span>Montant global ({currency})</span>
                <input
                  className="fp-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={currency === 'XAF' ? 'Ex. 500000' : 'Ex. 1500,00'}
                  value={totalInput}
                  onChange={(event) => setTotalInput(event.target.value)}
                  required
                />
                <span className="fp-field__hint">
                  Sans séparateur de milliers ; virgule pour les décimales si la devise
                  en accepte.
                </span>
              </label>

              <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
                <legend className="fp-field__label">Allocations par catégorie</legend>
                {activeCategories.length === 0 ? (
                  <p className="fp-muted">
                    Aucune catégorie active. Créez-en une ci-dessous pour pouvoir lui
                    allouer une enveloppe.
                  </p>
                ) : (
                  <div className="fp-form-grid">
                    {activeCategories.map((category) => (
                      <label key={category.id} className="fp-field">
                        <span>{category.name}</span>
                        <input
                          className="fp-input"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="0"
                          value={allocationsInput[category.id] ?? ''}
                          onChange={(event) =>
                            setAllocationsInput((previous) => ({
                              ...previous,
                              [category.id]: event.target.value,
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>

              <div className="fp-actions">
                <Button type="submit" disabled={saving}>
                  {saving
                    ? 'Enregistrement…'
                    : selectedBudget
                      ? 'Enregistrer le budget'
                      : `Créer le budget ${selectedYear}`}
                </Button>
              </div>
            </form>

            {overview && settings && overview.categorySummaries.length > 0 && (
              <>
                <h3>Suivi des enveloppes</h3>
                <ul className="fp-list">
                  {overview.categorySummaries.map((summary) => (
                    <li key={summary.categoryId} className="fp-row">
                      <div className="fp-row__main">
                        <p className="fp-row__title">
                          {categoryName(summary.categoryId)}{' '}
                          {summary.isOverBudget && (
                            <span className="fp-badge fp-badge--danger">Dépassement</span>
                          )}
                        </p>
                        <p className="fp-row__meta">
                          Prévu {formatMoney(summary.planned, settings.locale)} · Dépensé{' '}
                          {formatMoney(summary.spent, settings.locale)} · Reste{' '}
                          {formatMoney(summary.variance, settings.locale)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card>
            <h2 className="fp-section-title">Catégories</h2>
            <p className="fp-muted">
              Les catégories servent à ventiler le budget et les dépenses. Archiver une
              catégorie conserve son historique de dépenses.
            </p>

            {categoryWriteError && (
              <FeedbackMessage tone="error">{categoryWriteError}</FeedbackMessage>
            )}
            {categories.state.status === 'ready' && categories.state.refreshWarning && (
                <FeedbackMessage tone="warning">
                  La liste affichée peut être antérieure à la dernière modification.
                  Réessayez de l’actualiser.
                </FeedbackMessage>
              )}

            <form
              className="fp-inline-form"
              onSubmit={(event) => void handleCreateCategory(event)}
            >
              <label className="fp-field">
                <span>Nouvelle catégorie</span>
                <input
                  className="fp-input"
                  type="text"
                  value={newCategoryName}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                  placeholder="Ex. Nourriture, Transport…"
                  required
                />
              </label>
              <Button
                type="submit"
                disabled={categories.writeState.status === 'saving'}
              >
                Ajouter la catégorie
              </Button>
            </form>

            {categories.state.status === 'loading' && (
              <p className="fp-muted" role="status">
                Chargement des catégories…
              </p>
            )}
            {categories.state.status === 'error' && (
              <div className="fp-actions">
                <p role="alert">{categories.state.message}</p>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void categories.reload()}
                >
                  Réessayer
                </Button>
              </div>
            )}
            {categories.state.status === 'empty' && (
              <p className="fp-muted">Aucune catégorie pour le moment.</p>
            )}

            {categories.state.status === 'ready' && (
              <>
                {activeCategories.length > 0 && (
                  <>
                    <h3>Catégories actives</h3>
                    <ul className="fp-list">
                      {activeCategories.map((category) => (
                        <li key={category.id} className="fp-row">
                          <form
                            className="fp-inline-form"
                            onSubmit={(event) => {
                              event.preventDefault()
                              const input = new FormData(
                                event.currentTarget,
                              ).get('name')
                              void categories.updateCategory(category.id, {
                                name: typeof input === 'string' ? input : category.name,
                              })
                            }}
                          >
                            <label className="fp-field">
                              <span>Nom</span>
                              <input
                                className="fp-input"
                                type="text"
                                name="name"
                                defaultValue={category.name}
                                key={`${category.id}:${category.updatedAt}`}
                                required
                              />
                            </label>
                            <Button
                              type="submit"
                              variant="secondary"
                              size="small"
                              disabled={categories.writeState.status === 'saving'}
                            >
                              Renommer
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="small"
                              disabled={categories.writeState.status === 'saving'}
                              onClick={() => void categories.archiveCategory(category.id)}
                            >
                              Archiver
                            </Button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {archivedCategories.length > 0 && (
                  <>
                    <h3>Catégories archivées</h3>
                    <ul className="fp-list">
                      {archivedCategories.map((category) => (
                        <li key={category.id} className="fp-row">
                          <div className="fp-row__main">
                            <p className="fp-row__title">{category.name}</p>
                          </div>
                          <Button
                            type="button"
                            variant="secondary"
                            size="small"
                            disabled={categories.writeState.status === 'saving'}
                            onClick={() => void categories.restoreCategory(category.id)}
                          >
                            Restaurer
                          </Button>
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

export default BudgetPage