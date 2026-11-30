import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writePublicDataset } from '../../src/pipeline/writePublicDataset.js'
import { makePublicDataset, makeRepresentativeDataset } from '../fixtures/publicDataset.js'
import { HEADER_TO_FIELD, STAFF_ONLY_HEADERS } from '../../src/validation/csvSchema.js'

const temporaryDirectories = []
const now = () => new Date('2026-10-17T12:00:00.000Z')
async function temporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'us24-'))
  temporaryDirectories.push(directory)
  return directory
}
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

describe('US-24 JSON artifacts', () => {
  it('writes exactly four compact public JSON files and accurate separate metadata', async () => {
    const directory = await temporaryDirectory()
    const input = makePublicDataset()
    input.totalRows = 99
    input.sites.push({ ...input.sites[0], siteId: 'S2' }) // Public site without surveys.
    input.tunnels.push({ tunnelId: 'UNSURVEYED', siteId: 'S1' })
    input.surveys.push({ ...input.surveys[0], surveyDate: '2025-01-02' })
    for (const record of [...input.sites, ...input.surveys]) {
      for (const header of STAFF_ONLY_HEADERS) record[HEADER_TO_FIELD[header]] = 'synthetic secret'
      record.privateMetadata = { notes: 'synthetic secret' }
    }
    input.warnings = ['synthetic private warning']
    const metadata = await writePublicDataset(input, { outputDirectory: join(directory, 'data'), now })
    expect(metadata).toEqual({ generatedAt: now().toISOString(), sourceRowCount: 99,
      siteCount: 2, tunnelCount: 1, excludedRowCount: 0, status: 'published' })
    const files = await readdir(join(directory, 'data'))
    expect(files.sort()).toEqual(['dashboard.json', 'dataset-status.json', 'observations.json', 'sites.json'])
    const contents = await Promise.all(files.map(name => readFile(join(directory, 'data', name), 'utf8')))
    const parsed = contents.map(text => JSON.parse(text))
    expect(parsed[0].generatedAt).toBe(metadata.generatedAt)
    expect(parsed[1]).toEqual(metadata)
    expect(parsed[2]).toHaveLength(2)
    expect(parsed[3]).toHaveLength(2)
    function checkKeys(value) {
      if (value === null || typeof value !== 'object') return
      for (const [key, child] of Object.entries(value)) {
        expect([...STAFF_ONLY_HEADERS.map(header => HEADER_TO_FIELD[header]),
          'importBatchId', 'errors', 'warnings', 'privateMetadata']).not.toContain(key)
        checkKeys(child)
      }
    }
    parsed.forEach(checkKeys)
    expect(contents.join('')).not.toContain('synthetic secret')
  })

  it('writes empty authorized results with zero published counts', async () => {
    const outputDirectory = await temporaryDirectory()
    const input = makePublicDataset()
    input.sites[0].isPublic = false
    const metadata = await writePublicDataset(input, { outputDirectory, now })
    expect(metadata).toMatchObject({ sourceRowCount: 1, siteCount: 0, tunnelCount: 0 })
    expect(JSON.parse(await readFile(join(outputDirectory, 'observations.json'), 'utf8'))).toEqual([])
  })

  it('uses an ISO timestamp by default', async () => {
    const outputDirectory = await temporaryDirectory()
    const metadata = await writePublicDataset(makePublicDataset(), { outputDirectory })
    expect(new Date(metadata.generatedAt).toISOString()).toBe(metadata.generatedAt)
  })

  it('still writes output when the import has row-level errors elsewhere (#45)', async () => {
    const outputDirectory = await temporaryDirectory()
    const input = makePublicDataset()
    input.errors = [{ message: 'malformed coordinates on some other row' }]
    input.invalidRows = 1
    const metadata = await writePublicDataset(input, { outputDirectory, now })
    expect(metadata.excludedRowCount).toBe(1)
    expect(JSON.parse(await readFile(join(outputDirectory, 'sites.json'), 'utf8'))).toHaveLength(1)
  })

  it('folds conflict-excluded entities into excludedRowCount, not just invalidRows (#45 review)', async () => {
    const outputDirectory = await temporaryDirectory()
    const input = makePublicDataset()
    input.invalidRows = 2
    input.errors = [
      { message: 'malformed coordinates on some other row' },
      { message: 'malformed coordinates on another row' },
      { code: 'PUBLIC_VISIBILITY_CONFLICT', propertyName: 'S1' },
    ]
    const metadata = await writePublicDataset(input, { outputDirectory, now })
    expect(metadata.excludedRowCount).toBe(3) // 2 invalid rows + 1 conflicted site.
    expect(JSON.parse(await readFile(join(outputDirectory, 'sites.json'), 'utf8'))).toEqual([])
  })

  it('rejects an invalid clock before writing', async () => {
    const outputDirectory = await temporaryDirectory()
    await expect(writePublicDataset(makePublicDataset(), { outputDirectory, now: () => new Date(NaN) }))
      .rejects.toThrow('Invalid generation timestamp')
    expect(await readdir(outputDirectory)).toEqual([])
  })

  it('reports an invalid destination without serializing raw input', async () => {
    const root = await temporaryDirectory()
    const outputDirectory = join(root, 'file')
    await writeFile(outputDirectory, 'existing file')
    await expect(writePublicDataset(makePublicDataset(), { outputDirectory, now }))
      .rejects.toThrow('Unable to write public dataset')
    expect(await readFile(outputDirectory, 'utf8')).toBe('existing file')
  })
})

describe('US-28 dashboard.json', () => {
  it('is written with the same generatedAt as dataset-status.json and stays under 500 KB', async () => {
    const outputDirectory = await temporaryDirectory()
    const metadata = await writePublicDataset(makeRepresentativeDataset(), { outputDirectory, now })
    const dashboardText = await readFile(join(outputDirectory, 'dashboard.json'), 'utf8')
    expect(JSON.parse(dashboardText).generatedAt).toBe(metadata.generatedAt)
    expect(new TextEncoder().encode(dashboardText).length).toBeLessThan(500 * 1024)
  })
})

describe('US-37 sites.json', () => {
  it('carries each site\'s figures, no staff-only fields, and stays under 50 KB', async () => {
    const outputDirectory = await temporaryDirectory()
    await writePublicDataset(makeRepresentativeDataset(), { outputDirectory, now })
    const sitesText = await readFile(join(outputDirectory, 'sites.json'), 'utf8')
    const sites = JSON.parse(sitesText)

    // Every figure agrees with an independent count over the written
    // observations.json, which is what the browser used to calculate.
    const observations = JSON.parse(
      await readFile(join(outputDirectory, 'observations.json'), 'utf8')
    )
    const dashboard = JSON.parse(
      await readFile(join(outputDirectory, 'dashboard.json'), 'utf8')
    )
    const latestYear = observations.map((s) => s.surveyDate.slice(0, 4)).sort().at(-1)
    expect(sites).toHaveLength(6)
    for (const site of sites) {
      const own = observations.filter((s) => s.siteId === site.siteId)
      const dates = [...new Set(own.map((s) => s.surveyDate))].sort()
      const year = dates.at(-1).slice(0, 4)
      // The map's occupancy matches the dashboard's by-site chart (US-37).
      const chartRow = dashboard.charts['occupancy-by-site'][year]
        .find((row) => row.siteId === site.siteId)
      expect(site).toMatchObject({
        firstSurveyDate: dates[0],
        lastSurveyDate: dates.at(-1),
        surveyedInLatestSeason: dates.at(-1).slice(0, 4) === latestYear,
        surveyDateCount: dates.length,
        tunnelCount: new Set(own.map((s) => s.tunnelId)).size,
        occupancyYear: year,
        occupiedTunnelCount: chartRow.occupied,
        availableTunnelCount: chartRow.available,
      })
    }
    for (const field of ['observerId', 'observerEmail', 'observerFirstName', 'observerLastName', 'notes']) {
      expect(sitesText).not.toContain(field)
    }
    expect(new TextEncoder().encode(sitesText).length).toBeLessThan(50 * 1024)
  })
})
