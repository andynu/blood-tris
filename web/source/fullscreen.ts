// The button that fills the screen. It hides where the browser cannot do that,
// or where the game was opened from a Home Screen and fills the screen already.

/** Older iPads know these by Safari's own names. */
type SafariDocument = Document & {
  webkitFullscreenEnabled?: boolean
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => void
}
type SafariElement = HTMLElement & { webkitRequestFullscreen?: () => void }

export function createFullscreenButton() {
  const page = document as SafariDocument
  const root = document.documentElement as SafariElement
  const button = document.getElementById("fullscreen-button")!
  const isInstalled = matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches
  const isAllowed = page.fullscreenEnabled ?? page.webkitFullscreenEnabled ?? false
  button.hidden = isInstalled || !isAllowed

  const isFull = () => Boolean(page.fullscreenElement ?? page.webkitFullscreenElement)

  async function toggle() {
    try {
      if (isFull()) await (page.exitFullscreen ? page.exitFullscreen() : page.webkitExitFullscreen?.())
      else await (root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen?.())
    } catch { /* The browser said no. The game plays on as it was. */ }
  }

  function showState() {
    button.textContent = isFull() ? "shrink" : "full screen"
  }

  button.addEventListener("click", event => {
    toggle()
    // After a mouse click, give the space bar back to the game. A key press has no detail.
    if (event.detail > 0) button.blur()
  })
  document.addEventListener("fullscreenchange", showState)
  document.addEventListener("webkitfullscreenchange", showState)
  showState()
}
