const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const i18n = require("../js/i18n.js");

const en = require("../js/i18n/en.js");
const ptBR = require("../js/i18n/pt-BR.js");
i18n.register("en", en);
i18n.register("pt-BR", ptBR);
const DICTS = { en, "pt-BR": ptBR };

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const appFiles = fs.readdirSync(path.join(root, "js/app")).filter((f) => f.endsWith(".js")).map((f) => "js/app/" + f);

// ------------------------------------------------------------ core

test("t fills named placeholders and picks plural forms per language", () => {
  i18n.register("en", { "x.hello": "Hi {name}, {name}!", "x.n": { one: "{n} card", other: "{n} cards" }, "x.z": { zero: "none", one: "one", other: "{n}" } });
  i18n.register("pt-BR", { "x.n": { one: "{n} cartela", other: "{n} cartelas" } });
  assert.equal(i18n.t("x.hello", { name: "Ana" }, "en"), "Hi Ana, Ana!");
  assert.equal(i18n.t("x.n", { n: 1 }, "en"), "1 card");
  assert.equal(i18n.t("x.n", { n: 3 }, "en"), "3 cards");
  assert.equal(i18n.t("x.n", { n: 1 }, "pt-BR"), "1 cartela");
  assert.equal(i18n.t("x.n", { n: 2 }, "pt-BR"), "2 cartelas");
  assert.equal(i18n.t("x.z", { n: 0 }, "en"), "none");
  assert.equal(i18n.t("x.hello", {}, "en"), "Hi {name}, {name}!", "unknown placeholders stay visible");
});

test("missing keys fall back to English, then to the key itself", () => {
  i18n.register("en", { "x.only-en": "English only" });
  assert.equal(i18n.t("x.only-en", {}, "pt-BR"), "English only");
  const warn = console.warn; console.warn = () => {};
  try { assert.equal(i18n.t("x.nowhere", {}, "pt-BR"), "x.nowhere"); } finally { console.warn = warn; }
});

test("locale detection, resolution and event labels", () => {
  assert.equal(i18n.detectLocale(["pt-BR", "en"]), "pt-BR");
  assert.equal(i18n.detectLocale(["pt-PT"]), "pt-BR");
  assert.equal(i18n.detectLocale(["en-US", "pt-BR"]), "pt-BR");
  assert.equal(i18n.detectLocale(["de-DE"]), "en");
  assert.equal(i18n.detectLocale([]), "en");
  assert.equal(i18n.resolveLocale("fr"), "en");
  assert.equal(i18n.pick("Stage 1", "pt-BR"), "Stage 1");
  assert.equal(i18n.pick({ en: "Playoffs", "pt-BR": "Mata-mata" }, "pt-BR"), "Mata-mata");
  assert.equal(i18n.pick({ en: "Playoffs" }, "pt-BR"), "Playoffs");
});

test("numbers and dates follow the language", () => {
  assert.equal(i18n.fmtPct(0.533, 1, "en"), "53.3%");
  assert.equal(i18n.fmtPct(0.533, 1, "pt-BR"), "53,3%");
  assert.equal(i18n.fmtPct(0.5, 0, "pt-BR"), "50%");
  assert.equal(i18n.fmtNum(4.623, 2, "en"), "4.62");
  assert.equal(i18n.fmtNum(4.623, 2, "pt-BR"), "4,62");
  assert.equal(i18n.fmtNum(12345.6, 1, "pt-BR"), "12345,6", "no grouping, like toFixed");
  assert.equal(i18n.fmtInt(50000, "en"), "50,000");
  assert.equal(i18n.fmtInt(50000, "pt-BR"), "50.000");
  assert.equal(i18n.fmtDate("2026-11-27", "en"), "Nov 27");
  assert.equal(i18n.fmtDate("2026-11-27", "pt-BR"), "27 de nov.");
});

test("Teams localizes its route, edition provenance and scoped stand-in details", () => {
  assert.equal(i18n.t("tabs.teams", {}, "en"), "Teams");
  assert.equal(i18n.t("tabs.teams", {}, "pt-BR"), "Times");
  assert.equal(i18n.t("teams.edition", { system: "VRS", date: "Nov 2, 2026" }, "en"), "VRS global edition · Nov 2, 2026");
  assert.equal(i18n.t("teams.correctionStage", { stage: "Stage 2", date: "2 de nov. de 2026" }, "pt-BR"),
    "Mudança de escalação confirmada · Stage 2 · 2 de nov. de 2026");
  assert.equal(i18n.t("teams.replaces", { player: "Example" }, "pt-BR"), "Substituto de Example");
});

// ------------------------------------------------------------ completeness

test("every language defines exactly the English keys", () => {
  for (const [locale, dict] of Object.entries(DICTS)) {
    if (locale === "en") continue;
    const missing = Object.keys(en).filter((k) => !(k in dict));
    const extra = Object.keys(dict).filter((k) => !(k in en));
    assert.deepEqual(missing, [], `${locale} is missing keys`);
    assert.deepEqual(extra, [], `${locale} has keys English does not`);
  }
});

test("placeholders match between languages, and plural entries have an `other` form", () => {
  for (const [locale, dict] of Object.entries(DICTS)) {
    for (const [key, entry] of Object.entries(dict)) {
      if (typeof entry === "object") assert.ok(entry.other != null && entry.one != null, `${locale} ${key} needs one and other`);
      if (locale !== "en") assert.deepEqual(i18n.placeholders(entry), i18n.placeholders(en[key]), `${locale} ${key} placeholders`);
    }
  }
});

/** Keys the UI builds from parts (prefix + id); listed so the check below covers them. */
const DYNAMIC_KEYS = [
  ...["unset", "upcoming", "live", "finished"].map((s) => "stage.status." + s),
  ...[0, 1, 2].flatMap((s) => ["picks.zone" + s, "slot." + s]),
  ...[1, 2, 3].flatMap((r) => ["po.chanceTo" + r, "round.po" + r]),
  "timeline.afterPo1", "timeline.afterPo2",
  ...["all", "champ", "exp"].map((g) => "po.goal." + g),
  ...["verified", "fixed", "assumption"].map((c) => "about.chip." + c),
  ...["empty", "unreadable", "notCards", "otherEvent", "noCards"].map((e) => "import.error." + e),
  ...["unknownStage", "unknownTeam", "malformed"].map((w) => "import.warn." + w),
  ...["saved", "session", "protected", "eventChanged", "unreadable", "notResults", "version", "otherEvent",
    "invalid", "unknownStage", "invalidStage", "duplicate", "empty", "codeVersion", "codeUnreadable", "codeCompression"]
    .map((code) => "resultsShare." + code),
  ...["card", "allCards", "explore", "draftScore", "draftIncomplete", "ticket", "backDraft", "preview", "recorded",
    "hypothetical", "findHit", "findMiss", "hit", "miss"].map((key) => "hypothesis." + key),
  ...["shortcut", "not-found", "ruled-out", "guaranteed"].flatMap((base) => ["hit", "miss"].map((outcome) => `hypothesis.${base}-${outcome}`)),
  ...["timeline.enter", "timeline.enterFirst", "timeline.showAfter", "bracket.realHint", "drawer.title"]
    .flatMap((base) => ["swiss", "po1", "po2", "po3"].map((x) => `${base}.${x}`)),
];

// Retired with the Model Lab ratings table; dictionary cleanup is outside the Teams key scope.
const RETIRED_RATINGS_KEYS = new Set([
  "model.ratings", "model.ratingsLede", "ratings.sortBy", "ratings.rank", "ratings.signal", "ratings.signalTitle",
]);

test("every key the page and the UI code use exists, and every non-retired English key is used", () => {
  const namespaces = new Set(Object.keys(en).map((k) => k.split(".")[0]));
  const used = new Set(DYNAMIC_KEYS);
  for (const m of read("index.html").matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) used.add(m[1]);
  for (const f of appFiles) {
    for (const m of read(f).matchAll(/"([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)+)"/g)) if (namespaces.has(m[1].split(".")[0])) used.add(m[1]);
  }
  const isPrefix = (k) => DYNAMIC_KEYS.some((d) => d.startsWith(k) && d !== k);
  const unknown = [...used].filter((k) => !(k in en) && !isPrefix(k));
  assert.deepEqual(unknown, [], "keys used but not defined in en.js");
  const unused = Object.keys(en).filter((k) => !used.has(k) && !k.startsWith("x.") && !RETIRED_RATINGS_KEYS.has(k));
  assert.deepEqual(unused, [], "keys defined in en.js but never used");
});

// ------------------------------------------------------------ no hard-coded English

/** Words that may appear untranslated: names, units, symbols and code. */
const ALLOWED = /^(VRS|HLTV|USCG|Pick’Em|Counter|Strike|Us|Cara|Gaming|Simulator|English|Português|Brasil|Glicko|Elo|Brier|BO\d|Bo\d|vs|ms|ln|EN|PT)$/;
const englishWords = (text) => (text.match(/[\p{L}’']{2,}/gu) || []).filter((w) => !ALLOWED.test(w));

/**
 * Splits JS source into string literals and template-literal text parts (with ${…} replaced by \u0000), handling
 * comments, regex literals and templates nested inside template expressions.
 */
function literals(src) {
  const strings = [], templates = [];
  let i = 0;
  const regexAllowed = () => { let j = i - 1; while (j >= 0 && /\s/.test(src[j])) j--; return j < 0 || /[(,=:[!&|?{};+\-*%<>~^]/.test(src[j]) || /\breturn$/.test(src.slice(Math.max(0, j - 5), j + 1)); };
  function skipString(q) { const start = ++i; while (src[i] !== q) { if (src[i] === "\\") i++; i++; } strings.push(src.slice(start, i)); i++; }
  function skipRegex() { i++; let cls = false; while (cls || src[i] !== "/") { if (src[i] === "\\") i++; else if (src[i] === "[") cls = true; else if (src[i] === "]") cls = false; i++; } i++; while (/[a-z]/.test(src[i])) i++; }
  function template() {
    i++; let text = "";
    while (src[i] !== "`") {
      if (src[i] === "\\") { text += src[i + 1]; i += 2; continue; }
      if (src[i] === "$" && src[i + 1] === "{") { i += 2; code("}"); text += "\u0000"; continue; }
      text += src[i++];
    }
    i++; templates.push(text);
  }
  function code(end) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (end && c === "}" && depth === 0) { i++; return; }
      if (c === "{") depth++; else if (c === "}") depth--;
      if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2) + 2; continue; }
      if (c === '"' || c === "'") { skipString(c); continue; }
      if (c === "`") { template(); continue; }
      if (c === "/" && regexAllowed()) { skipRegex(); continue; }
      i++;
    }
  }
  code(null);
  return { strings, templates };
}

test("index.html has no text outside data-i18n elements", () => {
  let html = read("index.html").replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|svg|title)[\s\S]*?<\/\1>/g, "").replace(/<head>[\s\S]*?<\/head>/, "");
  const texts = [...html.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter(Boolean);
  const leaks = texts.filter((s) => englishWords(s).length);
  assert.deepEqual(leaks, [], "static text that is not translated");
  const attrs = [...html.matchAll(/\s(title|aria-label|placeholder|alt)="([^"]*)"/g)].filter(([, , v]) => englishWords(v).length).map(([, a, v]) => `${a}="${v}"`);
  assert.deepEqual(attrs, [], "attributes that should use data-i18n-*");
});

test("UI code has no English text outside t()", () => {
  const leaks = [];
  for (const f of appFiles) {
    const { strings, templates } = literals(read(f));
    for (const body of templates) {
      // Text between tags, and translatable attributes, must come from t().
      for (const seg of body.matchAll(/>([^<>]*)</g)) if (englishWords(seg[1].replace(/\u0000/g, " ")).length) leaks.push(`${f}: >${seg[1].trim()}<`);
      for (const at of body.matchAll(/\s(title|aria-label|placeholder|alt)="([^"]*)"/g)) if (englishWords(at[2].replace(/\u0000/g, " ")).length) leaks.push(`${f}: ${at[1]}="${at[2]}"`);
      // A template that is only prose (no markup), e.g. a status line.
      if (!/[<>]/.test(body) && /[\p{Lu}][\p{Ll}]+ [\p{Ll}]{2,}/u.test(body.replace(/\u0000/g, ""))) leaks.push(`${f}: \`${body}\``);
    }
    for (const s of strings) {
      if (!/\p{L}{3,} \p{L}{2,}/u.test(s)) continue;            // single words, keys, classes
      if (/^[a-z-]+( [a-z-]+)*$/.test(s) || /[#.[\]:>()=]/.test(s)) continue; // class lists and selectors
      leaks.push(`${f}: "${s}"`);
    }
  }
  assert.deepEqual(leaks, []);
});
