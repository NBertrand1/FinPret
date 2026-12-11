// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Button from '../../../../src/components/ui/Button'

afterEach(() => {
  cleanup()
})

describe('Button', () => {
  it('renders its content and forwards native button attributes', () => {
    render(
      <Button
        aria-describedby="button-help"
        className="custom-button"
        type="submit"
      >
        Enregistrer
      </Button>,
    )

    const button = screen.getByRole('button', { name: 'Enregistrer' })

    expect(button.getAttribute('aria-describedby')).toBe('button-help')
    expect(button.getAttribute('type')).toBe('submit')
    expect(button.classList.contains('custom-button')).toBe(true)
  })

  it('defaults to a non-submitting button', () => {
    render(<Button>Continuer</Button>)

    expect(screen.getByRole('button', { name: 'Continuer' }).getAttribute('type'))
      .toBe('button')
  })

  it('does not activate when disabled', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(
      <Button disabled onClick={onClick}>
        Indisponible
      </Button>,
    )

    const button = screen.getByRole('button', { name: 'Indisponible' })
    expect(button.hasAttribute('disabled')).toBe(true)

    await user.click(button)

    expect(onClick).not.toHaveBeenCalled()
  })

  it('supports pointer and keyboard activation when enabled', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(<Button onClick={onClick}>Ajouter</Button>)

    const button = screen.getByRole('button', { name: 'Ajouter' })
    await user.tab()
    expect(document.activeElement).toBe(button)

    await user.keyboard('{Enter}')
    expect(onClick).toHaveBeenCalledTimes(1)

    await user.keyboard(' ')
    expect(onClick).toHaveBeenCalledTimes(2)

    await user.click(button)
    expect(onClick).toHaveBeenCalledTimes(3)
  })
})
