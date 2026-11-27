// Inlines css/js/events into a single shareable HTML file: dist/pickem-simulator.html
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

let html = readFileSync("index.html", "utf8");
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${readFileSync(f, "utf8")}\n</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${readFileSync(f, "utf8")}\n</script>`);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/pickem-simulator.html", html);
console.log("Wrote dist/pickem-simulator.html (" + Math.round(html.length / 1024) + " KB)");
