// Draws a picture from the engine onto the canvas, as ink dots.
import {
  COLUMNS, MASS_COLUMNS, MASS_ROWS, type Picture, SCENE_FIELDS, STRIP_CAPACITY, STRIP_LOOKUP_LENGTH,
} from "./engine.ts"
import { DOT_PITCH, PREVIEW_CENTRES, STAGE_COLUMNS, STAGE_ROWS } from "./layout.ts"
import { COVER_VERTEX_SHADER, INK_FRAGMENT_SHADER, PRINT_FRAGMENT_SHADER } from "./shaders.ts"

const LARGEST_PIXEL_RATIO = 3

function compileProgram(gl: WebGL2RenderingContext, fragmentSource: string): WebGLProgram {
  const program = gl.createProgram()
  const sources: [number, string][] = [
    [gl.VERTEX_SHADER, COVER_VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ]
  for (const [type, source] of sources) {
    const shader = gl.createShader(type)
    if (!shader) throw Error("could not create a shader")
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw Error(gl.getShaderInfoLog(shader) ?? "a shader did not compile")
    }
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw Error(gl.getProgramInfoLog(program) ?? "the shaders did not link")
  }
  return program
}

/** A texture read one exact texel at a time. */
function createTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return texture
}

const TEXTURE_UNITS = { stack: 0, stripLookup: 1, ink: 2, spray: 3 }

export type Printer = ReturnType<typeof createPrinter>

export function createPrinter(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { antialias: false, depth: false, stencil: false })
  if (!context) throw Error("this game needs WebGL2.")
  const gl = context

  const inkProgram = compileProgram(gl, INK_FRAGMENT_SHADER)
  const printProgram = compileProgram(gl, PRINT_FRAGMENT_SHADER)
  const inkUniform = (name: string) => gl.getUniformLocation(inkProgram, name)
  const printUniform = (name: string) => gl.getUniformLocation(printProgram, name)
  const sceneUniforms = SCENE_FIELDS.map(field => ({ ...field, location: inkUniform(field.name) }))
  const previewStrength = inkUniform("preview_strength")
  const hasSpray = inkUniform("has_spray")

  const stackTexture = createTexture(gl)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8UI, COLUMNS, STRIP_CAPACITY)
  const stripLookupTexture = createTexture(gl)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, STRIP_LOOKUP_LENGTH, 1)
  // Half floats can be blended between texels everywhere; full floats cannot.
  const sprayTexture = createTexture(gl)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, MASS_COLUMNS, MASS_ROWS)
  const inkTexture = createTexture(gl)
  const inkFramebuffer = gl.createFramebuffer()
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)

  gl.useProgram(inkProgram)
  gl.uniform1i(inkUniform("stack_texture"), TEXTURE_UNITS.stack)
  gl.uniform1i(inkUniform("strip_lookup"), TEXTURE_UNITS.stripLookup)
  gl.uniform1i(inkUniform("spray_texture"), TEXTURE_UNITS.spray)
  gl.uniform2fv(inkUniform("preview_centres"), PREVIEW_CENTRES.flat())
  gl.useProgram(printProgram)
  gl.uniform1i(printUniform("ink_texture"), TEXTURE_UNITS.ink)

  let dotColumns = 0
  let dotRows = 0

  function bindTexture(unit: number, texture: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  }

  return {
    resize(cellSize: number) {
      const pixelRatio = Math.min(LARGEST_PIXEL_RATIO, devicePixelRatio)
      canvas.width = Math.round(STAGE_COLUMNS * cellSize * pixelRatio)
      canvas.height = Math.round(STAGE_ROWS * cellSize * pixelRatio)
      dotColumns = Math.round(STAGE_COLUMNS * cellSize / DOT_PITCH)
      dotRows = Math.round(STAGE_ROWS * cellSize / DOT_PITCH)

      bindTexture(TEXTURE_UNITS.ink, inkTexture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, dotColumns, dotRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, inkFramebuffer)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, inkTexture, 0)

      gl.useProgram(inkProgram)
      gl.uniform1f(inkUniform("dots_per_cell"), cellSize / DOT_PITCH)
      gl.useProgram(printProgram)
      gl.uniform2f(printUniform("canvas_size"), canvas.width, canvas.height)
      gl.uniform1f(printUniform("dot_pitch"), DOT_PITCH * pixelRatio)
    },

    print(picture: Picture, previewStrengths: number[]) {
      if (gl.isContextLost()) return
      bindTexture(TEXTURE_UNITS.stack, stackTexture)
      gl.texSubImage2D(
        gl.TEXTURE_2D, 0, 0, 0, COLUMNS, STRIP_CAPACITY, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, picture.stackTexels,
      )
      bindTexture(TEXTURE_UNITS.stripLookup, stripLookupTexture)
      gl.texSubImage2D(
        gl.TEXTURE_2D, 0, 0, 0, STRIP_LOOKUP_LENGTH, 1, gl.RED_INTEGER, gl.UNSIGNED_BYTE, picture.stripLookup,
      )
      bindTexture(TEXTURE_UNITS.spray, sprayTexture)
      if (picture.dropletCount > 0) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MASS_COLUMNS, MASS_ROWS, gl.RED, gl.FLOAT, picture.sprayMass)
      }

      gl.useProgram(inkProgram)
      gl.uniform1i(hasSpray, Number(picture.dropletCount > 0))
      gl.uniform1fv(previewStrength, previewStrengths)
      let offset = 0
      for (const { type, count, location } of sceneUniforms) {
        const length = type === "point" ? count * 2 : count
        const values = picture.numbers.subarray(offset, offset + length)
        if (type === "point") gl.uniform2fv(location, values)
        else gl.uniform1fv(location, values)
        offset += length
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, inkFramebuffer)
      gl.viewport(0, 0, dotColumns, dotRows)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      gl.useProgram(printProgram)
      bindTexture(TEXTURE_UNITS.ink, inkTexture)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },

    /** Waits for the graphics card, to time a whole frame. For debugging only. */
    finish() {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    },
  }
}
