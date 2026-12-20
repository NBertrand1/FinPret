import { useApplicationBootstrap } from './app/initialization/use-application-bootstrap'
import BootstrapGate from './app/initialization/BootstrapGate'
import AppRouter from './app/router/AppRouter'
import ErrorBoundary from './components/feedback/ErrorBoundary'
import './App.css'

function App() {
  const { state, retry } = useApplicationBootstrap()

  return (
    <ErrorBoundary>
      {state.status !== 'ready' ? (
        <BootstrapGate state={state} onRetry={retry} />
      ) : (
        <AppRouter />
      )}
    </ErrorBoundary>
  )
}

export default App