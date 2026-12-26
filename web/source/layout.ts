// Where things sit on the stage, in board cells from its top left corner.
// The text in index.html is placed on the same grid by style.css.

export const STAGE_COLUMNS = 26
export const STAGE_ROWS = 23
export const BOARD_LEFT = 8
export const BOARD_TOP = 2

/** The held piece, then the next four. */
export const PREVIEW_CENTRES = [
  [3.9, 4.6],
  [21.7, 4.6],
  [21.7, 7.2],
  [21.7, 9.5],
  [21.7, 11.8],
]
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

/** Room kept for the touch buttons, in CSS pixels: beside the stage, or below it if the window is tall. */
const TOUCH_ROOM_BESIDE = 260
const TOUCH_ROOM_BELOW = 210

/** Below this the words beside the board would be too small to read. */
const SMALLEST_CELL_FOR_SIDE_TEXT = 22

/** Whether a phone held upright should have its words under the board, at a readable size. */
export function needsCompactText(windowWidth: number, windowHeight: number, hasTouchButtons: boolean): boolean {
  return hasTouchButtons && windowHeight > windowWidth
    && fitCellSize(windowWidth, windowHeight, hasTouchButtons) < SMALLEST_CELL_FOR_SIDE_TEXT
}

export function fitCellSize(windowWidth: number, windowHeight: number, hasTouchButtons: boolean): number {
  const isTall = windowHeight > windowWidth
  const roomBeside = hasTouchButtons && !isTall ? TOUCH_ROOM_BESIDE : 0
  const roomBelow = hasTouchButtons && isTall ? TOUCH_ROOM_BELOW : 0
  const fitting = Math.min((windowWidth - roomBeside) / STAGE_COLUMNS, (windowHeight - roomBelow) / STAGE_ROWS)
  const aligned = Math.floor(fitting / CELL_SIZE_STEP) * CELL_SIZE_STEP
  return Math.max(SMALLEST_CELL, Math.min(LARGEST_CELL, aligned))
}
