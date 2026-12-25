// Builds the whole game into dist/, using only Node, Blood and the linker that comes with Rust.
import { spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { stripTypeScriptTypes } from "node:module"
import { homedir } from "node:os"
import { basename, join } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

const project = fileURLToPath(new URL("..", import.meta.url))
const output = join(project, "dist")

/** Blood needs `wasm-ld`. Rust toolchains ship one, so nothing has to be installed. */
function findWasmLinker(): string | undefined {
  if (process.env.BLOOD_WASM_LD) return process.env.BLOOD_WASM_LD
  const toolchains = join(homedir(), ".rustup", "toolchains")
  if (!existsSync(toolchains)) return undefined
  for (const toolchain of readdirSync(toolchains)) {
    const targets = join(toolchains, toolchain, "lib", "rustlib")
    if (!existsSync(targets)) continue
    for (const target of readdirSync(targets)) {
      const linker = join(targets, target, "bin", "gcc-ld", "wasm-ld")
      if (existsSync(linker)) return linker
    }
  }
  return undefined
}

function buildGame() {
  const installed = join(homedir(), ".blood", "bin", "blood")
  const compiler = existsSync(installed) ? installed : "blood"
  const linker = findWasmLinker()
  const build = spawnSync(
    compiler,
    ["build", "bloodtris", "--cdylib", "--target", "wasm32-unknown-unknown", "-o", join(output, "bloodtris.wasm")],
    {
      cwd: join(project, "game"),
      stdio: "inherit",
      env: { ...process.env, ...(linker ? { BLOOD_WASM_LD: linker } : {}) },
    },
  )
  if (build.status !== 0) process.exit(build.status ?? 1)
}

function buildPage() {
  const source = join(project, "web", "source")
  for (const file of readdirSync(source).filter(name => name.endsWith(".ts"))) {
    const script = stripTypeScriptTypes(readFileSync(join(source, file), "utf8"))
      .replaceAll(/(from\s+"\.\/[\w-]+)\.ts"/g, '$1.js"')
    writeFileSync(join(output, `${basename(file, ".ts")}.js`), script)
  }
  for (const file of ["index.html", "style.css", "manifest.json", "icon.png"]) cpSync(join(project, "web", file), join(output, file))
  cpSync(join(project, "web", "fonts"), join(output, "fonts"), { recursive: true })
  cpSync(join(project, "THIRD-PARTY-LICENSE-blood.txt"), join(output, "THIRD-PARTY-LICENSE-blood.txt"))
}

mkdirSync(output, { recursive: true })
buildGame()
buildPage()
console.log(`built ${output}`)
