export function formatOccupancyRate(occupied, total) {
  if (!total) {
    return 'Not recorded'
  }

  const percentage = Math.round((occupied / total) * 100)

  return `${percentage}% (${occupied} of ${total})`
}
// US-39: share of a site's available holes found occupied in its latest
// surveyed season, as a whole-number percent,
// or null when either figure is missing. Sites have different numbers of
// holes, so the map compares sites by this share rather than the total.
export function occupiedHolesPercent({ occupiedTunnelCount, availableTunnelCount }) {
  if (occupiedTunnelCount == null || !availableTunnelCount) return null
  return Math.round((occupiedTunnelCount / availableTunnelCount) * 100)
}
