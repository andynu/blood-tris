// Draws a picture from the engine onto the canvas, as ink dots.
import {
  COLUMNS, MASS_COLUMNS, MASS_ROWS, type Picture, SCENE_FIELDS, STRIP_CAPACITY, STRIP_LOOKUP_LENGTH,
} from "./engine.ts"
import { BOARD_LEFT, BOARD_TOP, DOT_PITCH, type View } from "./layout.ts"
import { COVER_VERTEX_SHADER, INK_FRAGMENT_SHADER, PRINT_FRAGMENT_SHADER } from "./shaders.ts"

const LARGEST_PIXEL_RATIO = 3

function compileProgram(graphics:WebGL2RenderingContext, fragmentSource: string): WebGLProgram {
  const program = graphics.createProgram()
  const sources: [number, string][] = [
    [graphics.VERTEX_SHADER, COVER_VERTEX_SHADER],
    [graphics.FRAGMENT_SHADER, fragmentSource],
  ]
  for (const [type, source] of sources) {
    const shader = graphics.createShader(type)
    if (!shader) throw Error("could not create a shader")
    graphics.shaderSource(shader, source)
    graphics.compileShader(shader)
    if (!graphics.getShaderParameter(shader, graphics.COMPILE_STATUS) && !graphics.isContextLost()) {
      throw Error(graphics.getShaderInfoLog(shader) ?? "a shader did not compile")
    }
    graphics.attachShader(program, shader)
    graphics.deleteShader(shader)
  }
  graphics.linkProgram(program)
  if (!graphics.getProgramParameter(program, graphics.LINK_STATUS) && !graphics.isContextLost()) {
    throw Error(graphics.getProgramInfoLog(program) ?? "the shaders did not link")
  }
  return program
}

/** A texture read one exact texel at a time. */
function createTexture(graphics:WebGL2RenderingContext): WebGLTexture {
  const texture = graphics.createTexture()
  graphics.bindTexture(graphics.TEXTURE_2D, texture)
  graphics.texParameteri(graphics.TEXTURE_2D, graphics.TEXTURE_MIN_FILTER, graphics.NEAREST)
  graphics.texParameteri(graphics.TEXTURE_2D, graphics.TEXTURE_MAG_FILTER, graphics.NEAREST)
  graphics.texParameteri(graphics.TEXTURE_2D, graphics.TEXTURE_WRAP_S, graphics.CLAMP_TO_EDGE)
  graphics.texParameteri(graphics.TEXTURE_2D, graphics.TEXTURE_WRAP_T, graphics.CLAMP_TO_EDGE)
  return texture
}

const TEXTURE_UNITS = { stack: 0, stripLookup: 1, ink: 2, spray: 3 }

export type Printer = ReturnType<typeof createPrinter>

/** If the browser takes the graphics context away and gives it back, call this again. */
export function createPrinter(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { antialias: false, depth: false, stencil: false })
  if (!context) throw Error("this game needs WebGL2.")
  const graphics = context

  const inkProgram = compileProgram(graphics,INK_FRAGMENT_SHADER)
  const printProgram = compileProgram(graphics,PRINT_FRAGMENT_SHADER)
  const inkUniform = (name: string) => graphics.getUniformLocation(inkProgram, name)
  const printUniform = (name: string) => graphics.getUniformLocation(printProgram, name)
  const sceneUniforms = SCENE_FIELDS.map(field => ({ ...field, location: inkUniform(field.name) }))
  const previewStrength = inkUniform("preview_strength")
  const hasSpray = inkUniform("has_spray")
  const boostHeatLocation = inkUniform("boost_heat")
  const boostShimmerLocation = inkUniform("boost_shimmer")

  const stackTexture = createTexture(graphics)
  graphics.texStorage2D(graphics.TEXTURE_2D, 1, graphics.RGBA8UI, COLUMNS, STRIP_CAPACITY)
  const stripLookupTexture = createTexture(graphics)
  graphics.texStorage2D(graphics.TEXTURE_2D, 1, graphics.R8UI, STRIP_LOOKUP_LENGTH, 1)
  // Half floats can be blended between texels everywhere; full floats cannot.
  const sprayTexture = createTexture(graphics)
  graphics.texParameteri(graphics.TEXTURE_2D, graphics.TEXTURE_MIN_FILTER, graphics.LINEAR)
  graphics.texParameteri(graphics.TEXTURE_2D, graphics.TEXTURE_MAG_FILTER, graphics.LINEAR)
  graphics.texStorage2D(graphics.TEXTURE_2D, 1, graphics.R16F, MASS_COLUMNS, MASS_ROWS)
  const inkTexture = createTexture(graphics)
  const inkFramebuffer = graphics.createFramebuffer()
  graphics.pixelStorei(graphics.UNPACK_ALIGNMENT, 1)

  graphics.useProgram(inkProgram)
  graphics.uniform1i(inkUniform("stack_texture"), TEXTURE_UNITS.stack)
  graphics.uniform1i(inkUniform("strip_lookup"), TEXTURE_UNITS.stripLookup)
  graphics.uniform1i(inkUniform("spray_texture"), TEXTURE_UNITS.spray)
  graphics.useProgram(printProgram)
  graphics.uniform1i(printUniform("ink_texture"), TEXTURE_UNITS.ink)

  let dotColumns = 0
  let dotRows = 0

  function bindTexture(unit: number, texture: WebGLTexture) {
    graphics.activeTexture(graphics.TEXTURE0 + unit)
    graphics.bindTexture(graphics.TEXTURE_2D, texture)
  }

  return {
    resize({ kind, cellSize, width, height, boardLeft, boardTop, previewCentres, previewCellSize }: View) {
      const pixelRatio = Math.min(LARGEST_PIXEL_RATIO, devicePixelRatio)
      canvas.width = Math.round(width * pixelRatio)
      canvas.height = Math.round(height * pixelRatio)
      dotColumns = Math.round(width / DOT_PITCH)
      dotRows = Math.round(height / DOT_PITCH)

      bindTexture(TEXTURE_UNITS.ink, inkTexture)
      graphics.texImage2D(graphics.TEXTURE_2D, 0, graphics.RGBA8, dotColumns, dotRows, 0, graphics.RGBA, graphics.UNSIGNED_BYTE, null)
      graphics.bindFramebuffer(graphics.FRAMEBUFFER, inkFramebuffer)
      graphics.framebufferTexture2D(graphics.FRAMEBUFFER, graphics.COLOR_ATTACHMENT0, graphics.TEXTURE_2D, inkTexture, 0)

      graphics.useProgram(inkProgram)
      graphics.uniform1f(inkUniform("dots_per_cell"), cellSize / DOT_PITCH)
      const originColumn = BOARD_LEFT - boardLeft / cellSize
      const originRow = BOARD_TOP - boardTop / cellSize
      graphics.uniform2f(inkUniform("view_origin"), originColumn, originRow)
      graphics.uniform1i(inkUniform("is_phone"), Number(kind !== "wide"))
      graphics.uniform1f(inkUniform("preview_scale"), previewCellSize / cellSize)
      graphics.uniform2fv(
        inkUniform("preview_centres"),
        previewCentres.flatMap(([x, y]) => [originColumn + x / cellSize, originRow + y / cellSize]),
      )
      graphics.useProgram(printProgram)
      graphics.uniform2f(printUniform("canvas_size"), canvas.width, canvas.height)
      graphics.uniform1f(printUniform("dot_pitch"), DOT_PITCH * pixelRatio)
    },

    /** The walls glow with `boostHeat`, and light runs up them with `boostShimmer`. Both go from 0 to 1. */
    print(picture: Picture, previewStrengths: number[], boostHeat: number, boostShimmer: number) {
      if (graphics.isContextLost()) return
      bindTexture(TEXTURE_UNITS.stack, stackTexture)
      graphics.texSubImage2D(
        graphics.TEXTURE_2D, 0, 0, 0, COLUMNS, STRIP_CAPACITY, graphics.RGBA_INTEGER, graphics.UNSIGNED_BYTE, picture.stackTexels,
      )
      bindTexture(TEXTURE_UNITS.stripLookup, stripLookupTexture)
      graphics.texSubImage2D(
        graphics.TEXTURE_2D, 0, 0, 0, STRIP_LOOKUP_LENGTH, 1, graphics.RED_INTEGER, graphics.UNSIGNED_BYTE, picture.stripLookup,
      )
      bindTexture(TEXTURE_UNITS.spray, sprayTexture)
      if (picture.dropletCount > 0) {
        graphics.texSubImage2D(graphics.TEXTURE_2D, 0, 0, 0, MASS_COLUMNS, MASS_ROWS, graphics.RED, graphics.FLOAT, picture.sprayMass)
      }

      graphics.useProgram(inkProgram)
      graphics.uniform1i(hasSpray, Number(picture.dropletCount > 0))
      graphics.uniform1f(boostHeatLocation, boostHeat)
      graphics.uniform1f(boostShimmerLocation, boostShimmer)
      graphics.uniform1fv(previewStrength, previewStrengths)
      let offset = 0
      for (const { type, count, location } of sceneUniforms) {
        const length = type === "point" ? count * 2 : count
        const values = picture.numbers.subarray(offset, offset + length)
        if (type === "point") graphics.uniform2fv(location, values)
        else graphics.uniform1fv(location, values)
        offset += length
      }
      graphics.bindFramebuffer(graphics.FRAMEBUFFER, inkFramebuffer)
      graphics.viewport(0, 0, dotColumns, dotRows)
      graphics.drawArrays(graphics.TRIANGLES, 0, 3)

      graphics.useProgram(printProgram)
      bindTexture(TEXTURE_UNITS.ink, inkTexture)
      graphics.bindFramebuffer(graphics.FRAMEBUFFER, null)
      graphics.viewport(0, 0, canvas.width, canvas.height)
      graphics.drawArrays(graphics.TRIANGLES, 0, 3)
    },
  }
}
