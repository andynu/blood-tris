// Short, dry, quiet sounds, all synthesized. The recipes follow the drum
// voices in site/BeatSound.blood: a sine that drops in pitch, and bursts of
// filtered noise. The bass notes are D minor.
import type { GameEvent } from "./engine.ts"

const MUTE_KEY = "blood-tris.muted"
const MASTER_VOLUME = 0.55
/** Notes in Hz: D, F, G, A, then D again an octave up. */
const BASS_NOTES = [73.42, 87.31, 98, 110, 146.83]
const NOISE_SECONDS = 1

// Storage can be missing or blocked. The game then forgets the setting.
function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "yes"
  } catch {
    return false
  }
}

function rememberMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "yes" : "no")
  } catch { /* nothing to do */ }
}

type Tone = { from: number; to: number; seconds: number; volume: number; delay?: number; shape?: OscillatorType }
type Noise = { from: number; to: number; seconds: number; volume: number; delay?: number; sharpness?: number }

export type Sound = ReturnType<typeof createSound>

export function createSound() {
  let muted = readMuted()
  let context: AudioContext | undefined
  let output: GainNode | undefined
  let noise: AudioBuffer | undefined

  function openContext(): AudioContext {
    const opened = new AudioContext({ latencyHint: "interactive" })
    output = opened.createGain()
    output.gain.value = muted ? 0 : MASTER_VOLUME
    output.connect(opened.destination)
    noise = opened.createBuffer(1, opened.sampleRate * NOISE_SECONDS, opened.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    return opened
  }

  function fadingGain(audio: AudioContext, startAt: number, seconds: number, volume: number): GainNode {
    const gain = audio.createGain()
    gain.gain.setValueAtTime(0, startAt)
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds)
    gain.connect(output!)
    return gain
  }

  function playTone({ from, to, seconds, volume, delay = 0, shape = "sine" }: Tone) {
    if (!context) return
    const startAt = context.currentTime + delay
    const oscillator = context.createOscillator()
    oscillator.type = shape
    oscillator.frequency.setValueAtTime(from, startAt)
    oscillator.frequency.exponentialRampToValueAtTime(to, startAt + seconds * 0.7)
    oscillator.connect(fadingGain(context, startAt, seconds, volume))
    oscillator.start(startAt)
    oscillator.stop(startAt + seconds)
  }

  function playNoise({ from, to, seconds, volume, delay = 0, sharpness = 1.2 }: Noise) {
    if (!context || !noise) return
    const startAt = context.currentTime + delay
    const source = context.createBufferSource()
    source.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = "bandpass"
    filter.Q.value = sharpness
    filter.frequency.setValueAtTime(from, startAt)
    filter.frequency.exponentialRampToValueAtTime(to, startAt + seconds)
    source.connect(filter).connect(fadingGain(context, startAt, seconds, volume))
    source.start(startAt, Math.random() * (NOISE_SECONDS - seconds), seconds)
  }

  const playTick = (pitch: number) => {
    playNoise({ from: pitch, to: pitch * 0.8, seconds: 0.026, volume: 0.05 })
    playTone({ from: pitch * 0.2, to: pitch * 0.16, seconds: 0.022, volume: 0.025, shape: "triangle" })
  }

  /** A small wet smack: low noise closing up around a falling tone. */
  const playSquelch = (volume: number) => {
    playNoise({ from: 900, to: 190, seconds: 0.13, volume: volume * 0.8, sharpness: 2.4 })
    playTone({ from: 210, to: 74, seconds: 0.11, volume: volume * 0.7 })
    playNoise({ from: 520, to: 1300, seconds: 0.05, volume: volume * 0.25, delay: 0.075, sharpness: 5 })
  }

  const playKick = () => {
    playTone({ from: 138, to: 48, seconds: 0.16, volume: 0.42 })
    playNoise({ from: 1450, to: 900, seconds: 0.012, volume: 0.12 })
  }

  const playSlosh = (rowCount: number) => {
    const seconds = 0.34 + rowCount * 0.07
    playNoise({ from: 320, to: 1100, seconds: seconds * 0.5, volume: 0.13, sharpness: 1.6 })
    playNoise({ from: 1000, to: 180, seconds: seconds * 0.7, volume: 0.15, delay: seconds * 0.38, sharpness: 1.8 })
    for (let note = 0; note < rowCount; note++) {
      const pitch = BASS_NOTES[note] * 2
      playTone({ from: pitch, to: pitch * 0.992, seconds: 0.2, volume: 0.12, delay: note * 0.06, shape: "triangle" })
    }
  }

  const playBurst = () => {
    playKick()
    playNoise({ from: 2600, to: 260, seconds: 0.75, volume: 0.24, sharpness: 0.7 })
    BASS_NOTES.forEach((note, position) => {
      playTone({ from: note * 2, to: note * 1.99, seconds: 0.42, volume: 0.13, delay: position * 0.055, shape: "triangle" })
    })
  }

  /** Quick notes climbing over a swell of noise. */
  const playPower = () => {
    BASS_NOTES.forEach((note, position) => {
      playTone({ from: note * 4, to: note * 4, seconds: 0.3, volume: 0.09, delay: position * 0.07, shape: "triangle" })
    })
    playNoise({ from: 300, to: 2600, seconds: 0.45, volume: 0.07 })
  }

  /** Lub, then a softer dub. */
  const playHeartbeat = () => {
    playTone({ from: 96, to: 44, seconds: 0.13, volume: 0.32 })
    playTone({ from: 84, to: 42, seconds: 0.11, volume: 0.18, delay: 0.17 })
  }

  const playEnding = () => {
    [...BASS_NOTES].reverse().forEach((note, position) => {
      playTone({ from: note, to: note * 0.94, seconds: 0.4, volume: 0.24, delay: position * 0.15, shape: "triangle" })
    })
    playNoise({ from: 700, to: 90, seconds: 0.95, volume: 0.14, delay: 0.1 })
  }

  function playEvent(event: GameEvent, hardDropped: boolean) {
    switch (event.type) {
      case "shifted": return playTick(2100)
      case "rotated": return playTick(3000)
      case "held": return playNoise({ from: 6600, to: 5200, seconds: 0.03, volume: 0.07 })
      case "landed": return playTone({ from: 150, to: 92, seconds: 0.05, volume: 0.08 })
      case "hardDropped": return playKick()
      case "locked": return playSquelch(hardDropped ? 0.26 : 0.17)
      case "cleared": return event.rowCount === 4 ? playBurst() : playSlosh(event.rowCount)
      case "levelRaised":
        playTone({ from: 293.66, to: 293.66, seconds: 0.16, volume: 0.1, delay: 0.28, shape: "triangle" })
        return playTone({ from: 440, to: 440, seconds: 0.26, volume: 0.1, delay: 0.4, shape: "triangle" })
      case "gameEnded": return playEnding()
      case "powerStarted": return playPower()
      case "hemorrhaged": return playNoise({ from: 1800, to: 160, seconds: 0.8, volume: 0.24, sharpness: 0.7 })
      case "melted":
        playNoise({ from: 1200, to: 140, seconds: 0.45, volume: 0.2, sharpness: 2 })
        return playTone({ from: 260, to: 60, seconds: 0.4, volume: 0.16 })
      case "leeched": return playSquelch(0.16)
      case "tumorLanded":
        playTone({ from: 116, to: 55, seconds: 0.6, volume: 0.14, shape: "sawtooth" })
        return playTone({ from: 123, to: 58, seconds: 0.6, volume: 0.12, shape: "sawtooth" })
      case "infected":
        playSquelch(0.1)
        return playTone({ from: 155, to: 110, seconds: 0.2, volume: 0.06, shape: "sawtooth" })
      case "anemiaLanded":
        playTone({ from: 330, to: 208, seconds: 0.5, volume: 0.1, shape: "triangle" })
        return playTone({ from: 311, to: 196, seconds: 0.5, volume: 0.08, delay: 0.12, shape: "triangle" })
      case "ruptured":
        playKick()
        return playNoise({ from: 2200, to: 130, seconds: 0.6, volume: 0.24, sharpness: 0.8 })
      case "anemiaCleared":
      case "tumorRemoved": return playTone({ from: 220, to: 293.66, seconds: 0.25, volume: 0.11, shape: "triangle" })
      case "cured": return playPower()
      case "beat": return playHeartbeat()
      case "droppedOnBeat": return playTone({ from: 587.33, to: 587.33, seconds: 0.22, volume: 0.12, shape: "triangle" })
    }
  }

  return {
    isMuted: () => muted,
    setMuted(chosen: boolean) {
      muted = chosen
      rememberMuted(muted)
      if (output && context) output.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, context.currentTime, 0.01)
    },
    /** Browsers allow sound only after a key press or click, so call this from one. */
    wake() {
      try {
        context ??= openContext()
        if (context.state === "suspended") context.resume().catch(() => {})
      } catch { /* A browser without sound can still play the game. */ }
    },
    /** Plays one frame's events. Repeats of the same event in a frame sound once. */
    play(events: GameEvent[]) {
      if (muted || !context) return
      const hardDropped = events.some(event => event.type === "hardDropped")
      const played = new Set<string>()
      for (const event of events) {
        if (played.has(event.type)) continue
        played.add(event.type)
        playEvent(event, hardDropped)
      }
    },
  }
}
