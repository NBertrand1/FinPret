import { useCallback, useEffect, useRef, useState } from 'react'

export type LoadableState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T; refreshing: boolean }
  | { status: 'error'; message: string }

export interface UseLoadable<T> {
  readonly state: LoadableState<T>
  /** Re-runs the loader; keeps previous data visible with `refreshing` when available. */
  reload: () => Promise<void>
}

/**
 * Runs an async loader on mount and on demand.
 *
 * The latest loader closure is always used (via ref), so callers may inline
 * the loader without retriggering loads on every render. A failed reload
 * after a successful write keeps the previous error visible only when no
 * data was ever loaded; when data exists a failed refresh surfaces as an
 * error state so users can retry explicitly.
 */
export function useLoadable<T>(
  loader: () => Promise<T>,
  errorMessage: string,
): UseLoadable<T> {
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const [state, setState] = useState<LoadableState<T>>({ status: 'loading' })
  const stateRef = useRef<LoadableState<T>>(state)
  const sequenceRef = useRef(0)

  const applyState = useCallback((next: LoadableState<T>) => {
    stateRef.current = next
    setState(next)
  }, [])

  const reload = useCallback(async () => {
    const sequence = ++sequenceRef.current
    const prior = stateRef.current
    if (prior.status === 'ready') {
      applyState({ ...prior, refreshing: true })
    } else {
      applyState({ status: 'loading' })
    }

    try {
      const data = await loaderRef.current()
      if (sequenceRef.current !== sequence) return
      applyState({ status: 'ready', data, refreshing: false })
    } catch {
      if (sequenceRef.current !== sequence) return
      applyState({ status: 'error', message: errorMessage })
    }
  }, [applyState, errorMessage])

  useEffect(() => {
    void reload()
    return () => {
      sequenceRef.current += 1
    }
  }, [reload])

  return { state, reload }
}