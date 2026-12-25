// Serves dist/ to this computer only.
import { createReadStream, existsSync, statSync } from "node:fs"
import { createServer } from "node:http"
import { extname, join, normalize, sep } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../dist", import.meta.url))
const port = Number(process.env.PORT ?? 4173)
const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
}

/** The path a request asks for, or undefined if its address makes no sense. */
function readPath(address: string): string | undefined {
  try {
    return decodeURIComponent(new URL(address, "http://localhost").pathname)
  } catch {
    return undefined
  }
}

createServer((request, response) => {
  const path = readPath(request.url ?? "/")
  if (path === undefined || path.includes("\0")) {
    response.writeHead(400).end("bad address")
    return
  }
  const file = normalize(join(root, path === "/" ? "index.html" : path))
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end("not found")
    return
  }
  response.writeHead(200, {
    "content-type": contentTypes[extname(file)] ?? "application/octet-stream",
    "cache-control": "no-store",
  })
  createReadStream(file).pipe(response)
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}`))
