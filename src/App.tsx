import Button from './components/ui/Button'
import './App.css'

function App() {
  return (
    <>
      <a className="skip-link" href="#contenu">
        Aller au contenu principal
      </a>

      <header className="site-header">
        <a className="brand" href="#accueil" aria-label="FinPrêt, accueil">
          <span className="brand-mark" aria-hidden="true">
            F
          </span>
          <span>FinPrêt</span>
        </a>
        <span className="header-note">Pour les fêtes de fin d’année 2026</span>
      </header>

      <main id="contenu">
        <section className="welcome" id="accueil" aria-labelledby="welcome-title">
          <div className="welcome-copy">
            <p className="eyebrow">Une nouvelle façon de s’organiser</p>
            <p className="brand-promise">
              Préparez vos fêtes. Maîtrisez votre budget.
            </p>
            <h1 id="welcome-title">
              Les fêtes approchent.
              <br />
              <span>Gardez l’esprit léger.</span>
            </h1>
            <p className="welcome-description">
              FinPrêt vous aidera à organiser vos dépenses pour les fêtes de fin
              d’année, simplement et à votre rythme.
            </p>
            <p className="coming-soon">
              <span className="status-dot" aria-hidden="true" />
              Le projet se prépare pour 2026.
            </p>
            <Button
              variant="primary"
              size="medium"
              disabled
              aria-describedby="start-help"
            >
              Commencer à préparer mon budget
            </Button>
            <p className="start-help" id="start-help">
              Le parcours de préparation sera disponible prochainement.
            </p>
          </div>

          <div className="welcome-art" aria-hidden="true">
            <div className="art-card">
              <span className="art-sparkle sparkle-one">✳</span>
              <span className="art-sparkle sparkle-two">✦</span>
              <span className="art-circle" />
              <span className="art-line line-one" />
              <span className="art-line line-two" />
              <span className="art-line line-three" />
              <span className="art-coin">€</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span>FinPrêt</span>
        <span>Un projet en préparation pour les fêtes 2026.</span>
      </footer>
    </>
  )
}

export default App
