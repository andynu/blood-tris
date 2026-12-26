// Calm mode: no wobble, splashes, flashes or fire. It follows the system's
// reduced motion setting until someone presses the button, and then that choice.
const CALM_KEY = "blood-tris.calm"

// Storage can be missing or blocked. The choice then lasts until the page closes.
function readChoice(): boolean | undefined {
  try {
    const saved = localStorage.getItem(CALM_KEY)
    return saved === null ? undefined : saved === "yes"
  } catch {
    return undefined
  }
}

function rememberChoice(isCalm: boolean) {
  try {
    localStorage.setItem(CALM_KEY, isCalm ? "yes" : "no")
  } catch { /* nothing to do */ }
}

export type CalmMode = ReturnType<typeof createCalmMode>

export function createCalmMode(onChange: (isCalm: boolean) => void) {
  const button = document.getElementById("calm-button")!
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
  // Kept here because this is asked every frame, and in Chrome reading `matches`
  // that often uses up the change before its event is sent.
  let systemIsCalm = reducedMotion.matches
  let choice = readChoice()
  const isCalm = () => choice ?? systemIsCalm

  function show() {
    // style.css stops its own animations by this.
    document.documentElement.toggleAttribute("data-calm", isCalm())
    button.textContent = isCalm() ? "calm on" : "calm off"
  }

  button.addEventListener("click", event => {
    choice = !isCalm()
    rememberChoice(choice)
    show()
    onChange(choice)
    // After a mouse click, give the space bar back to the game. A key press has no detail.
    if (event.detail > 0) button.blur()
  })
  reducedMotion.addEventListener("change", event => {
    systemIsCalm = event.matches
    if (choice !== undefined) return
    show()
    onChange(isCalm())
  })
  show()
  return { isCalm }
}
