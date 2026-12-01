// Inlines css/js/events into a single shareable HTML file: dist/pickem-simulator.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";

let html = readFileSync("index.html", "utf8");
const MIME = { png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", woff2: "font/woff2" };
const dataUri = (f) => `data:${MIME[f.split(".").pop()]};base64,${readFileSync(f).toString("base64")}`;
// Brand assets: CSS url("../assets/…") and HTML src="assets/…" become data URIs.
const inlineCssAssets = (css) => css.replace(/url\("\.\.\/(assets\/[^"]+)"\)/g, (_, f) => `url("${dataUri(f)}")`);
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${inlineCssAssets(readFileSync(f, "utf8"))}\n</style>`);
html = html.replace(/src="(assets\/[^"]+)"/g, (_, f) => `src="${dataUri(f)}"`);
// Team logos referenced as assets/logos/*.png are embedded so the single file works offline.
const inlineLogos = (js) => js.replace(/"(assets\/logos\/[^"]+\.png)"/g, (_, f) => `"data:image/png;base64,${readFileSync(f).toString("base64")}"`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${inlineLogos(readFileSync(f, "utf8"))}\n</script>`);
// Use the checked-out commit as the build identity, even when a local preview has edits.
const checkout = spawnSync("git", ["rev-parse", "--verify", "HEAD"], { encoding: "utf8" });
const commits = [];
if (checkout.status === 0) {
  const fields = execFileSync("git", ["log", "--date-order", "-z", "--format=%H%x00%P%x00%cI%x00%s%x00%b", checkout.stdout.trim()],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).split("\0");
  fields.pop(); // Git terminates the final record with NUL.
  for (let i = 0; i < fields.length; i += 5) {
    const [id, parents, date, subject, body] = fields.slice(i, i + 5);
    commits.push({ id, parents: parents ? parents.split(" ") : [], date, subject, body: body.trimEnd() });
  }
}
// A message containing HTML or a closing script tag must remain inert in the bundle.
const history = JSON.stringify({ head: commits[0]?.id ?? null, commits }).replaceAll("<", "\\u003c");
html = html.replace('<script id="releaseHistoryData" type="application/json"></script>',
  () => `<script id="releaseHistoryData" type="application/json">${history}</script>`);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/pickem-simulator.html", html);
console.log("Wrote dist/pickem-simulator.html (" + Math.round(html.length / 1024) + " KB)");
