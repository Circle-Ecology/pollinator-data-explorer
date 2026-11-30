// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cloneElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import FacetedStackedBarChart from '../../src/components/FacetedStackedBarChart'
import GroupedBarChart from '../../src/components/GroupedBarChart'
import { dashboardConfig } from '../../src/content/dashboardConfig'
import { getChartMinWidth } from '../../src/utils/stackedBarOptions'

// If monitoring grows (e.g. 40 new properties in a year), charts with a bar
// per site keep each bar readable and scroll sideways inside their own box,
// like StackedBarChart already does, instead of squeezing every bar in.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => cloneElement(children, { width: 800, height: 400 }),
  }
})

afterEach(cleanup)

const chartById = (id) => dashboardConfig.flatMap((tab) => tab.charts).find((chart) => chart.id === id)

const siteRows = (count) =>
  Array.from({ length: count }, (_, index) => ({
    category: `Property ${index + 1} (Site ${index + 1})`,
    label: `Site ${index + 1}`,
    available: 100,
    values: { emergence: { sealed: 20, rate: 20 } },
  }))

const richnessRows = (sites) =>
  ['0.125', '0.25', '0.375'].flatMap((facet) =>
    Array.from({ length: sites }, (_, index) => ({
      facet,
      category: `Property ${index + 1} (Site ${index + 1})`,
      label: String(index + 1),
      counts: { Bee: 2, Wasp: 1 },
      total: 3,
    }))
  )

describe('per-site charts with many sites', () => {
  const emergence = chartById('emergence-rate-by-site')
  const richness = chartById('richness-by-diameter-site')

  it('leaves a rate-by-site chart at full width with today\'s six sites', () => {
    render(<GroupedBarChart chart={emergence} rows={siteRows(6)} />)
    const chart = screen.getByRole('img')

    expect(chart).not.toHaveAttribute('tabindex')
    expect(chart.firstElementChild.style.minWidth).toBe('')
  })

  it('gives a rate-by-site chart with 46 sites a minimum width so it scrolls sideways', () => {
    render(<GroupedBarChart chart={emergence} rows={siteRows(46)} />)
    const chart = screen.getByRole('img')

    expect(chart.firstElementChild.style.minWidth).toBe(`${getChartMinWidth(46)}px`)
    // A box that scrolls is focusable, so keyboard users can scroll it too.
    expect(chart).toHaveAttribute('tabindex', '0')
  })

  it('counts every bar in a group, e.g. Bee and Wasp side by side', () => {
    const cwd = chartById('sealed-rate-by-direction')
    const rows = Array.from({ length: 7 }, (_, index) => ({
      category: `Level ${index}`,
      available: 10,
      values: { Bee: { sealed: 1, rate: 10 }, Wasp: { sealed: 1, rate: 10 } },
    }))
    render(<GroupedBarChart chart={cwd} rows={rows} />)

    expect(screen.getByRole('img').firstElementChild.style.minWidth).toBe(`${getChartMinWidth(14)}px`)
  })

  it('leaves the richness panels at their usual width with six sites', () => {
    const { container } = render(<FacetedStackedBarChart chart={richness} rows={richnessRows(6)} />)

    expect(container.querySelector('.faceted-chart-panels').style.minWidth).toBe('')
    expect(screen.getByRole('img')).not.toHaveAttribute('tabindex')
  })

  it('widens the richness panels for 46 sites so each panel scrolls into view', () => {
    const { container } = render(<FacetedStackedBarChart chart={richness} rows={richnessRows(46)} />)

    expect(container.querySelector('.faceted-chart-panels').style.minWidth).toBe(`${3 * getChartMinWidth(46)}px`)
    expect(screen.getByRole('img')).toHaveAttribute('tabindex', '0')
  })
})
