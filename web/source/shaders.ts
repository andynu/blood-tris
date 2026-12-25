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
import { COLUMNS, PREVIEW_COUNT, SCENE_FIELDS, STRIP_LOOKUP_LENGTH, VISIBLE_ROWS, HIDDEN_ROWS, ROWS } from "./engine.ts"
import { BOARD_LEFT, BOARD_TOP, STAGE_COLUMNS, STAGE_ROWS, TEXT_AREAS } from "./layout.ts"

const sceneUniforms = SCENE_FIELDS.map(field => {
  const type = field.type === "point" ? "vec2" : "float"
  return `uniform ${type} ${field.name}${field.count > 1 ? `[${field.count}]` : ""};`
}).join("\n")

export const COVER_VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2. * corner - 1., 0., 1.);
}`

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

${sceneUniforms}
uniform float dots_per_cell;
uniform vec2 preview_centres[${PREVIEW_COUNT}];
uniform float preview_strength[${PREVIEW_COUNT}];
uniform usampler2D stack_texture;
uniform usampler2D strip_lookup;

out vec4 ink;

const vec3 PAPER = vec3(.97, .951, .912);
const vec3 GRAY = vec3(.54, .53, .51);
const vec3 NO_INK = vec3(0.);

// ---- small tools ----

float random_at(vec2 position) {
  vec3 mixed = fract(position.xyx * vec3(.1031, .1030, .0973));
  mixed += dot(mixed, mixed.yzx + 33.33);
  return fract((mixed.x + mixed.y) * mixed.z);
}

/** Joins two distances with a neck of the given radius. */
float smooth_minimum(float first, float second, float blend_radius) {
  float overlap = max(blend_radius - abs(first - second), 0.) / max(blend_radius, 1e-4);
  return min(first, second) - overlap * overlap * blend_radius * .25;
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

// ---- light ----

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

// ---- how each kind of piece dries ----

const vec3 KIND_COLORS[8] = vec3[8](
  NO_INK,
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

// ---- the stack ----

const int NEIGHBOR_COUNT = 9;
const int SELF = 4;
bool neighbor_filled[NEIGHBOR_COUNT];
int neighbor_kind[NEIGHBOR_COUNT];
vec2 neighbor_centre[NEIGHBOR_COUNT];
vec2 neighbor_half_size[NEIGHBOR_COUNT];

/** Neighbors that share a face, as pairs of indexes into the 3x3 block. */
const ivec2 FACE_PAIRS[12] = ivec2[12](
  ivec2(0, 1), ivec2(1, 2), ivec2(3, 4), ivec2(4, 5), ivec2(6, 7), ivec2(7, 8),
  ivec2(0, 3), ivec2(1, 4), ivec2(2, 5), ivec2(3, 6), ivec2(4, 7), ivec2(5, 8)
);

const float CELL_INSET = .02;
const float CELL_CORNER_RADIUS = .16;
const float CELL_BEVEL = .30;
/** Enough to join neighbors while leaving a crease to count cells by. */
const float RESTING_BLEND_RADIUS = .09;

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
    neighbor_kind[i] = 0;
    if (neighbor_column < 0 || neighbor_column >= ${COLUMNS}) continue;
    if (neighbor_strip < 0 || neighbor_strip >= int(strip_count)) continue;
    uvec4 texel = texelFetch(stack_texture, ivec2(neighbor_column, neighbor_strip), 0);
    if (texel.r == 0u) continue;
    float top = strip_edges[neighbor_strip];
    float bottom = strip_edges[neighbor_strip + 1];
    neighbor_filled[i] = true;
    neighbor_kind[i] = int(texel.r);
    neighbor_centre[i] = vec2(float(neighbor_column) + .5, (top + bottom) * .5);
    neighbor_half_size[i] = vec2(.5, (bottom - top) * .5) - CELL_INSET;
    any_filled = true;
  }
  return any_filled;
}

float neighbor_distance(int i, vec2 point) {
  return rounded_box_distance(point - neighbor_centre[i], neighbor_half_size[i], CELL_CORNER_RADIUS);
}

/** Only cells that share a face are joined, so the blend never bridges a hole. */
float stack_distance(vec2 point) {
  float cell_distance[NEIGHBOR_COUNT];
  float nearest = 1e3;
  for (int i = 0; i < NEIGHBOR_COUNT; i++) {
    cell_distance[i] = neighbor_filled[i] ? neighbor_distance(i, point) : 1e3;
    nearest = min(nearest, cell_distance[i]);
  }
  for (int i = 0; i < 12; i++) {
    int first = FACE_PAIRS[i].x;
    int second = FACE_PAIRS[i].y;
    if (!neighbor_filled[first] || !neighbor_filled[second]) continue;
    nearest = min(nearest, smooth_minimum(cell_distance[first], cell_distance[second], RESTING_BLEND_RADIUS));
  }
  return nearest;
}

vec4 stack_ink(vec2 point) {
  if (!find_neighbors(point)) return vec4(0.);
  float edge_distance = stack_distance(point);
  if (edge_distance > 0.) return vec4(0.);
  float spacing = 1. / dots_per_cell;
  vec3 normal = normal_from_heights(
    cushion_height(edge_distance, CELL_BEVEL),
    cushion_height(stack_distance(point + vec2(spacing, 0.)), CELL_BEVEL),
    cushion_height(stack_distance(point + vec2(0., spacing)), CELL_BEVEL),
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
  vec4 dried = dry_ink(neighbor_kind[owner], normal, point - neighbor_centre[owner]);
  // The crease stays dark, whichever way its sides face.
  dried.a *= mix(.25, 1., smoothstep(.01, -.05, owner_distance));
  return dried;
}

// ---- a single piece ----

const float BODY_CORNER_RADIUS = .24;
const float BODY_BLEND_RADIUS = .34;
/** No part of a body is further than this from its centre, wobble included. */
const float BODY_REACH = 3.4;
const float BODY_BEVEL = .46;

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
          BODY_BLEND_RADIUS
        ));
      }
    }
  }
  return nearest;
}

vec3 body_normal(vec2 point, vec2 cells[4]) {
  float spacing = 1. / dots_per_cell;
  return normal_from_heights(
    cushion_height(body_distance(point, cells), BODY_BEVEL),
    cushion_height(body_distance(point + vec2(spacing, 0.), cells), BODY_BEVEL),
    cushion_height(body_distance(point + vec2(0., spacing), cells), BODY_BEVEL),
    spacing
  );
}

vec4 falling_ink(vec2 point) {
  if (falling_visible < .5) return vec4(0.);
  vec2 from_centre = point - falling_centre;
  if (length(from_centre) > BODY_REACH) return vec4(0.);
  if (body_distance(from_centre, falling_cells) > 0.) return vec4(0.);
  return wet_light(body_normal(from_centre, falling_cells));
}

vec4 ghost_ink(vec2 point) {
  if (ghost_visible < .5 || length(point - ghost_cells[0]) > BODY_REACH) return vec4(0.);
  float edge_distance = body_distance(point, ghost_cells);
  if (edge_distance > 0.) return vec4(0.);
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
      return vec4(dried.rgb, dried.a * preview_strength[preview]);
    }
  }
  return vec4(0.);
}

// ---- the page behind ----

const float WALL_GAP = .14;
const float WALL_WIDTH = .10;

vec4 board_ink(vec2 point) {
  vec2 past_side = abs(point - BOARD_SIZE * .5) - BOARD_SIZE * .5;
  bool beside_board = point.y > 0. && point.y < BOARD_SIZE.y + WALL_GAP + WALL_WIDTH;
  bool in_wall = beside_board && past_side.x > WALL_GAP && past_side.x < WALL_GAP + WALL_WIDTH;
  bool in_floor = past_side.x < WALL_GAP + WALL_WIDTH
    && point.y > BOARD_SIZE.y + WALL_GAP && point.y < BOARD_SIZE.y + WALL_GAP + WALL_WIDTH;
  if (in_wall || in_floor) return vec4(GRAY, mix(.18, .62, smoothstep(0., 9., point.y)));
  if (past_side.x > 0. || past_side.y > 0.) return vec4(0.);
  // One faint dot at each corner of the grid, to count columns by.
  vec2 from_corner = abs(point - round(point)) * dots_per_cell;
  bool at_corner = from_corner.x <= .5 && from_corner.y <= .5;
  return at_corner ? vec4(GRAY, .5) : vec4(0.);
}

vec4 dust_ink(vec2 stage_point, vec2 dot_index) {
  if (random_at(dot_index) < .9976) return vec4(0.);
  for (int i = 0; i < TEXT_AREAS.length(); i++) {
    vec2 start = TEXT_AREAS[i].xy;
    vec2 end = TEXT_AREAS[i].zw;
    if (all(greaterThan(stage_point, start)) && all(lessThan(stage_point, end))) return vec4(0.);
  }
  vec2 to_edge = min(stage_point, STAGE_SIZE - stage_point);
  float fade = smoothstep(0., 2.5, min(to_edge.x, to_edge.y));
  vec2 past_side = abs(stage_point - BOARD_ORIGIN - BOARD_SIZE * .5) - BOARD_SIZE * .5;
  if (max(past_side.x, past_side.y) < .3) fade *= .35;
  return vec4(PAPER * (.35 + .5 * random_at(dot_index + 71.)), fade * (.4 + .6 * random_at(dot_index + 13.)));
}

vec4 lay_over(vec4 above, vec4 below) { return above.a > .02 ? above : below; }

void main() {
  vec2 dot_index = floor(gl_FragCoord.xy);
  float stagger = mod(dot_index.y, 2.) * .5;
  vec2 stage_point = (dot_index + vec2(.5 + stagger, .5)) / dots_per_cell;
  vec2 point = stage_point - BOARD_ORIGIN;

  vec4 printed = dust_ink(stage_point, dot_index);
  printed = lay_over(board_ink(point), printed);
  printed = lay_over(preview_ink(stage_point), printed);
  printed = lay_over(ghost_ink(point), printed);
  printed = lay_over(stack_ink(point), printed);
  printed = lay_over(falling_ink(point), printed);

  // A little uneven inking, fixed to the page so it never boils.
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
