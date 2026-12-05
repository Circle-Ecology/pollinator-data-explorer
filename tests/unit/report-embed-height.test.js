// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMBED_HEIGHT_MESSAGE, reportEmbedHeight } from '../../src/utils/reportEmbedHeight'

function fakeWindow({ framed = true } = {}) {
  let onResize
  const win = {
    document,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ResizeObserver: class {
      constructor(callback) {
        onResize = callback
      }
      observe() {}
      disconnect() {}
    },
  }
  win.parent = framed ? { postMessage: vi.fn() } : win
  return { win, resize: () => onResize() }
}

const elementOfHeight = (height) => {
  const element = { height, getBoundingClientRect: () => ({ height: element.height }) }
  return element
}

describe('reportEmbedHeight', () => {
  afterEach(() => document.documentElement.classList.remove('is-framed'))

  it('sends the content height to the parent page, and again when it changes', () => {
    const { win, resize } = fakeWindow()
    const element = elementOfHeight(1800.4)

    reportEmbedHeight(element, win)
    element.height = 900
    resize()

    expect(win.parent.postMessage.mock.calls).toEqual([
      [{ type: EMBED_HEIGHT_MESSAGE, height: 1801 }, '*'],
      [{ type: EMBED_HEIGHT_MESSAGE, height: 900 }, '*'],
    ])
    expect(document.documentElement.classList.contains('is-framed')).toBe(true)
  })

  it('does nothing when the page is not in an iframe', () => {
    const { win } = fakeWindow({ framed: false })

    reportEmbedHeight(elementOfHeight(1800), win)

    expect(win.addEventListener).not.toHaveBeenCalled()
    expect(document.documentElement.classList.contains('is-framed')).toBe(false)
  })
})
