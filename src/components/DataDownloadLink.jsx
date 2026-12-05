import { useEffect, useRef, useState } from 'react'
import { strings } from '../content/strings'

const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' }

// A link to the complete data: the Google Sheet's published CSV export, the
// same source the pipeline reads. Opens in a new tab so it never navigates the
// embedding page's frame. Renders nothing when no address is configured.
//
// With a support (payment) page configured, the download first asks for an
// optional contribution, with the free download right beside it. The request
// opens in place, not as a centered dialog: the embedding frame is as tall as
// the whole page, so a dialog could open off screen.
function DataDownloadLink({
  csvUrl = import.meta.env.SHEET_CSV_EXPORT_URL,
  supportUrl = import.meta.env.PUBLIC_SUPPORT_URL,
}) {
  const [isAsking, setIsAsking] = useState(false)
  const supportLinkRef = useRef(null)

  // Moves keyboard users to the request, and scrolls it into view.
  useEffect(() => {
    if (isAsking) supportLinkRef.current?.focus()
  }, [isAsking])

  if (!csvUrl) return null

  return (
    <div className="data-download">
      <p>
        {strings.downloadIntro}{' '}
        {supportUrl ? (
          <button
            type="button"
            className="data-download-toggle"
            aria-expanded={isAsking}
            onClick={() => setIsAsking((asking) => !asking)}
          >
            {strings.downloadLinkLabel}
          </button>
        ) : (
          <a href={csvUrl} {...NEW_TAB}>
            {strings.downloadLinkLabel}
          </a>
        )}
      </p>

      {supportUrl && isAsking && (
        <div className="data-download-support">
          <p>{strings.supportMessage}</p>
          <a ref={supportLinkRef} className="data-download-contribute" href={supportUrl} {...NEW_TAB}>
            {strings.supportLinkLabel}
          </a>
          <a href={csvUrl} {...NEW_TAB}>
            {strings.supportSkipLabel}
          </a>
        </div>
      )}
    </div>
  )
}

export default DataDownloadLink
