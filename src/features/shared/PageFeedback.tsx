import type { ReactNode } from 'react'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import './shared.css'

export function PageLoading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <Card role="status" aria-live="polite" aria-busy="true">
      <p className="fp-muted">{label}</p>
    </Card>
  )
}

export function PageError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <Card role="alert" className="fp-alert-card">
      <p>{message}</p>
      <Button type="button" variant="secondary" onClick={onRetry}>
        Réessayer
      </Button>
    </Card>
  )
}

export function PageEmpty({ children }: { children: ReactNode }) {
  return <Card className="fp-empty">{children}</Card>
}

export function FeedbackMessage({
  tone,
  children,
}: {
  tone: 'error' | 'success' | 'warning'
  children: ReactNode
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`fp-feedback fp-feedback--${tone}`}
    >
      {children}
    </p>
  )
}