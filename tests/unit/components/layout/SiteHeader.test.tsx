// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import SiteHeader from '../../../../src/components/layout/SiteHeader'

afterEach(() => {
  cleanup()
})

describe('SiteHeader', () => {
  it('affiche la marque FinPrêt dans le landmark banner', () => {
    render(<SiteHeader />)

    const banner = screen.getByRole('banner')

    expect(banner.textContent).toContain('FinPrêt')
  })

  it('n’ajoute aucune navigation secondaire', () => {
    render(<SiteHeader />)

    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })
})