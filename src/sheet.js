// Chord sheets (round 17, pure, runs in Node): a sheet is a song of kind 'sheet' holding chords drawn on a fretboard.
//
// SheetChord = { id, name, nameAuto, frets: [6 x 'x' | 0..15] from the low E string, RELATIVE TO THE CAPO (0 = open string = the
// capo itself, 1 = the first fret above the capo: the same numbers as in a tab), fingers: [6 x null | 1..4], barre: null | { fret,
// from, to } }. The notes that sound are tuning + capo + fret. Every operation returns a new object.

import { createSong, SHEET_TUNING, normalizeSheetParts, SHEET_PART_NAME_MAX } from './model.js';
import { identifyChord, chordNoteName } from './chordrec.js';
import { getChordShapes, defaultFingers } from './chords-db.js';
import { parseChord } from './chord.js';
import { transposeChord } from './transpose.js';
import { strumNotes } from './strum.js';

export const SHEET_MAX_FRET = 15;
export const SHEET_STRINGS = 6;

let sheetIdCounter = 0;
export function sheetId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
  sheetIdCounter++;
  return 'ch-' + Date.now().toString(36) + '-' + sheetIdCounter + '-' + Math.random().toString(36).slice(2, 8);
}

export function createSheet({ title = 'Nuova scheda', capo = 0 } = {}) {
  return createSong({
    kind: 'sheet',
    title,
    sheet: { capo, tuning: SHEET_TUNING.slice(), chords: [], fretBase: 'capo', parts: [{ id: sheetId(), name: '', chordIds: [] }] },
  });
}

const sameDeep = (v) => JSON.parse(JSON.stringify(v));

// The recogniser name of the notes with the given capo ('' when fewer than two notes sound: a single note is named by chordLabel).
function autoName(c, capo = 0) {
  const midi = chordMidi(c, capo);
  const r = midi.length >= 2 ? identifyChord(midi) : null;
  return r ? r.name : '';
}

// Makes the barre consistent with the frets (a note that breaks it drops it) and refreshes the stored auto name.
function finish(c) {
  const out = { ...c, frets: c.frets.slice(), fingers: c.fingers.slice(), barre: c.barre ? { ...c.barre } : null };
  if (out.barre) {
    const b = out.barre;
    let ok = b.from < b.to && b.fret >= 1;
    const at = [];
    for (let i = b.from; ok && i <= b.to; i++) {
      const f = out.frets[i];
      if (f === 'x' || f < b.fret) ok = false;
      else if (f === b.fret) at.push(i);
    }
    if (ok && at.length >= 2) {
      b.from = at[0];
      b.to = at[at.length - 1];
      for (const i of at) out.fingers[i] = 1;
    } else out.barre = null;
  }
  if (out.nameAuto) out.name = autoName(out); // the name of the fingering without the capo, a cache: the card asks chordLabel with the capo
  return out;
}

export function emptyChord() {
  return finish({ id: sheetId(), name: '', nameAuto: true, fingersManual: false, frets: [0, 0, 0, 0, 0, 0], fingers: [null, null, null, null, null, null], barre: null });
}

// A chord from plain frets: fingers from the table (or the given ones) and the barre if given.
export function chordFromFrets(frets, { fingers = null, barre = null, name = null } = {}) {
  const f = frets.slice(0, 6);
  while (f.length < 6) f.push(0);
  const fg = fingers ? fingers.slice(0, 6) : (defaultFingers({ frets: f, barres: barre ? [barre] : [] }) || f.map(() => null));
  while (fg.length < 6) fg.push(null);
  const c = { id: sheetId(), name: name || '', nameAuto: true, fingersManual: !!fingers, frets: f, fingers: fg.map((x, i) => (f[i] === 'x' || f[i] === 0 ? null : x)), barre: barre ? { ...barre } : null };
  const made = finish(c);
  if (name && made.name !== name) return { ...made, name, nameAuto: false };
  return made;
}

const inBarre = (c, s) => !!c.barre && s >= c.barre.from && s <= c.barre.to;

// Removes the barre; its strings go back to open (the higher notes on them stay).
export function clearBarre(chord) {
  const c = finish(chord);
  const b = c.barre;
  if (!b) return c;
  for (let i = b.from; i <= b.to; i++) {
    if (c.frets[i] === b.fret) { c.frets[i] = 0; c.fingers[i] = null; }
  }
  c.barre = null;
  return finish(c);
}

// Takes the barre away but keeps its notes as single fingers (the numbers are recomputed by the caller).
function releaseBarre(chord) {
  const c = finish(chord);
  const b = c.barre;
  if (!b) return c;
  for (let i = b.from; i <= b.to; i++) if (c.frets[i] === b.fret) c.fingers[i] = null;
  c.barre = null;
  return finish(c);
}

// Tap on a cell. Empty cell: a finger (replacing the one of that string). On a finger: the number goes 1-2-3-4, then it is freed.
export function toggleDot(chord, string, fret) {
  let c = finish(chord);
  if (!(string >= 0 && string < SHEET_STRINGS) || !(fret >= 1 && fret <= SHEET_MAX_FRET)) return c;
  if (c.barre && inBarre(c, string)) {
    if (fret === c.barre.fret) return clearBarre(c); // tapping the barre takes it away
    if (fret < c.barre.fret) c = clearBarre(c);
  }
  if (c.frets[string] === fret) {
    const n = c.fingers[string];
    c.fingersManual = true; // the player chose a number: it is not recomputed any more
    if (n && n < 4) c.fingers[string] = n + 1;
    else if (c.barre && inBarre(c, string)) { c.frets[string] = c.barre.fret; c.fingers[string] = 1; } // back under the barre
    else { c.frets[string] = 0; c.fingers[string] = null; }
    return finish(c);
  }
  c.frets[string] = fret;
  c.fingers[string] = null;
  const proposal = defaultFingers({ frets: c.frets, barres: c.barre ? [c.barre] : [] });
  if (c.fingersManual) c.fingers[string] = proposal && proposal[string] ? proposal[string] : 4;
  else for (let i = 0; i < SHEET_STRINGS; i++) c.fingers[i] = proposal ? proposal[i] : i === string ? 4 : c.fingers[i]; // the numbers follow the shape as it grows
  return finish(c);
}

// Tap on the ○/× above the nut: open <-> muted (a finger on the string is taken off and the string is muted).
export function toggleOpen(chord, string) {
  const c = finish(chord);
  if (!(string >= 0 && string < SHEET_STRINGS)) return c;
  c.frets[string] = c.frets[string] === 'x' ? 0 : 'x';
  c.fingers[string] = null;
  return finish(c);
}

// A barre on `fret` over the strings from..to (either order, at least two) with finger 1. Higher notes already there stay.
// A barre that was already there is replaced: its notes outside the new one (or above it) stay as single fingers, nothing is lost silently.
export function setBarre(chord, fret, from, to) {
  let c = releaseBarre(chord);
  const a = Math.max(0, Math.min(from, to));
  const b = Math.min(SHEET_STRINGS - 1, Math.max(from, to));
  if (b - a < 1 || !(fret >= 1 && fret <= SHEET_MAX_FRET)) return c;
  for (let i = a; i <= b; i++) {
    if (c.frets[i] === 'x' || c.frets[i] <= fret) { c.frets[i] = fret; c.fingers[i] = 1; }
  }
  c.barre = { fret, from: a, to: b };
  c = finish(c);
  // the other fingers follow the new shape
  const proposal = defaultFingers({ frets: c.frets, barres: c.barre ? [c.barre] : [] });
  if (proposal) for (let i = 0; i < SHEET_STRINGS; i++) if (proposal[i] && !(c.barre && i >= c.barre.from && i <= c.barre.to && c.frets[i] === c.barre.fret)) c.fingers[i] = proposal[i];
  return c;
}

// Typed name ('' = go back to the automatic one).
export function setChordName(chord, text) {
  const t = String(text || '').trim();
  if (!t) return finish({ ...chord, nameAuto: true });
  return { ...finish(chord), name: t, nameAuto: false };
}

// The shape for renderDiagramSvg.
export function chordShape(chord) {
  const frets = chord.frets.slice();
  const played = frets.filter((x) => x !== 'x');
  const pos = played.filter((x) => x > 0);
  let baseFret = 1;
  if (pos.length && !played.includes(0)) {
    const low = Math.min(...pos);
    baseFret = Math.max(...pos) <= 5 && low === 1 ? 1 : low;
  }
  if (pos.length && played.includes(0) && Math.max(...pos) > 5) baseFret = Math.min(...pos); // open strings far from the nut: show where the fingers are
  return { frets, baseFret, barres: chord.barre ? [{ ...chord.barre }] : [], fingers: chord.fingers.slice() };
}

// [{ string, midi }] of the strings that sound (low string first); the capo raises everything, open strings included.
export function chordNotes(chord, capo = 0, tuning = SHEET_TUNING) {
  const out = [];
  chord.frets.forEach((f, i) => { if (f !== 'x') out.push({ string: i, midi: tuning[i] + capo + f }); });
  return out;
}

export function chordMidi(chord, capo = 0, tuning = SHEET_TUNING) {
  return chordNotes(chord, capo, tuning).map((n) => n.midi);
}

// The names of a chord: { sounds: the chord that really sounds (strings + capo + frets), shape: the name of the fingering without the
// capo, '?' when nothing sounds }.
export function chordNames(chord, capo = 0) {
  const shape = soundName(chord, 0);
  return { shape, sounds: capo > 0 ? soundName(chord, capo) : shape };
}

// The name of what sounds: the recogniser for two or more notes, the note for one ("Nota E"), '?' when the strings are all muted.
function soundName(chord, capo) {
  const midi = chordMidi(chord, capo);
  if (!midi.length) return '?';
  if (midi.length === 1) return 'Nota ' + chordNoteName(midi[0]);
  const r = identifyChord(midi);
  return r ? r.name : '?';
}

// What the card shows: `name` is the chord that really sounds, `shape` the name of the fingering without the capo ("forma di C"; only
// with a capo, and only when it differs from `name`, else null). A typed name is the name of the shape (as in a chart written for
// the capo), so with a capo the main name is that one moved up by the capo; a typed name that is not a chord name stays as typed.
// `interval` is set for two-note chords ("quinta giusta").
export function chordLabel(chord, capo = 0) {
  const auto = chord.nameAuto || !chord.name;
  const sounds = soundName(chord, capo);
  let name = sounds;
  let shape = null;
  if (auto) {
    if (capo > 0) shape = soundName(chord, 0);
  } else {
    name = chord.name;
    if (capo > 0) {
      shape = chord.name;
      if (parseChord(chord.name)) name = transposeChord(chord.name, capo, { preferFlats: true });
    }
  }
  if (shape === '?' || shape === name) shape = null;
  const midi = chordMidi(chord, capo);
  const r = auto && midi.length === 2 ? identifyChord(midi) : null;
  return { name, shape, interval: r && r.interval ? r.interval : null };
}

const SHEET_ROOTS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const SHEET_SUS = ['Dsus4', 'Asus4', 'Esus4', 'Csus4', 'Gsus4', 'Dsus2', 'Asus2', 'Csus2', 'Esus2', 'Gsus2'];
const SHEET_QUALITIES = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', 'aug', '6', 'add9', '9'];
export const SHEET_COMMON = ['C', 'G', 'D', 'A', 'E', 'F', 'Am', 'Em', 'Dm', 'Bm', 'C7', 'G7'];

function normalizeQuery(q) {
  const t = String(q || '').trim().replace(/\s+/g, '');
  if (!t) return '';
  const n = t[0].toUpperCase() + t.slice(1);
  const big = /^([A-G][#b]?)M$/.exec(n); // "AM" is typed with the shift still down: it means Am
  return big ? big[1] + 'm' : n;
}

// Up to `max` close names for a query that names nothing: the chips of the same root, else the common ones.
export function nearbyChords(query, max = 3) {
  const near = chordSuggestions(query, max).slice(0, max);
  if (near.length >= max) return near;
  const root = (/^[A-Ga-g][#b]?/.exec(String(query || '').trim()) || [''])[0];
  const more = (root ? chordSuggestions(root[0].toUpperCase() + root.slice(1), 12) : []).concat(SHEET_COMMON);
  for (const n of more) if (near.length < max && !near.includes(n)) near.push(n);
  return near;
}

// Chord names to offer while typing: the usual ones for an empty query, else the names that start with it.
export function chordSuggestions(query, max = 12) {
  const q = normalizeQuery(query);
  if (!q) return SHEET_COMMON.slice();
  if (/^sus[24]?$/i.test(q)) return SHEET_SUS.filter((n) => n.toLowerCase().endsWith(q.toLowerCase().slice(3)) || q.length === 3).slice(0, max);
  const qRoot = (/^[A-G][#b]?/.exec(q) || [''])[0];
  const out = [];
  for (const r of SHEET_ROOTS) for (const ql of SHEET_QUALITIES) {
    const n = r + ql;
    if (n.startsWith(q) && getChordShapes(n).length) out.push({ n, rank: n === q ? 0 : r === qRoot ? 1 : 2 });
  }
  out.sort((a, b) => a.rank - b.rank);
  return out.slice(0, max).map((x) => x.n);
}

// Ready chords for a name: every known shape (open, barre, other positions), best first.
export function presetChords(query) {
  const q = normalizeQuery(query);
  if (!q) return [];
  const parsed = parseChord(q);
  if (!parsed) return [];
  const name = parsed.root + parsed.quality + (parsed.bass ? '/' + parsed.bass : '');
  return getChordShapes(q).map((shape) => {
    const barre = shape.barres && shape.barres[0] ? shape.barres[0] : null;
    const fingers = shape.fingers || defaultFingers(shape) || null;
    return { name, chord: chordFromFrets(shape.frets, { fingers, barre, name }) };
  });
}

// Notes for samplevoice.play: a down strum from the low string up (shared with the tabs and the own songs, see strum.js).
// `midi`: numbers (string = position) or { string, midi }.
export function strumPlan(midi, { startSec = 0, durSec = 2.5, vel = 0.8, bpm = 100, dir = 'D' } = {}) {
  const byString = [null, null, null, null, null, null];
  midi.forEach((m, i) => {
    const string = typeof m === 'number' ? i : m.string;
    byString[string] = typeof m === 'number' ? m : m.midi;
  });
  return strumNotes(byString, { startSec, durSec, vel, bpm, dir });
}

// ---- operations on the song (new object each time) ----
// Parts (round 21): see normalizeSheetParts in model.js. `chords` is always the parts one after the other, so the index based
// operations keep working; a sheet that was never migrated is read through `sheetParts`.

const clean = (song) => (song.sheet.parts && song.sheet.parts.every((p) => Array.isArray(p.chordIds)) ? song : { ...song, sheet: normalizeSheetParts(song.sheet) });
const withParts = (song, parts) => ({ ...song, sheet: normalizeSheetParts({ ...song.sheet, parts }) });
const cloneParts = (song) => song.sheet.parts.map((p) => ({ ...p, chordIds: p.chordIds.slice() }));

// The parts of the sheet (an older sheet reads as one unnamed part holding every chord).
export function sheetParts(song) {
  return clean(song).sheet.parts;
}

export function partOfChord(song, chordId) {
  return sheetParts(song).find((p) => p.chordIds.includes(chordId)) || null;
}

// `where`: an index in the whole list (older callers) or { partId, index } (index inside the part); default: the end of the last part.
// Returns { song, chordId }.
export function addChordWithId(song, chord, where) {
  const sg = clean(song);
  const parts = cloneParts(sg);
  const id = sheetId();
  let part;
  let at;
  if (typeof where === 'number') {
    const flat = Math.min(sg.sheet.chords.length, Math.max(0, where));
    let seen = 0;
    part = parts[parts.length - 1];
    at = part.chordIds.length;
    for (const p of parts) {
      if (flat <= seen + p.chordIds.length) { part = p; at = flat - seen; break; }
      seen += p.chordIds.length;
    }
  } else {
    part = (where && where.partId && parts.find((p) => p.id === where.partId)) || parts[parts.length - 1];
    at = where && Number.isInteger(where.index) ? Math.min(part.chordIds.length, Math.max(0, where.index)) : part.chordIds.length;
  }
  part.chordIds.splice(at, 0, id);
  const chords = sg.sheet.chords.concat([{ ...sameDeep(chord), id }]);
  return { song: withParts({ ...sg, sheet: { ...sg.sheet, chords } }, parts), chordId: id };
}

export function addChord(song, chord, where) {
  return addChordWithId(song, chord, where === undefined ? { } : where).song;
}

// Replaces the chord at `index`, keeping its id.
export function updateChord(song, index, chord) {
  const sg = clean(song);
  const list = sg.sheet.chords.slice();
  if (!list[index]) return song;
  list[index] = { ...sameDeep(chord), id: list[index].id };
  return { ...sg, sheet: { ...sg.sheet, chords: list } };
}

// Moves a chord inside its own part (flat indexes); a target in another part does nothing: use moveChordToPart for that.
export function moveChord(song, from, to) {
  const sg = clean(song);
  const n = sg.sheet.chords.length;
  if (from === to || from < 0 || from >= n || to < 0 || to >= n) return song;
  const id = sg.sheet.chords[from].id;
  const parts = cloneParts(sg);
  const p = parts.find((x) => x.chordIds.includes(id));
  const start = parts.slice(0, parts.indexOf(p)).reduce((a, x) => a + x.chordIds.length, 0);
  if (to < start || to >= start + p.chordIds.length) return song;
  p.chordIds.splice(from - start, 1);
  p.chordIds.splice(to - start, 0, id);
  return withParts(sg, parts);
}

export function duplicateChord(song, index) {
  const c = clean(song).sheet.chords[index];
  if (!c) return song;
  const p = partOfChord(song, c.id);
  return addChord(song, c, { partId: p.id, index: p.chordIds.indexOf(c.id) + 1 });
}

export function removeChord(song, index) {
  const sg = clean(song);
  const c = sg.sheet.chords[index];
  if (!c) return song;
  const parts = cloneParts(sg).map((p) => ({ ...p, chordIds: p.chordIds.filter((id) => id !== c.id) }));
  return withParts({ ...sg, sheet: { ...sg.sheet, chords: sg.sheet.chords.filter((x) => x.id !== c.id) } }, parts);
}

// Moves a chord to another part (or inside the same one), at `index` of that part (default: the end).
export function moveChordToPart(song, chordId, partId, index) {
  const sg = clean(song);
  const parts = cloneParts(sg);
  const target = parts.find((p) => p.id === partId);
  if (!target || !sg.sheet.chords.some((c) => c.id === chordId)) return song;
  for (const p of parts) p.chordIds = p.chordIds.filter((id) => id !== chordId);
  const at = Number.isInteger(index) ? Math.min(target.chordIds.length, Math.max(0, index)) : target.chordIds.length;
  target.chordIds.splice(at, 0, chordId);
  return withParts(sg, parts);
}

// A copy of the chord (new id) in `partId`, at `index` (default: the end).
export function copyChordToPart(song, chordId, partId, index) {
  const sg = clean(song);
  const c = sg.sheet.chords.find((x) => x.id === chordId);
  if (!c || !sg.sheet.parts.some((p) => p.id === partId)) return song;
  return addChord(sg, c, { partId, index });
}

// Returns { song, partId }; the new part goes after the last one.
export function addPart(song, name = '') {
  const sg = clean(song);
  const parts = cloneParts(sg);
  const part = { id: sheetId(), name: String(name || '').trim().slice(0, SHEET_PART_NAME_MAX), chordIds: [] };
  parts.push(part);
  return { song: withParts(sg, parts), partId: part.id };
}

export function renamePart(song, partId, name) {
  const sg = clean(song);
  if (!sg.sheet.parts.some((p) => p.id === partId)) return song;
  return withParts(sg, cloneParts(sg).map((p) => (p.id === partId ? { ...p, name: String(name || '').trim().slice(0, SHEET_PART_NAME_MAX) } : p)));
}

// Opens or closes a part in the view (not an edit of the chords).
export function setPartCollapsed(song, partId, collapsed) {
  const sg = clean(song);
  return withParts(sg, cloneParts(sg).map((p) => {
    if (p.id !== partId) return p;
    const { collapsed: _c, ...rest } = p;
    return collapsed ? { ...rest, collapsed: true } : rest;
  }));
}

// The chords of the part go away with it; the last remaining part is only emptied (a sheet always has a part).
export function removePart(song, partId) {
  const sg = clean(song);
  const part = sg.sheet.parts.find((p) => p.id === partId);
  if (!part) return song;
  const gone = new Set(part.chordIds);
  const chords = sg.sheet.chords.filter((c) => !gone.has(c.id));
  const parts = sg.sheet.parts.length > 1 ? cloneParts(sg).filter((p) => p.id !== partId) : [{ id: part.id, name: '', chordIds: [] }];
  return withParts({ ...sg, sheet: { ...sg.sheet, chords } }, parts);
}

export function movePart(song, from, to) {
  const sg = clean(song);
  const n = sg.sheet.parts.length;
  if (from === to || from < 0 || from >= n || to < 0 || to >= n) return song;
  const parts = cloneParts(sg);
  const [p] = parts.splice(from, 1);
  parts.splice(to, 0, p);
  return withParts(sg, parts);
}

// A copy of the part right after it, with copies of its chords (new ids). Returns { song, partId }.
export function duplicatePart(song, partId) {
  const sg = clean(song);
  const idx = sg.sheet.parts.findIndex((p) => p.id === partId);
  if (idx < 0) return { song, partId: null };
  const src = sg.sheet.parts[idx];
  const byId = new Map(sg.sheet.chords.map((c) => [c.id, c]));
  const copies = src.chordIds.map((id) => ({ ...sameDeep(byId.get(id)), id: sheetId() }));
  const parts = cloneParts(sg);
  const copy = { id: sheetId(), name: src.name ? src.name + ' 2' : '', chordIds: copies.map((c) => c.id) };
  parts.splice(idx + 1, 0, copy);
  return { song: withParts({ ...sg, sheet: { ...sg.sheet, chords: sg.sheet.chords.concat(copies) } }, parts), partId: copy.id };
}

export const SHEET_COLS_MIN = 2;
export const SHEET_COLS_MAX = 6;
export const SHEET_COLS_DEFAULT = 2;
// Cards per row on a phone (2..6), saved with the sheet; wider screens show a few more.
export const sheetCols = (song) => {
  const n = song && song.sheet ? song.sheet.cols : undefined;
  return Number.isInteger(n) && n >= SHEET_COLS_MIN && n <= SHEET_COLS_MAX ? n : SHEET_COLS_DEFAULT;
};
export function setSheetCols(song, n) {
  return { ...song, sheet: { ...song.sheet, cols: Math.min(SHEET_COLS_MAX, Math.max(SHEET_COLS_MIN, Math.round(n) || SHEET_COLS_DEFAULT)) } };
}

export function setSheetCapo(song, capo) {
  return { ...song, sheet: { ...song.sheet, capo: Math.min(12, Math.max(0, capo)) } };
}

// The line of the library row of a sheet: "Scheda accordi · 3 accordi · capo 2°".
export function sheetLibraryMeta(entry) {
  const n = entry.chordCount || 0;
  const parts = ['Scheda accordi', n === 0 ? 'vuota' : n === 1 ? '1 accordo' : n + ' accordi'];
  if (entry.capo > 0) parts.push('capo ' + entry.capo + '°');
  return parts.join(' · ');
}
