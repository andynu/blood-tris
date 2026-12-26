// The TypeScript side of game/exports.blood: loads the WebAssembly module and
// turns its memory into named values.
import { STAGE_COLUMNS, STAGE_ROWS } from "./layout.ts"

export type Phase = "playing" | "paused" | "over"
const PHASES: Phase[] = ["playing", "paused", "over"]

export const BUTTONS = {
  left: 1,
  right: 2,
  softDrop: 4,
  hardDrop: 8,
  rotateClockwise: 16,
  rotateCounterclockwise: 32,
  hold: 64,
} as const
export type Button = keyof typeof BUTTONS

export const STEP_MS = 5
export const COLUMNS = 10
export const VISIBLE_ROWS = 20
export const HIDDEN_ROWS = 4
export const ROWS = VISIBLE_ROWS + HIDDEN_ROWS
export const STRIP_CAPACITY = 32
export const STRIP_LOOKUP_LENGTH = 384
export const PREVIEW_COUNT = 5
export const MERGE_CAPACITY = 2
export const RING_CAPACITY = 3
export const LIQUID_CAPACITY = 5
export const POOL_CAPACITY = 2
export const WAVE_COLUMNS = 48

export type SceneField = { name: string; type: "number" | "point"; count: number }

/** The fields of `Scene` in game/scene.blood, in order. The shader has a uniform for each. */
export const SCENE_FIELDS: SceneField[] = [
  { name: "goo_seconds", type: "number", count: 1 },
  { name: "board_dip", type: "number", count: 1 },
  { name: "falling_centre", type: "point", count: 1 },
  { name: "falling_cells", type: "point", count: 4 },
  { name: "falling_feet", type: "point", count: 1 },
  { name: "falling_height", type: "number", count: 1 },
  { name: "falling_lean", type: "number", count: 1 },
  { name: "falling_stretch", type: "number", count: 1 },
  { name: "falling_twist", type: "number", count: 1 },
  { name: "falling_jiggle", type: "number", count: 1 },
  { name: "falling_visible", type: "number", count: 1 },
  { name: "merge_active", type: "number", count: MERGE_CAPACITY },
  { name: "merge_cells", type: "point", count: MERGE_CAPACITY * 4 },
  { name: "merge_feet", type: "point", count: MERGE_CAPACITY },
  { name: "merge_stretch", type: "number", count: MERGE_CAPACITY },
  { name: "merge_neck_width", type: "number", count: MERGE_CAPACITY },
  { name: "merge_settled", type: "number", count: MERGE_CAPACITY },
  { name: "merge_contact_faces", type: "number", count: MERGE_CAPACITY * 4 },
  { name: "ring_centre", type: "point", count: RING_CAPACITY },
  { name: "ring_radius", type: "number", count: RING_CAPACITY },
  { name: "ring_brightness", type: "number", count: RING_CAPACITY },
  { name: "streak_column", type: "number", count: 4 },
  { name: "streak_top", type: "number", count: 4 },
  { name: "streak_bottom", type: "number", count: 4 },
  { name: "streak_brightness", type: "number", count: 1 },
  { name: "ghost_visible", type: "number", count: 1 },
  { name: "ghost_cells", type: "point", count: 4 },
  { name: "preview_kinds", type: "number", count: PREVIEW_COUNT },
  { name: "preview_cells", type: "point", count: PREVIEW_COUNT * 4 },
  { name: "strip_count", type: "number", count: 1 },
  { name: "strip_edges", type: "number", count: STRIP_CAPACITY + 1 },
  { name: "liquid_top", type: "number", count: LIQUID_CAPACITY },
  { name: "liquid_bottom", type: "number", count: LIQUID_CAPACITY },
  { name: "liquid_level", type: "number", count: LIQUID_CAPACITY },
  { name: "liquid_pool", type: "number", count: LIQUID_CAPACITY },
  { name: "pool_surface", type: "number", count: POOL_CAPACITY * WAVE_COLUMNS },
  { name: "star_centre", type: "point", count: 1 },
  { name: "star_brightness", type: "number", count: 1 },
  { name: "flood_level", type: "number", count: 1 },
  { name: "falling_power", type: "number", count: 1 },
  { name: "falling_power_cell", type: "number", count: 1 },
  { name: "held_power", type: "number", count: 1 },
  { name: "held_power_cell", type: "number", count: 1 },
  { name: "falling_liquid", type: "number", count: 1 },
  { name: "leech_centre", type: "point", count: 1 },
  { name: "leech_size", type: "number", count: 1 },
  { name: "heart_pulse", type: "number", count: 1 },
  { name: "anemia_share", type: "number", count: 1 },
]

export type GameEvent =
  | { type: "spawned" }
  | { type: "shifted"; direction: number }
  | { type: "rotated"; direction: number }
  | { type: "held" }
  | { type: "softDropped" }
  | { type: "hardDropped"; distance: number }
  | { type: "landed" }
  | { type: "locked" }
  | { type: "cleared"; rowCount: number; points: number; combo: number; backToBack: boolean }
  | { type: "levelRaised"; level: number }
  | { type: "gameEnded" }
  | { type: "powerStarted"; power: number }
  | { type: "hemorrhaged" }
  | { type: "melted" }
  | { type: "leeched" }
  | { type: "beat" }
  | { type: "droppedOnBeat" }
  | { type: "tumorLanded" }
  | { type: "infected" }
  | { type: "tumorRemoved" }
  | { type: "cured"; healedCount: number; points: number }
  | { type: "anemiaLanded" }
  | { type: "anemiaCleared" }
  | { type: "ruptured" }

export function decodeEvent(numbers: Int32Array): GameEvent | undefined {
  const [code, first, second, third, fourth] = numbers
  switch (code) {
    case 1: return { type: "spawned" }
    case 2: return { type: "shifted", direction: first }
    case 3: return { type: "rotated", direction: first }
    case 4: return { type: "held" }
    case 5: return { type: "softDropped" }
    case 6: return { type: "hardDropped", distance: first }
    case 7: return { type: "landed" }
    case 8: return { type: "locked" }
    case 9: return { type: "cleared", rowCount: first, points: second, combo: third, backToBack: fourth === 1 }
    case 10: return { type: "levelRaised", level: first }
    case 11: return { type: "gameEnded" }
    case 12: return { type: "powerStarted", power: first }
    case 13: return { type: "hemorrhaged" }
    case 14: return { type: "melted" }
    case 15: return { type: "leeched" }
    case 16: return { type: "beat" }
    case 17: return { type: "droppedOnBeat" }
    case 18: return { type: "tumorLanded" }
    case 19: return { type: "infected" }
    case 20: return { type: "tumorRemoved" }
    case 21: return { type: "cured", healedCount: first, points: second }
    case 22: return { type: "anemiaLanded" }
    case 23: return { type: "anemiaCleared" }
    case 24: return { type: "ruptured" }
    default: return undefined
  }
}

export type Status = {
  phase: Phase
  score: number
  clearedRows: number
  level: number
  heldKind: number
  holdUsed: boolean
  rowsToNextLevel: number
  stackHeight: number
  /** Multiplies every point. 1 when no boost is running. */
  boostFactor: number
  /** How much of the boost's time is left, from 1 to 0. */
  boostShare: number
  /** The power in the falling piece, as its number in powers.blood. 0 for none. */
  carriedPower: number
  linePiecesLeft: number
  clotLeftMs: number
  /** Whether this piece or the next is liquid. */
  isMelting: boolean
  leechLeftMs: number
  heartbeatLeftMs: number
  /** Until the tumor on the board spreads. 0 when there is none. */
  spreadsInMs: number
  /** Pieces until the anemia on the board ruptures. 0 when there is none. */
  anemiaPiecesLeft: number
}

type Exports = {
  memory: WebAssembly.Memory
  blood_alloc(byteCount: number, alignment: number): number
  bloodtris_world_size(): number
  bloodtris_scene_size(): number
  bloodtris_start(world: number, worldCount: number, seed: number, calm: number): void
  bloodtris_set_calm(world: number, worldCount: number, calm: number): void
  bloodtris_advance(world: number, worldCount: number, held: number, pressed: number, stepCount: number): void
  bloodtris_set_clear_style(world: number, worldCount: number, style: number): void
  bloodtris_draw_spray(world: number, worldCount: number, mass: number, massLength: number): number
  bloodtris_debug_set_power(world: number, worldCount: number, power: number, cell: number): void
  bloodtris_debug_set_anemia(world: number, worldCount: number, piecesLeft: number): void
  bloodtris_debug_set_cell_power(world: number, worldCount: number, row: number, column: number, power: number): void
  bloodtris_debug_set_level(world: number, worldCount: number, level: number): void
  bloodtris_toggle_pause(world: number, worldCount: number): void
  bloodtris_draw(
    world: number, worldCount: number, scene: number, sceneCount: number,
    stackTexels: number, stackTexelsLength: number, stripLookup: number, stripLookupLength: number,
  ): void
  bloodtris_read_status(world: number, worldCount: number, status: number, statusLength: number): void
  bloodtris_take_events(world: number, worldCount: number, numbers: number, numbersLength: number): number
  bloodtris_debug_set_cell(world: number, worldCount: number, row: number, column: number, kind: number): void
  bloodtris_debug_set_falling(
    world: number, worldCount: number, kind: number, rotation: number, row: number, column: number,
  ): void
}

/** The spray's field of mass covers the stage, this many points to a cell. */
const MASS_PER_CELL = 6
export const MASS_COLUMNS = STAGE_COLUMNS * MASS_PER_CELL
export const MASS_ROWS = STAGE_ROWS * MASS_PER_CELL
export const MASS_LENGTH = MASS_COLUMNS * MASS_ROWS

/** How cleared rows leave. "mixed" sloshes one to three rows and bursts four. */
export const CLEAR_STYLES = ["mixed", "slosh", "burst"] as const
export type ClearStyle = (typeof CLEAR_STYLES)[number]

export const STATUS_LENGTH = 18
export const NUMBERS_PER_EVENT = 6
export const EVENT_CAPACITY = 64
const STACK_TEXELS_LENGTH = COLUMNS * STRIP_CAPACITY * 4

export type Engine = ReturnType<typeof createEngine>

export async function loadEngine(address: string) {
  const response = await fetch(address)
  if (!response.ok) throw Error(`could not load the game (${response.status})`)
  // instantiateStreaming would refuse the file from a server that does not know the .wasm type.
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer())
  return createEngine(instance.exports as unknown as Exports)
}

function createEngine(game: Exports) {
  function allocate(byteCount: number): number {
    const address = game.blood_alloc(byteCount, 16) >>> 0
    if (!address) throw Error("the game ran out of memory")
    return address
  }

  const world = allocate(game.bloodtris_world_size())
  const scene = allocate(game.bloodtris_scene_size())
  const stackTexels = allocate(STACK_TEXELS_LENGTH)
  const stripLookup = allocate(STRIP_LOOKUP_LENGTH)
  const status = allocate(STATUS_LENGTH * 4)
  const eventNumbers = allocate(EVENT_CAPACITY * NUMBERS_PER_EVENT * 4)
  const sprayMass = allocate(MASS_LENGTH * 4)
  new Uint8Array(game.memory.buffer, world, game.bloodtris_world_size()).fill(0)
  new Uint8Array(game.memory.buffer, stackTexels, STACK_TEXELS_LENGTH).fill(0)

  const sceneLength = SCENE_FIELDS.reduce((sum, field) => sum + field.count * (field.type === "point" ? 2 : 1), 0)
  if (sceneLength * 4 !== game.bloodtris_scene_size()) {
    throw Error(`scene layout differs: ${sceneLength * 4} bytes here, ${game.bloodtris_scene_size()} in the game`)
  }

  return {
    /** A calm game has no wobble, splashes or flashes. */
    start(seed: number, calm: boolean) {
      game.bloodtris_start(world, 1, seed, Number(calm))
    },
    setCalm(calm: boolean) {
      game.bloodtris_set_calm(world, 1, Number(calm))
    },
    advance(heldButtons: number, pressedButtons: number, stepCount: number) {
      game.bloodtris_advance(world, 1, heldButtons, pressedButtons, stepCount)
    },
    togglePause() {
      game.bloodtris_toggle_pause(world, 1)
    },
    /** Refreshes and returns the picture. The arrays are only valid until the next call. */
    draw() {
      game.bloodtris_draw(world, 1, scene, 1, stackTexels, STACK_TEXELS_LENGTH, stripLookup, STRIP_LOOKUP_LENGTH)
      const dropletCount = game.bloodtris_draw_spray(world, 1, sprayMass, MASS_LENGTH)
      const memory = game.memory.buffer
      return {
        dropletCount,
        sprayMass: new Float32Array(memory, sprayMass, MASS_LENGTH),
        numbers: new Float32Array(memory, scene, sceneLength),
        stackTexels: new Uint8Array(memory, stackTexels, STACK_TEXELS_LENGTH),
        stripLookup: new Uint8Array(memory, stripLookup, STRIP_LOOKUP_LENGTH),
      }
    },
    status(): Status {
      game.bloodtris_read_status(world, 1, status, STATUS_LENGTH)
      const [
        phase, score, clearedRows, level, heldKind, holdUsed, rowsToNextLevel, stackHeight, boostFactor,
        boostThousandths, carriedPower, linePiecesLeft, clotLeftMs, isMelting, leechLeftMs, heartbeatLeftMs,
        spreadsInMs, anemiaPiecesLeft,
      ] = new Int32Array(game.memory.buffer, status, STATUS_LENGTH)
      return {
        phase: PHASES[phase], score, clearedRows, level, heldKind, holdUsed: holdUsed === 1, rowsToNextLevel,
        stackHeight, boostFactor, boostShare: boostThousandths / 1000, carriedPower, linePiecesLeft,
        clotLeftMs, isMelting: isMelting === 1, leechLeftMs, heartbeatLeftMs, spreadsInMs,
        anemiaPiecesLeft,
      }
    },
    takeEvents(): GameEvent[] {
      const eventCount = game.bloodtris_take_events(world, 1, eventNumbers, EVENT_CAPACITY * NUMBERS_PER_EVENT)
      const events: GameEvent[] = []
      for (let i = 0; i < eventCount; i++) {
        const address = eventNumbers + i * NUMBERS_PER_EVENT * 4
        const event = decodeEvent(new Int32Array(game.memory.buffer, address, NUMBERS_PER_EVENT))
        if (event) events.push(event)
      }
      return events
    },
    /** Lasts until the next `start`. */
    setClearStyle(style: ClearStyle) {
      game.bloodtris_set_clear_style(world, 1, CLEAR_STYLES.indexOf(style))
    },
    /** Puts a power in one of the falling piece's four cells. */
    debugSetPower(power: number, cell: number) {
      game.bloodtris_debug_set_power(world, 1, power, cell)
    },
    debugSetAnemia(piecesLeft: number) {
      game.bloodtris_debug_set_anemia(world, 1, piecesLeft)
    },
    debugSetCellPower(row: number, column: number, power: number) {
      game.bloodtris_debug_set_cell_power(world, 1, row, column, power)
    },
    debugSetLevel(level: number) {
      game.bloodtris_debug_set_level(world, 1, level)
    },
    debugSetCell(row: number, column: number, kind: number) {
      game.bloodtris_debug_set_cell(world, 1, row, column, kind)
    },
    debugSetFalling(kind: number, rotation: number, row: number, column: number) {
      game.bloodtris_debug_set_falling(world, 1, kind, rotation, row, column)
    },
  }
}

export type Picture = ReturnType<Engine["draw"]>
