// The powers' pictures, typed out dot by dot. The shader prints them on blocks,
// and phones show them as icons.
//
// # is red, o is dark, g is gray, p is paper, and . is whatever lies behind.
import { ANEMIA, CLOT, HEARTBEAT, HEMORRHAGE, LEECH, MELT, TRANSFUSION, TUMOR } from "./powers.ts"

export const CROSS_PICTURE = ["..###..", "..###..", "#######", "#######", "#######", "..###..", "..###.."]
export const BURST_PICTURE = ["#..#..#", ".#.#.#.", "..###..", "#######", "..###..", ".#.#.#.", "#..#..#"]
export const HEART_PICTURE = [".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."]

/** The leech, from a hand-drawn picture: # is red, o is the pupil or a tooth. Keep it recognizable. */
export const LEECH_PICTURE = [
  "........#####.",
  "......####.###",
  ".....####.o.##",
  "....######.###",
  "....#########.",
  "...##########.",
  "...#####.o.o..",
  "..#####.......",
  "######........",
  ".###..........",
]

/** The drop for melt, from the same hand-drawn sheet. */
export const DROP_PICTURE = [
  "...#...",
  "...#...",
  "..###..",
  "..###..",
  ".#####.",
  ".#####.",
  "#######",
  "#######",
  "#######",
  ".#####.",
  "..###..",
]

/** The hourglass for clot, from the same sheet. g is its gray glass. */
export const HOURGLASS_PICTURE = [
  "ggggggggg",
  "g.......g",
  ".g#....g.",
  "..g###g..",
  "...g.g...",
  "...g#g...",
  "...g.g...",
  "..g..#g..",
  ".g#####g.",
  "g#######g",
  "ggggggggg",
]

/** The shader draws the two bad blocks itself, because they move. These are for the icons. */
const TUMOR_PICTURE = [
  "#...#...#",
  ".#..#..#.",
  "..#...#..",
  "...###...",
  "##.###.##",
  "...###...",
  "..#...#..",
  ".#..#..#.",
  "#...#...#",
]
const TANK_PICTURE = [
  "ppppppppp",
  "p.......p",
  "p.......p",
  "p.......p",
  "p#######p",
  "p#######p",
  "p#######p",
  "p#######p",
  "ppppppppp",
]

// A function, because powers.ts imports this file too and its numbers may not be ready yet.
function pictureFor(power: number): string[] {
  switch (power) {
    case TRANSFUSION: return CROSS_PICTURE
    case CLOT: return HOURGLASS_PICTURE
    case HEMORRHAGE: return BURST_PICTURE
    case MELT: return DROP_PICTURE
    case LEECH: return LEECH_PICTURE
    case HEARTBEAT: return HEART_PICTURE
    case TUMOR: return TUMOR_PICTURE
    case ANEMIA: return TANK_PICTURE
    default: throw Error(`power ${power} has no picture`)
  }
}
const INKS: Record<string, string> = { "#": "#cc0a21", o: "#14100f", g: "#8a8782", p: "#f7f2e8" }
const SVG = "http://www.w3.org/2000/svg"

/** A power's picture as an icon. Its name is beside it in words, so it is only decoration. */
export function createPowerIcon(power: number): SVGSVGElement {
  const picture = pictureFor(power)
  const icon = document.createElementNS(SVG, "svg")
  icon.setAttribute("viewBox", `0 0 ${picture[0]!.length} ${picture.length}`)
  icon.setAttribute("shape-rendering", "crispEdges")
  icon.setAttribute("aria-hidden", "true")
  for (const [mark, color] of Object.entries(INKS)) {
    const squares = picture.flatMap((line, row) =>
      [...line].flatMap((dot, column) => dot === mark ? [`M${column} ${row}h1v1h-1z`] : []))
    if (squares.length === 0) continue
    const path = document.createElementNS(SVG, "path")
    path.setAttribute("fill", color)
    path.setAttribute("d", squares.join(""))
    icon.append(path)
  }
  return icon
}
