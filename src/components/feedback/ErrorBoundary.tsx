import { Component, type ReactNode } from 'react'
import Button from '../ui/Button'

export interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error): void {
    try {
      console.error('[FinPrêt] Erreur d’affichage.', error.name)
    } catch {
      // La journalisation ne doit jamais empêcher l’affichage du secours.
    }
  }

  handleRetry = (): void => {
    this.setState({ hasError: false })
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="bootstrap-page">
          <main className="bootstrap-main">
            <section
              className="bootstrap-panel bootstrap-panel--error"
              role="alert"
              aria-labelledby="error-boundary-title"
            >
              <h1 id="error-boundary-title">FinPrêt n’a pas pu s’afficher</h1>
              <p>Un problème est survenu lors de l’affichage. Vous pouvez réessayer.</p>
              <Button type="button" onClick={this.handleRetry}>
                Réessayer
              </Button>
            </section>
          </main>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary