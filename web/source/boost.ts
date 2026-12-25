// The score multiplier: digits that wiggle, and a fire behind them printed in
// ink dots. Both grow wilder with the multiplier.
import type { GameEvent, Status } from "./engine.ts"

/** Stacked multipliers go higher than this, but the fire can't get any wilder. */
const HOTTEST_FACTOR = 10
/** The digits have a color for each multiplier up to this one. */
const LAST_DIGIT_COLOR = 5
const FIRE_COLUMNS = 54
const FIRE_ROWS = 42
const MOST_SPARKS = 26
/** Pixels of the fire's canvas from one dot to the next. */
const FIRE_DOT_PITCH = 6
const FIRE_STEP_MS = 33
/** How many rows of dots the fire climbs at the smallest and largest multiplier. */
const LOWEST_FLAMES = 12
const HIGHEST_FLAMES = 36
/** The fire dies down over the last part of a boost. */
const DYING_SHARE = 0.25
const COLDEST_DOT = 0.06

/** From cool to hot: the red ramp of the site's drum pads. */
const FLAME_COLORS = ["#a31429", "#e0213c", "#f54860", "#ff9aa8", "#faf1ec"]

/** 0 with no boost, 1 at the hottest. The first steps count for the most. */
export function boostHeat(factor: number): number {
  return Math.min(1, (factor - 1) / (HOTTEST_FACTOR - 1)) ** 0.6
}

/** Warmth from 0 to 1 sets both the size and the color. Only the very hottest dots are white. */
function printDot(paint: CanvasRenderingContext2D, left: number, top: number, warmth: number) {
  const side = FIRE_DOT_PITCH * Math.min(1, Math.sqrt(warmth))
  const inset = (FIRE_DOT_PITCH - side) / 2
  const shade = Math.floor(warmth ** 1.4 * FLAME_COLORS.length)
  paint.fillStyle = FLAME_COLORS[Math.min(FLAME_COLORS.length - 1, shade)]
  paint.fillRect(left + inset, top + inset, side, side)
}

function createFire(canvas: HTMLCanvasElement) {
  canvas.width = FIRE_COLUMNS * FIRE_DOT_PITCH
  canvas.height = FIRE_ROWS * FIRE_DOT_PITCH
  const paint = canvas.getContext("2d")
  const heat = new Float32Array(FIRE_COLUMNS * FIRE_ROWS)
  let sparks: { x: number; y: number; drift: number; rise: number; warmth: number }[] = []
  let stepCount = 0
  let isOut = true

  /** Slow waves in the fuel make the fire stand up in tongues that wander. */
  function tongueAt(column: number): number {
    const wave = Math.sin(column * 0.52 + stepCount * 0.13) + Math.sin(column * 0.31 - stepCount * 0.19 + 2)
    return 0.5 + 0.25 * wave
  }

  function throwSparks(fuel: number, liveliness: number) {
    if (sparks.length < MOST_SPARKS && Math.random() < fuel * liveliness * 0.8) {
      sparks.push({
        x: FIRE_COLUMNS * (0.15 + 0.7 * Math.random()), y: FIRE_ROWS * 0.72,
        drift: Math.random() * 0.7 - 0.35, rise: 0.5 + Math.random() * 0.8, warmth: 1,
      })
    }
    for (const spark of sparks) {
      spark.x += spark.drift + Math.sin(stepCount * 0.3 + spark.rise * 20) * 0.25
      spark.y -= spark.rise
      spark.warmth -= 0.028
    }
    sparks = sparks.filter(spark => spark.warmth > COLDEST_DOT && spark.y > 0)
  }

  /** Each dot takes the heat of one just below it, a little cooler and a little to the side. */
  function burn(fuel: number, flameHeight: number) {
    const bottom = FIRE_COLUMNS * (FIRE_ROWS - 1)
    for (let column = 0; column < FIRE_COLUMNS; column++) {
      const fromMiddle = Math.abs((column + 0.5) / FIRE_COLUMNS * 2 - 1)
      heat[bottom + column] = fuel * (1 - fromMiddle ** 4) * (0.45 + 0.55 * tongueAt(column))
    }
    for (let row = 0; row < FIRE_ROWS - 1; row++) {
      for (let column = 0; column < FIRE_COLUMNS; column++) {
        // Mostly straight up, or the tongues smear into one mound.
        const chance = Math.random()
        const drift = chance < 0.18 ? -1 : chance > 0.82 ? 1 : 0
        const source = Math.max(0, Math.min(FIRE_COLUMNS - 1, column + drift))
        const cooling = Math.random() * 2 / flameHeight
        heat[row * FIRE_COLUMNS + column] = Math.max(0, heat[(row + 1) * FIRE_COLUMNS + source] - cooling)
      }
    }
  }

  function print() {
    if (!paint) return
    paint.clearRect(0, 0, canvas.width, canvas.height)
    let hottest = 0
    for (let row = 0; row < FIRE_ROWS; row++) {
      const stagger = row % 2 * FIRE_DOT_PITCH / 2
      for (let column = 0; column < FIRE_COLUMNS; column++) {
        const warmth = heat[row * FIRE_COLUMNS + column]
        hottest = Math.max(hottest, warmth)
        if (warmth < COLDEST_DOT) continue
        printDot(paint, column * FIRE_DOT_PITCH + stagger, row * FIRE_DOT_PITCH, warmth)
      }
    }
    for (const spark of sparks) {
      const row = Math.floor(spark.y)
      const stagger = row % 2 * FIRE_DOT_PITCH / 2
      printDot(paint, Math.floor(spark.x) * FIRE_DOT_PITCH + stagger, row * FIRE_DOT_PITCH, spark.warmth)
    }
    isOut = hottest < COLDEST_DOT && sparks.length === 0
  }

  return {
    /** `liveliness` from 0 to 1 sets how high it burns and how many sparks it throws. */
    step(fuel: number, liveliness: number) {
      if (isOut && fuel === 0) return
      stepCount += 1
      burn(fuel, LOWEST_FLAMES + (HIGHEST_FLAMES - LOWEST_FLAMES) * liveliness)
      throwSparks(fuel, liveliness)
      print()
    },
    putOut() {
      if (isOut) return
      sparks = []
      heat.fill(0)
      print()
    },
  }
}

export function createBoost(reducedMotion: MediaQueryList) {
  const panel = document.getElementById("boost")!
  const digits = document.getElementById("boost-factor")!
  const score = document.getElementById("score")!
  const fire = createFire(document.getElementById("boost-fire") as HTMLCanvasElement)
  let shownFactor = 1
  let lastStepAt = 0

  /** Each character is its own element, so that each can wiggle. */
  function writeDigits(factor: number) {
    digits.replaceChildren(...[...`×${factor}`].map(character => {
      const element = document.createElement("span")
      element.textContent = character
      return element
    }))
  }

  function punch(element: HTMLElement, size: number) {
    if (reducedMotion.matches) return
    element.animate(
      [
        { transform: `scale(${size}) rotate(-7deg)` },
        { transform: "scale(.88) rotate(3deg)", offset: 0.4 },
        { transform: "none" },
      ],
      { duration: 340, easing: "cubic-bezier(.22, 1, .36, 1)" },
    )
  }

  return {
    show({ boostFactor, boostShare, phase }: Status, events: GameEvent[]) {
      const heat = boostHeat(boostFactor)
      if (boostFactor !== shownFactor) {
        shownFactor = boostFactor
        panel.hidden = boostFactor === 1
        panel.dataset.factor = String(Math.min(boostFactor, LAST_DIGIT_COLOR))
        panel.style.setProperty("--heat", String(heat))
        score.classList.toggle("boosted", boostFactor > 1)
        if (boostFactor > 1) writeDigits(boostFactor)
      }
      panel.style.setProperty("--share", String(boostShare))
      if (events.some(event => event.type === "cleared")) {
        punch(digits, 1.5 + heat)
        punch(score, 1.15 + heat * 0.35)
      }

      if (reducedMotion.matches) return fire.putOut()
      const now = performance.now()
      if (phase === "paused" || now - lastStepAt < FIRE_STEP_MS) return
      lastStepAt = now
      const fuel = boostFactor > 1 && phase === "playing" ? Math.min(1, boostShare / DYING_SHARE) : 0
      fire.step(fuel, heat)
    },
  }
}
