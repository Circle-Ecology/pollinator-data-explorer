// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import DashboardPanel from '../../src/components/DashboardPanel'
import { buildGenusPages, buildPanelRows } from '../../src/utils/genusProfileRows'
import { dashboardData } from '../fixtures/dashboardData'

const loadData = () => Promise.resolve(dashboardData)

async function renderEncyclopedia() {
  window.history.replaceState(null, '', '/embed?tab=encyclopedia')
  render(<DashboardPanel loadData={loadData} />)
  return screen.findByLabelText('General ID')
}

afterEach(cleanup)

describe('genus profile rows', () => {
  it("orders pages as the report does and keeps General IDs it doesn't list", () => {
    const pages = buildGenusPages({ Isodontia: {}, Heriades: {}, Newcomer: {} })

    expect(pages.map((page) => page.generalId)).toEqual(['Heriades', 'Isodontia', 'Newcomer'])
  })

  it('scales bars and availability ticks to the largest value in the panel', () => {
    const [north, south] = buildPanelRows({
      nests: 4,
      availableTotal: 10,
      rows: [{ level: 'N', nests: 3, available: 5 }, { level: 'S', nests: 1, available: 5 }],
    })

    expect(north).toMatchObject({ share: 75, availableShare: 50, barWidth: 100 })
    expect(south.share).toBe(25)
    expect(north.tickPosition).toBeCloseTo((50 / 75) * 100)
  })

  it('gives plug depth no availability tick', () => {
    const [row] = buildPanelRows({ nests: 0, rows: [{ level: 'flush', nests: 0 }] })

    expect(row).toMatchObject({ share: 0, availableShare: null, tickPosition: null })
  })
})

describe('General ID Encyclopedia tab', () => {
  it('shows the first page with its subtitle, summaries and panels', async () => {
    await renderEncyclopedia()

    expect(screen.getByRole('heading', { name: 'Heriades' })).toBeInTheDocument()
    expect(screen.getByText(/Megachilidae \| Resin bee/)).toBeInTheDocument()
    expect(screen.getByText(/Small sample/)).toBeInTheDocument()
    expect(screen.getByText('No sealed nests recorded yet')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
    const direction = screen.getByRole('table', { name: 'Log/Snag Direction' })
    expect(within(direction).getByRole('row', { name: /^N / }))
      .toHaveTextContent('100% (4), 60% of available cavities')
  })

  it('switches page from the select', async () => {
    const select = await renderEncyclopedia()

    fireEvent.change(select, { target: { value: 'Isodontia' } })

    expect(screen.getByRole('heading', { name: 'Isodontia' })).toBeInTheDocument()
    expect(screen.getByText('0 parasitized, 232 sealed nests')).toBeInTheDocument()
    expect(screen.queryByText(/Small sample/)).not.toBeInTheDocument()
  })
})
