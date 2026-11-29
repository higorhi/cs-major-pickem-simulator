/*
 * Saved data: layout, format versions and migrations. Pure logic over a localStorage-like backend.
 *
 * Keys (format version STORE_VERSION, field `v` in every object):
 *   major-sim:settings            shared   { v, settings, count, seed }
 *   major-sim:<event>             event    { v, adjusts: { teamKey: elo } }
 *   major-sim:<event>:<stage>     stage    { v, cards: [{ name, slots: [[teamKey|null]] }], target, view,
 *                                            results: [{ round, a, b, winner }], overrides: { teamKey: elo } }
 *   major-sim:<event>:<stage>:bracket-draft   { v, pins: [{ round, a, b, winner }] } by team key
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
  // Older builds replace whole stage records; keep drafts out of those records.
  const bracketDraftKey = (eventId, stageId) => `${stageKey(eventId, stageId)}:bracket-draft`;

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
      if (!Object.hasOwn(index, r.a) || !Object.hasOwn(index, r.b) || !Object.hasOwn(index, r.winner)) continue;
      const a = index[r.a], b = index[r.b];
      out.set(`${r.round}:${Math.min(a, b)}:${Math.max(a, b)}`, index[r.winner]);
    }
    return out;
  }
  const isKeyedResult = (r) => r && Number.isSafeInteger(r.round) && r.round > 0
    && typeof r.a === "string" && typeof r.b === "string" && r.a !== r.b
    && (r.winner === r.a || r.winner === r.b);
  const resultIdentity = ({ round, a, b }) => JSON.stringify(a < b ? [round, a, b] : [round, b, a]);

  /** Both outputs stay keyed. The caller supplies fixture (not just field) compatibility. */
  function partitionStageResults(entries, keys, isCompatible = () => true) {
    const field = new Set(keys), active = [], held = [];
    for (const r of Array.isArray(entries) ? entries : []) {
      if (!isKeyedResult(r)) continue;
      (field.has(r.a) && field.has(r.b) && isCompatible(r) ? active : held).push(r);
    }
    return { active, held };
  }

  /** Active edits win by round and unordered pair. For a scoped clear, omit those entries from both inputs. */
  function mergeStageResults(active = [], held = []) {
    const edits = new Map(active.filter(isKeyedResult).map((r) => [resultIdentity(r), r]));
    return [...edits.values(), ...held.filter((r) => isKeyedResult(r) && !edits.has(resultIdentity(r)))];
  }

  // Swiss cards have `slots` (2 / 6 / 2 teams); playoff cards have 7 bracket `picks`.
  const isPlayoffCard = (c) => Array.isArray(c?.picks) && c.picks.length === 7;
  const isSwissCard = (c) => Array.isArray(c?.slots) && c.slots.length === 3
    && [2, 6, 2].every((len, i) => Array.isArray(c.slots[i]) && c.slots[i].length === len);
  const toKey = (keys) => (t) => (t >= 0 ? keys[t] ?? null : null);
  const cardsToKeys = (cards, keys) => cards.map((c) => (c.picks
    ? { name: c.name, picks: c.picks.map(toKey(keys)) }
    : { name: c.name, slots: c.slots.map((s) => s.map(toKey(keys))) }));
  function cardsFromKeys(cards, keys) {
    const index = Object.fromEntries(keys.map((k, i) => [k, i]));
    const fromKey = (k) => (k != null && Object.hasOwn(index, k) ? index[k] : -1);
    return (cards || []).flatMap((c) => {
      if (isPlayoffCard(c)) return [{ name: String(c.name), picks: c.picks.map(fromKey) }];
      if (isSwissCard(c)) return [{ name: String(c.name), slots: c.slots.map((s) => s.map(fromKey)) }];
      return [];
    });
  }

  /** Project keyed cards for the current field. Pass the engine's QUARTERFINALS for playoffs.
   * `held` maps active card objects to inactive { slot, pos?, key } picks; pos is Swiss-only.
   * Keep the card object when editing/renaming, or explicitly transfer its metadata on replacement.
   */
  function partitionStageCards(saved, keys, playoffs, quarterfinals = []) {
    const index = new Map(keys.map((k, i) => [k, i]));
    const held = new Map();
    const cards = (Array.isArray(saved) ? saved : []).filter(playoffs ? isPlayoffCard : isSwissCard).map((c) => {
      const card = { name: String(c.name) }, inactive = [];
      const project = (key, slot, pos, allowed) => {
        const team = index.get(key);
        if (team !== undefined && (!allowed || allowed.includes(team))) return team;
        if (typeof key === "string") inactive.push(pos === undefined ? { slot, key } : { slot, pos, key });
        return -1;
      };
      if (playoffs) {
        const picks = [];
        const feeders = [[0, 1], [2, 3], [4, 5]];
        for (let slot = 0; slot < 7; slot++) {
          const allowed = slot < 4 ? (quarterfinals[slot] || []) : feeders[slot - 4].map((i) => picks[i]);
          picks[slot] = project(c.picks[slot], slot, undefined, allowed);
        }
        card.picks = picks;
      } else {
        card.slots = c.slots.map((group, slot) => group.map((key, pos) => project(key, slot, pos)));
      }
      if (inactive.length) held.set(card, inactive);
      return card;
    });
    return { cards, held };
  }

  /** Rebuild canonical keyed cards and consume held entries overwritten by edits or removed cards.
   * An active pick replaces a held pick in the same position. Untouched empty positions retain
   * their held picks. Before merging, delete a card's held metadata for a clear-all, or filter
   * its entries for a scoped clear that should also affect inactive picks.
   */
  function mergeStageCards(cards, held, keys) {
    const keyed = cardsToKeys(cards, keys);
    const live = new Set(cards);
    for (const card of held.keys()) if (!live.has(card)) held.delete(card);
    cards.forEach((card, i) => {
      const inactive = held.get(card);
      if (!inactive) return;
      const saved = keyed[i];
      const remaining = inactive.filter(({ slot, pos, key }) => {
        const row = pos === undefined ? saved.picks : saved.slots?.[slot];
        const col = pos === undefined ? slot : pos;
        if (!row || row[col] !== null) return false;
        row[col] = key;
        return true;
      });
      if (remaining.length) held.set(card, remaining);
      else held.delete(card);
    });
    return keyed;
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
    const parse = (text) => {
      try { return JSON.parse(text || "null"); } catch { return null; }
    };
    const readRaw = (key, unreadable = null) => {
      if (!backend) return unreadable;
      try { return parse(backend.getItem(key)); } catch { store.available = false; return unreadable; }
    };
    const read = (key, unreadable = null) => {
      const obj = readRaw(key, unreadable);
      if (obj && obj.v > STORE_VERSION) { store.newerData = true; return unreadable; }
      return obj;
    };
    const write = (key, obj) => {
      if (!backend) return false;
      try {
        // If the backend can't read the existing value, we can't verify it's safe to replace.
        const existing = parse(backend.getItem(key));
        if (existing && existing.v > STORE_VERSION) { store.newerData = true; return false; }
        backend.setItem(key, JSON.stringify({ ...obj, v: STORE_VERSION }));
        return true;
      } catch { store.available = false; return false; }
    };

    store.readShared = () => read(SHARED_KEY);
    store.writeShared = (obj) => write(SHARED_KEY, obj);
    store.readEvent = (eventId) => read(eventKey(eventId));
    store.writeEvent = (eventId, obj) => write(eventKey(eventId), obj);
    store.readStage = (eventId, stageId) => read(stageKey(eventId, stageId));
    store.writeStage = (eventId, stageId, obj) => write(stageKey(eventId, stageId), obj);

    const unreadDrafts = new Set(), unreadableDraft = Symbol();
    /** Read all valid keyed pins, including inactive ones. Null means unreadable; [] means no pins. */
    store.readBracketDraftKeys = (eventId, stageId) => {
      const key = bracketDraftKey(eventId, stageId);
      const draft = read(key, unreadableDraft);
      if (draft === unreadableDraft) { unreadDrafts.add(key); return null; }
      unreadDrafts.delete(key);
      return Array.isArray(draft?.pins) ? draft.pins.filter(isKeyedResult) : [];
    };
    /** Replace the whole draft. A failed hydration requires a successful reread before replacement. */
    store.writeBracketDraftKeys = (eventId, stageId, pins) => {
      const key = bracketDraftKey(eventId, stageId);
      return !unreadDrafts.has(key) && write(key, { pins: pins.filter(isKeyedResult) });
    };

    /** Restores explicit what-if pins as a Map(matchKey -> winner index), empty if no draft can be read. */
    store.readBracketDraft = (eventId, stageId, keys) =>
      resultsFromKeys(store.readBracketDraftKeys(eventId, stageId), keys);
    /** Saves only explicit pins; an empty Map clears the draft. Returns false if it could not be saved. */
    store.writeBracketDraft = (eventId, stageId, pins, keys) =>
      store.writeBracketDraftKeys(eventId, stageId, resultsToKeys(pins, keys));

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

  // ------------------------------------------------------------ card export / import
  //
  // A cards file holds only Pick’Em cards (by team key) for the stages of one event:
  //   { kind: "uscg-pickem-cards", version: 1, event, eventName, exported, stages: { stageId: [{ name, slots } | { name, picks }] } }
  // A share code is the same JSON, UTF-8 and base64url encoded, prefixed with "USCG1:" so it pastes cleanly in chat.

  const CARDS_KIND = "uscg-pickem-cards";
  const SHARE_PREFIX = "USCG1:";
  const MAX_NAME = 24;

  const toBase64Url = (text) => {
    const bytes = new TextEncoder().encode(text);
    let bin = ""; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const fromBase64Url = (code) => {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((code.length + 3) % 4));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  };

  /** Builds the export object from cards stored by team key, keeping only stages that have cards. */
  function exportCards(event, cardsByStage, now = new Date()) {
    const stages = {};
    for (const st of event.stages) if (cardsByStage[st.id] && cardsByStage[st.id].length) stages[st.id] = cardsByStage[st.id];
    return { kind: CARDS_KIND, version: 1, event: event.id, eventName: event.name, exported: now.toISOString(), stages };
  }
  const toShareCode = (obj) => SHARE_PREFIX + toBase64Url(JSON.stringify(obj));

  /**
   * Reads a cards file or share code for an event. Teams not in a stage become empty picks (with a warning);
   * unknown stages and malformed cards are skipped. Returns { ok, stages, count, warnings } or { ok: false, error, values }.
   * Errors and warnings are codes for the UI to word: errors "empty", "unreadable", "notCards", "otherEvent" ({ other }),
   * "noCards"; warnings { code: "unknownStage" | "unknownTeam" | "malformed", values: { stage, team? } }.
   */
  function parseCardsImport(text, event) {
    let obj;
    const fail = (error, values = {}) => ({ ok: false, error, values });
    try {
      const t = String(text || "").trim();
      if (!t) return fail("empty");
      obj = JSON.parse(t.startsWith(SHARE_PREFIX) ? fromBase64Url(t.slice(SHARE_PREFIX.length)) : t);
    } catch { return fail("unreadable"); }
    if (!obj || obj.kind !== CARDS_KIND) return fail("notCards");
    if (obj.event !== event.id) return fail("otherEvent", { other: String(obj.eventName || obj.event) });
    const warnings = [], stages = {};
    let count = 0;
    for (const [stageId, cards] of Object.entries(obj.stages || {})) {
      const stage = event.stages.find((s) => s.id === stageId);
      if (!stage || !Array.isArray(cards)) { warnings.push({ code: "unknownStage", values: { stage: stageId } }); continue; }
      const allowed = new Set(stage.seeds || Object.keys(event.teams));
      const clean = (k) => {
        if (k == null) return null;
        if (allowed.has(k)) return k;
        warnings.push({ code: "unknownTeam", values: { stage: stageId, team: String(k) } });
        return null;
      };
      const out = [];
      for (const c of cards) {
        const name = String((c && c.name) || "Card").trim().slice(0, MAX_NAME) || "Card";
        if (stage.type === "playoffs" && Array.isArray(c.picks) && c.picks.length === 7) out.push({ name, picks: c.picks.map(clean) });
        else if (stage.type === "swiss" && Array.isArray(c.slots) && c.slots.map((x) => (Array.isArray(x) ? x.length : -1)).join() === "2,6,2") {
          const seen = new Set();
          out.push({ name, slots: c.slots.map((slot) => slot.map((k) => { const v = clean(k); if (v && seen.has(v)) return null; if (v) seen.add(v); return v; })) });
        } else warnings.push({ code: "malformed", values: { stage: stageId } });
      }
      if (out.length) { stages[stageId] = out; count += out.length; }
    }
    if (!count) return fail("noCards");
    return { ok: true, stages, count, warnings };
  }

  /**
   * Adds imported cards to existing ones ("add") or replaces them ("replace"), keeping at most `max` cards.
   * Duplicate names get a number. Returns { cards, added, skipped }.
   */
  function mergeCards(existing, incoming, mode = "add", max = 8) {
    const cards = mode === "replace" ? [] : existing.map((c) => ({ ...c }));
    const names = new Set(cards.map((c) => c.name));
    let added = 0, skipped = 0;
    for (const c of incoming) {
      if (cards.length >= max) { skipped++; continue; }
      let name = c.name, n = 2;
      while (names.has(name)) name = `${c.name.slice(0, MAX_NAME - 4)} (${n++})`;
      names.add(name);
      cards.push({ ...c, name });
      added++;
    }
    return { cards, added, skipped };
  }

  return {
    STORE_VERSION, SETTING_FIELDS, createStore, CARDS_KIND, exportCards, toShareCode, parseCardsImport, mergeCards,
    mergeResults, resultsToKeys, resultsFromKeys, partitionStageResults, mergeStageResults,
    cardsToKeys, cardsFromKeys, partitionStageCards, mergeStageCards,
  };
});
