// On-screen buttons for iPads and other touch screens.
//
// iPads say they are Macs, so this goes by how the game is being played. The
// buttons show on a device made for touch, or at the first touch, and a press
// on a real keyboard puts them away.
import { type Button, BUTTONS } from "./engine.ts"
import type { Keyboard } from "./keyboard.ts"

/** A thumb can slide between these without lifting. */
const SLIDING_BUTTONS: Button[] = ["left", "right"]

type Actions = {
  /** A tap on the stage, away from any control. */
  onTap(): void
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
  // Without this, holding a button selects text or opens a menu.
  controls.addEventListener("contextmenu", event => event.preventDefault())
  controls.addEventListener("touchstart", event => event.preventDefault(), { passive: false })

  document.getElementById("pause-button")!.addEventListener("click", actions.onPause)
  document.getElementById("restart-button")!.addEventListener("click", actions.onRestart)
  // A click, because browsers do not let a bare touch start the sound.
  stage.addEventListener("click", event => {
    if (inUse && !(event.target as Element).closest("button, form, a")) actions.onTap()
  })

  addEventListener("pointerdown", event => {
    if (event.pointerType === "touch") setInUse(true)
  }, { capture: true })
  addEventListener("keydown", event => {
    // The on-screen keyboard sends keys too, while a name is typed.
    if (!(event.target instanceof HTMLInputElement)) setInUse(false)
  })

  showButtons(inUse)
  return { isInUse: () => inUse }
}
