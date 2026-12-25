// Tools for looking at one exact moment. Add ?debug to the address, then use
// `bloodtris` in the console:
//
//   bloodtris.freeze()                       stop the clock
//   bloodtris.setBoard(["##.#######", ...])  fill the bottom rows (. is empty; # or IOTSZJL is filled)
//   bloodtris.setFalling("T", 0, 5, 3)       piece, quarter turns, row, column
//   bloodtris.press("hardDrop")              one press, on the next step
//   bloodtris.step(120)                      run 120 ms and draw
//   bloodtris.thaw()                         start the clock again
import { type Button, BUTTONS, COLUMNS, type Engine, HIDDEN_ROWS, ROWS, STEP_MS } from "./engine.ts"

const KIND_LETTERS = " IOTSZJL"

export type Clock = {
  frozen: boolean
  /** Runs whole steps at once, then draws. */
  run(stepCount: number, pressedButtons: number): void
  /** Recent frames: milliseconds between them, and spent working on each. */
  frameTimes(): { between: number[]; working: number[] }
}

function summarize(times: number[]) {
  const sorted = [...times].sort((first, second) => first - second)
  const at = (share: number) => Number((sorted[Math.floor(share * (sorted.length - 1))] ?? 0).toFixed(2))
  return { median: at(0.5), slowestTwentieth: at(0.95), slowest: at(1), frames: sorted.length }
}

export function createDebugTools(engine: Engine, clock: Clock) {
  let pressedButtons = 0
  return {
    engine,
    freeze() {
      clock.frozen = true
    },
    thaw() {
      clock.frozen = false
    },
    step(durationMs: number = STEP_MS) {
      clock.run(Math.round(durationMs / STEP_MS), pressedButtons)
      pressedButtons = 0
    },
    press(button: Button) {
      pressedButtons |= BUTTONS[button]
    },
    setBoard(picture: string[]) {
      const emptyRows = ROWS - picture.length
      for (let row = 0; row < ROWS; row++) {
        for (let column = 0; column < COLUMNS; column++) {
          const symbol = picture[row - emptyRows]?.[column] ?? "."
          const kind = symbol === "#" ? KIND_LETTERS.indexOf("J") : Math.max(0, KIND_LETTERS.indexOf(symbol))
          engine.debugSetCell(row, column, kind)
        }
      }
      clock.run(0, 0)
    },
    setFalling(letter: string, rotation: number, visibleRow: number, column: number) {
      engine.debugSetFalling(KIND_LETTERS.indexOf(letter), rotation, visibleRow + HIDDEN_ROWS, column)
      clock.run(0, 0)
    },
    frameTimes() {
      const { between, working } = clock.frameTimes()
      return { between: summarize(between), working: summarize(working) }
    },
  }
}
