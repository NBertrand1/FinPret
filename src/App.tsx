import type { ReactNode } from 'react'
import {
  useApplicationBootstrap,
  type ApplicationBootstrapState,
} from './app/initialization/use-application-bootstrap'
import './App.css'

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

function renderBootstrapPanel(state: ApplicationBootstrapState): ReactNode {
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
        </StatusPanel>
      )
    case 'setupIncomplete':
      return (
        <StatusPanel isLoading={false}>
          <h1 id="bootstrap-title">Configuration à reprendre</h1>
          {state.reason === 'settingsMissing' ? (
            <p>Les paramètres manquent. Les budgets déjà enregistrés sont conservés.</p>
          ) : (
            <p>Les paramètres sont enregistrés, mais aucun budget n’est encore présent.</p>
          )}
          <p>Aucune reprise ni écriture n’est lancée automatiquement.</p>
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
        </AlertPanel>
      )
    default:
      return assertNever(state)
  }
}

function App() {
  const state = useApplicationBootstrap()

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
        {renderBootstrapPanel(state)}
      </main>

      <footer className="site-footer">
        <span>FinPrêt</span>
        <span>Vos données restent sur cet appareil.</span>
      </footer>
    </div>
  )
}

export default App
