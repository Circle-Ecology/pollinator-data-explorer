import { GENUS_PAGES } from '../content/genusProfiles'

const percent = (numerator, denominator) =>
  denominator > 0 ? Math.round((numerator / denominator) * 100) : null

// The encyclopedia's pages in config order, for the General IDs that have
// data. A General ID the config does not list yet follows, without a subtitle.
export function buildGenusPages(profiles = {}) {
  const listed = GENUS_PAGES.filter(({ generalId }) => profiles[generalId])
  const unlisted = Object.keys(profiles)
    .filter((id) => !GENUS_PAGES.some(({ generalId }) => generalId === id))
    .map((generalId) => ({ generalId, type: 'Other' }))

  return [...listed, ...unlisted].map((page) => ({ ...page, profile: profiles[page.generalId] }))
}

export function parasitismPercent({ parasitized, sealedNests }) {
  return percent(parasitized, sealedNests)
}

export function multiGenusPercent({ competition }) {
  return percent(competition.shared, competition.cavities)
}

// One panel's bars: each level's share of the nests and, where the panel has
// availability, its share of the available cavities (the black tick). Bars and
// ticks are scaled to the panel's largest value, so small shares stay legible.
export function buildPanelRows(panel) {
  const rows = panel.rows.map((row) => ({
    level: row.level,
    nests: row.nests,
    share: percent(row.nests, panel.nests) ?? 0,
    availableShare:
      row.available === undefined ? null : percent(row.available, panel.availableTotal),
  }))
  const largest = Math.max(1, ...rows.flatMap((row) => [row.share, row.availableShare ?? 0]))

  return rows.map((row) => ({
    ...row,
    barWidth: (row.share / largest) * 100,
    tickPosition: row.availableShare === null ? null : (row.availableShare / largest) * 100,
  }))
}
