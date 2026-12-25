// Runs the game: keys in, fixed steps, picture out.
import { createDebugTools } from "./debug.ts"
import { type Engine, loadEngine, STEP_MS } from "./engine.ts"
import { type Command, listenToKeyboard } from "./keyboard.ts"
import { fitCellSize, PREVIEW_STRENGTHS, USED_HOLD_STRENGTH } from "./layout.ts"
import { createPanels, type Message } from "./panels.ts"
import { createPrinter } from "./printer.ts"
import { createSound } from "./sound.ts"

/** After a stall, carry on from where the game was instead of racing to catch up. */
const LONGEST_FRAME_MS = 100
const FRAME_TIMES_KEPT = 600

const options = new URLSearchParams(location.search)
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")

function newSeed(): number {
  const chosen = Number(options.get("seed"))
  return chosen > 0 ? chosen >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]
}

function runGame(engine: Engine, stage: HTMLElement, canvas: HTMLCanvasElement) {
  const sound = createSound()
  const panels = createPanels({ onSoundButton: toggleMuted })
  const printer = createPrinter(canvas)
  const keyboard = listenToKeyboard(obey)

  let waitingToStart = true
  let lastFrameAt = 0
  let unspentMs = 0
  const timesBetweenFrames: number[] = []
  const timesWorking: number[] = []

  const clock = {
    frozen: false,
    run(stepCount: number, pressedButtons: number) {
      engine.advance(0, pressedButtons, stepCount)
      draw()
    },
    frameTimes: () => ({ between: timesBetweenFrames, working: timesWorking }),
  }

  function toggleMuted() {
    sound.setMuted(!sound.isMuted())
    panels.showMuted(sound.isMuted())
  }

  function obey(command: Command) {
    sound.wake()
    const { phase } = engine.status()
    if (command === "mute") toggleMuted()
    if (command === "start") {
      if (waitingToStart) waitingToStart = false
      else if (phase === "over") restart()
    }
    if (command === "pause" && !waitingToStart) engine.togglePause()
    if (command === "restart" && !waitingToStart) restart()
  }

  function restart() {
    engine.start(newSeed(), reducedMotion.matches)
    keyboard.releaseAll()
    unspentMs = 0
  }

  function currentMessage(phase: string): Message | undefined {
    if (waitingToStart) return "ready"
    if (phase === "paused") return "paused"
    if (phase === "over") return "over"
    return undefined
  }

  function draw() {
    const status = engine.status()
    sound.play(engine.takeEvents())
    const strengths = [...PREVIEW_STRENGTHS]
    if (status.holdUsed) strengths[0] = USED_HOLD_STRENGTH
    printer.print(engine.draw(), strengths)
    panels.showStatus(status)
    panels.showMessage(currentMessage(status.phase))
  }

  function runFrame(now: number) {
    requestAnimationFrame(runFrame)
    const elapsedMs = lastFrameAt ? now - lastFrameAt : 0
    lastFrameAt = now
    if (clock.frozen) return
    const startedAt = performance.now()

    unspentMs += Math.min(elapsedMs, LONGEST_FRAME_MS)
    const stepCount = Math.floor(unspentMs / STEP_MS)
    unspentMs -= stepCount * STEP_MS
    if (waitingToStart) keyboard.releaseAll()
    else if (stepCount > 0) engine.advance(keyboard.heldButtons(), keyboard.takePressedButtons(), stepCount)
    draw()

    timesBetweenFrames.push(elapsedMs)
    timesWorking.push(performance.now() - startedAt)
    if (timesBetweenFrames.length > FRAME_TIMES_KEPT) timesBetweenFrames.shift()
    if (timesWorking.length > FRAME_TIMES_KEPT) timesWorking.shift()
  }

  function resize() {
    const cellSize = fitCellSize(innerWidth, innerHeight)
    stage.style.setProperty("--cell", `${cellSize}px`)
    printer.resize(cellSize)
    draw()
  }

  function pauseWhenAway() {
    keyboard.releaseAll()
    if (!waitingToStart && !clock.frozen && engine.status().phase === "playing") engine.togglePause()
  }

  engine.start(newSeed(), reducedMotion.matches)
  reducedMotion.addEventListener("change", () => engine.setCalm(reducedMotion.matches))
  addEventListener("resize", resize)
  addEventListener("blur", pauseWhenAway)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseWhenAway()
  })
  panels.showMuted(sound.isMuted())
  resize()
  requestAnimationFrame(runFrame)

  if (options.has("debug")) {
    Object.assign(window, { bloodtris: createDebugTools(engine, clock) })
    waitingToStart = false
  }
}

const stage = document.getElementById("stage")!
const canvas = document.getElementById("board") as HTMLCanvasElement
try {
  runGame(await loadEngine("bloodtris.wasm"), stage, canvas)
} catch (problem) {
  const notice = document.getElementById("problem")!
  notice.textContent = problem instanceof Error ? problem.message : String(problem)
  notice.hidden = false
  throw problem
}
