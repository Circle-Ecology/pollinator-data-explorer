import { classifyCavityOccupancy } from './generateDashboardDataset.js'
import { PUBLIC_SITE_FIELDS } from './publicFields.js'

// US-37: per-site figures for the map and site details panel, calculated in
// the pipeline so visitors download only sites.json, never every observation.

// The fields addSiteStats adds to each site, in this order. Mirrored by the
// browser's allowlist in src/api/getPublicSites.js.
export const SITE_STAT_FIELDS = [
  'firstSurveyDate',
  'lastSurveyDate',
  'surveyedInLatestSeason',
  'surveyDateCount',
  'tunnelCount',
  'occupancyYear',
  'occupiedTunnelCount',
  'availableTunnelCount',
]

// Survey dates and surveyed tunnels per site, from published observations.
export function calculateSiteStats(observations) {
  const statsBySite = new Map()

  for (const { siteId, tunnelId, surveyDate } of observations) {
    if (!siteId) continue

    let stats = statsBySite.get(siteId)
    if (!stats) {
      stats = { tunnelIds: new Set(), surveyDates: new Set() }
      statsBySite.set(siteId, stats)
    }

    if (tunnelId) stats.tunnelIds.add(tunnelId)

    if (typeof surveyDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(surveyDate)) {
      stats.surveyDates.add(surveyDate)
    }
  }

  return statsBySite
}

// The most recent survey season in the whole dataset, as a 'YYYY' string.
// A site surveyed that season is treated as still monitored; nothing in the
// sheet says outright when a site stops being surveyed.
export function getLatestSurveyYear(statsBySite) {
  let latest = null

  for (const { surveyDates } of statsBySite.values()) {
    for (const date of surveyDates) {
      const year = date.slice(0, 4)
      if (latest === null || year > latest) latest = year
    }
  }

  return latest
}

// Occupancy of each site's holes in one season, that site's most recent one,
// by the same rules as the dashboard's Occupied Fabricated Cavities by Site
// chart (classifyCavityOccupancy), so the map and that chart always agree.
// Never-occupied retired holes are left out of `availableTunnelCount`.
function calculateSeasonOccupancy(observations, statsBySite) {
  const seasonBySite = new Map()
  for (const [siteId, { surveyDates }] of statsBySite) {
    const lastDate = [...surveyDates].sort().at(-1)
    if (lastDate) seasonBySite.set(siteId, lastDate.slice(0, 4))
  }

  const cavitiesBySite = new Map()
  for (const observation of observations) {
    const { siteId, tunnelId, surveyDate } = observation
    const year = seasonBySite.get(siteId)
    if (!year || !tunnelId || !surveyDate?.startsWith(`${year}-`)) continue

    let cavities = cavitiesBySite.get(siteId)
    if (!cavities) {
      cavities = new Map()
      cavitiesBySite.set(siteId, cavities)
    }
    const cavity = cavities.get(tunnelId)
    if (cavity) cavity.push(observation)
    else cavities.set(tunnelId, [observation])
  }

  return new Map(
    [...seasonBySite].map(([siteId, year]) => {
      const counts = { occupied: 0, empty: 0, excluded: 0 }
      for (const cavity of cavitiesBySite.get(siteId)?.values() ?? []) {
        counts[classifyCavityOccupancy(cavity)] += 1
      }
      return [
        siteId,
        {
          occupancyYear: year,
          occupiedTunnelCount: counts.occupied,
          availableTunnelCount: counts.occupied + counts.empty,
        },
      ]
    })
  )
}

// Each site's public fields plus its figures. A site with no observations
// gets null dates and zero counts. The output is built only from the
// PUBLIC_SITE_FIELDS allowlist, so even a raw record cannot leak private
// fields into sites.json.
export function addSiteStats(sites, observations) {
  const statsBySite = calculateSiteStats(observations)
  const occupancyBySite = calculateSeasonOccupancy(observations, statsBySite)
  const latestSurveyYear = getLatestSurveyYear(statsBySite)

  return sites.map((site) => {
    const stats = statsBySite.get(site.siteId)
    const dates = [...(stats?.surveyDates ?? [])].sort()
    const lastSurveyDate = dates.at(-1) ?? null

    return {
      ...Object.fromEntries(
        PUBLIC_SITE_FIELDS.map((field) => [field, site[field] ?? null])
      ),
      firstSurveyDate: dates[0] ?? null,
      lastSurveyDate,
      surveyedInLatestSeason:
        lastSurveyDate !== null &&
        lastSurveyDate.slice(0, 4) === latestSurveyYear,
      surveyDateCount: dates.length,
      tunnelCount: stats?.tunnelIds.size ?? 0,
      ...(occupancyBySite.get(site.siteId) ?? {
        occupancyYear: null,
        occupiedTunnelCount: 0,
        availableTunnelCount: 0,
      }),
    }
  })
}
