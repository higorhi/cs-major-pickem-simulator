// Inlines css/js/events into a single shareable HTML file: dist/pickem-simulator.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

let html = readFileSync("index.html", "utf8");
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${readFileSync(f, "utf8")}\n</style>`);
// Team logos referenced as assets/logos/*.png are embedded so the single file works offline.
const inlineLogos = (js) => js.replace(/"(assets\/logos\/[^"]+\.png)"/g, (_, f) => `"data:image/png;base64,${readFileSync(f).toString("base64")}"`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${inlineLogos(readFileSync(f, "utf8"))}\n</script>`);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/pickem-simulator.html", html);
console.log("Wrote dist/pickem-simulator.html (" + Math.round(html.length / 1024) + " KB)");
