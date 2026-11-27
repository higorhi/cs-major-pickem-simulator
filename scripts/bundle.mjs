// Inlines css/js/events into a single shareable HTML file: dist/pickem-simulator.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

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
mkdirSync("dist", { recursive: true });
writeFileSync("dist/pickem-simulator.html", html);
console.log("Wrote dist/pickem-simulator.html (" + Math.round(html.length / 1024) + " KB)");
