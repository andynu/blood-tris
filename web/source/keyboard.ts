// Turns key presses into the button masks the rules expect.
import { type Button, BUTTONS } from "./engine.ts"

// Letters are matched by what they type, because the page names them. The other
// keys are matched by where they are.
const BUTTON_FOR_KEY: Record<string, Button> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowDown: "softDrop",
  Space: "hardDrop",
  ArrowUp: "rotateClockwise",
  x: "rotateClockwise",
  z: "rotateCounterclockwise",
  c: "hold",
  ShiftLeft: "hold",
  ShiftRight: "hold",
}

export type Command = "start" | "pause" | "restart" | "mute"
const COMMAND_FOR_KEY: Record<string, Command> = {
  Enter: "start",
  Escape: "pause",
  p: "pause",
  r: "restart",
  m: "mute",
}

/** The letter a key types, or its position if it types something else. */
function nameKey(event: KeyboardEvent): string {
  if (/^[a-z]$/i.test(event.key)) return event.key.toLowerCase()
  // Keyboards for other alphabets have no "p" to type, so use the key in its place.
  const position = /^Key([A-Z])$/.exec(event.code)
  if (position && !/^[\x00-\x7f]$/.test(event.key)) return position[1].toLowerCase()
  return event.code
}

export type Keyboard = ReturnType<typeof listenToKeyboard>

export function listenToKeyboard(onCommand: (command: Command) => void) {
  /** Buttons being held, by the key or finger holding each. */
  const heldKeys = new Map<string, Button>()
  let pressedButtons = 0

  function press(holder: string, button: Button) {
    heldKeys.set(holder, button)
    pressedButtons |= BUTTONS[button]
  }

  addEventListener("keydown", event => {
    // Someone is typing a name.
    if (event.target instanceof HTMLInputElement) return
    // While Command is down, macOS never says that other keys were let go.
    if (event.metaKey) heldKeys.clear()
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (event.target instanceof HTMLAnchorElement && event.code === "Enter") return
    // A focused control, such as the sound button, keeps Enter and Space for itself.
    if (event.target instanceof HTMLButtonElement && (event.code === "Enter" || event.code === "Space")) return
    const name = nameKey(event)
    const button = BUTTON_FOR_KEY[name]
    const command = COMMAND_FOR_KEY[name]
    if (!button && !command) return
    event.preventDefault()
    if (event.repeat) return
    if (command) onCommand(command)
    if (button) press(event.code, button)
  })
  addEventListener("keyup", event => heldKeys.delete(event.code))

  return {
    press,
    release(holder: string) {
      heldKeys.delete(holder)
    },
    heldButtons(): number {
      let mask = 0
      for (const button of heldKeys.values()) mask |= BUTTONS[button]
      return mask
    },
    /** Buttons that went down since the last call, even if they are up again. */
    takePressedButtons(): number {
      const mask = pressedButtons
      pressedButtons = 0
      return mask
    },
    releaseAll() {
      heldKeys.clear()
      pressedButtons = 0
    },
  }
}
