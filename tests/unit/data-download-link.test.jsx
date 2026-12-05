// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import DataDownloadLink from '../../src/components/DataDownloadLink'

const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/fake-id/pub?output=csv'

describe('DataDownloadLink', () => {
  afterEach(cleanup)

  it('links to the CSV export in a new tab', () => {
    render(<DataDownloadLink csvUrl={CSV_URL} supportUrl="" />)

    const link = screen.getByRole('link', { name: 'Download the CSV file' })
    expect(link.getAttribute('href')).toBe(CSV_URL)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('renders nothing when no address is configured', () => {
    const { container } = render(<DataDownloadLink csvUrl="" />)

    expect(container.innerHTML).toBe('')
  })

  it('asks for support first, with the free download beside it', () => {
    const supportUrl = 'https://example.com/support'
    render(<DataDownloadLink csvUrl={CSV_URL} supportUrl={supportUrl} />)
    expect(screen.queryByRole('link')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Download the CSV file' }))

    const support = screen.getByRole('link', { name: 'Support our work' })
    expect(support.getAttribute('href')).toBe(supportUrl)
    expect(document.activeElement).toBe(support)
    expect(screen.getByRole('link', { name: 'Download for free' }).getAttribute('href')).toBe(CSV_URL)
  })
})
