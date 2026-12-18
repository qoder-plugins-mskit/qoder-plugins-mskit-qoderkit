import { lstat, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"

// Qoder's menu requires string fields. Claude-style [placeholders] parse as YAML arrays.
export function normalizeCommand(text) {
  const header = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/.exec(text)
  if (!header) return text
  const fixed = header[2].replace(/^(argument-hint|description):([ \t]*)([^\r\n]+)$/gm,
    (line, key, space, raw) => {
      const value = raw.trim()
      if (!value || /^["'|>!&*#]/.test(value) || /\s#/.test(value)) return line
      const quote = key === "argument-hint" ? /^\[.*\]$/.test(value) : /:\s/.test(value)
      return quote ? key + ": " + JSON.stringify(value) : line
    })
  return header[1] + fixed + header[3] + text.slice(header[0].length)
}

export async function normalizeCommands(root) {
  const dir = path.join(root, "commands")
  const info = await lstat(dir).catch(e => {
    if (e.code === "ENOENT") return null
    throw e
  })
  if (!info?.isDirectory()) return
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue
    const file = path.join(dir, entry.name)
    const text = await readFile(file, "utf8")
    const fixed = normalizeCommand(text)
    if (fixed !== text) await writeFile(file, fixed)
  }
}
