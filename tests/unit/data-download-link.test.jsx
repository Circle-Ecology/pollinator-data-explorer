// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import DataDownloadLink from '../../src/components/DataDownloadLink'

const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/fake-id/pub?output=csv'

describe('DataDownloadLink', () => {
  afterEach(cleanup)

  it('links to the CSV export in a new tab', () => {
    render(<DataDownloadLink csvUrl={CSV_URL} />)

    const link = screen.getByRole('link', { name: 'Download the CSV file' })
    expect(link.getAttribute('href')).toBe(CSV_URL)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('renders nothing when no address is configured', () => {
    const { container } = render(<DataDownloadLink csvUrl="" />)

    expect(container.innerHTML).toBe('')
  })
})
