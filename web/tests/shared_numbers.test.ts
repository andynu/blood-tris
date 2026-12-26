// Numbers that both Blood and TypeScript write down have to agree. Nothing at
// run time would say so if they did not: a power would last the wrong time, or
// one event would sound like another. These tests read the Blood source.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import * as engine from "../source/engine.ts"
import * as layout from "../source/layout.ts"
import * as powers from "../source/powers.ts"
import { FASTEST_LEVEL } from "../source/panels.ts"

const readBlood = (name: string) => readFileSync(new URL(`../../game/${name}.blood`, import.meta.url), "utf8")
const [rules, powerRules, scene, goo, slosh, spray, exported] =
  ["rules", "powers", "scene", "goo", "slosh", "spray", "exports"].map(readBlood)

function bloodNumber(source: string, name: string): number {
  const found = new RegExp(`^(?:pub )?const ${name}: \\w+ = ([\\d.]+)$`, "m").exec(source)
  assert.ok(found, `no number called ${name} in the Blood source`)
  return Number(found[1])
}

/** The text of a Blood item, from the line that starts it to its closing brace. */
function bloodItem(source: string, firstLine: string): string {
  const start = source.indexOf(firstLine)
  assert.ok(start >= 0, `no "${firstLine}" in the Blood source`)
  return source.slice(start, source.indexOf("\n}", start))
}

const inCamelCase = (name: string) => name.replaceAll(/_(\w)/g, (_, letter: string) => letter.toUpperCase())
const withSmallStart = (name: string) => name[0]!.toLowerCase() + name.slice(1)

test("sizes and timings match", () => {
  const shared: [string, string[], Record<string, unknown>][] = [
    [rules, ["STEP_MS", "COLUMNS", "VISIBLE_ROWS", "HIDDEN_ROWS", "ROWS", "EVENT_CAPACITY"], engine],
    [scene, ["STRIP_CAPACITY", "STRIP_LOOKUP_LENGTH", "PREVIEW_COUNT"], engine],
    [goo, ["MERGE_CAPACITY", "RING_CAPACITY"], engine],
    [slosh, ["LIQUID_CAPACITY", "POOL_CAPACITY", "WAVE_COLUMNS"], engine],
    [spray, ["MASS_COLUMNS", "MASS_ROWS", "MASS_LENGTH"], engine],
    [exported, ["STATUS_LENGTH", "NUMBERS_PER_EVENT"], engine],
    [spray, ["STAGE_ROWS", "BOARD_LEFT", "BOARD_TOP"], layout],
    [powerRules, ["ANEMIA_PIECES", "SPREAD_MS", "TRANSFUSION_PIECES", "CLOT_MS", "LEECH_MS", "HEARTBEAT_MS"], powers],
  ]
  for (const [source, names, module] of shared) {
    for (const name of names) assert.equal(module[name], bloodNumber(source, name), name)
  }
  assert.equal(bloodNumber(goo, "STEP_SECONDS"), engine.STEP_MS / 1000)
  assert.match(rules, new RegExp(`std\\.num\\.clamp\\(level, 1, ${FASTEST_LEVEL}\\)`), "FASTEST_LEVEL")
})

test("buttons have the same bits", () => {
  const inBlood = [...rules.matchAll(/^pub const BUTTON_(\w+): u32 = (\d+)$/gm)]
    .map(([, name, bit]) => [inCamelCase(name!.toLowerCase()), Number(bit)])
  assert.deepEqual(Object.fromEntries(inBlood), { ...engine.BUTTONS })
})

test("powers have the same numbers", () => {
  const inBlood = [...powerRules.matchAll(/^pub const POWER_(\w+): u8 = (\d+)$/gm)].filter(([, name]) => name !== "COUNT")
  assert.equal(inBlood.length, bloodNumber(powerRules, "POWER_COUNT"))
  for (const [, name, number] of inBlood) assert.equal(powers.POWERS[Number(number)]?.name, name!.toLowerCase())
  assert.equal(powers.CLOT, bloodNumber(powerRules, "POWER_CLOT"))
  assert.equal(powers.MELT, bloodNumber(powerRules, "POWER_MELT"))
  assert.equal(powers.LEECH, bloodNumber(powerRules, "POWER_LEECH"))
  assert.equal(powers.TUMOR, bloodNumber(powerRules, "TUMOR"))
  assert.equal(powers.INFECTED, bloodNumber(powerRules, "INFECTED"))
  assert.equal(powers.ANEMIA, bloodNumber(powerRules, "ANEMIA"))
  assert.equal(powers.POWERS[powers.TUMOR]?.name, "metastasis")
  assert.equal(powers.POWERS[powers.ANEMIA]?.name, "anemia")
})

test("the scene has the same fields in the same order", () => {
  const inBlood = [...bloodItem(scene, "pub struct Scene {").matchAll(/^ {4}pub (\w+): (?:\[(\w+); (\d+)\]|(\w+)),/gm)]
    .map(([, name, itemType, count, onlyType]) => ({
      name, type: (itemType ?? onlyType) === "Point" ? "point" : "number", count: Number(count ?? 1),
    }))
  assert.deepEqual(engine.SCENE_FIELDS, inBlood)
})

test("every event is decoded as itself, with its numbers in place", () => {
  const variants = [...bloodItem(rules, "pub enum Event {").matchAll(/^ {4}([A-Z]\w+)/gm)].map(([, name]) => name!)
  const arms = [...bloodItem(exported, "fn event_numbers").matchAll(/\.(\w+)[^=\n]*=> \[\s*(\d+), ([^\]]*)\]/g)]
  assert.deepEqual(arms.map(([, name]) => name), variants)
  assert.equal(new Set(arms.map(([, , code]) => code)).size, variants.length)
  const cases = arms.flatMap(arm => [{ arm, isSet: true }, { arm, isSet: false }])
  for (const { arm: [, name, code, rest], isSet } of cases) {
    const sent = [Number(code), 1, 1, 1, 1, 1]
    const expected: Record<string, unknown> = { type: withSmallStart(name!) }
    const places = rest!.split(",").map(place => place.trim()).filter(place => place !== "")
    places.forEach((place, i) => {
      if (place === "0") return
      const flag = /^if (\w+) \{ 1 \} else \{ 0 \}$/.exec(place)
      // Different in every place, so that swapped numbers show.
      sent[i + 1] = flag ? Number(isSet) : 100 + i
      expected[inCamelCase(flag?.[1] ?? /^\w+/.exec(place)![0])] = flag ? isSet : 100 + i
    })
    assert.deepEqual(engine.decodeEvent(new Int32Array(sent)), expected)
  }
})

test("the status is read in the order it is written", () => {
  // The name in engine.ts, and what exports.blood must write in its place.
  const expected = [
    ["phase", "game.phase"], ["score", "game.score"], ["clearedRows", "cleared_row_total"], ["level", "game.level"],
    ["heldKind", "held_kind"], ["holdUsed", "hold_used"], ["rowsToNextLevel", "rows_to_next_level"],
    ["stackHeight", "stack_height"], ["boostFactor", "boost_factor"], ["boostThousandths", "boost_share"],
    ["carriedPower", "powers.falling."], ["linePiecesLeft", "line_pieces_left"], ["clotLeftMs", "clot_left_ms"],
    ["isMelting", "falling_melts"], ["leechLeftMs", "leech_left_ms"], ["heartbeatLeftMs", "heartbeat_left_ms"],
    ["spreadsInMs", "spread_ms"], ["anemiaPiecesLeft", "anemia_pieces_left"],
  ]
  const engineSource = readFileSync(new URL("../source/engine.ts", import.meta.url), "utf8")
  const names = /const \[([^\]]*)\] = new Int32Array\(game\.memory\.buffer, status, STATUS_LENGTH\)/.exec(engineSource)
  assert.ok(names, "engine.ts no longer takes the status apart in one place")
  assert.deepEqual(names[1]!.split(",").map(name => name.trim()).filter(name => name !== ""), expected.map(([name]) => name))

  const written = [...bloodItem(exported, "pub fn read_status").matchAll(/^ {4}status\[(\d+)\] = (.*)$/gm)]
  assert.deepEqual(written.map(([, place]) => Number(place)), expected.map((_, i) => i))
  written.forEach(([, , value], i) => assert.ok(value!.includes(expected[i]![1]!), `status[${i}] is ${value}`))
  assert.equal(expected.length, engine.STATUS_LENGTH)
})
