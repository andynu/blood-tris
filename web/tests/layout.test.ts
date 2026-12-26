// Where the board goes. A phone's window comes in many sizes, and the ink dots
// only line up with the cells if the sizes are the right multiples.
import assert from "node:assert/strict"
import { test } from "node:test"
import { COLUMNS, DOT_PITCH, planView, VISIBLE_ROWS } from "../source/layout.ts"

const PHONES = [[320, 454], [360, 620], [375, 553], [390, 664], [390, 763], [412, 780], [430, 850]] as const
const isMultiple = (length: number, unit: number) => Math.abs(length / unit - Math.round(length / unit)) < 1e-9

test("the board and its dots line up in every layout", () => {
  const windows = [...PHONES, ...PHONES.map(([width, height]) => [height, width] as const), [820, 1100], [1280, 800]] as const
  for (const [width, height] of windows) {
    const view = planView(width, height, true)
    // Two dot rows, because every other row is shifted by half a dot.
    for (const length of [view.cellSize, view.boardLeft, view.boardTop, view.width, view.height]) {
      assert.ok(isMultiple(length, DOT_PITCH * 2), `${length} at ${width} by ${height}`)
    }
  }
})

test("an upright phone's board leaves room beside it and for the buttons", () => {
  for (const [width, height] of PHONES) {
    const view = planView(width, height, true)
    assert.equal(view.kind, "upright")
    const right = width - view.boardLeft - COLUMNS * view.cellSize
    assert.ok(view.boardLeft >= 54 && right >= 54, `gutters ${view.boardLeft} and ${right} at ${width}`)
    const below = height - view.boardTop - VISIBLE_ROWS * view.cellSize
    assert.ok(below >= (view.buttonRowCount === 2 ? 139 : 76), `${below} below at ${width} by ${height}`)
    for (const [x] of view.previewCentres) {
      const reach = 2 * view.previewCellSize
      assert.ok(x - reach >= 0 && x + reach <= width, `a preview reaches past the edge at ${width}`)
      assert.ok(x + reach <= view.boardLeft || x - reach >= view.boardLeft + COLUMNS * view.cellSize, "a preview reaches the board")
    }
  }
})

test("only a phone being touched gets a phone's layout", () => {
  assert.equal(planView(390, 664, false).kind, "wide")
  assert.equal(planView(744, 1050, true).kind, "wide")
  assert.equal(planView(1024, 690, true).kind, "wide")
  assert.equal(planView(844, 340, true).kind, "sideways")
})
