// The words around the board. Text is never dithered, so it is ordinary HTML.
import type { Status } from "./engine.ts"

const wholeNumber = new Intl.NumberFormat("en-US")

function findElement(id: string): HTMLElement {
  const element = document.getElementById(id)
  if (!element) throw Error(`index.html has no #${id}`)
  return element
}

export type Message = "ready" | "paused" | "over"

export function createPanels({ onSoundButton }: { onSoundButton: () => void }) {
  const soundButton = findElement("sound-button")
  soundButton.addEventListener("click", event => {
    onSoundButton()
    // After a mouse click, give the space bar back to the game. A key press has no detail.
    if (event.detail > 0) soundButton.blur()
  })
  const score = findElement("score")
  const clearedRows = findElement("cleared-rows")
  const level = findElement("level")
  const messages: Record<Message, HTMLElement> = {
    ready: findElement("ready-message"),
    paused: findElement("paused-message"),
    over: findElement("over-message"),
  }
  const finalScore = findElement("final-score")

  /** Writing only changed text keeps the page still for screen readers. */
  function write(element: HTMLElement, text: string) {
    if (element.textContent !== text) element.textContent = text
  }

  return {
    showStatus(status: Status) {
      write(score, wholeNumber.format(status.score))
      write(clearedRows, wholeNumber.format(status.clearedRows))
      write(level, wholeNumber.format(status.level))
      write(finalScore, wholeNumber.format(status.score))
    },
    showMuted(muted: boolean) {
      soundButton.setAttribute("aria-pressed", String(!muted))
      write(soundButton, muted ? "sound off" : "sound on")
    },
    showMessage(shown: Message | undefined) {
      for (const [name, element] of Object.entries(messages)) element.hidden = name !== shown
    },
  }
}
