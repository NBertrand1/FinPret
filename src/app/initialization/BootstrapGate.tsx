import type { ReactNode } from 'react'
import Button from '../../components/ui/Button'
import SetupForm from './SetupForm'
import type { ApplicationBootstrapState } from './use-application-bootstrap'

function assertNever(value: never): never {
  throw new Error(`État de démarrage inattendu : ${JSON.stringify(value)}`)
}

function StatusPanel({ isLoading, children }: { isLoading: boolean; children: ReactNode }) {
  return (
    <section
      key="status"
      className="bootstrap-panel"
      role="status"
      aria-live="polite"
      aria-busy={isLoading}
      aria-labelledby="bootstrap-title"
    >
      {children}
    </section>
  )
}

function AlertPanel({ children }: { children: ReactNode }) {
  return (
    <section
      key="alert"
      className="bootstrap-panel bootstrap-panel--error"
      role="alert"
      aria-labelledby="bootstrap-title"
    >
      {children}
    </section>
  )
}

function renderBootstrapPanel(
  state: ApplicationBootstrapState,
  onRetry: () => void,
): ReactNode {
  switch (state.status) {
    case 'loading':
      return (
        <StatusPanel isLoading>
          <h1 id="bootstrap-title">Chargement de FinPrêt</h1>
          <p>Lecture des paramètres et des budgets enregistrés.</p>
        </StatusPanel>
      )
    case 'onboardingRequired':
      return (
        <StatusPanel isLoading={false}>
          <h1 id="bootstrap-title">Préparation initiale nécessaire</h1>
          <p>Aucun paramètre ni budget n’a encore été enregistré.</p>
          <SetupForm
            needsSettings
            needsBudget
            year={state.currentYear}
            onCompleted={onRetry}
          />
        </StatusPanel>
      )
    case 'setupIncomplete':
      return (
        <StatusPanel isLoading={false}>
          <h1 id="bootstrap-title">Configuration à reprendre</h1>
          {state.reason === 'settingsMissing' ? (
            <>
              <p>Les paramètres manquent. Les budgets déjà enregistrés sont conservés.</p>
              <p>Aucune reprise ni écriture n’est lancée automatiquement.</p>
              <SetupForm
                needsSettings
                needsBudget={!state.budgetAvailability.hasAnyBudget}
                year={state.currentYear}
                onCompleted={onRetry}
              />
            </>
          ) : (
            <>
              <p>Les paramètres sont enregistrés, mais aucun budget n’est encore présent.</p>
              <p>Aucune reprise ni écriture n’est lancée automatiquement.</p>
              <SetupForm
                needsSettings={false}
                needsBudget
                year={state.currentYear}
                existingCurrency={state.settings.currency}
                existingLocale={state.settings.locale}
                onCompleted={onRetry}
              />
            </>
          )}
        </StatusPanel>
      )
    case 'ready':
      return (
        <StatusPanel isLoading={false}>
          <h1 id="bootstrap-title">Application initialisée</h1>
          {state.budgetAvailability.currentYearBudget ? (
            <p>Les données locales sont prêtes pour l’année sélectionnée.</p>
          ) : (
            <p>
              Aucun budget n’est disponible pour {state.currentYear}. Les budgets des autres années
              restent conservés.
            </p>
          )}
        </StatusPanel>
      )
    case 'invalidData':
      return (
        <AlertPanel>
          <h1 id="bootstrap-title">Données enregistrées invalides</h1>
          <p>Les paramètres ne peuvent pas être utilisés. Aucune valeur n’a été remplacée.</p>
        </AlertPanel>
      )
    case 'error':
      return (
        <AlertPanel>
          <h1 id="bootstrap-title">Impossible de charger les données</h1>
          <p>{state.message}</p>
          <Button type="button" onClick={onRetry}>
            Réessayer
          </Button>
        </AlertPanel>
      )
    default:
      return assertNever(state)
  }
}

export interface BootstrapGateProps {
  state: ApplicationBootstrapState
  onRetry: () => void
}

function BootstrapGate({ state, onRetry }: BootstrapGateProps) {
  return (
    <div className="bootstrap-page">
      <a className="skip-link" href="#contenu">
        Aller au contenu principal
      </a>

      <header className="site-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            F
          </span>
          <span>FinPrêt</span>
        </div>
      </header>

      <main
        id="contenu"
        className="bootstrap-main"
        tabIndex={-1}
        aria-busy={state.status === 'loading'}
      >
        {renderBootstrapPanel(state, onRetry)}
      </main>

      <footer className="site-footer">
        <span>FinPrêt</span>
        <span>Vos données restent sur cet appareil.</span>
      </footer>
    </div>
  )
}

export default BootstrapGate