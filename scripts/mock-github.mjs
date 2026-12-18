import { gzipSync } from "node:zlib"
import assert from "node:assert/strict"

process.env.PATH = process.env.PLUGIN_MARKET_DATA_DIR

function file(name, obj) {
  const data = Buffer.from(JSON.stringify(obj))
  const header = Buffer.alloc(512)
  header.write("repo-main/" + name)
  header.write(data.length.toString(8), 124)
  header.fill(32, 148, 156)
  header.write("0", 156)
  header.write(header.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148)
  return Buffer.concat([header, data, Buffer.alloc((512 - data.length % 512) % 512)])
}

let requests = 0
globalThis.fetch = async url => {
  const files = []
  if (url.endsWith("/demo/external/tar.gz/HEAD")) {
    files.push(file(".qoder-plugin/plugin.json", { name: "external-demo", version: "1.0.0" }))
  } else {
    assert.equal(url, "https://codeload.github.com/demo/market/tar.gz/feature/test")
    files.push(file(".claude-plugin/marketplace.json", {
      name: "archive-market",
      plugins: [
        { name: "relative-demo", source: "./plugin" },
        { name: "external-demo", source: { source: "github", repo: "demo/external" } },
      ],
    }))
    files.push(file("plugin/.qoder-plugin/plugin.json", { name: "relative-demo", version: "1.0.0" }))
    if (++requests === 3) files.push(file("../escape", {}))
  }
  return new Response(gzipSync(Buffer.concat([...files, Buffer.alloc(1024)])))
}
