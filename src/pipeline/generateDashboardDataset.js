// US-28 dashboard metric helpers. Each rule from Circle Ecology's deck
// (report_v03.html) lives in exactly one named constant or function here, so a
// rule change is a one-place edit.
//
// CONFIRMED against the deck's occupancy-by-year totals (2023: 233 of 630,
// 2025: 33%, 2026: 35%):
//  - Occupied = Active, Complete or Reopened.
//  - Excluded = never occupied and at least one "Retired hole" observation.
// CONFIRMED by Circle Ecology (data guidance, Nov 2026), see docs/public-dataset.md:
//  - A sealed nest is a nest (splitNestRuns) with at least one "Sealed" record, counted per occupant type;
//    the rate is nests over the distinct cavities observed that year after the retired-hold exclusion,
//    plainly rounded.
//  - An occupant (splitOccupantRuns) is one run in a cavity. A run ends at any non-occupied observation and
//    a new one starts on Reopened -> Active or Complete, or when a recorded Plug Composition changes. Its
//    type is the first one recorded; runs with no recorded type are not counted.
//  - The genus label is the run's General ID, except that Spider/Ant(s)/Pill Bug/Other occupants are all
//    "Other" (blank General ID kept), a Bee or Wasp whose General ID is "Other" is "Other (Bee)"/"Other
//    (Wasp)", and Bee/Wasp/Unknown runs with no General ID are not counted.
//  - 2025 Other occupants come from the tally tracker (otherTally.js), not the sheet.
//  - Observation periods are 14-day blocks from 11 March; a cavity counts in every period it has an
//    occupied, typed observation, once per occupant type.
//  - Site scorecards: see scoreSite and buildScorecards. Flags no longer zero a score.
//  - Richness: distinct General IDs on any Bee or Wasp observation, by site and diameter.
import { OTHER_TALLY_TYPES, summarizeOtherTally } from './otherTally.js'

export const OCCUPIED_STATUSES = ['Active', 'Complete', 'Reopened']
export const RETIRED_STATUS = 'Retired hole'
export const NEST_OCCUPANT_TYPES = ['Bee', 'Wasp']
export const SEALED_VALUE = 'Sealed'
// Statuses that start a new occupant run after Reopened (occupant charts, scorecards).
export const RUN_RESEAL_STATUSES = ['Active', 'Complete']
// Plug Composition values that are not a nesting material: they are never a plug "change".
export const NON_MATERIAL_PLUGS = ['occupant present', 'empty']

// Plain rounding to the nearest whole percent, in integer arithmetic so that e.g. 4.5% is never
// lost to a floating-point error (the deck rounds .5 up).
const roundedPercent = (numerator, denominator) => Math.floor((200 * numerator + denominator) / (2 * denominator))
const isOccupiedStatus = status => OCCUPIED_STATUSES.includes(status)
// Occupant types as the nest rules compare them: everything but Bee, Wasp and Unknown is Other.
const nestType = type => (['Bee', 'Wasp', 'Unknown'].includes(type) ? type : 'Other')
const byDate = (a, b) => (a.surveyDate < b.surveyDate ? -1 : a.surveyDate > b.surveyDate ? 1 : 0)

export function isExcludedCavity(observations) {
  if (observations.some(o => isOccupiedStatus(o.observationStatus))) return false
  return observations.some(o => o.observationStatus === RETIRED_STATUS)
}

export function classifyCavityOccupancy(observations) {
  if (observations.some(o => isOccupiedStatus(o.observationStatus))) return 'occupied'
  if (isExcludedCavity(observations)) return 'excluded'
  return 'empty'
}

// The occupant runs in one cavity's observations, each { occupantType, generalId,
// observations } (type and General ID are null when none was ever recorded in the
// run; both are the first recorded). A run ends at any non-occupied observation; a new
// one also starts on Reopened -> Active or Complete, or when the recorded Plug
// Composition changes. Nests are split differently: see splitNestRuns.
function splitOccupantRuns(observations) {
  const runs = []
  let previousStatus = null
  let plug = null
  let open = false
  for (const o of [...observations].sort(byDate)) {
    const status = o.observationStatus
    if (!isOccupiedStatus(status)) {
      previousStatus = status
      open = false
      plug = null
      continue
    }
    const material = o.plugComposition ?? null
    const plugChanged = material !== null && plug !== null && material !== plug
    const resealed = previousStatus === 'Reopened' && RUN_RESEAL_STATUSES.includes(status)
    if (!open || resealed || plugChanged) {
      runs.push({ occupantType: null, generalId: null, observations: [] })
      plug = null
      open = true
    }
    const run = runs[runs.length - 1]
    run.observations.push(o)
    if (material !== null) plug = material
    if (run.occupantType === null && o.occupantType != null) run.occupantType = o.occupantType
    if (run.generalId === null && o.generalId != null) run.generalId = o.generalId
    previousStatus = status
  }
  return runs
}

// The nests in one cavity's observations for one year, following Circle Ecology's
// R script (data_viz_v01.R, build_occupancy_runs). Each is { occupantType, generalId,
// observations }; the type and General ID are those of its first observation, and it
// holds every observation up to the next nest, Empty visits included. Retired hole
// observations are ignored. A new nest starts when:
//  - an Active or Complete observation with Whole or hole = Sealed comes right after
//    an Empty or Reopened one;
//  - the first visit is already such an observation and records no nesting material;
//  - the plug changes from the last nesting material recorded ('occupant present' and
//    'empty' are not materials); or
//  - a material is recorded for the first time, unless a nest opened by one of the
//    first two rules is running and the occupant type is unchanged.
// Observations before the first nest starts belong to none.
export function splitNestRuns(observations) {
  const nests = []
  let previous = null
  let lastMaterial = null
  let openedByStatus = false
  const rows = [...observations].filter(o => o.observationStatus !== RETIRED_STATUS).sort(byDate)
  for (const o of rows) {
    const material = o.plugComposition != null && !NON_MATERIAL_PLUGS.includes(o.plugComposition)
      ? o.plugComposition : null
    const sealedNow = RUN_RESEAL_STATUSES.includes(o.observationStatus) && o.wholeOrHole === SEALED_VALUE
    const statusStart = sealedNow && ['Empty', 'Reopened'].includes(previous?.observationStatus)
    const firstVisitStart = sealedNow && previous === null && material === null
    const sameType = o.occupantType != null && previous?.occupantType != null &&
      nestType(o.occupantType) === nestType(previous.occupantType)
    const materialStart = material !== null &&
      (lastMaterial === null ? !(openedByStatus && sameType) : material !== lastMaterial)
    if (statusStart || firstVisitStart || materialStart) {
      nests.push({ occupantType: o.occupantType ?? null, generalId: o.generalId ?? null, observations: [] })
    }
    nests.at(-1)?.observations.push(o)
    openedByStatus ||= statusStart || firstVisitStart
    if (material !== null) lastMaterial = material
    previous = o
  }
  return nests
}

// The same runs as { occupantType, generalId } only.
export function listOccupantRuns(observations) {
  return splitOccupantRuns(observations).map(({ occupantType, generalId }) => ({ occupantType, generalId }))
}

export function countOccupantRuns(observations) {
  return listOccupantRuns(observations).length
}

// Sealed nests of one occupant type in a cavity's observations: each nest of that
// type that has at least one "Sealed" record counts once.
export function countSealedNests(observations, occupantType) {
  return splitNestRuns(observations)
    .filter(nest => nest.occupantType === occupantType && nest.observations.some(o => o.wholeOrHole === SEALED_VALUE))
    .length
}

// cavities: [{ group, observations }] (group = the factor value, e.g. 'Log').
// Returns { [group]: { available, Bee: { sealed, rate }, Wasp: { sealed, rate } } },
// where `available` is the non-excluded cavities observed that year.
export function computeSealedNestRate(cavities, year) {
  const prefix = `${year}-`
  const result = {}
  for (const { group, observations } of cavities) {
    const inYear = observations.filter(o => o.surveyDate.startsWith(prefix))
    if (inYear.length === 0 || isExcludedCavity(inYear)) continue
    const entry = (result[group] ??= {
      available: 0,
      ...Object.fromEntries(NEST_OCCUPANT_TYPES.map(type => [type, { sealed: 0, rate: 0 }])),
    })
    entry.available += 1
    for (const type of NEST_OCCUPANT_TYPES) entry[type].sealed += countSealedNests(inYear, type)
  }
  for (const entry of Object.values(result)) {
    for (const type of NEST_OCCUPANT_TYPES) {
      entry[type].rate = roundedPercent(entry[type].sealed, entry.available)
    }
  }
  return result
}

// Nest conditions (deck: "Number of Nests by Observation Status"). A nest (splitNestRuns)
// is counted under every status it ever recorded, so the bars overlap and can add up to
// more than the nests: Active and Complete from Observation Status; Emerged, Parasitized
// and Chalkbrood from an Emergence, Parasitism or Chalkbrood Characteristics "Whole or
// hole" record. `sealed` is nests with a Sealed record and `parasitizedRate` is
// parasitized / sealed as a percentage to one decimal (null when nothing is sealed).
// Matches every value on report_v04's three charts.
export const NEST_STATUS_TYPES = ['Bee', 'Wasp']
export function countNestStatuses(cavityObservations, occupantType) {
  const counts = { Active: 0, Complete: 0, Emerged: 0, Parasitized: 0, Chalkbrood: 0, sealed: 0 }
  for (const observations of cavityObservations) {
    for (const run of splitNestRuns(observations)) {
      if (run.occupantType !== occupantType) continue
      const records = run.observations
      if (records.some(o => o.observationStatus === 'Active')) counts.Active += 1
      if (records.some(o => o.observationStatus === 'Complete')) counts.Complete += 1
      if (records.some(o => o.wholeOrHole === 'Emergence')) counts.Emerged += 1
      if (records.some(o => o.wholeOrHole === 'Parasitism')) counts.Parasitized += 1
      if (records.some(o => o.wholeOrHole === 'Chalkbrood Characteristics')) counts.Chalkbrood += 1
      if (records.some(o => o.wholeOrHole === SEALED_VALUE)) counts.sealed += 1
    }
  }
  return {
    occupantType, ...counts,
    parasitizedRate: counts.sealed === 0 ? null : Math.round((counts.Parasitized / counts.sealed) * 1000) / 10,
  }
}

// Plug depth by year (deck: "Number of Nests by Plug Depth"). The unit is the cavity, not the nest:
// every cavity that held a Bee, Wasp or Unknown occupant in the year counts once, at the last Plug
// Depth recorded on one of its occupied observations of those types ("end of season"). Cavities
// with no depth are left out, and so are depths that are not one of the six levels (the garbled
// export values; `unrecognized` counts them). The sheet's "1/2 inch" is sometimes exported with the
// "1/2" turned into replacement characters (U+FFFD); report_v04 has those as "1/2 inch", so they are
// read as that (see normalizePlugDepth). Against report_v04's data: 2023 matches exactly (28 and 10),
// 2026 matches (694, 1/2 inch 96), and 2025 is 1 short of 765 (flush 259 vs 260) on the live sheet.
export const PLUG_DEPTH_TYPES = ['Bee', 'Wasp', 'Unknown']
const GARBLED_HALF_INCH = /^\uFFFD+ inch$/
const normalizePlugDepth = depth => (GARBLED_HALF_INCH.test(depth) ? '1/2 inch' : depth)
export function countPlugDepths(cavityObservations) {
  const counts = new Map()
  let unrecognized = 0
  for (const observations of cavityObservations) {
    const recorded = [...observations].sort(byDate).reverse().find(o =>
      isOccupiedStatus(o.observationStatus) && PLUG_DEPTH_TYPES.includes(o.occupantType) && o.plugDepth != null)?.plugDepth
    if (recorded === undefined) continue
    const depth = normalizePlugDepth(recorded)
    if (PLUG_DEPTH_LEVELS.includes(depth)) counts.set(depth, (counts.get(depth) ?? 0) + 1)
    else unrecognized += 1
  }
  const rows = PLUG_DEPTH_LEVELS.map(level => ({ level, nests: counts.get(level) ?? 0 }))
  return { total: rows.reduce((sum, row) => sum + row.nests, 0), unrecognized, rows }
}

// Chart ids. The dashboard config (US-29) must use these exact `id` values.
export const CHART_IDS = {
  occupancyByYear: 'occupancy-by-year',
  occupancyBySite: 'occupancy-by-site',
  occupantsByYearType: 'occupants-by-year-type',
  occupantsBySite: 'occupants-by-site',
  occupantsBySiteType: 'occupants-by-site-type',
  otherBySiteType: 'other-by-site-type',
  occupantsByTypeGenus: 'occupants-by-type-genus',
  occupantsByGenus: 'occupants-by-genus',
  multiGenusCavitiesBySite: 'multi-genus-cavities-by-site',
  genusProfile: 'genus-profile',
  richnessByDiameterSite: 'richness-by-diameter-site',
  nestStatusByType: 'nest-status-by-type',
  plugDepthByYear: 'plug-depth-by-year',
  emergenceRateBySite: 'emergence-rate-by-site',
  occupantsByPeriodType: 'occupants-by-period-type',
  otherByPeriodType: 'other-by-period-type',
  scorecardGenera: 'scorecard-genera',
  scorecardAllSites: 'scorecard-all-sites',
  scorecardSiteOverYears: 'scorecard-site-over-years',
  sealedRateByCwd: 'sealed-rate-by-cwd',
  sealedRateBySubstrate: 'sealed-rate-by-substrate',
  sealedRateByDirection: 'sealed-rate-by-direction',
  sealedRateByInstallYear: 'sealed-rate-by-install-year',
  sealedRateByDiameter: 'sealed-rate-by-diameter',
}

// Nest-site factors for the sealed nest rate charts: chart id -> the group a
// tunnel falls in (null = leave the cavity out of that chart). Installation year
// and direction are split by Log/Snag as in the deck ("2025 Log", "N Log").
const SEALED_RATE_FACTORS = {
  [CHART_IDS.sealedRateByCwd]: t => t.coarseWoodyDebrisType,
  [CHART_IDS.sealedRateBySubstrate]: t => t.substrateType,
  [CHART_IDS.sealedRateByDirection]: t =>
    (t.direction != null && t.coarseWoodyDebrisType != null ? `${t.direction} ${t.coarseWoodyDebrisType}` : null),
  [CHART_IDS.sealedRateByInstallYear]: t =>
    (t.installationYear != null && t.coarseWoodyDebrisType != null ? `${t.installationYear} ${t.coarseWoodyDebrisType}` : null),
  [CHART_IDS.sealedRateByDiameter]: t => (t.tunnelDiameterInches != null ? String(t.tunnelDiameterInches) : null),
}

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
// Plain numbers (diameters) sort by value; labels like "2025 Log" sort as text with
// embedded numbers in order. localeCompare's numeric mode alone would put 0.25 before 0.125.
function compareGroups(a, b) {
  const [x, y] = [Number(a), Number(b)]
  return Number.isFinite(x) && Number.isFinite(y) ? x - y : a.localeCompare(b, 'en', { numeric: true })
}
const yearOf = observation => observation.surveyDate.slice(0, 4)

function tally(cavityObservations) {
  const counts = { occupied: 0, empty: 0, excluded: 0 }
  for (const observations of cavityObservations) counts[classifyCavityOccupancy(observations)] += 1
  // `available` is the denominator: excluded cavities are not counted as Empty.
  return { ...counts, available: counts.occupied + counts.empty }
}

// Occupant chart categories. Anything that is not Bee, Wasp or Unknown is "Other";
// the Other-occupants chart then splits that by its own type.
export const OCCUPANT_TYPES = ['Bee', 'Wasp', 'Unknown', 'Other']
export const OTHER_OCCUPANT_TYPES = OTHER_TALLY_TYPES
const occupantCategory = type => (['Bee', 'Wasp', 'Unknown'].includes(type) ? type : 'Other')
// The Other-occupants chart type of an occupant ({ occupantType, generalId }). In 2023 spiders were
// recorded as occupant type Other with General ID "Spider", so the General ID is what tells them apart.
const otherCategory = ({ occupantType, generalId }) => {
  if (['Spider', 'Ant(s)', 'Pill Bug'].includes(occupantType)) return occupantType
  return generalId === 'Spider' ? 'Spider' : 'Other'
}
// The Other-type breakdowns leave out Other occupants whose General ID is "Unknown" (the occupant
// charts keep them), per Circle Ecology.
const inOtherBreakdown = ({ generalId }) => generalId !== 'Unknown'

// The deck's General ID label for an occupant run, or null when it has none.
function genusLabel({ occupantType, generalId }) {
  if (occupantType === null) return null
  if (occupantCategory(occupantType) === 'Other') return 'Other'
  if (generalId === null) return null
  return generalId === 'Other' ? `Other (${occupantType})` : generalId
}

// Circle Ecology's multi-genus cavity use: a cavity counts when two or more distinct General IDs
// were recorded on any of its observations in the year.
const distinctGeneralIds = observations => new Set(observations.map(o => o.generalId).filter(id => id != null))

const byCountThenName = (a, b) => b.total - a.total || compareGroups(a.generalId, b.generalId)

function zeroCounts(keys) {
  return Object.fromEntries(keys.map(key => [key, 0]))
}

// Typed occupant runs of a group of cavities -> counts per category plus a total.
function occupantCounts(cavityObservations, keys, categorize) {
  const counts = { ...zeroCounts(keys), total: 0 }
  for (const observations of cavityObservations) {
    for (const { occupantType } of listOccupantRuns(observations)) {
      if (occupantType === null) continue
      counts[categorize(occupantType)] += 1
      counts.total += 1
    }
  }
  return counts
}

// ---- Genus profiles (US-36). One profile per bee/wasp General ID, all years combined. ----

const PLUG_DEPTH_LEVELS = ['1.1 inches', '1 inch', '1/2 inch', '1/16 inch', 'flush', 'protruding']
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const ordinal = n => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]} season`

// Panels with an availability tick: where a nest sits vs. where cavities exist.
// `level` is a function of a cavity-year (its tunnel and year), or null to skip it.
const PROFILE_PANELS = {
  direction: { level: c => c.tunnel.direction ?? null, order: level => COMPASS.indexOf(level) },
  age: { level: c => (c.tunnel.installationYear != null ? c.year - c.tunnel.installationYear + 1 : null) },
  cwd: { level: c => c.tunnel.coarseWoodyDebrisType ?? null },
  substrate: { level: c => c.tunnel.substrateType ?? null },
  diameter: { level: c => (c.tunnel.tunnelDiameterInches != null ? String(c.tunnel.tunnelDiameterInches) : null) },
}

// The observation holding a cavity's end-of-season plug depth, for the genus pages.
function endOfSeasonPlug(observations) {
  return [...observations].sort(byDate).reverse().find(o =>
    isOccupiedStatus(o.observationStatus) && NEST_OCCUPANT_TYPES.includes(o.occupantType) && o.plugDepth != null)
}

// cavityYears: [{ year, siteId, tunnel, observations }] (every cavity observed in a year).
function buildGenusProfiles(cavityYears) {
  const available = cavityYears.filter(c => !isExcludedCavity(c.observations))
  const nestsByGenus = new Map()
  for (const cavity of cavityYears) {
    for (const run of splitNestRuns(cavity.observations)) {
      const label = genusLabel(run)
      if (label === null || label === 'Unknown' || label.startsWith('Other')) continue
      if (!nestsByGenus.has(label)) nestsByGenus.set(label, [])
      nestsByGenus.get(label).push({ cavity, run })
    }
  }

  const profiles = {}
  for (const generalId of [...nestsByGenus.keys()].sort(compareGroups)) {
    const nests = nestsByGenus.get(generalId)
    // Multi-genus cavity use: a cavity-year counts for this General ID when any of its
    // observations recorded it, whether or not a nest took that label.
    const cavities = cavityYears.filter(c => distinctGeneralIds(c.observations).has(generalId))
    const sharedWith = new Map()
    let shared = 0
    for (const cavity of cavities) {
      const others = new Set([...distinctGeneralIds(cavity.observations)].filter(id => id !== generalId))
      if (others.size > 0) shared += 1
      for (const id of others) sharedWith.set(id, (sharedWith.get(id) ?? 0) + 1)
    }

    // Availability covers only the years this General ID was recorded, as in report_v04.
    const years = new Set(nests.map(n => n.cavity.year))
    const panels = {}
    for (const [name, { level, order }] of Object.entries(PROFILE_PANELS)) {
      const availableBy = new Map()
      for (const cavity of available.filter(c => years.has(c.year))) {
        const key = level(cavity)
        if (key !== null) availableBy.set(key, (availableBy.get(key) ?? 0) + 1)
      }
      const nestsBy = new Map()
      for (const { cavity } of nests) {
        const key = level(cavity)
        if (key !== null) nestsBy.set(key, (nestsBy.get(key) ?? 0) + 1)
      }
      const keys = [...availableBy.keys()].sort(name === 'age'
        ? (a, b) => a - b
        : (a, b) => (order ? order(a) - order(b) : compareGroups(String(a), String(b))))
      panels[name] = {
        nests: [...nestsBy.values()].reduce((sum, count) => sum + count, 0),
        availableTotal: [...availableBy.values()].reduce((sum, count) => sum + count, 0),
        rows: keys.map(key => ({
          level: name === 'age' ? ordinal(key) : key,
          nests: nestsBy.get(key) ?? 0,
          available: availableBy.get(key),
        })),
      }
    }
    // Plug depth: one end-of-season reading per cavity per year, as in report_v04: the last depth
    // on an occupied Bee or Wasp observation, counted for that observation's General ID. Leaves out
    // 2023 and has no availability tick.
    const depthCounts = new Map()
    for (const cavity of cavityYears) {
      if (cavity.year === 2023) continue
      const last = endOfSeasonPlug(cavity.observations)
      if (last?.generalId !== generalId) continue
      const level = normalizePlugDepth(last.plugDepth)
      if (PLUG_DEPTH_LEVELS.includes(level)) depthCounts.set(level, (depthCounts.get(level) ?? 0) + 1)
    }
    panels.plugDepth = {
      nests: [...depthCounts.values()].reduce((sum, count) => sum + count, 0),
      rows: PLUG_DEPTH_LEVELS.map(level => ({ level, nests: depthCounts.get(level) ?? 0 })),
    }

    profiles[generalId] = {
      generalId,
      nests: nests.length,
      years: [...new Set(nests.map(n => n.cavity.year))].sort((a, b) => a - b),
      sites: new Set(nests.map(n => n.cavity.siteId)).size,
      sealedNests: nests.filter(n => n.run.observations.some(o => o.wholeOrHole === SEALED_VALUE)).length,
      parasitized: nests.filter(n => n.run.observations.some(o => o.wholeOrHole === 'Parasitism')).length,
      competition: {
        cavities: cavities.length,
        shared,
        sharedWith: [...sharedWith].map(([id, count]) => ({ generalId: id, cavities: count }))
          .sort((a, b) => b.cavities - a.cavities || compareGroups(a.generalId, b.generalId)),
      },
      panels,
    }
  }
  return profiles
}

// ---- Observation periods (US-31): the deck's fixed two-week calendar. ----

const DAY_MS = 86400000
export const OBSERVATION_PERIOD_DAYS = 14
const seasonStart = year => Date.UTC(year, 2, 11)
const isoDate = ms => new Date(ms).toISOString().slice(0, 10)

// Index of the 14-day period (0 = starting 11 March) a survey date falls in, or null before the season.
export function periodIndex(surveyDate) {
  const days = Math.floor((Date.parse(surveyDate) - seasonStart(Number(surveyDate.slice(0, 4)))) / DAY_MS)
  return days < 0 ? null : Math.floor(days / OBSERVATION_PERIOD_DAYS)
}

// Per period, how many cavities were occupied by each category: a cavity counts once per
// category in every period it has an occupied observation with a recorded type.
function periodCounts(cavities, keys, categorize, include) {
  const byPeriod = new Map()
  for (const { observations } of cavities) {
    const seen = new Set()
    for (const o of observations) {
      if (!isOccupiedStatus(o.observationStatus) || o.occupantType == null || !include(o)) continue
      const period = periodIndex(o.surveyDate)
      if (period === null) continue
      seen.add(`${period}|${categorize(o)}`)
    }
    for (const entry of seen) {
      const [period, category] = entry.split('|')
      const counts = byPeriod.get(Number(period)) ?? { ...zeroCounts(keys), total: 0 }
      counts[category] += 1
      counts.total += 1
      byPeriod.set(Number(period), counts)
    }
  }
  return byPeriod
}

// The 2025 tracker's counts per period: for each site the highest count of each type among its
// visits in the period, summed over sites. Returns Map(period -> { ...counts, total }).
function tallyPeriodCounts(yearTally) {
  const perSite = new Map()
  for (const [siteId, { visits }] of yearTally) {
    for (const visit of visits) {
      const period = periodIndex(visit.date)
      if (period === null) continue
      const best = perSite.get(`${siteId}|${period}`) ?? { period, ...zeroCounts(OTHER_OCCUPANT_TYPES) }
      for (const type of OTHER_OCCUPANT_TYPES) best[type] = Math.max(best[type], visit[type])
      perSite.set(`${siteId}|${period}`, best)
    }
  }
  const byPeriod = new Map()
  for (const { period, ...counts } of perSite.values()) {
    const sum = byPeriod.get(period) ?? { ...zeroCounts(OTHER_OCCUPANT_TYPES), total: 0 }
    for (const type of OTHER_OCCUPANT_TYPES) { sum[type] += counts[type]; sum.total += counts[type] }
    byPeriod.set(period, sum)
  }
  return byPeriod
}

// Rows for every period from the start of the season through one period past the last
// survey (empty periods are kept so the season's shape is honest).
function periodRows(year, lastSurveyPeriod, keys, byPeriod) {
  return Array.from({ length: lastSurveyPeriod + 2 }, (_, period) => ({
    period,
    start: isoDate(seasonStart(year) + period * OBSERVATION_PERIOD_DAYS * DAY_MS),
    end: isoDate(seasonStart(year) + (period * OBSERVATION_PERIOD_DAYS + OBSERVATION_PERIOD_DAYS - 1) * DAY_MS),
    ...(byPeriod.get(period) ?? { ...zeroCounts(keys), total: 0 }),
  }))
}

// ---- Site scorecards (US-35) ----

export const SCORE_THRESHOLD = 0.30
export const SCORE_MAX = 24
// report_v04 uses four categories: Low (up to 5), Medium (6-10), High (11-15) and Very High (16 and up).
// Each value is the lowest score in its category. Inferred from every score in the deck, so confirm with
// Circle Ecology; staff can change them here.
export const SCORE_CATEGORY_MINIMUMS = { medium: 6, high: 11, veryHigh: 16 }
const SCORE_CATEGORIES = [
  { min: SCORE_CATEGORY_MINIMUMS.veryHigh, name: 'Very High' },
  { min: SCORE_CATEGORY_MINIMUMS.high, name: 'High' },
  { min: SCORE_CATEGORY_MINIMUMS.medium, name: 'Medium' },
  { min: 0, name: 'Low' },
]
// Condition ids. The scorecard calls the old "Competition" condition "Multi-genus cavity use"
// (Circle Ecology, Nov 2026); the genus profile pages keep their own `competition` field.
export const SCORECARD_CONDITION_LABELS = {
  parasitism: 'Parasitism',
  chalkbrood: 'Chalkbrood Characteristics',
  multiGenus: 'Multi-genus cavity use',
  other: 'Other Occupants',
  megachile: 'Megachile (Eutricharaea)',
  osmiaMud: 'Osmia (mud)',
  emergence: 'Emergence',
}
const FLAG_CONDITIONS = ['parasitism', 'chalkbrood', 'multiGenus', 'other', 'megachile', 'osmiaMud']
const BONUS_CONDITIONS = ['parasitism', 'multiGenus', 'other']
const SCORE_THRESHOLD_PERCENT = Math.round(SCORE_THRESHOLD * 100)

// Integer arithmetic so that exactly 30% is never flagged by a rounding error.
const exceedsThreshold = ({ numerator, denominator }) => numerator * 100 > SCORE_THRESHOLD_PERCENT * denominator
const withinThreshold = ({ numerator, denominator }) => numerator > 0 && numerator * 100 <= SCORE_THRESHOLD_PERCENT * denominator

/**
 * Pure: score one site in one year. `summary` is
 * { presentGenera, uniqueGenera, emergenceRecorded, conditions: { [id]: { numerator, denominator } } }.
 * +1 per genus present; +1 for each of Parasitism, Multi-genus cavity use and Other Occupants that is
 * above 0% and at most 30%; +1 if Emergence is recorded; +1 (once) if any genus was found only at this
 * site. A flag condition above 30% marks the site `flagged` and lists it in `flags`, but no longer
 * zeroes the score (Circle Ecology, Nov 2026: a flag means "evaluate and manage", not "bad"); the
 * flagged condition just earns no point and is shown in a flag colour.
 */
export function scoreSite({ presentGenera, uniqueGenera, emergenceRecorded, conditions }) {
  const flags = FLAG_CONDITIONS.filter(id => exceedsThreshold(conditions[id]))
  const bonuses = BONUS_CONDITIONS.filter(id => withinThreshold(conditions[id]))
  if (emergenceRecorded) bonuses.push('emergence')
  if (uniqueGenera.length > 0) bonuses.push('uniqueGenus')
  const score = presentGenera.length + bonuses.length
  const category = SCORE_CATEGORIES.find(({ min }) => score >= min).name
  return { score, max: SCORE_MAX, category, flagged: flags.length > 0, flags, bonuses }
}

const ratePercent = ({ numerator, denominator }) => (denominator > 0 ? roundedPercent(numerator, denominator) : null)

function conditionState(id, condition) {
  if (FLAG_CONDITIONS.includes(id) && exceedsThreshold(condition)) return 'flag'
  if (BONUS_CONDITIONS.includes(id) && withinThreshold(condition)) return 'bonus'
  return 'none'
}

// Genus a nest counts under on the scorecard: bees, wasps and Unknown only, not the Other occupants.
function scorecardGenus({ occupantType, generalId }) {
  if (occupantType === null || generalId === null || generalId === 'Other') return null
  return occupantCategory(occupantType) === 'Other' ? null : generalId
}

// cavityYears: [{ year, siteId, tunnel, observations }].
function buildScorecards(cavityYears, tally) {
  // Which genera exist (and whether each is a bee or a wasp genus), over all years.
  const votes = new Map()
  for (const { observations } of cavityYears) {
    for (const run of splitOccupantRuns(observations)) {
      const genus = scorecardGenus(run)
      if (genus === null) continue
      const tally = votes.get(genus) ?? { Bee: 0, Wasp: 0 }
      if (run.occupantType === 'Bee' || run.occupantType === 'Wasp') tally[run.occupantType] += 1
      votes.set(genus, tally)
    }
  }
  const groupOf = genus => (genus === 'Unknown' ? 'Unknown' : votes.get(genus).Wasp > votes.get(genus).Bee ? 'Wasp' : 'Bee')
  const groupOrder = { Bee: 0, Wasp: 1, Unknown: 2 }
  const genera = [...new Set([...votes.keys(), 'Unknown'])].map(genus => ({ genus, group: groupOf(genus) }))
    .sort((a, b) => groupOrder[a.group] - groupOrder[b.group] || compareGroups(a.genus, b.genus))

  // Group cavities by year and site.
  const bySiteYear = new Map()
  for (const cavity of cavityYears) {
    const key = `${cavity.year}|${cavity.siteId}`
    if (!bySiteYear.has(key)) bySiteYear.set(key, { year: cavity.year, siteId: cavity.siteId, cavities: [] })
    bySiteYear.get(key).cavities.push(cavity)
  }

  const summaries = [...bySiteYear.values()].map(({ year, siteId, cavities }) => {
    const nests = cavities.flatMap(c => splitOccupantRuns(c.observations)).filter(run => run.occupantType !== null)
    const sealed = nests.filter(run => run.observations.some(o => o.wholeOrHole === SEALED_VALUE))
    const count = (list, test) => list.filter(test).length
    // 2025: the tracker's peak Other count replaces the Other occupants recorded in the sheet.
    const tracked = tally.get(String(year))?.get(siteId)?.peak ?? null
    const sheetOther = count(nests, run => occupantCategory(run.occupantType) === 'Other')
    const otherOccupants = tracked === null ? sheetOther : tracked.total
    // "All occupants at the site that year, across all occupant types."
    const occupants = nests.length - sheetOther + otherOccupants
    // Multi-genus cavity use: cavities with more than one distinct General ID, out of the cavities that
    // have at least one (a cavity with no General ID cannot show multi-genus use).
    const idCounts = cavities.map(c => distinctGeneralIds(c.observations).size)
    const hasRecord = value => run => run.observations.some(o => o.wholeOrHole === value)
    const conditions = {
      parasitism: { numerator: count(nests, hasRecord('Parasitism')), denominator: sealed.length },
      chalkbrood: { numerator: count(nests, hasRecord('Chalkbrood Characteristics')), denominator: occupants },
      multiGenus: { numerator: count(idCounts, n => n > 1), denominator: count(idCounts, n => n > 0) },
      other: { numerator: otherOccupants, denominator: occupants },
      // Megachile (Eutricharaea) occupants minus any ever recorded as Parasitism or Chalkbrood
      // Characteristics, over all occupants (those still included in the denominator).
      megachile: {
        numerator: count(nests, run => run.generalId === 'Megachile (Eutricharaea)' &&
          !hasRecord('Parasitism')(run) && !hasRecord('Chalkbrood Characteristics')(run)),
        denominator: occupants,
      },
      osmiaMud: { numerator: count(nests, run => run.generalId === 'Osmia (mud)'), denominator: occupants },
    }
    const emergence = { numerator: count(nests, hasRecord('Emergence')), denominator: sealed.length }
    const presentGenera = [...new Set(nests.map(scorecardGenus).filter(g => g !== null))].sort(compareGroups)
    // Each present genus as a share of all the site's occupants, the same denominator as the
    // Other Occupants and Osmia (mud) conditions.
    const generaShares = Object.fromEntries(presentGenera.map(genus => {
      const share = { numerator: count(nests, run => scorecardGenus(run) === genus), denominator: occupants }
      return [genus, { ...share, rate: ratePercent(share) }]
    }))
    return {
      year, siteId, conditions, emergence, presentGenera, generaShares,
      siteNumber: cavities.map(c => c.tunnel.blockNumber).find(n => n != null) ?? null,
      emergenceRecorded: nests.some(run => (run.occupantType === 'Bee' || run.occupantType === 'Wasp') && hasRecord('Emergence')(run)),
    }
  })

  const entries = summaries.map(summary => {
    const others = summaries.filter(o => o.year === summary.year && o.siteId !== summary.siteId)
    const uniqueGenera = summary.presentGenera.filter(g => !others.some(o => o.presentGenera.includes(g)))
    const scored = scoreSite({ ...summary, uniqueGenera, emergenceRecorded: summary.emergenceRecorded })
    const conditions = Object.fromEntries(Object.entries(summary.conditions).map(([id, c]) =>
      [id, { ...c, rate: ratePercent(c), state: conditionState(id, c) }]))
    conditions.emergence = { ...summary.emergence, rate: ratePercent(summary.emergence), recorded: summary.emergenceRecorded }
    return { year: summary.year, entry: {
      siteId: summary.siteId, siteNumber: summary.siteNumber,
      presentGenera: summary.presentGenera, uniqueGenera, generaShares: summary.generaShares, conditions, ...scored,
    } }
  })

  const allSites = {}
  for (const { year, entry } of entries) (allSites[year] ??= []).push(entry)
  const siteLabel = entry => Number(entry.siteNumber ?? Infinity)
  for (const list of Object.values(allSites)) {
    list.sort((a, b) => siteLabel(a) - siteLabel(b) || compareGroups(a.siteId, b.siteId))
  }
  // A site across years: only sites with more than one year of data (the deck leaves out Site 2, 2023 only).
  const siteOverYears = {}
  for (const { year, entry } of entries) (siteOverYears[entry.siteId] ??= {})[year] = entry
  for (const siteId of Object.keys(siteOverYears)) {
    if (Object.keys(siteOverYears[siteId]).length < 2) delete siteOverYears[siteId]
  }
  return { genera, allSites, siteOverYears }
}

// Emergence rate by site (US-34): the scorecard's Emergence row, so the two always agree. Emergence was
// recorded directly in Fulcrum from 2026; earlier years' Emergence was inferred during historical
// cleaning, so (as in the deck) those years are left out.
export const EMERGENCE_RECORDED_FROM = 2026
function emergenceRateBySite(allSites, siteById) {
  const result = {}
  for (const [year, entries] of Object.entries(allSites)) {
    if (Number(year) < EMERGENCE_RECORDED_FROM) continue
    result[year] = entries.map(({ siteId, siteNumber, conditions: { emergence } }) => ({
      siteId, siteNumber, propertyName: siteById.get(siteId)?.propertyName ?? null,
      emerged: emergence.numerator, sealed: emergence.denominator, rate: emergence.rate,
    }))
  }
  return result
}

/**
 * Pure: precompute every dashboard figure from the PUBLIC dataset.
 * `publicDataset` is { sites, observations } from generatePublicDataset;
 * `tunnels` supplies the nest-site factors (see SEALED_RATE_FACTORS). Only those
 * fields are read, and only aggregates are emitted, so no staff-only data can
 * reach the output. Every aggregate carries its counts and denominator.
 * Shape: { generatedAt, years, charts: { [chartId]: { [year]: rows } } }.
 */
export function generateDashboardDataset({ sites, observations }, tunnels, generatedAt, { otherTallyVisits = [] } = {}) {
  const tunnelById = new Map(tunnels.map(t => [t.tunnelId, t]))
  const siteIdByBlock = new Map()
  for (const t of tunnels) {
    if (t.blockNumber != null && t.siteId != null && !siteIdByBlock.has(String(t.blockNumber))) {
      siteIdByBlock.set(String(t.blockNumber), t.siteId)
    }
  }
  const otherTally = summarizeOtherTally(otherTallyVisits, siteIdByBlock)
  const siteById = new Map(sites.map(s => [s.siteId, s]))
  const years = [...new Set(observations.map(yearOf))].sort(byText)

  // year -> tunnelId -> { siteId, observations }
  const cavitiesByYear = new Map(years.map(y => [y, new Map()]))
  for (const o of observations) {
    const cavities = cavitiesByYear.get(yearOf(o))
    if (!cavities.has(o.tunnelId)) cavities.set(o.tunnelId, { siteId: o.siteId, observations: [] })
    cavities.get(o.tunnelId).observations.push(o)
  }

  const cavityYears = []
  const charts = {
    [CHART_IDS.occupancyByYear]: {},
    [CHART_IDS.occupancyBySite]: {},
    [CHART_IDS.occupantsByYearType]: {},
    [CHART_IDS.occupantsBySite]: {},
    [CHART_IDS.occupantsBySiteType]: {},
    [CHART_IDS.otherBySiteType]: {},
    [CHART_IDS.occupantsByTypeGenus]: {},
    [CHART_IDS.occupantsByGenus]: {},
    [CHART_IDS.multiGenusCavitiesBySite]: {},
    [CHART_IDS.richnessByDiameterSite]: {},
    [CHART_IDS.nestStatusByType]: {},
    [CHART_IDS.plugDepthByYear]: {},
    [CHART_IDS.occupantsByPeriodType]: {},
    [CHART_IDS.otherByPeriodType]: {},
    ...Object.fromEntries(Object.keys(SEALED_RATE_FACTORS).map(id => [id, {}])),
  }
  for (const year of years) {
    const cavities = [...cavitiesByYear.get(year)]
      .sort(([a], [b]) => byText(a, b))
      .map(([tunnelId, cavity]) => ({ tunnelId, ...cavity, tunnel: tunnelById.get(tunnelId) ?? {} }))

    charts[CHART_IDS.occupancyByYear][year] = [tally(cavities.map(c => c.observations))]

    const bySite = new Map()
    for (const c of cavities) {
      if (!bySite.has(c.siteId)) bySite.set(c.siteId, [])
      bySite.get(c.siteId).push(c.observations)
    }
    charts[CHART_IDS.occupancyBySite][year] = [...bySite]
      .sort(([a], [b]) => byText(a, b))
      .map(([siteId, group]) => ({ siteId, propertyName: siteById.get(siteId)?.propertyName ?? null, ...tally(group) }))

    for (const c of cavities) {
      cavityYears.push({ year: Number(year), siteId: c.siteId, tunnel: c.tunnel, observations: c.observations })
    }
    const allObservations = cavities.map(c => c.observations)
    // A year covered by the Other tally tracker takes the Other occupants of each tracked site from the
    // tracker's peak count instead of the sheet (see otherTally.js).
    const yearTally = otherTally.get(year) ?? new Map()
    const trackedOther = siteId => yearTally.get(siteId)?.peak ?? null
    const withTrackedOther = (siteId, counts) => {
      const tracked = trackedOther(siteId)
      return tracked === null ? counts : { ...counts, total: counts.total - counts.Other + tracked.total, Other: tracked.total }
    }
    const siteRows = [...bySite]
      .sort(([a], [b]) => byText(a, b))
      .map(([siteId, group]) => ({
        siteId, propertyName: siteById.get(siteId)?.propertyName ?? null,
        ...withTrackedOther(siteId, occupantCounts(group, OCCUPANT_TYPES, occupantCategory)),
      }))
    const sheetYearCounts = occupantCounts(allObservations, OCCUPANT_TYPES, occupantCategory)
    const yearOtherDelta = siteRows.reduce((sum, row) => sum + row.Other, 0) -
      [...bySite.values()].reduce((sum, group) => sum + occupantCounts(group, OCCUPANT_TYPES, occupantCategory).Other, 0)
    charts[CHART_IDS.occupantsByYearType][year] = [{
      ...sheetYearCounts, Other: sheetYearCounts.Other + yearOtherDelta, total: sheetYearCounts.total + yearOtherDelta,
    }]
    charts[CHART_IDS.occupantsBySite][year] = siteRows.map(({ siteId, propertyName, total }) => ({ siteId, propertyName, total }))
    charts[CHART_IDS.occupantsBySiteType][year] = siteRows
    // Only the Other occupants: total counts just Spider, Ant(s), Pill Bug and Other. Other occupants whose
    // General ID is "Unknown" are left out of this breakdown.
    charts[CHART_IDS.otherBySiteType][year] = [...bySite]
      .sort(([a], [b]) => byText(a, b))
      .map(([siteId, group]) => {
        const counts = { ...zeroCounts(OTHER_OCCUPANT_TYPES), total: 0 }
        const tracked = trackedOther(siteId)
        if (tracked !== null) {
          for (const type of OTHER_OCCUPANT_TYPES) counts[type] = tracked[type]
          counts.total = tracked.total
        } else {
          for (const observations of group) {
            for (const run of listOccupantRuns(observations)) {
              if (run.occupantType === null || occupantCategory(run.occupantType) !== 'Other' || !inOtherBreakdown(run)) continue
              counts[otherCategory(run)] += 1
              counts.total += 1
            }
          }
        }
        return { siteId, propertyName: siteById.get(siteId)?.propertyName ?? null, ...counts }
      })

    // Genus charts: every occupant run with a General ID label, by type and overall.
    const byGenus = new Map()
    for (const observations of allObservations) {
      for (const run of listOccupantRuns(observations)) {
        const generalId = genusLabel(run)
        if (generalId === null) continue
        const entry = byGenus.get(generalId) ?? { generalId, ...zeroCounts(OCCUPANT_TYPES), total: 0 }
        entry[occupantCategory(run.occupantType)] += 1
        entry.total += 1
        byGenus.set(generalId, entry)
      }
    }
    if (yearOtherDelta !== 0) {
      const entry = byGenus.get('Other') ?? { generalId: 'Other', ...zeroCounts(OCCUPANT_TYPES), total: 0 }
      entry.Other += yearOtherDelta
      entry.total += yearOtherDelta
      byGenus.set('Other', entry)
    }
    const genera = [...byGenus.values()].sort(byCountThenName)
    charts[CHART_IDS.occupantsByGenus][year] = genera
    charts[CHART_IDS.occupantsByTypeGenus][year] = OCCUPANT_TYPES.flatMap(occupantType => {
      const inType = genera.filter(row => row[occupantType] > 0)
        .map(row => ({ generalId: row.generalId, occupants: row[occupantType] }))
        .sort((a, b) => b.occupants - a.occupants || compareGroups(a.generalId, b.generalId))
      const typeTotal = inType.reduce((sum, row) => sum + row.occupants, 0)
      return inType.map(row => ({ occupantType, ...row, typeTotal }))
    })
    // Occupied cavities holding more than one General ID in the year, by site.
    charts[CHART_IDS.multiGenusCavitiesBySite][year] = [...bySite]
      .sort(([a], [b]) => byText(a, b))
      .map(([siteId, group]) => ({
        siteId,
        propertyName: siteById.get(siteId)?.propertyName ?? null,
        multiGenus: group.filter(observations => distinctGeneralIds(observations).size > 1).length,
        occupied: group.filter(observations => classifyCavityOccupancy(observations) === 'occupied').length,
      }))

    charts[CHART_IDS.nestStatusByType][year] = NEST_STATUS_TYPES.map(type => countNestStatuses(allObservations, type))

    charts[CHART_IDS.plugDepthByYear][year] = [countPlugDepths(allObservations)]

    // Seasonal occupancy by two-week observation period.
    const periods = observations.filter(o => yearOf(o) === year).map(o => periodIndex(o.surveyDate)).filter(p => p !== null)
    const tallyPeriods = tallyPeriodCounts(yearTally)
    const lastPeriod = Math.max(-1, ...periods, ...tallyPeriods.keys())
    const occupantPeriods = periodCounts(cavities, OCCUPANT_TYPES, o => occupantCategory(o.occupantType), () => true)
    const otherPeriods = periodCounts(cavities, OTHER_OCCUPANT_TYPES, otherCategory,
      o => occupantCategory(o.occupantType) === 'Other' && inOtherBreakdown(o))
    if (yearTally.size > 0) {
      // The tracker replaces the sheet's Other occupants in every period of a tracked year.
      for (const period of new Set([...occupantPeriods.keys(), ...tallyPeriods.keys()])) {
        const counts = occupantPeriods.get(period) ?? { ...zeroCounts(OCCUPANT_TYPES), total: 0 }
        const other = tallyPeriods.get(period)?.total ?? 0
        occupantPeriods.set(period, { ...counts, total: counts.total - counts.Other + other, Other: other })
      }
      otherPeriods.clear()
      for (const [period, counts] of tallyPeriods) otherPeriods.set(period, counts)
    }
    charts[CHART_IDS.occupantsByPeriodType][year] = periodRows(Number(year), lastPeriod, OCCUPANT_TYPES, occupantPeriods)
    charts[CHART_IDS.otherByPeriodType][year] = periodRows(Number(year), lastPeriod, OTHER_OCCUPANT_TYPES, otherPeriods)

    // Richness: distinct General IDs among bee and wasp nests, by diameter and site.
    const richness = new Map()
    for (const c of cavities) {
      if (c.tunnel.tunnelDiameterInches == null) continue
      const diameter = String(c.tunnel.tunnelDiameterInches)
      const key = `${diameter}|${c.siteId}`
      const entry = richness.get(key) ?? { diameter, siteId: c.siteId, genera: { Bee: new Set(), Wasp: new Set() } }
      // Richness comes from every observation (not only the first of each nest): the distinct General IDs
      // recorded on any Bee or Wasp observation, Unknown and Other each counting as one value.
      for (const o of c.observations) {
        if (entry.genera[o.occupantType] && o.generalId != null) entry.genera[o.occupantType].add(o.generalId)
      }
      richness.set(key, entry)
    }
    charts[CHART_IDS.richnessByDiameterSite][year] = [...richness.values()]
      .sort((a, b) => Number(a.diameter) - Number(b.diameter) || byText(a.siteId, b.siteId))
      .map(({ diameter, siteId, genera }) => ({
        diameter, siteId, propertyName: siteById.get(siteId)?.propertyName ?? null,
        Bee: genera.Bee.size, Wasp: genera.Wasp.size,
      }))

    for (const [chartId, factor] of Object.entries(SEALED_RATE_FACTORS)) {
      const grouped = cavities
        .map(c => ({ group: factor(c.tunnel) ?? null, observations: c.observations }))
        .filter(c => c.group !== null)
      const rates = computeSealedNestRate(grouped, Number(year))
      charts[chartId][year] = Object.keys(rates)
        .sort(compareGroups)
        .map(group => ({ group, ...rates[group] }))
    }
  }
  charts[CHART_IDS.genusProfile] = buildGenusProfiles(cavityYears)
  const scorecards = buildScorecards(cavityYears, otherTally)
  charts[CHART_IDS.scorecardGenera] = { all: scorecards.genera }
  charts[CHART_IDS.scorecardAllSites] = scorecards.allSites
  charts[CHART_IDS.scorecardSiteOverYears] = scorecards.siteOverYears
  charts[CHART_IDS.emergenceRateBySite] = emergenceRateBySite(scorecards.allSites, siteById)
  return { generatedAt, years: years.map(Number), charts }
}
