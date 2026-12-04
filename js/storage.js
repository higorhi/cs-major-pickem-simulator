/*
 * Saved data: layout, format versions and migrations. Pure logic over a localStorage-like backend.
 *
 * Keys (format version STORE_VERSION, field `v` in every object):
 *   major-sim:settings            shared   { v, settings, count, seed }
 *   major-sim:<event>             event    { v, adjusts: { teamKey: elo } }
 *   major-sim:<event>:<stage>     stage    { v, cards: [{ name, slots: [[teamKey|null]] }], target, view,
 *                                            results: [{ round, a, b, winner }], overrides: { teamKey: elo } }
 *   major-sim:<event>:<stage>:bracket-draft   { v, pins: [{ round, a, b, winner }] } by team key
 *   major-sim:<event>:<stage>:bracket-draft:named   { v, drafts: [{ id, name, pins }] }
 * Version 1 (no `v`) is the single-stage format: one object per stage with settings, adjusts (by seed index),
 * cards (by seed index), target, count, seed and results (by match key).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MajorSim = Object.assign(root.MajorSim || {}, api);
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const STORE_VERSION = 3;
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
  const RESULTS_KIND = "uscg-match-results";
  const RESULTS_VERSION = 1;
  const isKeyedResult = (r) => r && Number.isSafeInteger(r.round) && r.round > 0
    && typeof r.a === "string" && typeof r.b === "string" && r.a !== r.b
    && (r.winner === r.a || r.winner === r.b);
  const resultIdentity = ({ round, a, b }) => JSON.stringify(a < b ? [round, a, b] : [round, b, a]);

  const cleanResult = ({ round, a, b, winner }) => ({ round, a, b, winner });
  const validSharedResult = (r, stage) => isKeyedResult(r) && r.a && r.b
    && r.round <= (stage.type === "playoffs" ? 3 : 5);

  function exportMatchResults(event, readResults) {
    const stages = Object.fromEntries(event.stages.flatMap((stage) => {
      const unique = new Map();
      for (const row of readResults(stage.id) || []) {
        if (!validSharedResult(row, stage)) continue;
        const key = resultIdentity(row);
        if (!unique.has(key)) unique.set(key, cleanResult(row));
      }
      return unique.size ? [[stage.id, [...unique.values()]]] : [];
    }));
    return { kind: RESULTS_KIND, v: RESULTS_VERSION, event: event.id, stages };
  }

  const invalidResultsImport = (error, values = {}) => ({ ok: false, error, values });

  function parseMatchResults(text, event) {
    let data;
    try { data = JSON.parse(text); } catch { return invalidResultsImport("unreadable"); }
    return validateMatchResults(data, event);
  }

  function validateMatchResults(data, event) {
    const fail = invalidResultsImport;
    if (data?.kind !== RESULTS_KIND) return fail("notResults");
    if (data.v !== RESULTS_VERSION) return fail("version");
    if (typeof data.event !== "string" || !data.event) return fail("invalid");
    if (data.event !== event.id) return fail("otherEvent", { other: data.event });
    if (!data.stages || typeof data.stages !== "object" || Array.isArray(data.stages)) return fail("invalid");
    const stages = Object.create(null);
    for (const [id, rows] of Object.entries(data.stages)) {
      const stage = event.stages.find((s) => s.id === id);
      if (!stage) return fail("unknownStage", { stage: id });
      if (!Array.isArray(rows)) return fail("invalidStage", { stage: id });
      const seen = new Set();
      for (const row of rows) {
        if (!validSharedResult(row, stage)) return fail("invalidStage", { stage: id });
        const key = resultIdentity(row);
        if (seen.has(key)) return fail("duplicate", { stage: id });
        seen.add(key);
      }
      if (rows.length) stages[id] = rows.map(cleanResult);
    }
    if (!Object.keys(stages).length) return fail("empty");
    return { ok: true, stages };
  }

  /** Plan an import across all stages before writing, since earlier results can unlock later fixtures. */
  function planMatchResults(event, readResults, incoming, resolveEvent) {
    const current = new Map(), proposed = new Map();
    for (const { id } of event.stages) {
      const saved = readResults(id) || [];
      current.set(id, saved);
      proposed.set(id, incoming[id]?.length ? mergeStageResults(incoming[id], saved) : saved);
    }
    const before = resolveEvent(event, (id) => current.get(id));
    const after = resolveEvent(event, (id) => proposed.get(id));
    const updates = new Map(), report = [];
    const index = (rows) => new Map(rows.filter(isKeyedResult).map((row) => [resultIdentity(row), row]));
    for (const { id } of event.stages) {
      const view = after.get(id);
      const saved = current.get(id);
      // The resolver only marks bundled results official once their fixtures actually exist.
      const official = index(resultsToKeys(view.shippedResults, view.keys));
      const old = index(saved);
      const candidates = incoming[id] || [];
      const inactiveBefore = new Set(before.get(id).inactiveResults.map(resultIdentity));
      const reviewed = new Set(candidates.map(resultIdentity));
      const inactive = view.inactiveResults.filter((row) => {
        const key = resultIdentity(row);
        return reviewed.has(key) || !inactiveBefore.has(key);
      }).length;
      const summary = { id, added: 0, replaced: 0, official: 0, inactive, unchanged: 0 };
      const edits = [];
      for (const row of candidates) {
        const key = resultIdentity(row), local = old.get(key), shipped = official.get(key);
        if (shipped) {
          if (shipped.winner === row.winner) summary.unchanged++;
          else summary.official++;
        } else if (local?.winner === row.winner) summary.unchanged++;
        else {
          summary[local ? "replaced" : "added"]++;
          edits.push(row);
        }
      }
      if (edits.length) updates.set(id, mergeStageResults(edits, saved));
      if (candidates.length || inactive) report.push(summary);
    }
    return { updates, report };
  }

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
  const SWISS_SIZES = [2, 6, 2];
  const isSwissCard = (c) => Array.isArray(c?.slots) && c.slots.length === 3
    && SWISS_SIZES.every((len, i) => Array.isArray(c.slots[i]) && c.slots[i].length <= len);
  const pad = (group, length, empty) => Array.from({ length }, (_, i) => group[i] ?? empty);
  const compactSwiss = (slots) => slots.map((group) => group.filter((key) => typeof key === "string").sort());
  const byTeamName = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  function sortSwissSlots(slots, teams) {
    const label = (i) => teams[i]?.name ?? teams[i]?.key ?? String(i);
    return slots.map((group) => pad(group.filter((i) => i >= 0)
      .sort((a, b) => byTeamName.compare(label(a), label(b)) || a - b), group.length, -1));
  }
  const canonicalCards = (cards) => cards.map((card) => isSwissCard(card) ? { ...card, slots: compactSwiss(card.slots) } : card);
  const toKey = (keys) => (t) => (t >= 0 ? keys[t] ?? null : null);
  const cardsToKeys = (cards, keys) => cards.map((c) => (c.picks
    ? { name: c.name, picks: c.picks.map(toKey(keys)) }
    : { name: c.name, slots: compactSwiss(c.slots.map((s) => s.map(toKey(keys)))) }));
  function cardsFromKeys(cards, keys) {
    const index = Object.fromEntries(keys.map((k, i) => [k, i]));
    const fromKey = (k) => (k != null && Object.hasOwn(index, k) ? index[k] : -1);
    return (cards || []).flatMap((c) => {
      if (isPlayoffCard(c)) return [{ name: String(c.name), picks: c.picks.map(fromKey) }];
      if (isSwissCard(c)) return [{ name: String(c.name), slots: c.slots.map((s, i) => pad(s.map(fromKey), SWISS_SIZES[i], -1)) }];
      return [];
    });
  }

  /** Project keyed cards for the current field. Pass the engine's QUARTERFINALS for playoffs.
   * `held` maps active card objects to inactive { slot, key } picks.
   * Keep the card object when editing/renaming, or explicitly transfer its metadata on replacement.
   */
  function partitionStageCards(saved, keys, playoffs, quarterfinals = []) {
    const index = new Map(keys.map((k, i) => [k, i]));
    const held = new Map();
    const cards = (Array.isArray(saved) ? saved : []).filter(playoffs ? isPlayoffCard : isSwissCard).map((c) => {
      const card = { name: String(c.name) }, inactive = [];
      const project = (key, slot, allowed) => {
        const team = index.get(key);
        if (team !== undefined && (!allowed || allowed.includes(team))) return team;
        if (typeof key === "string") inactive.push({ slot, key });
        return -1;
      };
      if (playoffs) {
        const picks = [];
        const feeders = [[0, 1], [2, 3], [4, 5]];
        for (let slot = 0; slot < 7; slot++) {
          const allowed = slot < 4 ? (quarterfinals[slot] || []) : feeders[slot - 4].map((i) => picks[i]);
          picks[slot] = project(c.picks[slot], slot, allowed);
        }
        card.picks = picks;
      } else {
        card.slots = c.slots.map((group, slot) => pad(group.map((key) => project(key, slot)).filter((team) => team >= 0), SWISS_SIZES[slot], -1));
      }
      if (inactive.length) held.set(card, inactive);
      return card;
    });
    return { cards, held };
  }

  /** Rebuild canonical keyed cards and consume held entries overwritten by edits or removed cards.
   * Swiss active picks take priority over held picks in the same group. Playoffs retain positional
   * slots. Before merging, delete a card's held metadata for a clear-all, or filter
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
      const remaining = inactive.filter(({ slot, key }) => {
        if (saved.picks) {
          if (saved.picks[slot] !== null) return false;
          saved.picks[slot] = key;
        } else {
          if (saved.slots.some((group) => group.includes(key))) return false;
          const group = saved.slots[slot];
          if (group.length >= SWISS_SIZES[slot]) return false;
          group.push(key);
        }
        return true;
      });
      saved.slots?.forEach((group) => group.sort());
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
    const writeStatus = (key, obj) => {
      if (!backend) return "session";
      try {
        // If the backend can't read the existing value, we can't verify it's safe to replace.
        const existing = parse(backend.getItem(key));
        if (existing && existing.v > STORE_VERSION) { store.newerData = true; return "protected"; }
        backend.setItem(key, JSON.stringify({ ...obj, v: STORE_VERSION }));
        return "saved";
      } catch { store.available = false; return "session"; }
    };
    const write = (key, obj) => writeStatus(key, obj) === "saved";

    store.readShared = () => read(SHARED_KEY);
    store.writeShared = (obj) => write(SHARED_KEY, obj);
    store.readEvent = (eventId) => read(eventKey(eventId));
    store.writeEvent = (eventId, obj) => write(eventKey(eventId), obj);
    store.readStage = (eventId, stageId) => read(stageKey(eventId, stageId));
    store.writeStage = (eventId, stageId, obj) => write(stageKey(eventId, stageId),
      Array.isArray(obj.cards) ? { ...obj, cards: canonicalCards(obj.cards) } : obj);
    // An import changes only results; don't normalize existing card data as a side effect.
    store.writeStageResults = (eventId, stageId, saved, results) =>
      writeStatus(stageKey(eventId, stageId), { ...saved, results });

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

    const namedDraftKey = (eventId, stageId) => `${bracketDraftKey(eventId, stageId)}:named`;
    const unreadableLibrary = Symbol();
    const namedDrafts = (drafts) => {
      const seen = new Set();
      return (Array.isArray(drafts) ? drafts : []).flatMap((draft) => {
        if (!draft || typeof draft.id !== "string" || !draft.id || seen.has(draft.id) ||
            typeof draft.name !== "string" || !draft.name.trim() || !Array.isArray(draft.pins)) return [];
        seen.add(draft.id);
        return [{ id: draft.id, name: draft.name.trim().slice(0, 48), pins: draft.pins.filter(isKeyedResult) }];
      });
    };
    store.readNamedDrafts = (eventId, stageId) => {
      const value = read(namedDraftKey(eventId, stageId), unreadableLibrary);
      return value === unreadableLibrary ? null : namedDrafts(value?.drafts);
    };
    store.writeNamedDrafts = (eventId, stageId, drafts) => writeStatus(namedDraftKey(eventId, stageId), { drafts: namedDrafts(drafts) });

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
  // USCG3 packs stable event, stage and team IDs. USCG2 is gzip JSON; USCG1 is plain JSON.

  const CARDS_KIND = "uscg-pickem-cards";
  const LEGACY_SHARE_PREFIX = "USCG1:", SHARE_PREFIX = "USCG2:", PACKED_PREFIX = "USCG3:";
  const MAX_SHARE_SIZE = 256 * 1024;
  const MAX_NAME = 24;

  const toBase64Url = (bytes) => {
    let bin = ""; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const fromBase64Url = (code) => {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((code.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  };

  async function inflateShare(bytes, format) {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader();
    const chunks = [];
    let length = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > MAX_SHARE_SIZE) { await reader.cancel(); throw new Error("Share code is too large"); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const result = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
    return result;
  }

  const NAME_TAGS = ["Card", "Cartela"].flatMap((label) => [..."ABCDEFGH"].map((letter) => `${label} ${letter}`));
  const canZip = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";
  async function zip(bytes, format) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer());
  }

  function shareBook(event) {
    const book = event?.shareCodebook;
    if (!book || !Number.isInteger(book.id) || book.id < 1 || book.id > 127) return null;
    const valid = (list, max) => Array.isArray(list) && list.length <= max && new Set(list).size === list.length && list.every((key) => typeof key === "string");
    return valid(book.teams, 63) && valid(book.stages, 16) ? book : null;
  }

  // M1: 7-bit codebook ID (0 = portable JSON tuples), high bit = deflate.
  // Packed matches are 15 bits each: 2 stage, 3 round (zero-based), 5 winner, 5 loser.
  // These widths are fixed in v1; a stage/team outside their range uses portable JSON.
  const RESULTS_CODE_PREFIX = "M1:";

  function packMatchResults(data, book) {
    const words = [];
    for (const [id, rows] of Object.entries(data.stages)) {
      const stage = book.stages.indexOf(id);
      if (stage < 0 || stage > 3) return null;
      for (const { round, a, b, winner } of rows) {
        const win = book.teams.indexOf(winner), lose = book.teams.indexOf(winner === a ? b : a);
        if (win < 0 || win > 31 || lose < 0 || lose > 31) return null;
        words.push((stage << 13) | ((round - 1) << 10) | (win << 5) | lose);
      }
    }
    words.sort((a, b) => a - b);
    const bytes = [];
    let bits = 0, size = 0;
    for (const word of words) {
      bits |= word << size; size += 15;
      while (size >= 8) { bytes.push(bits & 255); bits >>>= 8; size -= 8; }
    }
    if (size) bytes.push(bits);
    return Uint8Array.from(bytes);
  }

  function unpackMatchResults(bytes, event, book) {
    const count = Math.floor(bytes.length * 8 / 15);
    if (Math.ceil(count * 15 / 8) !== bytes.length) throw new Error("Invalid result code length");
    const stages = Object.create(null);
    let bits = 0, size = 0, cursor = 0;
    for (let i = 0; i < count; i++) {
      while (size < 15) { bits |= bytes[cursor++] << size; size += 8; }
      const word = bits & 32767;
      bits >>>= 15; size -= 15;
      const id = book.stages[word >> 13], round = ((word >> 10) & 7) + 1;
      const winner = book.teams[(word >> 5) & 31], loser = book.teams[word & 31];
      if (!id || !winner || !loser) throw new Error("Unknown packed result ID");
      (stages[id] ||= []).push({ round, a: winner, b: loser, winner });
    }
    if (bits) throw new Error("Invalid result code padding");
    return { kind: RESULTS_KIND, v: RESULTS_VERSION, event: event.id, stages };
  }

  function packPortableResults(eventId, stages) {
    return new TextEncoder().encode(JSON.stringify([eventId, Object.entries(stages).map(([id, rows]) =>
      [id, ...rows.map(({ round, a, b, winner }) => [round, winner, winner === a ? b : a])])]));
  }

  function unpackPortableResults(bytes) {
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!Array.isArray(data) || data.length !== 2 || !Array.isArray(data[1])) throw new Error("Invalid portable results");
    const [event, groups] = data, stages = Object.create(null);
    for (const group of groups) {
      const id = group?.[0];
      if (!Array.isArray(group) || typeof id !== "string" || group.length < 2 || Object.hasOwn(stages, id)) {
        throw new Error("Invalid portable results stage");
      }
      stages[id] = group.slice(1).map((row) => {
        if (!Array.isArray(row) || row.length !== 3) throw new Error("Invalid portable result row");
        const [round, winner, loser] = row;
        return { round, a: winner, b: loser, winner };
      });
    }
    return { kind: RESULTS_KIND, v: RESULTS_VERSION, event, stages };
  }

  async function toMatchResultsCode(data, event) {
    const parsed = validateMatchResults(data, event);
    if (!parsed.ok) return null;
    const book = shareBook(event);
    const packed = book && packMatchResults(parsed, book);
    let header = packed ? book.id : 0;
    let payload = packed || packPortableResults(data.event, parsed.stages);
    if (payload.length > MAX_SHARE_SIZE) return null;
    if (canZip()) {
      try {
        const compressed = await zip(payload, "deflate");
        if (compressed.length < payload.length) { payload = compressed; header |= 128; }
      } catch { /* The uncompressed form still works. */ }
    }
    const bytes = new Uint8Array(payload.length + 1);
    bytes[0] = header; bytes.set(payload, 1);
    return RESULTS_CODE_PREFIX + toBase64Url(bytes);
  }

  async function parseMatchResultsImport(text, event) {
    const input = text.trim(), fail = invalidResultsImport;
    if (!input.startsWith(RESULTS_CODE_PREFIX)) {
      if (/^M\d+:/.test(input)) return fail("codeVersion");
      if (/^USCG\d+:/.test(input)) return fail("notResults");
      return parseMatchResults(input, event);
    }
    const encoded = input.slice(RESULTS_CODE_PREFIX.length);
    if (encoded.length > Math.ceil((MAX_SHARE_SIZE + 1) * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(encoded)) return fail("codeUnreadable");
    try {
      const bytes = fromBase64Url(encoded), bookId = bytes[0] & 127;
      if (bytes.length < 2 || toBase64Url(bytes) !== encoded) return fail("codeUnreadable");
      const book = shareBook(event);
      if (bookId && bookId !== book?.id) return fail("otherEvent", { other: `#${bookId}` });
      if ((bytes[0] & 128) && typeof DecompressionStream !== "function") return fail("codeCompression");
      const payload = bytes[0] & 128 ? await inflateShare(bytes.subarray(1), "deflate") : bytes.subarray(1);
      if (payload.length > MAX_SHARE_SIZE) return fail("codeUnreadable");
      const data = bookId ? unpackMatchResults(payload, event, book) : unpackPortableResults(payload);
      return validateMatchResults(data, event);
    } catch { return fail("codeUnreadable"); }
  }

  // USCG3: codebook ID (high bit = deflate), then stage index/card count nibbles.
  // Each card has a name tag, Swiss group counts if applicable, and 6-bit team IDs (0 = empty playoff slot).
  function packCards(obj, event, book) {
    if (event.id !== obj.event) return null;
    const out = [], enc = new TextEncoder();
    const teamIds = new Map(book.teams.map((key, i) => [key, i + 1]));
    const stages = Object.entries(obj.stages).map(([id, cards]) => [book.stages.indexOf(id), cards]).sort((a, b) => a[0] - b[0]);
    for (const [stageIndex, cards] of stages) {
      const stage = event.stages.find((st) => st.id === book.stages[stageIndex]);
      if (!stage || !cards.length || cards.length > 8) return null;
      out.push((stageIndex << 4) | cards.length);
      for (const card of cards) {
        let picks;
        if (stage.type === "playoffs" && isPlayoffCard(card)) picks = card.picks;
        else if (stage.type === "swiss" && isSwissCard(card)) picks = compactSwiss(card.slots);
        else return null;
        const tag = NAME_TAGS.indexOf(card.name);
        if (tag >= 0) out.push(tag);
        else {
          const name = enc.encode(String(card.name));
          if (name.length > 255 - NAME_TAGS.length) return null;
          out.push(NAME_TAGS.length + name.length, ...name);
        }
        if (stage.type === "swiss") {
          out.push((picks[0].length << 5) | (picks[1].length << 2) | picks[2].length);
          picks = picks.flat();
        }
        let bits = 0, size = 0;
        for (const key of picks) {
          const id = key == null ? 0 : teamIds.get(key);
          if (id == null) return null;
          bits |= id << size; size += 6;
          if (size >= 8) { out.push(bits & 255); bits >>>= 8; size -= 8; }
        }
        if (size) out.push(bits);
      }
    }
    return Uint8Array.from(out);
  }

  function unpackCards(bytes, event, book) {
    let cursor = 0;
    const read = () => {
      if (cursor >= bytes.length) throw new Error("Truncated share code");
      return bytes[cursor++];
    };
    const dec = new TextDecoder("utf-8", { fatal: true });
    const stages = Object.create(null);
    while (cursor < bytes.length) {
      const header = read(), count = header & 15;
      const id = book.stages[header >> 4], stage = event.stages.find((st) => st.id === id);
      if (!stage || !count || count > 8 || stages[id]) throw new Error("Invalid stage");
      const playoffs = stage.type === "playoffs";
      stages[id] = Array.from({ length: count }, () => {
        const tag = read();
        let name = NAME_TAGS[tag];
        if (name === undefined) {
          const end = cursor + tag - NAME_TAGS.length;
          if (end > bytes.length) throw new Error("Truncated card name");
          name = dec.decode(bytes.subarray(cursor, end)); cursor = end;
        }
        const counts = playoffs ? [7] : (() => { const n = read(); return [n >> 5, (n >> 2) & 7, n & 3]; })();
        if (!playoffs && counts.some((n, i) => n > SWISS_SIZES[i])) throw new Error("Invalid Swiss group");
        let bits = 0, size = 0;
        const groups = counts.map((n) => Array.from({ length: n }, () => {
          if (size < 6) { bits |= read() << size; size += 8; }
          const index = bits & 63; bits >>>= 6; size -= 6;
          if (index === 0 && playoffs) return null;
          const key = book.teams[index - 1];
          if (!key) throw new Error("Invalid team");
          return key;
        }));
        if (bits) throw new Error("Invalid padding");
        return playoffs ? { name, picks: groups[0] } : { name, slots: groups };
      });
    }
    return { kind: CARDS_KIND, event: event.id, stages };
  }

  /** Builds the export object from cards stored by team key, keeping only stages that have cards. */
  function exportCards(event, cardsByStage, now = new Date()) {
    const stages = {};
    for (const st of event.stages) if (cardsByStage[st.id]?.length) {
      // Keep downloaded JSON readable by older versions, including the Swiss padding they expect.
      stages[st.id] = canonicalCards(cardsByStage[st.id]).map((card) => isSwissCard(card)
        ? { ...card, slots: card.slots.map((group, i) => pad(group, SWISS_SIZES[i], null)) } : card);
    }
    return { kind: CARDS_KIND, version: 1, event: event.id, eventName: event.name, exported: now.toISOString(), stages };
  }
  async function toShareCode(obj, event) {
    const book = shareBook(event), packed = book && packCards(obj, event, book);
    if (packed) {
      let payload = packed, header = book.id;
      if (canZip()) {
        try {
          const compressed = await zip(packed, "deflate");
          if (compressed.length < packed.length) { payload = compressed; header |= 128; }
        } catch { /* The uncompressed packed format does not need a stream. */ }
      }
      const bytes = new Uint8Array(payload.length + 1);
      bytes[0] = header; bytes.set(payload, 1);
      return PACKED_PREFIX + toBase64Url(bytes);
    }
    const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
    const legacy = () => LEGACY_SHARE_PREFIX + toBase64Url(encode(obj));
    if (!canZip()) return legacy();
    const stages = Object.fromEntries(Object.entries(obj.stages).map(([id, cards]) => [id, canonicalCards(cards)]));
    const bytes = encode({ kind: CARDS_KIND, version: 2, event: obj.event, eventName: obj.eventName, stages });
    try {
      return SHARE_PREFIX + toBase64Url(await zip(bytes, "gzip"));
    } catch { return legacy(); }
  }

  /**
   * Reads a cards file or share code for an event. Teams not in a stage become empty picks (with a warning);
   * unknown stages and malformed cards are skipped. Returns { ok, stages, count, warnings } or { ok: false, error, values }.
   * Errors and warnings are codes for the UI to word: errors "empty", "unreadable", "notCards", "otherEvent" ({ other }),
   * "noCards"; warnings { code: "unknownStage" | "unknownTeam" | "malformed", values: { stage, team? } }.
   */
  async function parseCardsImport(text, event) {
    let obj;
    const fail = (error, values = {}) => ({ ok: false, error, values });
    try {
      const t = String(text || "").trim();
      if (!t) return fail("empty");
      if (t.length > MAX_SHARE_SIZE * 2) return fail("unreadable");
      const dec = new TextDecoder("utf-8", { fatal: true });
      if (t.startsWith(PACKED_PREFIX)) {
        const bytes = fromBase64Url(t.slice(PACKED_PREFIX.length)), book = shareBook(event);
        if (bytes.length < 2 || !(bytes[0] & 127)) return fail("unreadable");
        if (book?.id !== (bytes[0] & 127)) return fail("otherEvent", { other: `#${bytes[0] & 127}` });
        const payload = bytes.subarray(1);
        obj = unpackCards(bytes[0] & 128 ? await inflateShare(payload, "deflate") : payload, event, book);
      } else {
        const json = t.startsWith(SHARE_PREFIX) ? dec.decode(await inflateShare(fromBase64Url(t.slice(SHARE_PREFIX.length)), "gzip"))
          : t.startsWith(LEGACY_SHARE_PREFIX) ? dec.decode(fromBase64Url(t.slice(LEGACY_SHARE_PREFIX.length))) : t;
        obj = JSON.parse(json);
      }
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
        if (stage.type === "playoffs" && isPlayoffCard(c)) out.push({ name, picks: c.picks.map(clean) });
        else if (stage.type === "swiss" && isSwissCard(c)) {
          const seen = new Set();
          out.push({ name, slots: compactSwiss(c.slots.map((slot) => slot.map((k) => { const v = clean(k); if (v && seen.has(v)) return null; if (v) seen.add(v); return v; }))) });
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
    exportMatchResults, parseMatchResults, planMatchResults, toMatchResultsCode, parseMatchResultsImport,
    cardsToKeys, cardsFromKeys, partitionStageCards, mergeStageCards, sortSwissSlots,
  };
});
