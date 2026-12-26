// Two passes print the picture.
//
// The ink pass draws into a small texture with one texel for each dot of the
// page's fixed grid. It works out what lies under that dot and writes the ink
// color and how big the dot should be.
//
// The print pass covers the canvas and draws each dot as a square.
//
// `wet_light` is adapted from `light` in site/Finale.tsx, and `dry_light` from
// `shade` in site/Beat.blood, both in https://github.com/anomalyco/blood
// (MIT License, Copyright (c) 2026 Anomaly). See THIRD-PARTY-LICENSE-blood.txt.
import {
  COLUMNS, HIDDEN_ROWS, LIQUID_CAPACITY, MERGE_CAPACITY, PREVIEW_COUNT, RING_CAPACITY, ROWS, SCENE_FIELDS,
  STRIP_LOOKUP_LENGTH, VISIBLE_ROWS, WAVE_COLUMNS,
} from "./engine.ts"
import { ANEMIA, CLOT, LEECH, MELT, TUMOR } from "./powers.ts"
import { BOARD_LEFT, BOARD_TOP, STAGE_COLUMNS, STAGE_ROWS, TEXT_AREAS } from "./layout.ts"

const SCENE_UNIFORMS = SCENE_FIELDS.map(field => {
  const type = field.type === "point" ? "vec2" : "float"
  return `uniform ${type} ${field.name}${field.count > 1 ? `[${field.count}]` : ""};`
}).join("\n")

export const COVER_VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2. * corner - 1., 0., 1.);
}`

const TOOLS = `
/** The same number every time for the same place, so the grain never boils. */
float random_at(vec2 position) {
  vec3 mixed = fract(position.xyx * vec3(.1031, .1030, .0973));
  mixed += dot(mixed, mixed.yzx + 33.33);
  return fract((mixed.x + mixed.y) * mixed.z);
}

/** Joins two distances with a neck of the given width. */
float smooth_minimum(float first, float second, float neck_width) {
  float overlap = max(neck_width - abs(first - second), 0.) / max(neck_width, 1e-4);
  return min(first, second) - overlap * overlap * neck_width * .25;
}

/** 1 at zero, falling smoothly to nothing within a few widths. */
float bell(float distance, float width) {
  float scaled = distance / width;
  return exp(-scaled * scaled);
}

float rounded_box_distance(vec2 offset, vec2 half_size, float corner_radius) {
  vec2 beyond = abs(offset) - half_size + corner_radius;
  return length(max(beyond, 0.)) + min(max(beyond.x, beyond.y), 0.) - corner_radius;
}

/** Height of a rounded cushion, from the distance to its edge. */
float cushion_height(float edge_distance, float bevel) {
  float climbed = clamp(-edge_distance / bevel, 0., 1.);
  return bevel * sqrt(climbed * (2. - climbed));
}

vec3 normal_from_heights(float here, float right, float below, float spacing) {
  return normalize(vec3(here - right, here - below, spacing));
}
`

const LIGHT = `
const vec3 PAPER = vec3(.97, .951, .912);
const vec3 GRAY = vec3(.54, .53, .51);
const vec3 RED = vec3(.86, .12, .23);
const vec4 NO_INK = vec4(0.);

float highlight(vec3 reflected, vec3 direction, vec3 spread) {
  vec3 offset = (reflected - direction) / spread;
  return exp(-dot(offset, offset));
}

/** Fresh blood: ink color, and dot size in alpha. */
vec4 wet_light(vec3 normal) {
  vec3 reflected = 2. * normal * normal.z - vec3(0., 0., 1.);
  float key = max(0., dot(normal, vec3(-.56, -.77, .30)));
  float rim = pow(1. - normal.z, 2.);
  float underlight = pow(max(0., dot(normal.xy, vec2(.36, .91))), 3.);
  float body = .43 + .48 * key * key + .45 * underlight + .31 * rim;
  float gloss = 1.28 * highlight(reflected, vec3(-.41, -.78, .47), vec3(.38, .109, .6))
              + .42 * highlight(reflected, vec3(-.46, -.76, .54), vec3(.68, .29, .82))
              + .91 * highlight(reflected, vec3(-.88, -.18, -.17), vec3(.095, .31, .70))
              + .64 * highlight(reflected, vec3(.62, .63, -.44), vec3(.31, .11, .65))
              + rim * key * 1.4;
  vec3 red = vec3(.97, .037, .114) * (.65 + .35 * body);
  return vec4(mix(red, PAPER, smoothstep(.07, 1., gloss)), .1 + .87 * body + .42 * gloss);
}

/** Tone of a solid block: 0 is dark, 1 is full ink. */
float dry_light(vec3 normal) {
  float key = dot(normal, vec3(-.56, -.58, .59));
  float wrapped = clamp((key + .12) / 1.12, 0., 1.);
  float diffuse = .11 + .89 * wrapped * (.30 + .70 * wrapped);
  float gloss = pow(clamp(dot(normal, vec3(-.314, -.325, .892)), 0., 1.), 28.);
  float rim = pow(1. - normal.z, 2.) * clamp(dot(normal, vec3(.58, .54, .22)), 0., 1.) * .26;
  return clamp(diffuse * .92 + rim + gloss * .45, 0., 1.);
}

const vec3 KIND_COLORS[8] = vec3[8](
  vec3(0.),
  vec3(.90, .885, .85),   // I: paper
  vec3(.56, .55, .53),    // O: gray
  vec3(.76, .085, .18),   // T: red, with a pit
  vec3(.72, .71, .68),    // S: pale stripes
  vec3(.80, .10, .20),    // Z: red stripes
  vec3(.52, .055, .125),  // J: dark red
  vec3(.42, .41, .39)     // L: dark gray, with a stud
);
const float KIND_TONES[8] = float[8](0., 1.12, 1., 1., 1., 1., 1.05, 1.);

/** Ink for a dry block. \`within_cell\` runs from -0.5 to 0.5 each way. */
vec4 dry_ink(int kind, vec3 normal, vec2 within_cell) {
  float tone = dry_light(normal) * KIND_TONES[kind];
  vec3 color = KIND_COLORS[kind];
  float from_middle = length(within_cell);
  if (kind == 3) {
    float pit = smoothstep(.20, .14, from_middle);
    float lip = smoothstep(.07, 0., abs(from_middle - .22)) * step(within_cell.x + within_cell.y, 0.);
    tone = mix(tone, .08, pit) + .35 * lip;
  }
  if (kind == 4 || kind == 5) {
    float along = kind == 4 ? within_cell.x + within_cell.y : within_cell.x - within_cell.y;
    tone *= mix(.42, 1.1, step(.5, fract(along * 3.)));
  }
  if (kind == 7) {
    float stud = smoothstep(.16, .11, from_middle);
    tone = mix(tone, .85, stud);
    color = mix(color, PAPER, stud * .7);
  }
  return vec4(color, tone);
}
`

/** Seven rows of seven dots for each power, in the order of powers.blood. */
const POWER_SYMBOLS = [
  // Transfusion: a cross.
  ["0011100", "0011100", "1111111", "1111111", "1111111", "0011100", "0011100"],
  // Clot: blank here, because it has a finer picture of its own below.
  ["0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000"],
  // Hemorrhage: a burst.
  ["1001001", "0101010", "0011100", "1111111", "0011100", "0101010", "1001001"],
  // Melt and leech: blank here, because they have finer pictures of their own below.
  ["0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000"],
  ["0000000", "0000000", "0000000", "0000000", "0000000", "0000000", "0000000"],
  // Heartbeat: a heart.
  ["0110110", "1111111", "1111111", "1111111", "0111110", "0011100", "0001000"],
].flat().map(row => parseInt(row, 2))

/** The leech, from a hand-drawn picture: # is red, o is the pupil or a tooth. Keep it recognizable. */
const LEECH_PICTURE = [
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
const DROP_PICTURE = [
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
const HOURGLASS_PICTURE = [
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

/**
 * A shader function that says what a picture has at a point: 0 is paper, 1 is
 * red, 2 is dark and 3 is gray. `dotSize` is the width of one of its dots, in cells.
 */
function pictureFunction(name: string, picture: string[], dotSize: number) {
  const dots = picture.flatMap(row => [...row].map(dot => ".#og".indexOf(dot)))
  const table = `${name.toUpperCase()}_DOTS`
  return `
const int ${table}[${dots.length}] = int[${dots.length}](${dots.join(", ")});
int ${name}_at(vec2 within_cell) {
  const ivec2 SIZE = ivec2(${picture[0]!.length}, ${picture.length});
  ivec2 picture_dot = ivec2(floor(within_cell / ${dotSize.toFixed(4)} + vec2(SIZE) * .5));
  if (any(lessThan(picture_dot, ivec2(0))) || any(greaterThanEqual(picture_dot, SIZE))) return 0;
  return ${table}[picture_dot.y * SIZE.x + picture_dot.x];
}
`
}
const LEECH_DOT_SIZE = 0.054
const DROP_DOT_SIZE = 0.07
const HOURGLASS_DOT_SIZE = 0.07

const POWER_MARKS = `
const int POWER_SYMBOLS[${POWER_SYMBOLS.length}] = int[${POWER_SYMBOLS.length}](${POWER_SYMBOLS.join(", ")});
const float SYMBOL_DOT = .1;
const vec4 SYMBOL_RED = vec4(.80, .04, .13, 1.);
${pictureFunction("leech_picture", LEECH_PICTURE, LEECH_DOT_SIZE)}
${pictureFunction("drop_picture", DROP_PICTURE, DROP_DOT_SIZE)}
${pictureFunction("hourglass_picture", HOURGLASS_PICTURE, HOURGLASS_DOT_SIZE)}

/** A pale, empty block with the blood running out of it. */
vec4 mark_anemia(vec4 printed, vec2 within_cell) {
  float edge_distance = rounded_box_distance(within_cell, vec2(.46), .16);
  if (edge_distance > 0.) return printed;
  float hurry = 3. + 9. * (1. - anemia_share);
  float blink = .75 + .25 * sin(goo_seconds * hurry);
  if (edge_distance > -.09) return vec4(PAPER, blink);
  float surface = .37 - .74 * anemia_share + sin(within_cell.x * 9. + goo_seconds * 5.) * .035;
  float below = within_cell.y - surface;
  if (below < 0.) return vec4(PAPER, .10);
  return vec4(below < .06 ? vec3(1., .62, .66) : vec3(.80, .05, .16), .95);
}

/** A tumor is black with a red core that throbs. What it infects goes dark and veined. */
vec4 mark_sickness(vec4 printed, int power, vec2 within_cell) {
  float edge_distance = rounded_box_distance(within_cell, vec2(.46), .16);
  if (edge_distance > 0.) return printed;
  float from_middle = length(within_cell);
  float angle = atan(within_cell.y, within_cell.x);
  float throb = .5 + .5 * sin(goo_seconds * 4.);
  bool is_tumor = power == ${TUMOR};
  // Veins wind outward from the middle.
  float winding = angle * (is_tumor ? 7. : 5.) + sin(from_middle * 17. + goo_seconds * .9) * 1.3;
  float vein = smoothstep(.72, .98, cos(winding)) * smoothstep(.06, .16, from_middle);
  vec3 vein_color = vec3(.80, .05, .16);
  if (!is_tumor) return vec4(mix(printed.rgb * .5, vein_color, vein), mix(printed.a * .38, .85, vein));
  float core = 1. - smoothstep(.13 + .05 * throb, .19 + .06 * throb, from_middle);
  float rim = smoothstep(-.07, -.02, edge_distance);
  float lit = max(max(core, vein * .8), rim * .75);
  return vec4(mix(vein_color, vec3(1., .62, .66), core * throb), max(lit, .03));
}

/** A cell that holds a power glows, with the power's symbol on it. */
vec4 mark_power(vec4 printed, int power, vec2 within_cell) {
  if (power == ${ANEMIA}) return mark_anemia(printed, within_cell);
  if (power >= ${TUMOR}) return mark_sickness(printed, power, within_cell);
  if (power == 0 || rounded_box_distance(within_cell, vec2(.43), .12) > 0.) return printed;
  ivec2 symbol_dot = ivec2(floor(within_cell / SYMBOL_DOT + 3.5));
  bool inside = all(greaterThanEqual(symbol_dot, ivec2(0))) && all(lessThan(symbol_dot, ivec2(7)));
  if (inside && ((POWER_SYMBOLS[(power - 1) * 7 + symbol_dot.y] >> (6 - symbol_dot.x)) & 1) == 1) {
    return SYMBOL_RED;
  }
  int picture = 0;
  if (power == ${CLOT}) picture = hourglass_picture_at(within_cell);
  if (power == ${MELT}) picture = drop_picture_at(within_cell);
  if (power == ${LEECH}) picture = leech_picture_at(within_cell);
  if (picture == 1) return SYMBOL_RED;
  if (picture == 2) return vec4(PAPER, .03);
  if (picture == 3) return vec4(GRAY, 1.);
  return vec4(PAPER, .74 + .24 * sin(goo_seconds * 5.));
}
`

const BODIES = `
const float CELL_INSET = .02;
const float CELL_CORNER_RADIUS = .16;
const float CELL_BEVEL = .30;

const float BODY_CORNER_RADIUS = .24;
const float BODY_NECK_WIDTH = .34;
const float BODY_BEVEL = .46;
/** No part of a body is further than this from its centre, wobble included. */
const float BODY_REACH = 3.4;

/** Distance to a box covering one cell and reaching \`reach\` cells beyond it. */
float arm_distance(vec2 point, vec2 cell, vec2 reach) {
  return rounded_box_distance(point - cell - reach * .5, (abs(reach) + 1.) * .5 - CELL_INSET, BODY_CORNER_RADIUS);
}

bool cells_touch(vec2 first, vec2 second) {
  vec2 apart = abs(first - second);
  return abs(apart.x + apart.y - 1.) < .01;
}

/**
 * Distance to four cells joined into one rounded body.
 *
 * Touching cells count as one long box, so there is no crease between them.
 * Where two arms meet at a right angle the inside corner is filled. The arms
 * stop halfway through the shared cell, or its flat outer sides would bulge.
 */
float body_distance(vec2 point, vec2 cells[4]) {
  float nearest = 1e3;
  int touching_pairs = 0;
  for (int first = 0; first < 4; first++) {
    for (int second = first + 1; second < 4; second++) {
      if (!cells_touch(cells[first], cells[second])) continue;
      touching_pairs++;
      nearest = min(nearest, arm_distance(point, cells[first], cells[second] - cells[first]));
    }
  }
  if (touching_pairs == 4) {
    // Only the square has four touching pairs.
    vec2 middle = (cells[0] + cells[1] + cells[2] + cells[3]) * .25;
    return rounded_box_distance(point - middle, vec2(1. - CELL_INSET), BODY_CORNER_RADIUS);
  }
  for (int shared = 0; shared < 4; shared++) {
    for (int first = 0; first < 4; first++) {
      if (!cells_touch(cells[first], cells[shared])) continue;
      for (int second = first + 1; second < 4; second++) {
        if (!cells_touch(cells[second], cells[shared])) continue;
        vec2 to_first = cells[shared] - cells[first];
        vec2 to_second = cells[shared] - cells[second];
        if (abs(dot(to_first, to_second)) > .01) continue;
        nearest = min(nearest, smooth_minimum(
          arm_distance(point, cells[first], to_first * .5),
          arm_distance(point, cells[second], to_second * .5),
          BODY_NECK_WIDTH
        ));
      }
    }
  }
  return nearest;
}

/**
 * Where a point of a wobbling body was before it wobbled.
 *
 * The feet stay put. \`lean\` is how far the top has swayed, and \`stretch\` how
 * much taller the body is, which makes it narrower by the same amount.
 */
vec2 undo_wobble(vec2 point, vec2 feet, float height, float lean, float stretch) {
  float grown = 1. + stretch;
  float above_feet = (feet.y - point.y) / grown;
  float share = above_feet / height;
  float sway = lean * share * (.4 + .6 * share);
  return vec2(feet.x + (point.x - sway - feet.x) * grown, feet.y - above_feet);
}
`

const STACK = `
const int NEIGHBOR_COUNT = 9;
const int SELF = 4;
bool neighbor_filled[NEIGHBOR_COUNT];
int neighbor_kind[NEIGHBOR_COUNT];
int neighbor_merge[NEIGHBOR_COUNT];
int neighbor_power[NEIGHBOR_COUNT];
float neighbor_wetness[NEIGHBOR_COUNT];
vec2 neighbor_centre[NEIGHBOR_COUNT];
vec2 neighbor_half_size[NEIGHBOR_COUNT];

/** Neighbors that share a face, as pairs of indexes into the 3x3 block. */
const ivec2 FACE_PAIRS[12] = ivec2[12](
  ivec2(0, 1), ivec2(1, 2), ivec2(3, 4), ivec2(4, 5), ivec2(6, 7), ivec2(7, 8),
  ivec2(0, 3), ivec2(1, 4), ivec2(2, 5), ivec2(3, 6), ivec2(4, 7), ivec2(5, 8)
);
/** Above, right, below, left: the order of the face bits in goo.blood. */
const vec2 FACE_DIRECTIONS[4] = vec2[4](vec2(0., -1.), vec2(1., 0.), vec2(0., 1.), vec2(-1., 0.));

/** Enough to join neighbors while leaving a crease to count cells by. */
const float RESTING_NECK_WIDTH = .09;
const int NO_MERGE = -1;

int strip_at(float y) {
  int position = int(floor((y + HIDDEN_ROWS) * ${STRIP_LOOKUP_LENGTH / ROWS}.));
  return int(texelFetch(strip_lookup, ivec2(clamp(position, 0, ${STRIP_LOOKUP_LENGTH - 1}), 0), 0).r);
}

bool find_neighbors(vec2 point) {
  int column = int(floor(point.x));
  int strip = strip_at(point.y);
  bool any_filled = false;
  for (int i = 0; i < NEIGHBOR_COUNT; i++) {
    int neighbor_column = column + i % 3 - 1;
    int neighbor_strip = strip + i / 3 - 1;
    neighbor_filled[i] = false;
    if (neighbor_column < 0 || neighbor_column >= ${COLUMNS}) continue;
    if (neighbor_strip < 0 || neighbor_strip >= int(strip_count)) continue;
    uvec4 texel = texelFetch(stack_texture, ivec2(neighbor_column, neighbor_strip), 0);
    if (texel.r == 0u) continue;
    float top = strip_edges[neighbor_strip];
    float bottom = strip_edges[neighbor_strip + 1];
    neighbor_filled[i] = true;
    neighbor_kind[i] = int(texel.r);
    neighbor_wetness[i] = float(texel.g) / 255.;
    neighbor_merge[i] = int(texel.b) - 1;
    neighbor_power[i] = int(texel.a);
    neighbor_centre[i] = vec2(float(neighbor_column) + .5, (top + bottom) * .5);
    neighbor_half_size[i] = vec2(.5, (bottom - top) * .5) - CELL_INSET;
    any_filled = true;
  }
  return any_filled;
}

float neighbor_distance(int i, vec2 point) {
  return rounded_box_distance(point - neighbor_centre[i], neighbor_half_size[i], CELL_CORNER_RADIUS);
}

/**
 * Distance to the solid stack, leaving out the cells of one merging piece.
 * Only cells that share a face are joined, so the necks never bridge a hole.
 */
float solid_distance(vec2 point, int left_out_merge) {
  float cell_distance[NEIGHBOR_COUNT];
  float nearest = 1e3;
  for (int i = 0; i < NEIGHBOR_COUNT; i++) {
    bool counted = neighbor_filled[i] && (left_out_merge == NO_MERGE || neighbor_merge[i] != left_out_merge);
    cell_distance[i] = counted ? neighbor_distance(i, point) : 1e3;
    nearest = min(nearest, cell_distance[i]);
  }
  for (int i = 0; i < FACE_PAIRS.length(); i++) {
    float first = cell_distance[FACE_PAIRS[i].x];
    float second = cell_distance[FACE_PAIRS[i].y];
    if (max(first, second) < 1.) nearest = min(nearest, smooth_minimum(first, second, RESTING_NECK_WIDTH));
  }
  return nearest;
}

float merging_body_distance(vec2 point, int merge) {
  vec2 cells[4];
  float top = 1e3;
  for (int i = 0; i < 4; i++) {
    cells[i] = merge_cells[merge * 4 + i];
    top = min(top, cells[i].y - .5);
  }
  vec2 feet = merge_feet[merge];
  return body_distance(undo_wobble(point, feet, feet.y - top, 0., merge_stretch[merge]), cells);
}

/** 1 where the piece touches the older stack, fading to 0 away from those faces. */
float contact_share(vec2 point, int merge) {
  float nearest = 1e3;
  for (int i = 0; i < 4; i++) {
    int faces = int(merge_contact_faces[merge * 4 + i]);
    for (int face = 0; face < 4; face++) {
      if (((faces >> face) & 1) == 0) continue;
      vec2 outward = FACE_DIRECTIONS[face];
      vec2 offset = point - merge_cells[merge * 4 + i] - outward * .5;
      float past_end = max(abs(dot(offset, outward.yx)) - .5, 0.);
      nearest = min(nearest, length(vec2(past_end, dot(offset, outward))));
    }
  }
  return 1. - smoothstep(.25, .8, nearest);
}

/** The merging piece nearest to a point, or NO_MERGE. */
int find_merge(vec2 point) {
  int found = NO_MERGE;
  float nearest = 1.1;
  for (int merge = 0; merge < ${MERGE_CAPACITY}; merge++) {
    if (merge_active[merge] < .5) continue;
    if (length(point - merge_feet[merge]) > BODY_REACH + 1.) continue;
    float body = merging_body_distance(point, merge);
    if (body < nearest) {
      nearest = body;
      found = merge;
    }
  }
  return found;
}

float stack_distance(vec2 point, int merge) {
  float resting = solid_distance(point, NO_MERGE);
  if (merge == NO_MERGE) return resting;
  float neck_width = merge_neck_width[merge] * contact_share(point, merge);
  float flowing = smooth_minimum(solid_distance(point, merge), merging_body_distance(point, merge), neck_width);
  return mix(flowing, resting, merge_settled[merge]);
}

/** Shockwaves push the stack as they pass through it. */
vec2 undo_shockwaves(vec2 point) {
  vec2 pushed = vec2(0.);
  for (int i = 0; i < ${RING_CAPACITY}; i++) {
    vec2 from_centre = point - ring_centre[i];
    float reached = length(from_centre);
    pushed += from_centre / max(reached, .1) * ring_brightness[i] * .13 * bell(reached - ring_radius[i], .55);
  }
  return point - pushed;
}

vec4 stack_ink(vec2 drawn_point) {
  vec2 point = undo_shockwaves(drawn_point);
  int merge = find_merge(point);
  if (!find_neighbors(point) && merge == NO_MERGE) return NO_INK;
  float edge_distance = stack_distance(point, merge);
  if (edge_distance > 0.) return NO_INK;

  // Close to a merging piece the surface is one smooth body instead of cells.
  float gooey = 0.;
  if (merge != NO_MERGE) {
    float from_body = merging_body_distance(point, merge);
    gooey = (1. - merge_settled[merge]) * (1. - smoothstep(-.02, .10 + merge_neck_width[merge], from_body));
  }
  float bevel = mix(CELL_BEVEL, BODY_BEVEL, gooey);
  float spacing = 1. / dots_per_cell;
  vec3 normal = normal_from_heights(
    cushion_height(edge_distance, bevel),
    cushion_height(stack_distance(point + vec2(spacing, 0.), merge), bevel),
    cushion_height(stack_distance(point + vec2(0., spacing), merge), bevel),
    spacing
  );

  int owner = SELF;
  float owner_distance = 1e3;
  for (int i = 0; i < NEIGHBOR_COUNT; i++) {
    if (!neighbor_filled[i]) continue;
    float cell_distance = neighbor_distance(i, point);
    if (cell_distance < owner_distance) {
      owner_distance = cell_distance;
      owner = i;
    }
  }
  if (owner_distance > 100.) return wet_light(normal);

  vec4 dried = dry_ink(neighbor_kind[owner], normal, point - neighbor_centre[owner]);
  float wetness = max(gooey, smoothstep(0., .75, neighbor_wetness[owner]));
  vec4 printed = wetness > 0. ? mix(dried, wet_light(normal), wetness) : dried;
  // The crease stays dark, whichever way its sides face.
  printed.a *= mix(mix(.25, 1., smoothstep(.01, -.05, owner_distance)), 1., gooey);
  return mark_power(printed, neighbor_power[owner], point - neighbor_centre[owner]);
}
`

const LIQUID = `
const float LIQUID_BEVEL = .42;
/** Below this depth the last film of liquid is gone. */
const float THINNEST_LIQUID = .03;

/** Height of a pool's surface above its level, between the two walls. */
float surface_at(float x, int pool) {
  float column = clamp(x / BOARD_SIZE.x * ${WAVE_COLUMNS}. - .5, 0., ${WAVE_COLUMNS - 1}.);
  int left = int(floor(column));
  int right = min(left + 1, ${WAVE_COLUMNS - 1});
  int first = pool * ${WAVE_COLUMNS};
  return mix(pool_surface[first + left], pool_surface[first + right], fract(column));
}

float liquid_distance(vec2 point, int liquid) {
  float level = liquid_level[liquid];
  // A shallow pool has little left to rock with.
  float depth = level + surface_at(point.x, int(liquid_pool[liquid])) * smoothstep(0., .9, level);
  if (depth < THINNEST_LIQUID) return 1e3;
  vec2 half_size = vec2(BOARD_SIZE.x * .5 - CELL_INSET, depth * .5);
  vec2 centre = vec2(BOARD_SIZE.x * .5, liquid_bottom[liquid] - depth * .5);
  return rounded_box_distance(point - centre, half_size, min(CELL_CORNER_RADIUS, depth * .5));
}

/** Slow light moving through the liquid, so its flat parts are not dull. */
float liquid_height(vec2 point, int liquid) {
  float edge_distance = liquid_distance(point, liquid);
  float swell = sin(point.x * 3.7 + goo_seconds * 9.) * sin(point.y * 4.3 + point.x * 1.3 - goo_seconds * 7.);
  return cushion_height(edge_distance, LIQUID_BEVEL) + swell * .05 * smoothstep(0., -.25, edge_distance);
}

vec4 liquid_ink(vec2 point) {
  for (int liquid = 0; liquid < ${LIQUID_CAPACITY}; liquid++) {
    if (liquid_level[liquid] <= 0. || point.y > liquid_bottom[liquid]) continue;
    if (point.y < liquid_top[liquid] - 1. || liquid_distance(point, liquid) > 0.) continue;
    float spacing = 1. / dots_per_cell;
    return wet_light(normal_from_heights(
      liquid_height(point, liquid),
      liquid_height(point + vec2(spacing, 0.), liquid),
      liquid_height(point + vec2(0., spacing), liquid),
      spacing
    ));
  }
  return NO_INK;
}

/** After the game ends the board fills from the floor, still rocking a little. */
float flood_height(vec2 point) {
  float wave = sin(point.x * 1.1 + goo_seconds * 3.1) * .16 + sin(point.x * 2.3 - goo_seconds * 4.3) * .07;
  float depth = flood_level + wave * smoothstep(0., 1.5, flood_level);
  float below_surface = point.y - (BOARD_SIZE.y - depth);
  float edge_distance = max(-below_surface, abs(point.x - BOARD_SIZE.x * .5) - BOARD_SIZE.x * .5 + CELL_INSET);
  float swell = sin(point.x * 1.7 + point.y * .9 + goo_seconds * .8) * sin(point.y * 1.3 - point.x * .6 - goo_seconds * .6);
  return edge_distance > 0. ? -1. : cushion_height(edge_distance, .7) + swell * .10;
}

vec4 flood_ink(vec2 point) {
  if (flood_level <= 0. || point.y > BOARD_SIZE.y || point.y < BOARD_SIZE.y - flood_level - 1.) return NO_INK;
  float here = flood_height(point);
  if (here < -.5) return NO_INK;
  float spacing = 1. / dots_per_cell;
  vec4 lit = wet_light(normal_from_heights(
    here, max(flood_height(point + vec2(spacing, 0.)), 0.), max(flood_height(point + vec2(0., spacing)), 0.), spacing
  ));
  // Deep blood is dark, so the words over it stay easy to read.
  float under = smoothstep(.2, 2.5, point.y - (BOARD_SIZE.y - flood_level));
  return vec4(lit.rgb * mix(1., .62, under), lit.a * mix(1., .62, under));
}

const float SPRAY_THRESHOLD = .20;

float spray_height(vec2 stage_point) {
  float mass = texture(spray_texture, stage_point / STAGE_SIZE).r;
  float depth = max(mass - SPRAY_THRESHOLD, 0.);
  // Steep at the edge and round on top, like a bead. Thick sheets level off.
  return .62 * sqrt(depth / (depth + 2.2));
}

vec4 spray_ink(vec2 stage_point) {
  if (!has_spray) return NO_INK;
  float here = spray_height(stage_point);
  if (here <= 0.) return NO_INK;
  float spacing = 1. / dots_per_cell;
  vec4 lit = wet_light(normal_from_heights(
    here, spray_height(stage_point + vec2(spacing, 0.)), spray_height(stage_point + vec2(0., spacing)), spacing
  ));
  // The dots shrink away toward the edge of the stage, so nothing is cut off in a line.
  vec2 to_edge = min(stage_point, STAGE_SIZE - stage_point);
  float faded = smoothstep(0., 1.8, to_edge.x) * smoothstep(0., .9, STAGE_SIZE.y - stage_point.y);
  return vec4(lit.rgb, lit.a * faded);
}

/** A dithered glow with a thin white cross. */
vec4 star_ink(vec2 point) {
  if (star_brightness < .01) return NO_INK;
  vec2 from_centre = abs(point - star_centre);
  float distance = length(from_centre);
  float nearer_axis = min(from_centre.x, from_centre.y);
  float core = 1.9 * exp(-distance / .55);
  float halo = .5 * exp(-distance / 1.5);
  float cross = 1.7 * exp(-nearer_axis * 16. - distance / 2.6);
  return vec4(vec3(1., .985, .96), (core + halo + cross) * star_brightness);
}
`

const PIECES = `
vec2 to_resting_piece(vec2 from_centre) {
  float turned = -falling_twist;
  vec2 untwisted = mat2(cos(turned), sin(turned), -sin(turned), cos(turned)) * from_centre;
  return undo_wobble(untwisted, falling_feet, falling_height, falling_lean, falling_stretch);
}

float falling_distance(vec2 from_centre) {
  vec2 point = to_resting_piece(from_centre);
  float ripple = sin(point.x * 5.3 + goo_seconds * 31.) * sin(point.y * 4.7 - goo_seconds * 27.);
  float wobbling = body_distance(point, falling_cells) + ripple * falling_jiggle * .035;
  if (falling_liquid < .5) return wobbling;
  // A liquid piece never holds quite still.
  float slop = sin(point.x * 3.1 + goo_seconds * 6.) + sin(point.y * 3.7 - goo_seconds * 4.7 + point.x);
  return wobbling + slop * .06;
}

/** A slow swell under the skin catches the light, but never reaches the outline. */
float falling_height_at(vec2 from_centre) {
  float edge_distance = falling_distance(from_centre);
  float swell = sin(from_centre.x * 2.9 + goo_seconds * 1.9) * sin(from_centre.y * 3.4 - goo_seconds * 1.4);
  return cushion_height(edge_distance, BODY_BEVEL) + swell * .035 * smoothstep(0., -.3, edge_distance);
}

vec4 falling_ink(vec2 point) {
  if (falling_visible < .5) return NO_INK;
  vec2 from_centre = point - falling_centre;
  if (length(from_centre) > BODY_REACH || falling_distance(from_centre) > 0.) return NO_INK;
  float spacing = 1. / dots_per_cell;
  vec4 printed = wet_light(normal_from_heights(
    falling_height_at(from_centre),
    falling_height_at(from_centre + vec2(spacing, 0.)),
    falling_height_at(from_centre + vec2(0., spacing)),
    spacing
  ));
  return mark_power(printed, int(falling_power), to_resting_piece(from_centre) - falling_cells[int(falling_power_cell)]);
}

/** Something wet and hungry, humped over the top of a column. */
float leech_distance(vec2 point) {
  vec2 from_middle = point - leech_centre - vec2(0., -.40);
  float hump = sin(from_middle.x * 3.6 - goo_seconds * 8.) * .17;
  vec2 along = vec2(max(abs(from_middle.x) - .72 * leech_size, 0.), from_middle.y - hump);
  float taper = .40 - .10 * from_middle.x;
  return length(along) - taper * leech_size;
}

vec4 leech_ink(vec2 point) {
  if (leech_size < .05 || length(point - leech_centre) > 2.2 || leech_distance(point) > 0.) return NO_INK;
  float spacing = 1. / dots_per_cell;
  vec4 lit = wet_light(normal_from_heights(
    cushion_height(leech_distance(point), .42),
    cushion_height(leech_distance(point + vec2(spacing, 0.)), .42),
    cushion_height(leech_distance(point + vec2(0., spacing)), .42),
    spacing
  ));
  // Rings along its body tell it from loose blood.
  float ring = step(.68, fract((point.x - leech_centre.x) * 4.));
  return vec4(lit.rgb, min(lit.a * 1.25, 1.) * mix(1., .30, ring));
}

vec4 ghost_ink(vec2 point) {
  vec2 middle = (ghost_cells[0] + ghost_cells[1] + ghost_cells[2] + ghost_cells[3]) * .25;
  if (ghost_visible < .5 || length(point - middle) > BODY_REACH) return NO_INK;
  float edge_distance = body_distance(point, ghost_cells);
  if (edge_distance > 0.) return NO_INK;
  float outline = smoothstep(-.10, -.05, edge_distance);
  return vec4(GRAY, mix(.16, .52, outline));
}

const float PREVIEW_SCALE = .78;

float dry_cell_distance(vec2 within_cell) {
  return rounded_box_distance(within_cell, vec2(.5 - CELL_INSET), CELL_CORNER_RADIUS);
}

vec4 preview_ink(vec2 stage_point) {
  for (int preview = 0; preview < ${PREVIEW_COUNT}; preview++) {
    int kind = int(preview_kinds[preview]);
    vec2 point = (stage_point - preview_centres[preview]) / PREVIEW_SCALE;
    if (kind == 0 || abs(point.x) > 2.2 || abs(point.y) > 1.2) continue;
    for (int i = 0; i < 4; i++) {
      vec2 within_cell = point - preview_cells[preview * 4 + i];
      float edge_distance = dry_cell_distance(within_cell);
      if (edge_distance > 0.) continue;
      float spacing = 1. / (dots_per_cell * PREVIEW_SCALE);
      vec3 normal = normal_from_heights(
        cushion_height(edge_distance, CELL_BEVEL),
        cushion_height(dry_cell_distance(within_cell + vec2(spacing, 0.)), CELL_BEVEL),
        cushion_height(dry_cell_distance(within_cell + vec2(0., spacing)), CELL_BEVEL),
        spacing
      );
      vec4 dried = dry_ink(kind, normal, within_cell);
      if (preview == 0 && i == int(held_power_cell)) dried = mark_power(dried, int(held_power), within_cell);
      return vec4(dried.rgb, dried.a * preview_strength[preview]);
    }
  }
  return NO_INK;
}
`

const BACKDROP = `
const float WALL_GAP = .14;
const float WALL_WIDTH = .10;

vec4 board_ink(vec2 point) {
  vec2 past_side = abs(point - BOARD_SIZE * .5) - BOARD_SIZE * .5;
  bool beside_board = point.y > 0. && point.y < BOARD_SIZE.y + WALL_GAP + WALL_WIDTH;
  bool in_wall = beside_board && past_side.x > WALL_GAP && past_side.x < WALL_GAP + WALL_WIDTH;
  bool in_floor = past_side.x < WALL_GAP + WALL_WIDTH
    && point.y > BOARD_SIZE.y + WALL_GAP && point.y < BOARD_SIZE.y + WALL_GAP + WALL_WIDTH;
  if (in_wall || in_floor) {
    // A score multiplier heats the walls, and light runs up them.
    float running = pow(.5 + .5 * sin(point.y * 1.3 + goo_seconds * 7.), 3.) * boost_shimmer;
    vec3 hot = mix(vec3(.96, .20, .32), PAPER, running * .8);
    float tone = mix(.18, .62, smoothstep(0., 9., point.y));
    float glowing = step(.01, boost_heat);
    vec4 wall = vec4(mix(GRAY, hot, glowing), tone + glowing * (.12 + .25 * boost_heat) + running * .4);
    // Every heartbeat lights them up.
    return vec4(mix(wall.rgb, PAPER, heart_pulse), max(wall.a, heart_pulse));
  }
  if (past_side.x > 0. || past_side.y > 0.) return NO_INK;
  // One faint dot at each corner of the grid, to count columns by.
  vec2 from_corner = abs(point - round(point)) * dots_per_cell;
  bool at_corner = from_corner.x <= .5 && from_corner.y <= .5;
  return at_corner ? vec4(GRAY, .5) : NO_INK;
}

vec4 dust_ink(vec2 stage_point, vec2 dot_index) {
  if (random_at(dot_index) < .9976) return NO_INK;
  for (int i = 0; i < TEXT_AREAS.length(); i++) {
    vec2 start = TEXT_AREAS[i].xy;
    vec2 end = TEXT_AREAS[i].zw;
    if (all(greaterThan(stage_point, start)) && all(lessThan(stage_point, end))) return NO_INK;
  }
  vec2 to_edge = min(stage_point, STAGE_SIZE - stage_point);
  float fade = smoothstep(0., 2.5, min(to_edge.x, to_edge.y));
  vec2 past_side = abs(stage_point - BOARD_ORIGIN - BOARD_SIZE * .5) - BOARD_SIZE * .5;
  if (max(past_side.x, past_side.y) < .3) fade *= .35;
  return vec4(PAPER * (.35 + .5 * random_at(dot_index + 71.)), fade * (.4 + .6 * random_at(dot_index + 13.)));
}

/** The blur of a hard drop, brightest just above where the piece landed. */
vec4 streak_ink(vec2 point, vec2 dot_index) {
  float brightest = 0.;
  float along = 0.;
  for (int i = 0; i < 4; i++) {
    if (abs(point.x - streak_column[i]) > .44) continue;
    if (point.y < streak_top[i] || point.y > streak_bottom[i] + .3) continue;
    along = clamp((point.y - streak_top[i]) / max(streak_bottom[i] - streak_top[i], .01), 0., 1.);
    brightest = streak_brightness * along * along;
  }
  float thread = .25 + .75 * random_at(vec2(dot_index.x, 3.));
  return vec4(mix(RED, PAPER, pow(along, 6.) * streak_brightness), brightest * thread);
}

vec4 ring_ink(vec2 point) {
  float brightest = 0.;
  for (int i = 0; i < ${RING_CAPACITY}; i++) {
    float from_ring = length(point - ring_centre[i]) - ring_radius[i];
    brightest = max(brightest, ring_brightness[i] * bell(from_ring, .09));
  }
  return vec4(mix(RED, PAPER, smoothstep(.3, .9, brightest)), brightest);
}
`

export const INK_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

const vec2 STAGE_SIZE = vec2(${STAGE_COLUMNS}., ${STAGE_ROWS}.);
const vec2 BOARD_ORIGIN = vec2(${BOARD_LEFT}., ${BOARD_TOP}.);
const vec2 BOARD_SIZE = vec2(${COLUMNS}., ${VISIBLE_ROWS}.);
const float HIDDEN_ROWS = ${HIDDEN_ROWS}.;
const vec4 TEXT_AREAS[${TEXT_AREAS.length}] = vec4[${TEXT_AREAS.length}](
  ${TEXT_AREAS.map(area => `vec4(${area.map(edge => edge.toFixed(2)).join(", ")})`).join(",\n  ")}
);

${SCENE_UNIFORMS}
uniform float dots_per_cell;
uniform vec2 preview_centres[${PREVIEW_COUNT}];
uniform float preview_strength[${PREVIEW_COUNT}];
uniform usampler2D stack_texture;
uniform usampler2D strip_lookup;
uniform float boost_heat;
uniform float boost_shimmer;
uniform bool has_spray;
uniform highp sampler2D spray_texture;

out vec4 ink;
${TOOLS}${LIGHT}${POWER_MARKS}${BODIES}${STACK}${LIQUID}${PIECES}${BACKDROP}
vec4 lay_over(vec4 above, vec4 below) { return above.a > .02 ? above : below; }
vec4 larger_dot(vec4 first, vec4 second) { return first.a > second.a ? first : second; }

void main() {
  vec2 dot_index = floor(gl_FragCoord.xy);
  float stagger = mod(dot_index.y, 2.) * .5;
  vec2 stage_point = (dot_index + vec2(.5 + stagger, .5)) / dots_per_cell;
  vec2 point = stage_point - BOARD_ORIGIN;
  vec2 dipped_point = point - vec2(0., board_dip);

  vec4 printed = dust_ink(stage_point, dot_index);
  printed = lay_over(board_ink(dipped_point), printed);
  printed = lay_over(preview_ink(stage_point), printed);
  printed = lay_over(ghost_ink(dipped_point), printed);
  printed = larger_dot(streak_ink(point, dot_index), printed);
  printed = larger_dot(ring_ink(point), printed);
  printed = lay_over(liquid_ink(dipped_point), printed);
  printed = lay_over(stack_ink(dipped_point), printed);
  printed = lay_over(leech_ink(dipped_point), printed);
  printed = lay_over(flood_ink(dipped_point), printed);
  printed = lay_over(spray_ink(stage_point), printed);
  printed = larger_dot(star_ink(point), printed);
  printed = lay_over(falling_ink(point), printed);

  // A little uneven inking, fixed to the page.
  printed.a *= 1. + .10 * (random_at(dot_index + 5.) - .5);
  ink = clamp(printed, 0., 1.);
}`

export const PRINT_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform sampler2D ink_texture;
uniform vec2 canvas_size;
uniform float dot_pitch;

out vec4 color;

/** Dots slightly larger than their pitch close up into solid ink. */
const float LARGEST_DOT = 1.05;

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, canvas_size.y - gl_FragCoord.y) / dot_pitch;
  float row = floor(pixel.y);
  float stagger = mod(row, 2.) * .5;
  float column = floor(pixel.x - stagger);
  if (column < 0.) { color = vec4(0.); return; }
  vec4 ink = texelFetch(ink_texture, ivec2(column, row), 0);
  float side = LARGEST_DOT * ink.a;
  vec2 from_middle = abs(pixel - vec2(column + stagger, row) - .5);
  vec2 covered = clamp((side * .5 - from_middle) * dot_pitch + .5, 0., min(1., side * dot_pitch));
  float coverage = covered.x * covered.y;
  color = vec4(ink.rgb * coverage, coverage);
}`
