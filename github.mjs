import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { gunzip } from "node:zlib"
import { promisify } from "node:util"

const unzip = promisify(gunzip)
const invalid = () => new Error("GitHub 归档损坏或包含不支持的条目")

// GitHub uses a single top-level directory and POSIX pax headers for long paths.
async function extract(tar, dir) {
  let root, longPath, commit
  let entries = 0
  for (let i = 0; i + 512 <= tar.length;) {
    const header = tar.subarray(i, i + 512)
    if (header.every(b => b === 0)) {
      if (!root || longPath) throw invalid()
      return commit
    }
    const field = (start, size) => header.toString("utf8", start, start + size).split("\0")[0]
    const size = Number.parseInt(field(124, 12), 8)
    const checksum = header.reduce((sum, b, j) => sum + (j >= 148 && j < 156 ? 32 : b), 0)
    i += 512
    if (++entries > 20000 || checksum !== Number.parseInt(field(148, 8), 8) ||
        !Number.isSafeInteger(size) || size < 0 || i + size > tar.length) throw invalid()
    const body = tar.subarray(i, i + size)
    i += Math.ceil(size / 512) * 512
    const type = field(156, 1)
    if (type === "g" || type === "x") {
      for (let p = 0; p < size;) {
        const space = body.indexOf(32, p)
        if (space <= p || space - p > 9) throw invalid()
        const end = p + Number(body.toString("ascii", p, space))
        if (!Number.isInteger(end) || end <= space || end > size || body[end - 1] !== 10) throw invalid()
        const record = body.toString("utf8", space + 1, end - 1)
        if (type === "x" && record.startsWith("path=")) longPath = record.slice(5)
        if (type === "g" && /^comment=[a-f0-9]{40}$/i.test(record)) commit = record.slice(8)
        p = end
      }
      continue
    }
    if (!["", "0", "5"].includes(type)) throw new Error("归档包含链接或特殊文件，请使用 Git")
    const name = longPath ?? [field(345, 155), field(0, 100)].filter(Boolean).join("/")
    longPath = undefined
    const parts = name.replace(/\/$/, "").split("/")
    if (parts.some(s => !s || /[. ]$|[\\:\x00-\x1f]|^\.git$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))) throw invalid()
    root ??= parts[0]
    if (parts.shift() !== root || (!parts.length && type !== "5")) throw invalid()
    const target = path.join(dir, ...parts)
    if (type === "5") await mkdir(target, { recursive: true })
    else {
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, body, { flag: "wx", mode: Number.parseInt(field(100, 8), 8) & 0o111 ? 0o755 : 0o644 })
    }
  }
  throw invalid()
}

export async function downloadGithub(url, ref, dest, validate, sha) {
  const match = /^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)\/?$/i.exec(url)
  const repo = match?.[2].replace(/\.git$/i, "")
  if (!repo || /^\.+$/.test(repo) || /^\.+$/.test(match[1])) throw new Error("未检测到 Git，仅支持公开 GitHub 仓库或本地目录")
  if (sha && !/^[a-f0-9]{40}$/i.test(sha)) throw new Error("插件源 sha 必须是完整的 40 位提交哈希")
  const revision = sha || ref || "HEAD"
  if (!/^[\w][\w./-]{0,199}$/.test(revision) || revision.split("/").some(s => !s || /^\.+$/.test(s))) throw new Error("无效的 GitHub 分支或标签")
  const endpoint = "https://codeload.github.com/" + match[1] + "/" + repo + "/tar.gz/" + revision
  const response = await fetch(endpoint, { redirect: "error", signal: AbortSignal.timeout(90000) })
    .catch(e => { throw new Error("无法下载 GitHub 归档：" + (e.cause?.message || e.message)) })
  if (!response.ok) throw new Error("GitHub 归档下载失败 HTTP " + response.status + "，请确认仓库公开且分支或标签存在")
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > 64 * 1024 ** 2) throw new Error("GitHub 归档超过 64 MB，请使用 Git")
    chunks.push(chunk)
  }
  const tar = await unzip(Buffer.concat(chunks), { maxOutputLength: 256 * 1024 ** 2 })
  await mkdir(path.dirname(dest), { recursive: true })
  const temp = await mkdtemp(dest + "-")
  const next = path.join(temp, "next")
  const old = path.join(temp, "old")
  let backup = false
  try {
    const commit = await extract(tar, next)
    if (sha && commit !== sha.toLowerCase()) throw new Error("GitHub 归档提交哈希不匹配")
    if (validate) await validate(next)
    try {
      await rename(dest, old)
      backup = true
    } catch (e) {
      if (e.code !== "ENOENT") throw e
    }
    try {
      await rename(next, dest)
    } catch (e) {
      if (backup) await rename(old, dest)
      backup = false
      throw e
    }
    backup = false
    return commit
  } finally {
    if (!backup) await rm(temp, { recursive: true, force: true }).catch(() => {})
  }
}
