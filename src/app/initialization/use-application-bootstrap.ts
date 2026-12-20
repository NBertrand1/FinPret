import { useCallback, useEffect, useState } from 'react'
import { appComposition } from '../composition'
import { initializeApplication } from './initialize-application'
import type { ApplicationInitializationResult } from './initialize-application'

export interface UnexpectedBootstrapError {
  status: 'error'
  source: 'bootstrap'
  message: string
}

export type ApplicationBootstrapState =
  | { status: 'loading' }
  | ApplicationInitializationResult
  | UnexpectedBootstrapError

export interface ApplicationBootstrap {
  state: ApplicationBootstrapState
  retry: () => void
}

/** Loads application state once per attempt without performing writes. */
export function useApplicationBootstrap(): ApplicationBootstrap {
  const [state, setState] = useState<ApplicationBootstrapState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let isCurrentEffect = true

    async function loadApplication(): Promise<void> {
      try {
        const result = await initializeApplication(
          appComposition.settingsRepository,
          appComposition.services.budget,
        )

        if (isCurrentEffect) setState(result)
      } catch {
        if (isCurrentEffect) {
          setState({
            status: 'error',
            source: 'bootstrap',
            message: 'FinPrêt n’a pas pu démarrer. Réessayez plus tard.',
          })
        }
      }
    }

    void loadApplication()

    return () => {
      isCurrentEffect = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((currentAttempt) => currentAttempt + 1)
  }, [])

  return { state, retry }
}