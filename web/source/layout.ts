// Where things sit on the stage, in board cells from its top left corner.
// The text in index.html is placed on the same grid by style.css.

export const STAGE_COLUMNS = 26
export const STAGE_ROWS = 23
export const BOARD_LEFT = 8
export const BOARD_TOP = 2
export const COLUMNS = 10
export const VISIBLE_ROWS = 20

export const PREVIEW_STRENGTHS = [1, 1, 0.8, 0.7, 0.6]
export const USED_HOLD_STRENGTH = 0.4

/** Left, top, right and bottom of each block of words. Star dust keeps out of them. */
export const TEXT_AREAS = [
  [0.7, 0.3, 7.8, 1.8],
  [18, 0.3, 25.7, 1.8],
  [0.7, 2.2, 3.4, 3.6],
  [19.7, 2.2, 23.1, 3.6],
  [0.7, 5.9, 7, 22.7],
  [19.7, 13.4, 25.7, 22.4],
]

/** The distance between ink dots, in CSS pixels. */
export const DOT_PITCH = 1.5
/** A cell must span a whole number of staggered row pairs, so the dots line up with every cell. */
const CELL_SIZE_STEP = DOT_PITCH * 2
const SMALLEST_CELL = 9
const LARGEST_CELL = 48

/** Room kept for the touch buttons on a tablet, in CSS pixels: beside the stage, or below it if the window is tall. */
const TOUCH_ROOM_BESIDE = 260
const TOUCH_ROOM_BELOW = 210

/** What the canvas shows and where, in CSS pixels. */
export type View = {
  kind: "wide" | "upright" | "sideways"
  cellSize: number
  /** Of the canvas. */
  width: number
  height: number
  /** The board's top left corner on the canvas. */
  boardLeft: number
  boardTop: number
  /** Middles of the held piece, then the next four, on the canvas. */
  previewCentres: [number, number][]
  previewCellSize: number
  /** Rows of touch buttons under an upright phone's board. */
  buttonRowCount: 1 | 2
}

/** A window narrower than this either way belongs to a phone. The smallest iPad is wider. */
const WIDEST_PHONE = 600

const alignDown = (length: number) => Math.floor(length / CELL_SIZE_STEP) * CELL_SIZE_STEP
const alignCell = (cellSize: number) => Math.max(SMALLEST_CELL, Math.min(LARGEST_CELL, alignDown(cellSize)))

/** The whole stage: the board with panels of words on both sides. */
const WIDE_PREVIEW_CENTRES = [[3.9, 4.6], [21.7, 4.6], [21.7, 7.2], [21.7, 9.5], [21.7, 11.8]]
const WIDE_PREVIEW_SCALE = 0.78

function planWide(windowWidth: number, windowHeight: number, hasTouchButtons: boolean): View {
  const isTall = windowHeight > windowWidth
  const roomBeside = hasTouchButtons && !isTall ? TOUCH_ROOM_BESIDE : 0
  const roomBelow = hasTouchButtons && isTall ? TOUCH_ROOM_BELOW : 0
  const cellSize = alignCell(Math.min(
    (windowWidth - roomBeside) / STAGE_COLUMNS, (windowHeight - roomBelow) / STAGE_ROWS,
  ))
  return {
    kind: "wide", cellSize,
    width: STAGE_COLUMNS * cellSize, height: STAGE_ROWS * cellSize,
    boardLeft: BOARD_LEFT * cellSize, boardTop: BOARD_TOP * cellSize,
    previewCentres: WIDE_PREVIEW_CENTRES.map(([x, y]) => [x! * cellSize, y! * cellSize]),
    previewCellSize: WIDE_PREVIEW_SCALE * cellSize, buttonRowCount: 2,
  }
}

/** The canvas ends one cell below the board's floor, where the stage does. */
const ROWS_BELOW_TOP = STAGE_ROWS - BOARD_TOP

const UPRIGHT_HEADER = 48
const NARROWEST_GUTTER = 56
/** How far the board's walls stand out from it, in cells. */
const WALL = 0.24
/** Buttons, the space around them and the board's floor. */
const ONE_BUTTON_ROW = 76
const TWO_BUTTON_ROWS = 139

/** The board as large as it goes, with hold and next in the gutters beside it. */
function planUpright(windowWidth: number, windowHeight: number): View {
  const cellSize = alignCell(Math.min(
    (windowWidth - 2 * NARROWEST_GUTTER) / COLUMNS, (windowHeight - UPRIGHT_HEADER - ONE_BUTTON_ROW) / VISIBLE_ROWS,
  ))
  const boardLeft = alignDown((windowWidth - COLUMNS * cellSize) / 2)
  const gutter = boardLeft - WALL * cellSize
  const nextMiddle = windowWidth - (windowWidth - boardLeft - (COLUMNS + WALL) * cellSize) / 2
  const roomBelow = windowHeight - UPRIGHT_HEADER - VISIBLE_ROWS * cellSize
  return {
    kind: "upright", cellSize,
    width: alignDown(windowWidth + CELL_SIZE_STEP), height: UPRIGHT_HEADER + ROWS_BELOW_TOP * cellSize,
    boardLeft, boardTop: UPRIGHT_HEADER,
    previewCentres: [
      [gutter / 2, UPRIGHT_HEADER + 46],
      ...[38, 78, 118, 158].map((down): [number, number] => [nextMiddle, UPRIGHT_HEADER + down]),
    ],
    previewCellSize: Math.min(13.5, (gutter - 5) / 4),
    buttonRowCount: roomBelow >= TWO_BUTTON_ROWS ? 2 : 1,
  }
}

/** Rows a board held sideways needs: its own, most of the one above where pieces appear, and the floor. */
const SIDEWAYS_ROWS = 21.6
/** From the board to the middle of the column with hold, or next, in it. */
const SIDEWAYS_COLUMN = 62

function planSideways(windowWidth: number, windowHeight: number): View {
  const cellSize = alignCell(windowHeight / SIDEWAYS_ROWS)
  const boardLeft = alignDown((windowWidth - COLUMNS * cellSize) / 2)
  const boardTop = alignDown(windowHeight - (VISIBLE_ROWS + 0.3) * cellSize)
  const nextMiddle = boardLeft + COLUMNS * cellSize + SIDEWAYS_COLUMN
  return {
    kind: "sideways", cellSize,
    width: alignDown(windowWidth + CELL_SIZE_STEP), height: boardTop + ROWS_BELOW_TOP * cellSize,
    boardLeft, boardTop,
    previewCentres: [
      [boardLeft - SIDEWAYS_COLUMN, 108],
      ...[56, 108, 160, 212].map((down): [number, number] => [nextMiddle, down]),
    ],
    previewCellSize: 15, buttonRowCount: 2,
  }
}

export function planView(windowWidth: number, windowHeight: number, hasTouchButtons: boolean): View {
  const isPhone = hasTouchButtons && Math.min(windowWidth, windowHeight) < WIDEST_PHONE
  if (!isPhone) return planWide(windowWidth, windowHeight, hasTouchButtons)
  return windowHeight > windowWidth ? planUpright(windowWidth, windowHeight) : planSideways(windowWidth, windowHeight)
}
