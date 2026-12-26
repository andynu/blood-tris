// Runs the game: keys in, fixed steps, picture out.
import { boostHeat, createBoost } from "./boost.ts"
import { createCalmMode } from "./calm.ts"
import { createDebugTools } from "./debug.ts"
import { CLEAR_STYLES, type ClearStyle, type Engine, loadEngine, STEP_MS } from "./engine.ts"
import { createFullscreenButton } from "./fullscreen.ts"
import { type Command, listenToKeyboard } from "./keyboard.ts"
import { planView, PREVIEW_STRENGTHS, USED_HOLD_STRENGTH } from "./layout.ts"
import { createPanels, type Message } from "./panels.ts"
import { createPowerList } from "./powers.ts"
import { createPrinter } from "./printer.ts"
import { createScoreboard } from "./scoreboard.ts"
import { createSound } from "./sound.ts"
import { createStamps } from "./stamps.ts"
import { createTouchControls } from "./touch.ts"

/** After a stall, carry on from where the game was instead of racing to catch up. */
const LONGEST_FRAME_MS = 100
const FRAME_TIMES_KEPT = 600

// ?seed=5 repeats a game, ?clear=slosh or ?clear=burst picks one way for rows to clear,
// and ?debug adds the tools in debug.ts.
const options = new URLSearchParams(location.search)

function newSeed(): number {
  const chosen = Number(options.get("seed"))
  return chosen > 0 ? chosen >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]
}

function chosenClearStyle(): ClearStyle {
  return CLEAR_STYLES.find(style => style === options.get("clear")) ?? "mixed"
}

function runGame(engine: Engine, canvas: HTMLCanvasElement) {
  const sound = createSound()
  const panels = createPanels({ onSoundButton: toggleMuted })
  const stamps = createStamps(document.getElementById("stamps")!)
  const calmMode = createCalmMode(isCalm => engine.setCalm(isCalm))
  const boost = createBoost(calmMode.isCalm)
  const powerList = createPowerList()
  createFullscreenButton()
  const scoreboard = createScoreboard()
  let printer = createPrinter(canvas)
  const keyboard = listenToKeyboard(obey)
  const touchControls = createTouchControls(keyboard, {
    onStart: () => obey("start"),
    onPause: () => obey("pause"),
    onRestart: () => obey("restart"),
    onChange: resize,
  })
  const settings = { clearStyle: chosenClearStyle() }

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
    sound.wake()
    sound.setMuted(!sound.isMuted())
    panels.showMuted(sound.isMuted())
  }

  function obey(command: Command) {
    if (command === "mute") return toggleMuted()
    sound.wake()
    // Keys pressed as the game ends must not throw away a score that has no name yet.
    if (scoreboard.isNaming()) return
    if (command === "start") {
      if (waitingToStart) begin()
      else if (engine.status().phase === "over") restart()
      else if (engine.status().phase === "paused") engine.togglePause()
    }
    if (waitingToStart) return
    if (command === "pause") engine.togglePause()
    if (command === "restart") restart()
  }

  function begin() {
    waitingToStart = false
    keyboard.releaseAll()
  }

  function restart() {
    engine.start(newSeed(), calmMode.isCalm())
    engine.setClearStyle(settings.clearStyle)
    keyboard.releaseAll()
    stamps.clear()
    scoreboard.beginGame()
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
    const events = engine.takeEvents()
    sound.play(events)
    stamps.show(events)
    // Games with the debug tools do not count.
    if (events.some(event => event.type === "gameEnded") && !options.has("debug")) {
      scoreboard.enter(status.score, status.level)
    }
    const strengths = [...PREVIEW_STRENGTHS]
    if (status.holdUsed) strengths[0] = USED_HOLD_STRENGTH
    const heat = boostHeat(status.boostFactor)
    printer.print(engine.draw(), strengths, heat, calmMode.isCalm() ? 0 : heat)
    panels.showStatus(status)
    boost.show(status, events)
    powerList.show(status)
    panels.showMessage(currentMessage(status.phase))
  }

  function keepFrameTime(times: number[], duration: number) {
    times.push(duration)
    if (times.length > FRAME_TIMES_KEPT) times.shift()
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

    keepFrameTime(timesBetweenFrames, elapsedMs)
    keepFrameTime(timesWorking, performance.now() - startedAt)
  }

  /** The on-screen keyboard makes the window short, which would turn a phone's layout on its side. */
  const isTyping = () => touchControls.isInUse() && document.activeElement instanceof HTMLInputElement

  function resize() {
    if (isTyping()) return
    const view = planView(innerWidth, innerHeight, touchControls.isInUse())
    const page = document.documentElement
    page.dataset.view = view.kind
    page.dataset.buttonRows = String(view.buttonRowCount)
    page.style.setProperty("--cell", `${view.cellSize}px`)
    page.style.setProperty("--board-left", `${view.boardLeft}px`)
    page.style.setProperty("--board-top", `${view.boardTop}px`)
    canvas.style.width = `${view.width}px`
    canvas.style.height = `${view.height}px`
    printer.resize(view)
    draw()
  }

  function pauseWhenAway() {
    keyboard.releaseAll()
    if (!waitingToStart && !clock.frozen && engine.status().phase === "playing") engine.togglePause()
  }

  restart()
  panels.showMuted(sound.isMuted())
  // The browser can take the graphics context away. Allowing it back needs preventDefault.
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault()
    pauseWhenAway()
  })
  canvas.addEventListener("webglcontextrestored", () => {
    printer = createPrinter(canvas)
    resize()
  })
  addEventListener("resize", resize)
  // Later, because the field still has the focus while this event is sent.
  addEventListener("focusout", () => setTimeout(resize))
  addEventListener("blur", pauseWhenAway)
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseWhenAway()
  })
  resize()
  requestAnimationFrame(runFrame)

  if (options.has("debug")) {
    Object.assign(window, { bloodtris: createDebugTools(engine, clock, settings) })
    begin()
  }
}

const canvas = document.getElementById("board") as HTMLCanvasElement
try {
  runGame(await loadEngine("bloodtris.wasm"), canvas)
} catch (problem) {
  const notice = document.getElementById("problem")!
  notice.textContent = problem instanceof Error ? problem.message : String(problem)
  notice.hidden = false
  throw problem
}
