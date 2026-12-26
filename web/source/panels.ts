// The words around the board. Text is never dithered, so it is ordinary HTML.
import { type Status, VISIBLE_ROWS } from "./engine.ts"

const wholeNumber = new Intl.NumberFormat("en-US")

/** The background starts to redden when the stack is this high, and is reddest near the top. */
const UNEASY_HEIGHT = 9
const DIRE_HEIGHT = VISIBLE_ROWS - 3

function findElement(name: string): HTMLElement {
  const element = document.getElementById(name)
  if (!element) throw Error(`index.html has no #${name}`)
  return element
}

/** Pieces fall faster at every level up to this one. See `fall_interval_us` in rules.blood. */
export const FASTEST_LEVEL = 20

function describeNextLevel({ level, rowsToNextLevel }: Status): string {
  if (level >= FASTEST_LEVEL) return "top speed"
  return `faster in ${rowsToNextLevel} ${rowsToNextLevel === 1 ? "row" : "rows"}`
}

export type Message = "ready" | "paused" | "over"

export function createPanels({ onSoundButton }: { onSoundButton: () => void }) {
  const soundButton = findElement("sound-button")
  soundButton.addEventListener("click", event => {
    onSoundButton()
    // After a mouse click, give the space bar back to the game. A key press has no detail.
    if (event.detail > 0) soundButton.blur()
  })
  const stage = findElement("stage")
  const mood = findElement("mood")
  const score = findElement("score")
  const clearedRows = findElement("cleared-rows")
  const level = findElement("level")
  const nextLevel = findElement("next-level")
  const messages: Record<Message, HTMLElement> = {
    ready: findElement("ready-message"),
    paused: findElement("paused-message"),
    over: findElement("over-message"),
  }
  const finalScore = findElement("final-score")
  let shownDanger = ""

  /** Writing only changed text keeps the page still for screen readers. */
  function write(element: HTMLElement, text: string) {
    if (element.textContent !== text) element.textContent = text
  }

  function showDanger(stackHeight: number) {
    const share = (stackHeight - UNEASY_HEIGHT) / (DIRE_HEIGHT - UNEASY_HEIGHT)
    const danger = Math.max(0, Math.min(1, share)).toFixed(2)
    if (danger === shownDanger) return
    shownDanger = danger
    mood.style.setProperty("--danger", danger)
  }

  return {
    showStatus(status: Status) {
      write(score, wholeNumber.format(status.score))
      write(clearedRows, wholeNumber.format(status.clearedRows))
      write(level, wholeNumber.format(status.level))
      write(nextLevel, describeNextLevel(status))
      write(finalScore, wholeNumber.format(status.score))
      showDanger(status.stackHeight)
    },
    showMuted(muted: boolean) {
      soundButton.setAttribute("aria-pressed", String(!muted))
      write(soundButton, muted ? "sound off" : "sound on")
    },
    showMessage(shown: Message | undefined) {
      stage.dataset.message = shown ?? "none"
      for (const [name, element] of Object.entries(messages)) element.hidden = name !== shown
    },
  }
}
