// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from '../../../../src/components/feedback/ErrorBoundary'

function ThrowingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('détail technique privé XYZ')
  }
  return <p>Contenu sain</p>
}

let consoleErrorSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ErrorBoundary', () => {
  it('affiche les enfants lorsqu’aucune erreur ne survient', () => {
    render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow={false} />
      </ErrorBoundary>,
    )

    expect(screen.getByText('Contenu sain')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('affiche le secours sans exposer le message technique quand un enfant lance une erreur', () => {
    render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(
      screen.getByRole('heading', { name: 'FinPrêt n’a pas pu s’afficher' }),
    ).toBeTruthy()
    expect(screen.queryByText('Contenu sain')).toBeNull()
    expect(screen.queryByText(/détail technique privé/)).toBeNull()
  })

  it('journalise de manière minimale sans données personnelles', () => {
    render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow />
      </ErrorBoundary>,
    )

    const logged = consoleErrorSpy.mock.calls.some((args: Array<unknown>) =>
      String(args[0]).includes('Erreur d’affichage'),
    )
    expect(logged).toBe(true)
  })

  it('réaffiche les enfants après réinitialisation lorsque l’erreur est temporaire', async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('heading', { name: 'FinPrêt n’a pas pu s’afficher' })).toBeTruthy()

    rerender(
      <ErrorBoundary>
        <ThrowingChild shouldThrow={false} />
      </ErrorBoundary>,
    )
    await user.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(screen.getByText('Contenu sain')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('reste sur le secours lorsque l’erreur se reproduit après réinitialisation', async () => {
    const user = userEvent.setup()
    render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow />
      </ErrorBoundary>,
    )

    await user.click(screen.getByRole('button', { name: 'Réessayer' }))

    expect(screen.getByRole('heading', { name: 'FinPrêt n’a pas pu s’afficher' })).toBeTruthy()
    expect(screen.queryByText('Contenu sain')).toBeNull()
  })
})