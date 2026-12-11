import { useEffect, useState } from 'react'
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

/** Loads application state once per mounted provider without performing writes. */
export function useApplicationBootstrap(): ApplicationBootstrapState {
  const [state, setState] = useState<ApplicationBootstrapState>({ status: 'loading' })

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
  }, [])

  return state
}
