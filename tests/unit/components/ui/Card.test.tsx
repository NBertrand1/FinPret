// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Card from '../../../../src/components/ui/Card'

afterEach(() => {
  cleanup()
})

describe('Card', () => {
  it('renders its children', () => {
    render(
      <Card>
        <h2>Budget des fêtes</h2>
        <p>Prévision et dépenses.</p>
      </Card>,
    )

    expect(screen.getByRole('heading', { name: 'Budget des fêtes' })).toBeTruthy()
    expect(screen.getByText('Prévision et dépenses.')).toBeTruthy()
  })

  it('forwards native div attributes and applies its public padding option', () => {
    render(
      <Card
        aria-label="Résumé du budget"
        className="custom-card"
        data-purpose="budget-summary"
        id="budget-summary"
        padding="large"
      >
        Contenu
      </Card>,
    )

    const card = screen.getByLabelText('Résumé du budget')

    expect(card.id).toBe('budget-summary')
    expect(card.getAttribute('data-purpose')).toBe('budget-summary')
    expect(card.classList.contains('custom-card')).toBe(true)
    expect(card.classList.contains('fp-card--padding-large')).toBe(true)
  })
})
