// Turns key presses into the button masks the rules expect.
import { type Button, BUTTONS } from "./engine.ts"

const BUTTON_FOR_KEY: Record<string, Button> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowDown: "softDrop",
  Space: "hardDrop",
  ArrowUp: "rotateClockwise",
  KeyX: "rotateClockwise",
  KeyZ: "rotateCounterclockwise",
  KeyC: "hold",
  ShiftLeft: "hold",
  ShiftRight: "hold",
}

export type Command = "start" | "pause" | "restart" | "mute"
const COMMAND_FOR_KEY: Record<string, Command> = {
  Enter: "start",
  Escape: "pause",
  KeyP: "pause",
  KeyR: "restart",
  KeyM: "mute",
}

export type Keyboard = ReturnType<typeof listenToKeyboard>

export function listenToKeyboard(onCommand: (command: Command) => void) {
  const heldKeys = new Set<string>()
  let pressedButtons = 0

  addEventListener("keydown", event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    // A focused control, such as the sound button, keeps Enter and Space for itself.
    if (event.target instanceof HTMLButtonElement && (event.code === "Enter" || event.code === "Space")) return
    const button = BUTTON_FOR_KEY[event.code]
    const command = COMMAND_FOR_KEY[event.code]
    if (!button && !command) return
    event.preventDefault()
    if (event.repeat) return
    if (command) onCommand(command)
    if (button) {
      heldKeys.add(event.code)
      pressedButtons |= BUTTONS[button]
    }
  })
  addEventListener("keyup", event => heldKeys.delete(event.code))

  return {
    heldButtons(): number {
      let mask = 0
      for (const key of heldKeys) mask |= BUTTONS[BUTTON_FOR_KEY[key]]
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
