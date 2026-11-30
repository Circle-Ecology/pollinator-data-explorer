import { useId, useState } from 'react'
import { brandColors } from '../content/brandColors'
import { GENUS_PANELS, SMALL_SAMPLE_BELOW } from '../content/genusProfiles'
import { strings } from '../content/strings'
import { buildPanelRows, multiGenusPercent, parasitismPercent } from '../utils/genusProfileRows'

// General ID Encyclopedia: one page per bee or wasp General ID, picked from a
// select. Each panel is a real table, so the bars and availability ticks are
// also readable as text.

const TYPE_COLORS = { Bee: brandColors.bee, Wasp: brandColors.wasp, Other: brandColors.occupied }
const SHARED_WITH_SHOWN = 3

function StatCard({ title, value, children }) {
  return (
    <div className="genus-stat">
      <h5>{title}</h5>
      <p className="genus-stat-value">{value}</p>
      {children}
    </div>
  )
}

function Panel({ title, unit = '', panel, color }) {
  const rows = buildPanelRows(panel)

  return (
    <table className="genus-panel">
      <caption>{title}</caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.level}>
            <th scope="row">{`${row.level}${unit}`}</th>
            <td className="genus-track-cell" aria-hidden="true">
              <div className="genus-track">
                <span className="genus-bar" style={{ width: `${row.barWidth}%`, background: color }} />
                {row.tickPosition !== null && (
                  <span className="genus-tick" style={{ left: `${row.tickPosition}%` }} />
                )}
              </div>
            </td>
            <td className="genus-value">
              {`${row.share}% (${row.nests})`}
              {row.availableShare !== null && (
                <span className="scorecard-sr-only">
                  {`, ${row.availableShare}% ${strings.genusAvailableShare}`}
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// `rows` are the pages from buildGenusPages.
function GenusProfile({ rows }) {
  const selectId = useId()
  const [selected, setSelected] = useState(rows[0].generalId)
  const page = rows.find((row) => row.generalId === selected) ?? rows[0]
  const { profile } = page
  const color = TYPE_COLORS[page.type]
  const parasitism = parasitismPercent(profile)
  const multiGenus = multiGenusPercent(profile)
  const { competition } = profile
  const groups = [...new Set(rows.map((row) => row.type))]

  return (
    <div className="genus-profile">
      <div className="scorecard-site-select">
        <label htmlFor={selectId}>{strings.genusSelectLabel}</label>
        <select id={selectId} value={page.generalId} onChange={(event) => setSelected(event.target.value)}>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {rows.filter((row) => row.type === group).map((row) => (
                <option key={row.generalId} value={row.generalId}>{row.generalId}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      <header className="genus-heading">
        <h4>{page.generalId}</h4>
        {page.family && (
          <p style={{ color }}>{[page.family, page.commonName, page.plug].join(' | ')}</p>
        )}
      </header>

      <div className="genus-stats">
        <StatCard title={strings.genusNestsTitle} value={profile.nests}>
          <p>{profile.years.join(', ')}</p>
          <p>{`${profile.sites} ${profile.sites === 1 ? 'site' : 'sites'}`}</p>
          {profile.nests < SMALL_SAMPLE_BELOW && <p>{strings.genusSmallSample}</p>}
        </StatCard>

        <StatCard
          title={strings.genusParasitismTitle}
          value={parasitism === null ? '—' : `${parasitism}%`}
        >
          <p>
            {parasitism === null
              ? strings.genusNoSealedNests
              : `${profile.parasitized} parasitized, ${profile.sealedNests} sealed nests`}
          </p>
        </StatCard>

        <StatCard
          title={strings.genusMultiGenusTitle}
          value={multiGenus === null ? '—' : `${multiGenus}%`}
        >
          <p>{`${competition.shared} of ${competition.cavities} fabricated cavities also held another General ID`}</p>
          {competition.sharedWith.length > 0 && (
            <p>
              {'Most often shared with: '}
              {competition.sharedWith
                .slice(0, SHARED_WITH_SHOWN)
                .map((other) => `${other.generalId} (${other.cavities})`)
                .join(', ')}
            </p>
          )}
        </StatCard>
      </div>

      <div className="genus-panels">
        {GENUS_PANELS.map(({ key, title, unit }) => (
          <Panel key={key} title={title} unit={unit} panel={profile.panels[key]} color={color} />
        ))}
      </div>
    </div>
  )
}

export default GenusProfile
