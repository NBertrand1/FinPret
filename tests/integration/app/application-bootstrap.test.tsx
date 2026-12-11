// @vitest-environment jsdom

import 'fake-indexeddb/auto'
import { StrictMode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'

Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: new IDBFactory(),
})

const { db } = await import('../../../src/db/database')
const writeSpies = [
  vi.spyOn(db.settings, 'add'), vi.spyOn(db.settings, 'put'),
  vi.spyOn(db.settings, 'delete'), vi.spyOn(db.settings, 'clear'),
  vi.spyOn(db.budgets, 'add'), vi.spyOn(db.budgets, 'put'),
  vi.spyOn(db.budgets, 'delete'), vi.spyOn(db.budgets, 'clear'),
  vi.spyOn(db.categories, 'add'), vi.spyOn(db.categories, 'put'),
  vi.spyOn(db.categories, 'delete'), vi.spyOn(db.categories, 'clear'),
  vi.spyOn(db.expenses, 'add'), vi.spyOn(db.expenses, 'put'),
  vi.spyOn(db.expenses, 'delete'), vi.spyOn(db.expenses, 'clear'),
  vi.spyOn(db.checklistTasks, 'add'), vi.spyOn(db.checklistTasks, 'put'),
  vi.spyOn(db.checklistTasks, 'delete'), vi.spyOn(db.checklistTasks, 'clear'),
]
const { default: App } = await import('../../../src/App')

describe('bootstrap applicatif avec IndexedDB isolée', () => {
  afterEach(() => {
    cleanup()
  })

  afterAll(() => {
    vi.restoreAllMocks()
    db.close()
  })

  it('reste en lecture seule sous StrictMode et signale une base vierge', async () => {
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    )

    expect(
      await screen.findByRole('heading', { name: 'Préparation initiale nécessaire' }),
    ).toBeTruthy()

    expect(await db.settings.count()).toBe(0)
    expect(await db.budgets.count()).toBe(0)
    expect(await db.categories.count()).toBe(0)
    expect(await db.expenses.count()).toBe(0)
    expect(await db.checklistTasks.count()).toBe(0)
    expect(writeSpies.every((spy) => spy.mock.calls.length === 0)).toBe(true)
  })
})
