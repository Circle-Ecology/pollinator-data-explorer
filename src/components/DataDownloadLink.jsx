import { strings } from '../content/strings'

// A link to the complete data: the Google Sheet's published CSV export, the
// same source the pipeline reads. Opens in a new tab so it never navigates the
// embedding page's frame. Renders nothing when no address is configured.
function DataDownloadLink({ csvUrl = import.meta.env.SHEET_CSV_EXPORT_URL }) {
  if (!csvUrl) return null

  return (
    <p className="data-download">
      {strings.downloadIntro}{' '}
      <a href={csvUrl} target="_blank" rel="noopener noreferrer">
        {strings.downloadLinkLabel}
      </a>
    </p>
  )
}

export default DataDownloadLink
