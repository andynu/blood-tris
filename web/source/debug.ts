// Tools for looking at one exact moment. Add ?debug to the address.
//
// Keys, while playing:
//   1 2 3 4   set up that many rows, ready to clear by dropping the piece
//   5 to 0    set up one row with a power in it: transfusion, clot, hemorrhage, melt, leech, heartbeat
//   -         drop a tumor on some rubble
//   =         four rows with a tumor that has spread, ready to cure
//   [         drop an anemic piece on some rubble
//   ]         the same rubble, one piece from rupturing
//   b         how rows clear: mixed, slosh or burst
//   l         one level up
//
// In the console:
//   bloodtris.freeze()                       stop the clock
//   bloodtris.setBoard(["##.#######", ...])  fill the bottom rows (. is empty; # or IOTSZJL is filled)
//   bloodtris.setFalling("T", 0, 5, 3)       piece, quarter turns, row, column
//   bloodtris.press("hardDrop")              one press, on the next step
//   bloodtris.step(120)                      run 120 ms and draw
//   bloodtris.thaw()                         start the clock again
//   bloodtris.frameTimes()                   how the last ten seconds ran
import {
  type Button, BUTTONS, CLEAR_STYLES, type ClearStyle, COLUMNS, type Engine, HIDDEN_ROWS, ROWS, STEP_MS,
} from "./engine.ts"
import { ANEMIA, TUMOR } from "./powers.ts"

const KIND_LETTERS = " IOTSZJL"
const HIGHEST_DEBUG_LEVEL = 20
/** Transfusion, clot, hemorrhage, melt, leech and heartbeat. */
const KEYS_FOR_POWERS = ["5", "6", "7", "8", "9", "0"]
const INFECTED = 8
/** Rows and columns around the tumor that `setUpCure` puts down. */
const SPREAD_CELLS = [[ROWS - 5, 4], [ROWS - 5, 5], [ROWS - 6, 5], [ROWS - 4, 3], [ROWS - 2, 3], [ROWS - 2, 2], [ROWS - 1, 2]]
/** Of an upright I turned clockwise. */
const LOWEST_CELL = 3
/** Full rows but for the last column. Something is left on top, to watch it fall. */
const ROWS_TO_CLEAR = ["IZOOSSJJJ.", "IZZLLLTTT.", "LLIIIIOOT.", "LZZSSJOOT."]
const ROWS_ABOVE = [".T........", "TTT..LLL..", "OO.SSL.ZZ."]
const ROWS_BELOW = ["I.ZL.OOTJJ", "OOSS.OOLLL"]

export type Clock = {
  frozen: boolean
  /** Runs whole steps at once, then draws. */
  run(stepCount: number, pressedButtons: number): void
  /** Recent frames: milliseconds between them, and spent working on each. */
  frameTimes(): { between: number[]; working: number[] }
}

type Settings = { clearStyle: ClearStyle }

function summarize(times: number[]) {
  const sorted = [...times].sort((first, second) => first - second)
  const at = (share: number) => Number((sorted[Math.floor(share * (sorted.length - 1))] ?? 0).toFixed(2))
  return { median: at(0.5), slowestTwentieth: at(0.95), slowest: at(1), frames: sorted.length }
}

export function createDebugTools(engine: Engine, clock: Clock, settings: Settings) {
  let pressedButtons = 0
  const notice = document.getElementById("debug-notice")!

  function setBoard(picture: string[]) {
    const emptyRows = ROWS - picture.length
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const symbol = picture[row - emptyRows]?.[column] ?? "."
        const kind = symbol === "#" ? KIND_LETTERS.indexOf("J") : Math.max(0, KIND_LETTERS.indexOf(symbol))
        engine.debugSetCell(row, column, kind)
      }
    }
    clock.run(0, 0)
  }

  function setFalling(letter: string, rotation: number, visibleRow: number, column: number) {
    engine.debugSetFalling(KIND_LETTERS.indexOf(letter), rotation, visibleRow + HIDDEN_ROWS, column)
    clock.run(0, 0)
  }

  function setUpClear(rowCount: number) {
    setBoard([...ROWS_ABOVE, ...ROWS_TO_CLEAR.slice(0, rowCount), ...ROWS_BELOW])
    setFalling("I", 1, 2, COLUMNS - 3)
  }

  function setUpPower(power: number) {
    setUpClear(1)
    engine.debugSetPower(power, LOWEST_CELL)
    clock.run(0, 0)
  }

  function setUpBadPiece(power: number) {
    setBoard([...ROWS_TO_CLEAR.map(row => row.replace("S", ".")), ...ROWS_BELOW])
    setFalling("T", 2, 2, 3)
    engine.debugSetPower(power, 1)
    clock.run(0, 0)
  }

  function setUpRupture() {
    setUpBadPiece(0)
    engine.debugSetCellPower(ROWS - 5, 4, ANEMIA)
    engine.debugSetAnemia(1)
    clock.run(0, 0)
  }

  function setUpCure() {
    setUpClear(4)
    for (const [row, column] of SPREAD_CELLS) engine.debugSetCellPower(row, column, INFECTED)
    engine.debugSetCellPower(ROWS - 4, 4, TUMOR)
    clock.run(0, 0)
  }

  function showNotice() {
    notice.textContent = `debug. 1 to 4: rows, 5 to 0: powers, - tumor, = cure, [ anemia, ] rupture, then space. b: ${settings.clearStyle}. l: level up.`
    notice.hidden = false
  }

  addEventListener("keydown", event => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    if (/^[1-4]$/.test(event.key)) setUpClear(Number(event.key))
    const power = KEYS_FOR_POWERS.indexOf(event.key) + 1
    if (power > 0) setUpPower(power)
    if (event.key === "-") setUpBadPiece(TUMOR)
    if (event.key === "[") setUpBadPiece(ANEMIA)
    if (event.key === "]") setUpRupture()
    if (event.key === "=") setUpCure()
    if (event.key === "b") {
      settings.clearStyle = CLEAR_STYLES[(CLEAR_STYLES.indexOf(settings.clearStyle) + 1) % CLEAR_STYLES.length]
      engine.setClearStyle(settings.clearStyle)
      showNotice()
    }
    if (event.key === "l") engine.debugSetLevel(Math.min(engine.status().level + 1, HIGHEST_DEBUG_LEVEL))
  })
  showNotice()

  return {
    engine,
    setBoard,
    setFalling,
    setUpClear,
    setUpPower,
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
    frameTimes() {
      const { between, working } = clock.frameTimes()
      return { between: summarize(between), working: summarize(working) }
    },
  }
}
