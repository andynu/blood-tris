// Rubber stamps that slam onto the board for the big moments.
import type { GameEvent } from "./engine.ts"
import { ANEMIA, POWERS, TUMOR } from "./powers.ts"

const MOST_AT_ONCE = 3
/** Each noise seed gives a different worn edge. index.html has a filter for each. */
const EDGE_COUNT = 4

type Stamp = { words: string; large: boolean }

function stampsFor(event: GameEvent): Stamp[] {
  if (event.type === "levelRaised") return [{ words: `level ${event.level}`, large: false }]
  if (event.type === "powerStarted") return [{ words: POWERS[event.power].name, large: true }]
  if (event.type === "tumorLanded") return [{ words: POWERS[TUMOR].name, large: true }]
  if (event.type === "tumorRemoved") return [{ words: "source removed", large: false }]
  if (event.type === "anemiaLanded") return [{ words: POWERS[ANEMIA].name, large: true }]
  if (event.type === "anemiaCleared") return [{ words: "anemia cleared", large: false }]
  if (event.type === "ruptured") return [{ words: "ruptured", large: true }]
  if (event.type === "cured") return [{ words: "cured", large: true }]
  if (event.type === "droppedOnBeat") return [{ words: "on the beat", large: false }]
  if (event.type !== "cleared") return []
  const stamps: Stamp[] = []
  if (event.rowCount === 4) stamps.push({ words: event.backToBack ? "four again" : "four rows", large: true })
  if (event.combo >= 2) stamps.push({ words: `combo ${event.combo}`, large: false })
  return stamps
}

export function createStamps(holder: HTMLElement) {
  let edge = 0

  function land({ words, large }: Stamp) {
    const element = document.createElement("p")
    element.className = large ? "stamp landing large" : "stamp landing"
    element.textContent = words
    element.style.setProperty("--edge", `url(#stamp-ink-${edge % EDGE_COUNT})`)
    // Alternate the tilt, so a pile of them looks hand-made.
    element.style.setProperty("--tilt", `${edge % 2 === 0 ? -2.4 : 1.8}deg`)
    edge += 1
    element.addEventListener("animationend", () => element.remove())
    holder.append(element)
    while (holder.childElementCount > MOST_AT_ONCE) holder.firstElementChild?.remove()
  }

  return {
    show(events: GameEvent[]) {
      for (const event of events) stampsFor(event).forEach(land)
    },
    clear() {
      holder.replaceChildren()
    },
  }
}
