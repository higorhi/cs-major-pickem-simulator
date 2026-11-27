// Downloads every team logo of an event from Liquipedia into assets/logos/<team-key>.png (dark-mode variant when available).
// Usage: node scripts/fetch-logos.mjs [events/singapore-2026.js]
// Liquipedia API terms: custom User-Agent, gzip, at most one request every 2 seconds, attribute the source (CC-BY-SA 3.0).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import vm from "node:vm";

const eventFile = process.argv[2] || "events/singapore-2026.js";
const ctx = { self: {} };
vm.runInNewContext(readFileSync(eventFile, "utf8"), ctx);
const event = ctx.self.MajorEvents[0];

// Liquipedia page titles; redirects are followed, so short names work.
const TITLES = {
  fut: "FUT Esports", nemiga: "Nemiga Gaming", g2: "G2 Esports", "1win": "1win", navi: "Natus Vincere", astralis: "Astralis",
  "the-mongolz": "The MongolZ", mibr: "MIBR", flyquest: "FlyQuest", nip: "Ninjas in Pyjamas", liquid: "Team Liquid",
  "eternal-fire": "Eternal Fire", parivision: "PARIVISION", imperial: "Imperial Esports", "lynn-vision": "Lynn Vision Gaming",
  "100-thieves": "100 Thieves", heroic: "HEROIC", faze: "FaZe Clan", "9z": "9z Team", m80: "M80", dendele: "DENDELE CS",
  wildcard: "Wildcard", "bc-game": "BC.Game Esports", "chinggis-warriors": "Chinggis Warriors", mouz: "MOUZ",
  vitality: "Team Vitality", aurora: "Aurora Gaming", spirit: "Team Spirit", betboom: "BetBoom Team", falcons: "Team Falcons",
  furia: "FURIA", legacy: "Legacy",
};
const API = "https://liquipedia.net/counterstrike/api.php";
const UA = "cs-major-pickem-simulator/1.0 (personal Pick'Em simulator; one-time logo download)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function get(url, asJson = true) {
  const wait = last + 2100 - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Encoding": "gzip" } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return asJson ? res.json() : Buffer.from(await res.arrayBuffer());
}

const keys = Object.keys(event.teams).filter((k) => !existsSync(`assets/logos/${k}.png`));
const missingTitle = keys.filter((k) => !TITLES[k]);
if (missingTitle.length) throw new Error("No Liquipedia title for: " + missingTitle.join(", "));
if (!keys.length) { console.log("All logos already present."); process.exit(0); }

// 1) Infobox (section 0) of every team page in one request.
const q = new URLSearchParams({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", format: "json", formatversion: "2", redirects: "1", titles: keys.map((k) => TITLES[k]).join("|") });
const pages = await get(`${API}?${q}`);
const resolve = (title) => {
  for (const n of pages.query.normalized || []) if (n.from === title) title = n.to;
  for (const r of pages.query.redirects || []) if (r.from === title) title = r.to;
  return title;
};
const fileFor = {};
for (const key of keys) {
  const page = pages.query.pages.find((p) => p.title === resolve(TITLES[key]));
  const text = page?.revisions?.[0]?.slots?.main?.content || "";
  const pick = (field) => (text.match(new RegExp(`\\|\\s*${field}\\s*=\\s*([^|\\n}]+)`)) || [])[1]?.trim();
  const file = pick("imagedark") || pick("image");
  if (file) fileFor[key] = "File:" + file; else console.warn(`No logo in infobox for ${key} (${TITLES[key]})`);
}

// 2) Thumbnail URLs (128 px wide) for all files in one request. Wide "full" wordmarks get an icon-only
//    alternative (same name without "_full") when Liquipedia has one, since tiles are square.
const iconOf = (file) => file.replace(/[ _]full(?=[ _])/, "");
const files = [...new Set(Object.values(fileFor).flatMap((f) => [f, iconOf(f)]))];
const iq = new URLSearchParams({ action: "query", prop: "imageinfo", iiprop: "url", iiurlwidth: "128", format: "json", formatversion: "2", titles: files.join("|") });
const info = await get(`${API}?${iq}`);
const norm = (t) => { for (const n of info.query.normalized || []) if (n.from === t) return n.to; return t; };
const urlFor = Object.fromEntries(info.query.pages.filter((p) => p.imageinfo?.length).map((p) => [p.title, p.imageinfo?.[0]?.thumburl || p.imageinfo?.[0]?.url]));

// 3) Download.
mkdirSync("assets/logos", { recursive: true });
for (const key of keys) {
  const url = fileFor[key] && (urlFor[norm(iconOf(fileFor[key]))] || urlFor[norm(fileFor[key])]);
  if (!url) { console.warn(`No image URL for ${key}`); continue; }
  writeFileSync(`assets/logos/${key}.png`, await get(url, false));
  console.log(`${key}: ${url}`);
}
