// The explorer sits in an iframe on the Squarespace site. An iframe can't size
// itself to its content, so the page tells its parent how tall it is and the
// snippet there (docs/squarespace-embed.md) resizes the frame to match. That
// leaves one scrollbar, the Squarespace page's own.

export const EMBED_HEIGHT_MESSAGE = 'pollinator-explorer:height'

// Call once the app has rendered into `element`. Does nothing outside an
// iframe. Returns a function that stops reporting.
export function reportEmbedHeight(element, win = window) {
  if (!element || win.parent === win || !win.ResizeObserver) return () => {}

  // Marks the page as framed, so styles can avoid sizes based on the viewport
  // height: here the viewport is the frame, which grows with the content.
  win.document.documentElement.classList.add('is-framed')

  const send = () => {
    // The element's own height, not the document's: the document is never
    // shorter than the frame, so the frame could grow but never shrink.
    const height = Math.ceil(element.getBoundingClientRect().height)
    // Any parent may listen: the message holds nothing but a height.
    if (height > 0) win.parent.postMessage({ type: EMBED_HEIGHT_MESSAGE, height }, '*')
  }

  const observer = new win.ResizeObserver(send)
  observer.observe(element)
  // Again once everything has loaded, in case the parent wasn't listening yet.
  win.addEventListener('load', send)
  send()

  return () => {
    observer.disconnect()
    win.removeEventListener('load', send)
    win.document.documentElement.classList.remove('is-framed')
  }
}
