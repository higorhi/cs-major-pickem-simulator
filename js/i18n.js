/*
 * Translation and locale formatting. Dictionaries (js/i18n/<locale>.js) register flat key -> entry maps, where an
 * entry is a string with {named} placeholders or a plural object { zero?, one, other } chosen by the value `n`.
 * Missing keys fall back to English. Entries are trusted markup; callers escape the values they insert into HTML.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MajorI18n = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const LOCALES = ["en", "pt-BR"];
  const LOCALE_NAMES = { en: "English", "pt-BR": "Português (Brasil)" };
  const dictionaries = {};
  const warned = new Set();
  let current = "en";

  function register(locale, dict) {
    dictionaries[locale] = Object.assign(dictionaries[locale] || {}, dict);
  }

  /** The supported locale for a list of browser preferences: Portuguese ones map to pt-BR, the rest to English. */
  const detectLocale = (preferred) => ((preferred || []).some((l) => /^pt\b/i.test(String(l))) ? "pt-BR" : "en");
  const resolveLocale = (l) => (LOCALES.includes(l) ? l : "en");

  function setLocale(locale) { current = resolveLocale(locale); return current; }
  const getLocale = () => current;

  /** Picks a plural form; `zero` is optional and only used for exactly 0. */
  function pluralForm(entry, n, locale) {
    if (n === 0 && entry.zero != null) return entry.zero;
    const form = new Intl.PluralRules(locale).select(Number(n) || 0);
    return entry[form] != null ? entry[form] : entry.other;
  }

  function lookup(key, locale) {
    const own = dictionaries[locale] && dictionaries[locale][key];
    if (own != null) return { entry: own, locale };
    const en = dictionaries.en && dictionaries.en[key];
    if (en != null) return { entry: en, locale: "en" };
    return null;
  }

  /** Translates `key` in the current locale, filling {placeholders} from `values`. */
  function t(key, values = {}, locale = current) {
    const found = lookup(key, locale);
    if (!found) {
      if (!warned.has(key) && typeof console !== "undefined") { warned.add(key); console.warn(`i18n: missing key "${key}"`); }
      return key;
    }
    let text = found.entry;
    if (typeof text === "object") text = pluralForm(text, values.n, found.locale);
    return String(text).replace(/\{(\w+)\}/g, (m, name) => (name in values ? String(values[name]) : m));
  }
  const has = (key, locale = current) => !!(dictionaries[locale] && dictionaries[locale][key] != null);

  /** Event data text that may be a plain string or { en, "pt-BR" }. */
  function pick(text, locale = current) {
    if (text == null || typeof text !== "object") return text;
    return text[locale] != null ? text[locale] : text.en != null ? text.en : Object.values(text)[0];
  }

  // ------------------------------------------------------------ formatting

  const nf = new Map();
  const numberFormat = (locale, opts) => {
    const k = locale + JSON.stringify(opts);
    if (!nf.has(k)) nf.set(k, new Intl.NumberFormat(locale, opts));
    return nf.get(k);
  };
  /** 0.533 -> "53.3%" / "53,3%". */
  const fmtPct = (x, digits = 1, locale = current) =>
    numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x * 100) + "%";
  /** 4.623 -> "4.62" / "4,62" (no grouping, like toFixed). */
  const fmtNum = (x, digits = 2, locale = current) =>
    numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(x);
  /** 50000 -> "50,000" / "50.000". */
  const fmtInt = (n, locale = current) => numberFormat(locale, { maximumFractionDigits: 0 }).format(n);
  /** "2026-11-27" -> "Nov 27" / "27 de nov.". */
  const fmtDate = (iso, locale = current) =>
    new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));

  /** Placeholder names used by an entry (all plural forms), for parity checks. */
  function placeholders(entry) {
    const forms = typeof entry === "object" ? Object.values(entry) : [entry];
    return [...new Set(forms.flatMap((s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1])))].sort();
  }

  return { LOCALES, LOCALE_NAMES, dictionaries, register, detectLocale, resolveLocale, setLocale, getLocale, t, has, pick, fmtPct, fmtNum, fmtInt, fmtDate, placeholders };
});
