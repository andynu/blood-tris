// On-screen buttons for iPads and other touch screens.
//
// iPads say they are Macs, so this goes by how the game is being played. The
// buttons show on a device made for touch, or at the first touch, and a press
// on a real keyboard puts them away.
import { type Button, BUTTONS } from "./engine.ts"
import type { Keyboard } from "./keyboard.ts"

/** A thumb can slide between these without lifting. */
const SLIDING_BUTTONS: Button[] = ["left", "right"]
/** Falling faster only works while its button is held, so a click holds it this long. */
const CLICKED_FALL_MS = 150
/** A mouse sends a click just after it lets go. That press has been played already. */
const CLICK_AFTER_LIFT_MS = 100

type Actions = {
  /** A tap on the stage, away from any control, or on a button that says so. */
  onStart(): void
  onPause(): void
  onRestart(): void
  /** The buttons came or went, so there is more or less room for the stage. */
  onChange(): void
}

function namedButton(element: Element | null): Button | undefined {
  const name = element?.closest<HTMLElement>("[data-button]")?.dataset.button
  return name !== undefined && name in BUTTONS ? name as Button : undefined
}

export function createTouchControls(keyboard: Keyboard, actions: Actions) {
  const page = document.documentElement
  const controls = document.getElementById("touch-controls")!
  const stage = document.getElementById("stage")!
  let inUse = matchMedia("(pointer: coarse)").matches
  /** The button under each finger. */
  const fingers = new Map<number, Button>()
  let lastLiftAt = -Infinity

  function showButtons(shown: boolean) {
    inUse = shown
    page.toggleAttribute("data-touch", shown)
    controls.hidden = !shown
  }

  function setInUse(chosen: boolean) {
    if (chosen === inUse) return
    showButtons(chosen)
    actions.onChange()
  }

  function showPressed() {
    const pressed = new Set(fingers.values())
    for (const element of controls.querySelectorAll<HTMLElement>("[data-button]")) {
      element.classList.toggle("pressed", pressed.has(element.dataset.button as Button))
    }
  }

  function press(finger: number, button: Button) {
    fingers.set(finger, button)
    keyboard.press(`finger ${finger}`, button)
    showPressed()
  }

  function lift(event: PointerEvent) {
    if (!fingers.delete(event.pointerId)) return
    keyboard.release(`finger ${event.pointerId}`)
    lastLiftAt = event.timeStamp
    showPressed()
  }

  controls.addEventListener("pointerdown", event => {
    const button = namedButton(event.target as Element)
    if (!button) return
    event.preventDefault()
    press(event.pointerId, button)
  })
  addEventListener("pointermove", event => {
    const current = fingers.get(event.pointerId)
    if (!current || !SLIDING_BUTTONS.includes(current)) return
    const button = namedButton(document.elementFromPoint(event.clientX, event.clientY))
    if (button && button !== current && SLIDING_BUTTONS.includes(button)) press(event.pointerId, button)
  })
  addEventListener("pointerup", lift)
  addEventListener("pointercancel", lift)
  // Screen readers, switches and a real Enter key click a button without touching it.
  controls.addEventListener("click", event => {
    const button = namedButton(event.target as Element)
    if (!button || event.timeStamp - lastLiftAt < CLICK_AFTER_LIFT_MS) return
    const holder = `click on ${button}`
    keyboard.press(holder, button)
    if (button === "softDrop") setTimeout(() => keyboard.release(holder), CLICKED_FALL_MS)
    else keyboard.release(holder)
  })
  // Without this, holding a button selects text or opens a menu.
  controls.addEventListener("contextmenu", event => event.preventDefault())
  controls.addEventListener("touchstart", event => event.preventDefault(), { passive: false })

  document.getElementById("pause-button")!.addEventListener("click", actions.onPause)
  document.getElementById("restart-button")!.addEventListener("click", actions.onRestart)
  // A click, because browsers do not let a bare touch start the sound.
  stage.addEventListener("click", event => {
    const target = event.target as Element
    // On a phone, start and go on are buttons among others, too close for a stray tap to count.
    const isPhone = page.dataset.view !== "wide"
    const isAway = inUse && !isPhone && !target.closest("button, form, a")
    if (isAway || target.closest("[data-start]")) actions.onStart()
  })

  addEventListener("pointerdown", event => {
    if (event.pointerType === "touch") setInUse(true)
  }, { capture: true })
  addEventListener("keydown", event => {
    // The on-screen keyboard sends keys too, while a name is typed. And some people
    // reach these buttons with Tab and press them with Enter.
    const isOnButton = controls.contains(event.target as Node)
    const isPressing = event.code === "Enter" || event.code === "Space"
    // Holding Enter would click again and again, and drop piece after piece.
    if (isOnButton && isPressing && event.repeat) event.preventDefault()
    const isReachingButtons = event.code === "Tab" || (isOnButton && isPressing)
    if (!isReachingButtons && !(event.target instanceof HTMLInputElement)) setInUse(false)
  })

  showButtons(inUse)
  return { isInUse: () => inUse }
}
