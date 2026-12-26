// Names for the powers, and the list that says which are at work.
import type { Status } from "./engine.ts"
import { createPowerIcon } from "./pictures.ts"

type Power = { name: string; description: string }

/** By their numbers in game/powers.blood. The durations match the ones there. */
export const POWERS: Record<number, Power> = {
  1: { name: "transfusion", description: "five straight lines" },
  2: { name: "clot", description: "time thickens" },
  3: { name: "hemorrhage", description: "bursts three rows" },
  4: { name: "melt", description: "next piece fills holes" },
  5: { name: "leech", description: "eats the tallest column" },
  6: { name: "heartbeat", description: "drop on the beat" },
  7: { name: "metastasis", description: "spreads. clear its source" },
  9: { name: "anemia", description: "clear it within 10 pieces" },
}
export const TRANSFUSION = 1
export const CLOT = 2
export const HEMORRHAGE = 3
export const MELT = 4
export const LEECH = 5
export const HEARTBEAT = 6
export const TUMOR = 7
export const INFECTED = 8
export const ANEMIA = 9
// As in game/powers.blood. web/tests/shared_numbers.test.ts checks that they agree.
export const ANEMIA_PIECES = 10
export const SPREAD_MS = 8000
export const TRANSFUSION_PIECES = 5
export const CLOT_MS = 10000
export const LEECH_MS = 8000
export const HEARTBEAT_MS = 15000

type Line = { element: HTMLElement; name: HTMLElement; description: HTMLElement }

export function createPowerList() {
  const list = document.getElementById("powers")!

  function addLine(className: string): Line {
    const element = document.createElement("li")
    const name = document.createElement("strong")
    const description = document.createElement("span")
    const bar = document.createElement("div")
    element.className = className
    element.hidden = true
    bar.className = "time-left"
    element.append(name, description, bar)
    list.append(element)
    return { element, name, description }
  }

  const carried = addLine("carried")
  const running = new Map([TRANSFUSION, CLOT, MELT, LEECH, HEARTBEAT, TUMOR, ANEMIA].map(power => {
    const line = addLine("running")
    // Phones have room for this and the time left, but not for the words.
    const icon = document.createElement("div")
    icon.className = power >= TUMOR ? "power-icon bad" : "power-icon"
    icon.append(createPowerIcon(power))
    line.element.prepend(icon)
    return [power, line]
  }))

  function showLine(line: Line, power: number, share: number) {
    line.element.hidden = share <= 0
    if (share <= 0) return
    const { name, description } = POWERS[power]
    if (line.name.textContent !== name) {
      line.name.textContent = name
      line.description.textContent = description
    }
    line.element.style.setProperty("--share", share.toFixed(3))
  }

  return {
    show(status: Status) {
      showLine(carried, status.carriedPower || 1, status.carriedPower && status.phase !== "over" ? 1 : 0)
      const shares: [number, number][] = [
        [TRANSFUSION, status.linePiecesLeft / TRANSFUSION_PIECES],
        [CLOT, status.clotLeftMs / CLOT_MS],
        [MELT, status.isMelting ? 1 : 0],
        [LEECH, status.leechLeftMs / LEECH_MS],
        [HEARTBEAT, status.heartbeatLeftMs / HEARTBEAT_MS],
        [TUMOR, status.spreadsInMs / SPREAD_MS],
        [ANEMIA, status.anemiaPiecesLeft / ANEMIA_PIECES],
      ]
      for (const [power, share] of shares) showLine(running.get(power)!, power, Math.min(1, share))
      const left = status.anemiaPiecesLeft
      const warning = `${left} ${left === 1 ? "piece" : "pieces"} left to clear it`
      const anemia = running.get(ANEMIA)!
      if (left > 0 && anemia.description.textContent !== warning) anemia.description.textContent = warning
    },
  }
}
