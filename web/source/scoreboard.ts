// The ten best scores, kept in this browser.

const SLOT_COUNT = 10
const SCORES_KEY = "blood-tris.scores"
const NAME_KEY = "blood-tris.name"
const LONGEST_NAME = 8
const NAMELESS = "nobody"
/** The name can be typed once the blood has risen and the words are showing. */
const NAME_ENTRY_DELAY_MS = 1200

type Entry = { name: string; score: number; level: number }

const wholeNumber = new Intl.NumberFormat("en-US")

function isEntry(value: unknown): value is Entry {
  const entry = value as Entry | null
  return typeof entry === "object" && entry !== null && typeof entry.name === "string"
    && Number.isFinite(entry.score) && Number.isFinite(entry.level)
}

// Storage can be missing, blocked or full of something else. The board is then
// empty, and lasts until the page closes.
function readEntries(): Entry[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SCORES_KEY) ?? "[]")
    if (!Array.isArray(saved)) return []
    return saved.filter(isEntry).sort((first, second) => second.score - first.score).slice(0, SLOT_COUNT)
  } catch {
    return []
  }
}

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ""
  } catch {
    return ""
  }
}

function save(key: string, text: string) {
  try {
    localStorage.setItem(key, text)
  } catch { /* nothing to do */ }
}

export function createScoreboard() {
  const list = document.getElementById("scores")!
  const form = document.getElementById("name-form") as HTMLFormElement
  const nameField = document.getElementById("name-field") as HTMLInputElement
  const entries = readEntries()
  nameField.maxLength = LONGEST_NAME
  let latest: Entry | undefined
  let entryTimer: ReturnType<typeof setTimeout> | undefined

  function show() {
    const rows = Array.from({ length: SLOT_COUNT }, (_, i) => {
      const entry = entries[i]
      const row = document.createElement("li")
      row.classList.toggle("latest", entry !== undefined && entry === latest)
      row.classList.toggle("empty", entry === undefined)
      const words = entry
        ? [String(i + 1), entry.name, `level ${entry.level}`, wholeNumber.format(entry.score)]
        : [String(i + 1), "·", "", ""]
      row.append(...words.map(text => {
        const cell = document.createElement("span")
        cell.textContent = text
        return cell
      }))
      return row
    })
    list.replaceChildren(...rows)
  }

  function finishNaming() {
    if (latest) {
      latest.name = nameField.value.trim() || NAMELESS
      save(NAME_KEY, nameField.value.trim())
      save(SCORES_KEY, JSON.stringify(entries))
    }
    form.hidden = true
    nameField.blur()
    show()
  }

  form.addEventListener("submit", event => {
    event.preventDefault()
    finishNaming()
  })
  nameField.addEventListener("keydown", event => {
    if (event.key === "Escape") finishNaming()
  })
  form.hidden = true
  show()

  return {
    /** True while a new score waits for its name. */
    isNaming: () => !form.hidden,
    /** Give a finished game its place, if it earned one. It is saved at once, and named after. */
    enter(score: number, level: number) {
      const place = entries.filter(entry => entry.score >= score).length
      if (score === 0 || place >= SLOT_COUNT) return
      latest = { name: readName() || NAMELESS, score, level }
      entries.splice(place, 0, latest)
      entries.length = Math.min(entries.length, SLOT_COUNT)
      save(SCORES_KEY, JSON.stringify(entries))
      nameField.value = readName()
      form.hidden = false
      entryTimer = setTimeout(() => nameField.select(), NAME_ENTRY_DELAY_MS)
      show()
    },
    /** Forget which score was the latest, for a new game. */
    beginGame() {
      clearTimeout(entryTimer)
      latest = undefined
      form.hidden = true
      nameField.blur()
      show()
    },
  }
}
