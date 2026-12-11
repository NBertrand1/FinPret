import { useApplicationBootstrap } from './app/initialization/use-application-bootstrap'
import './App.css'

function App() {
  const state = useApplicationBootstrap()

  return (
    <div className="bootstrap-page">
      <a className="skip-link" href="#contenu">
        Aller au contenu principal
      </a>

      <header className="site-header">
        <a className="brand" href="#contenu" aria-label="FinPrêt, accueil">
          <span className="brand-mark" aria-hidden="true">
            F
          </span>
          <span>FinPrêt</span>
        </a>
      </header>

      <main id="contenu" className="bootstrap-main">
        {state.status === 'loading' && (
          <section
            className="bootstrap-panel"
            role="status"
            aria-live="polite"
            aria-busy="true"
            aria-labelledby="bootstrap-title"
          >
            <h1 id="bootstrap-title">Chargement de FinPrêt</h1>
            <p>Lecture des paramètres et des budgets enregistrés.</p>
          </section>
        )}

        {state.status === 'onboardingRequired' && (
          <section className="bootstrap-panel" aria-labelledby="bootstrap-title">
            <h1 id="bootstrap-title">Préparation initiale nécessaire</h1>
            <p>Aucun paramètre ni budget n’a encore été enregistré.</p>
          </section>
        )}

        {state.status === 'setupIncomplete' && (
          <section className="bootstrap-panel" aria-labelledby="bootstrap-title">
            <h1 id="bootstrap-title">Configuration à reprendre</h1>
            {state.reason === 'settingsMissing' ? (
              <p>Les paramètres manquent. Les budgets déjà enregistrés sont conservés.</p>
            ) : (
              <p>Les paramètres sont enregistrés, mais aucun budget n’est encore présent.</p>
            )}
            <p>Aucune reprise ni écriture n’est lancée automatiquement.</p>
          </section>
        )}

        {state.status === 'ready' && (
          <section className="bootstrap-panel" aria-labelledby="bootstrap-title">
            <h1 id="bootstrap-title">Application initialisée</h1>
            {state.budgetAvailability?.currentYearBudget ? (
              <p>Les données locales sont prêtes pour l’année sélectionnée.</p>
            ) : (
              <p>
                Aucun budget n’est disponible pour {state.currentYear}. Les budgets des
                autres années restent conservés.
              </p>
            )}
          </section>
        )}

        {state.status === 'invalidData' && (
          <section
            className="bootstrap-panel bootstrap-panel--error"
            role="alert"
            aria-labelledby="bootstrap-title"
          >
            <h1 id="bootstrap-title">Données enregistrées invalides</h1>
            <p>Les paramètres ne peuvent pas être utilisés. Aucune valeur n’a été remplacée.</p>
          </section>
        )}

        {state.status === 'error' && (
          <section
            className="bootstrap-panel bootstrap-panel--error"
            role="alert"
            aria-labelledby="bootstrap-title"
          >
            <h1 id="bootstrap-title">Impossible de charger les données</h1>
            <p>{state.message}</p>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <span>FinPrêt</span>
        <span>Vos données restent sur cet appareil.</span>
      </footer>
    </div>
  )
}

export default App
