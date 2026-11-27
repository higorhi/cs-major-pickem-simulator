/*
 * Saved data: layout, format versions and migrations. Pure logic over a localStorage-like backend.
 *
 * Keys (format version STORE_VERSION, field `v` in every object):
 *   major-sim:settings            shared   { v, settings, count, seed }
 *   major-sim:<event>             event    { v, adjusts: { teamKey: elo } }
 *   major-sim:<event>:<stage>     stage    { v, cards: [{ name, slots: [[teamKey|null]] }], target, view,
 *                                            results: [{ round, a, b, winner }], overrides: { teamKey: elo } }
 * Version 1 (no `v`) is the single-stage format: one object per stage with settings, adjusts (by seed index),
 * cards (by seed index), target, count, seed and results (by match key).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const STORE_VERSION = 2;
  const SHARED_KEY = "major-sim:settings";
  const SETTING_FIELDS = ["vrsWeight", "vrsScale", "hltvScaleMode", "hltvScaleManual"];
  const eventKey = (eventId) => `major-sim:${eventId}`;
  const stageKey = (eventId, stageId) => `major-sim:${eventId}:${stageId}`;

  /** Results Map(matchKey -> winner index) <-> [{ round, a, b, winner }] by team key. */
  function resultsToKeys(results, keys) {
    return [...results].map(([mk, w]) => {
      const [round, a, b] = mk.split(":").map(Number);
      return { round, a: keys[a], b: keys[b], winner: keys[w] };
    });
  }
  function resultsFromKeys(list, keys) {
    const index = Object.fromEntries(keys.map((k, i) => [k, i]));
    const out = new Map();
    for (const r of list || []) {
      if (!(r.a in index) || !(r.b in index) || !(r.winner in index)) continue;
      const a = index[r.a], b = index[r.b];
      out.set(`${r.round}:${Math.min(a, b)}:${Math.max(a, b)}`, index[r.winner]);
    }
    return out;
  }
  // Swiss cards have `slots` (2 / 6 / 2 teams); playoff cards have 7 bracket `picks`.
  const toKey = (keys) => (t) => (t >= 0 ? keys[t] : null);
  const cardsToKeys = (cards, keys) => cards.map((c) => (c.picks
    ? { name: c.name, picks: c.picks.map(toKey(keys)) }
    : { name: c.name, slots: c.slots.map((s) => s.map(toKey(keys))) }));
  function cardsFromKeys(cards, keys) {
    const index = Object.fromEntries(keys.map((k, i) => [k, i]));
    const fromKey = (k) => (k != null && k in index ? index[k] : -1);
    return (cards || []).flatMap((c) => {
      if (Array.isArray(c.picks) && c.picks.length === 7) return [{ name: String(c.name), picks: c.picks.map(fromKey) }];
      if (Array.isArray(c.slots) && c.slots.map((s) => s.length).join() === "2,6,2") return [{ name: String(c.name), slots: c.slots.map((s) => s.map(fromKey)) }];
      return [];
    });
  }

  /**
   * Merges shipped (official) results with results the user entered. Shipped results win; user entries on the same
   * match with a different winner are reported as replaced, identical ones are dropped as duplicates.
   */
  function mergeResults(shipped, entered) {
    const merged = new Map(shipped), replaced = [], own = new Map();
    for (const [key, winner] of entered) {
      if (shipped.has(key)) { if (shipped.get(key) !== winner) replaced.push(key); continue; }
      merged.set(key, winner);
      own.set(key, winner);
    }
    return { merged, own, replaced };
  }

  /**
   * @param backend  object with getItem / setItem (localStorage), or null when storage is unavailable
   * @param legacyKeys  { "<event>:<stage>": "old key" } read (never deleted) during migration
   */
  function createStore(backend, legacyKeys = {}) {
    const store = { available: !!backend, newerData: false };
    const readRaw = (key) => {
      if (!backend) return null;
      try { return JSON.parse(backend.getItem(key) || "null"); } catch { return null; }
    };
    const read = (key) => {
      const obj = readRaw(key);
      if (obj && obj.v > STORE_VERSION) { store.newerData = true; return null; }
      return obj;
    };
    const write = (key, obj) => {
      if (!backend) return false;
      const existing = readRaw(key);
      if (existing && existing.v > STORE_VERSION) { store.newerData = true; return false; }
      try { backend.setItem(key, JSON.stringify({ ...obj, v: STORE_VERSION })); return true; } catch { store.available = false; return false; }
    };

    store.readShared = () => read(SHARED_KEY);
    store.writeShared = (obj) => write(SHARED_KEY, obj);
    store.readEvent = (eventId) => read(eventKey(eventId));
    store.writeEvent = (eventId, obj) => write(eventKey(eventId), obj);
    store.readStage = (eventId, stageId) => read(stageKey(eventId, stageId));
    store.writeStage = (eventId, stageId, obj) => write(stageKey(eventId, stageId), obj);

    /** Upgrades version-1 data for every stage of an event (copy-only for legacy keys). */
    store.migrate = (event) => {
      for (const stage of event.stages) {
        if (!stage.seeds) continue;
        const sKey = stageKey(event.id, stage.id);
        let old = readRaw(sKey);
        if (old && old.v) continue;                                  // already current (or newer)
        if (!old) old = readRaw(legacyKeys[`${event.id}:${stage.id}`] || "");
        if (!old) continue;
        const keys = stage.seeds;
        if (!read(SHARED_KEY)) {
          const settings = {};
          for (const f of SETTING_FIELDS) if (old.settings && f in old.settings) settings[f] = old.settings[f];
          write(SHARED_KEY, { settings, count: old.count, seed: old.seed });
        }
        const ev = read(eventKey(event.id)) || {};
        if (!ev.adjusts && Array.isArray(old.adjusts) && old.adjusts.length === keys.length) {
          write(eventKey(event.id), { ...ev, adjusts: Object.fromEntries(keys.map((k, i) => [k, Number(old.adjusts[i]) || 0])) });
        }
        const results = new Map((old.results || []).map(([k, w]) => [String(k), Number(w)]));
        write(sKey, {
          cards: Array.isArray(old.cards) ? cardsToKeys(old.cards.filter((c) => Array.isArray(c.slots)), keys) : undefined,
          target: old.target, view: "avg", results: resultsToKeys(results, keys), overrides: {},
        });
      }
    };
    return store;
  }

  return { STORE_VERSION, SETTING_FIELDS, createStore, mergeResults, resultsToKeys, resultsFromKeys, cardsToKeys, cardsFromKeys };
});
