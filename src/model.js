// Song model: creation, validation, migration and small helpers (pure).

import { estimateSongDurations } from './durations.js';
import { normalizeAlignment } from './alignment.js';

// 4: songs have a `kind` ('chords' | 'tab'); tab songs carry `tab` (see tab.js)
export const SONG_SCHEMA_VERSION = 4;
export const DEFAULT_BPM = 80;

function modelUuid() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function createSong(partial = {}) {
  const now = new Date().toISOString();
  return {
    schemaVersion: SONG_SCHEMA_VERSION,
    kind: 'chords',
    id: modelUuid(),
    title: '',
    artist: '',
    difficulty: null,
    tuning: null,
    capo: 0,
    key: null,
    bpm: null,
    timeSignature: [4, 4],
    strumming: [],
    chords: [],
    sections: [],
    transpose: 0,
    timingSource: 'default',
    view: { fontScale: 1, theme: 'dark', collapseRepeats: true, beatsPerChord: 4, durationMode: 'estimated', bpmScope: 'all', showShapes: false },
    source: { fileName: '', importedAt: now },
    importInfo: { method: 'spans', warnings: [] },
    updatedAt: now,
    audio: null,
    ...partial,
  };
}

// ---- chord sheets (kind 'sheet', round 17): { capo, tuning, sound?, chords: [{ id, name, nameAuto, frets, fingers, barre }] } ----

export const SHEET_TUNING = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4

// Errors (Italian) of the `sheet` field of a song of kind 'sheet'.
export function validateSheetData(sh) {
  if (sh === null || typeof sh !== 'object' || Array.isArray(sh)) return ['scheda accordi non valida'];
  const errors = [];
  if (!(Number.isInteger(sh.capo) && sh.capo >= 0 && sh.capo <= 12)) errors.push('capo della scheda non valido (intero tra 0 e 12)');
  if (!Array.isArray(sh.chords)) errors.push('gli accordi della scheda devono essere un elenco');
  else {
    sh.chords.forEach((c, i) => {
      const ok = c && typeof c === 'object' && Array.isArray(c.frets) && c.frets.length === 6 && c.frets.every((f) => f === 'x' || (Number.isInteger(f) && f >= 0 && f <= 24));
      if (!ok) errors.push(`accordo ${i + 1} della scheda non valido`);
    });
  }
  return errors;
}

// Round 19: the frets of a chord are relative to the capo (0 = open string = the capo). Sheets saved before that may hold the frets
// the player tapped on a neck numbered from the nut, i.e. "absolute" ones (capo 9, a finger at 10 meaning relative 1). Such a chord is
// recognised when every fretted note lies above the capo and the shape cannot be read as a relative one: it has an open string
// (open strings together with a first finger beyond the 3rd are not a hand position) or starts at the 8th fret or higher.
// Only capos from the 4th are looked at: below it the two readings of a shape are too often both plausible.
export const SHEET_ABS_MIN_CAPO = 4;
export function looksAbsolute(frets, capo) {
  if (!(capo >= SHEET_ABS_MIN_CAPO)) return false;
  const fretted = frets.filter((f) => f !== 'x' && f > 0);
  if (!fretted.length) return false;
  const low = Math.min(...fretted);
  if (!(low > capo)) return false;
  return frets.includes(0) || low >= 8;
}

// Round 21: the parts of a sheet (Strofa, Ritornello...): sheet.parts = [{ id, name, chordIds, collapsed? }]. Every chord belongs to exactly
// one part and the flat list `chords` is the parts one after the other. A sheet without parts (older) gets one unnamed part with all its
// chords, which looks exactly like the sheet did before. Broken data is repaired: unknown or repeated ids dropped, orphan chords go to the
// last part, repeated part ids renamed. Returns a new sheet object (pure).
export const SHEET_PART_NAME_MAX = 40;
export function normalizeSheetParts(sh) {
  const byId = new Map(sh.chords.map((c) => [c.id, c]));
  const used = new Set();
  const partIds = new Set();
  const parts = [];
  for (const p of Array.isArray(sh.parts) ? sh.parts : []) {
    if (!p || typeof p !== 'object') continue;
    const chordIds = [];
    for (const id of Array.isArray(p.chordIds) ? p.chordIds : []) if (byId.has(id) && !used.has(id)) { used.add(id); chordIds.push(id); }
    const id = typeof p.id === 'string' && p.id && !partIds.has(p.id) ? p.id : modelUuid();
    partIds.add(id);
    const part = { id, name: typeof p.name === 'string' ? p.name.trim().slice(0, SHEET_PART_NAME_MAX) : '', chordIds };
    if (p.collapsed === true) part.collapsed = true;
    parts.push(part);
  }
  if (!parts.length) parts.push({ id: modelUuid(), name: '', chordIds: [] });
  const last = parts[parts.length - 1];
  for (const c of sh.chords) if (!used.has(c.id)) { used.add(c.id); last.chordIds.push(c.id); }
  return { ...sh, parts, chords: parts.flatMap((p) => p.chordIds.map((id) => byId.get(id))) };
}

// Repairs a half written sheet so that it always loads (pure). Sheets without `fretBase: 'capo'` get their absolute chords converted.
export function normalizeSheetData(sh) {
  const src = sh && typeof sh === 'object' && !Array.isArray(sh) ? sh : {};
  const capo = Number.isInteger(src.capo) ? Math.min(12, Math.max(0, src.capo)) : 0;
  const seen = new Set();
  const chords = (Array.isArray(src.chords) ? src.chords : []).filter((c) => c && typeof c === 'object').map((c) => {
    const frets = Array.from({ length: 6 }, (_, i) => {
      const f = Array.isArray(c.frets) ? c.frets[i] : 0;
      return f === 'x' ? 'x' : Number.isInteger(f) && f >= 0 && f <= 24 ? f : 0;
    });
    const fingers = Array.from({ length: 6 }, (_, i) => {
      const f = Array.isArray(c.fingers) ? c.fingers[i] : null;
      return Number.isInteger(f) && f >= 1 && f <= 4 && frets[i] !== 'x' && frets[i] > 0 ? f : null;
    });
    let b = c.barre;
    if (src.fretBase !== 'capo' && looksAbsolute(frets, capo)) {
      for (let i = 0; i < 6; i++) if (frets[i] !== 'x' && frets[i] > 0) frets[i] -= capo;
      if (b && Number.isInteger(b.fret)) b = { ...b, fret: b.fret - capo };
    }
    const barre = b && Number.isInteger(b.fret) && b.fret >= 1 && Number.isInteger(b.from) && Number.isInteger(b.to) && b.from >= 0 && b.to <= 5 && b.from < b.to ? { fret: b.fret, from: b.from, to: b.to } : null;
    let id = typeof c.id === 'string' && c.id && !seen.has(c.id) ? c.id : modelUuid();
    seen.add(id);
    return { id, name: typeof c.name === 'string' ? c.name : '', nameAuto: c.nameAuto !== false, fingersManual: c.fingersManual === true, frets, fingers, barre };
  });
  const out = normalizeSheetParts({ ...src, capo, tuning: Array.isArray(src.tuning) && src.tuning.length === 6 && src.tuning.every(Number.isFinite) ? src.tuning.slice() : SHEET_TUNING.slice(), chords, fretBase: 'capo' });
  if (typeof out.sound !== 'string') delete out.sound;
  if (!(Number.isInteger(out.cols) && out.cols >= 2 && out.cols <= 6)) delete out.cols;
  return out;
}

// ---- own songs (kind 'own', round 20): song.own, see own.js for the shape ----

const OWN_METER_LIST = ['4/4', '3/4', '6/8'];
const ownCells = (meter, sub) => (meter === '4/4' ? 8 : 6) * (sub === 16 ? 2 : 1);
const ownCellOk = (v) => v === 'D' || v === 'U' || v === '-' || v === 'x';

// Errors (Italian) of the `own` field of a song of kind 'own'.
export function validateOwnData(o) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return ['brano proprio non valido'];
  const errors = [];
  if (!(typeof o.bpm === 'number' && o.bpm >= 30 && o.bpm <= 300)) errors.push('bpm del brano proprio non valido (30–300)');
  if (!OWN_METER_LIST.includes(o.meter)) errors.push('tempo del brano proprio non valido (4/4, 3/4 o 6/8)');
  if (o.sub !== 8 && o.sub !== 16) errors.push('ottavi o sedicesimi non validi');
  if (!Array.isArray(o.palette)) errors.push('gli accordi del brano proprio devono essere un elenco');
  if (!Array.isArray(o.sections)) errors.push('le sezioni del brano proprio devono essere un elenco');
  else {
    const n = ownCells(o.meter, o.sub);
    o.sections.forEach((sec, si) => {
      if (!sec || typeof sec.id !== 'string' || !Array.isArray(sec.bars)) { errors.push(`sezione ${si + 1} del brano proprio non valida`); return; }
      sec.bars.forEach((bar, bi) => {
        if (!bar || !Array.isArray(bar.chords) || (bar.cells !== undefined && !(Array.isArray(bar.cells) && bar.cells.length === n && bar.cells.every(ownCellOk)))) errors.push(`battuta ${si + 1}.${bi + 1} non valida`);
      });
    });
  }
  if (!Array.isArray(o.order)) errors.push('l’ordine del brano proprio deve essere un elenco');
  return errors;
}

// Repairs a half written own song so that it always loads: defaults, sheet-like palette, bars with the right number of cells,
// chords that are in the palette, an order that names existing sections.
export function normalizeOwnData(o) {
  const src = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  const meter = OWN_METER_LIST.includes(src.meter) ? src.meter : '4/4';
  const sub = src.sub === 16 ? 16 : 8;
  const n = ownCells(meter, sub);
  const palette = normalizeSheetData({ capo: 0, fretBase: 'capo', chords: src.palette }).chords;
  const ids = new Set(palette.map((c) => c.id));
  const fixCells = (cells) => Array.from({ length: n }, (_, i) => (Array.isArray(cells) && ownCellOk(cells[i]) ? cells[i] : '-'));
  const seenSec = new Set();
  const sections = (Array.isArray(src.sections) ? src.sections : []).filter((s) => s && typeof s === 'object').map((s) => {
    let id = typeof s.id === 'string' && s.id && !seenSec.has(s.id) ? s.id : modelUuid();
    seenSec.add(id);
    const bars = (Array.isArray(s.bars) ? s.bars : []).filter((b) => b && typeof b === 'object').map((b) => {
      const chords = (Array.isArray(b.chords) ? b.chords : []).filter((c) => c && typeof c === 'object' && Number.isInteger(c.fromCell) && c.fromCell >= 0 && c.fromCell < n && (c.chordId === null || ids.has(c.chordId))).slice(0, 2).map((c) => ({ chordId: c.chordId, fromCell: c.fromCell }));
      const bar = { chords: chords.length === 2 ? chords : chords.slice(0, 1).map((c) => ({ ...c, fromCell: 0 })) };
      if (Array.isArray(b.cells)) bar.cells = fixCells(b.cells);
      else if (typeof b.rhythmId === 'string') bar.rhythmId = b.rhythmId;
      return bar;
    });
    return { id, name: typeof s.name === 'string' && s.name ? s.name : 'Sezione', bars: bars.length ? bars : [{ chords: [] }] };
  });
  if (!sections.length) sections.push({ id: modelUuid(), name: 'Strofa', bars: [{ chords: [] }] });
  const secIds = new Set(sections.map((s) => s.id));
  let order = (Array.isArray(src.order) ? src.order : []).filter((e) => e && secIds.has(e.sectionId)).map((e) => ({ sectionId: e.sectionId, times: Math.min(16, Math.max(1, Math.round(Number(e.times)) || 1)) }));
  if (!order.length) order = sections.map((s) => ({ sectionId: s.id, times: 1 }));
  const seenR = new Set();
  const rhythms = (Array.isArray(src.rhythms) ? src.rhythms : []).filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && !seenR.has(r.id) && seenR.add(r.id)).map((r) => ({ id: r.id, name: typeof r.name === 'string' && r.name ? r.name : 'Il mio ritmo', cells: fixCells(r.cells) }));
  const out = {
    bpm: typeof src.bpm === 'number' && src.bpm >= 30 && src.bpm <= 300 ? src.bpm : 92,
    meter,
    sub,
    capo: Number.isInteger(src.capo) ? Math.min(12, Math.max(0, src.capo)) : 0,
    tuning: Array.isArray(src.tuning) && src.tuning.length === 6 && src.tuning.every(Number.isFinite) ? src.tuning.slice() : SHEET_TUNING.slice(),
    palette,
    rhythms,
    sections,
    order,
  };
  if (typeof src.sound === 'string') out.sound = src.sound;
  return out;
}

const BPM_LIMITS = [20, 400];
const TS_DENOMINATORS = [2, 4, 8, 16];
const validBpm = (v) => typeof v === 'number' && Number.isFinite(v) && v >= BPM_LIMITS[0] && v <= BPM_LIMITS[1];

export function validateSong(obj) {
  const errors = [];
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(obj)) return { ok: false, errors: ['Il brano non è un oggetto'] };
  if (typeof obj.id !== 'string' || !obj.id) errors.push('id mancante');
  if (typeof obj.title !== 'string') errors.push('title deve essere una stringa');
  if (typeof obj.artist !== 'string') errors.push('artist deve essere una stringa');
  if (obj.bpm !== null && obj.bpm !== undefined && !validBpm(obj.bpm)) errors.push(`bpm non valido (${BPM_LIMITS[0]}–${BPM_LIMITS[1]})`);
  const ts = obj.timeSignature;
  if (!Array.isArray(ts) || ts.length !== 2 || !Number.isInteger(ts[0]) || ts[0] < 1 || ts[0] > 16 || !TS_DENOMINATORS.includes(ts[1])) {
    errors.push('timeSignature non valida (numeratore 1–16, denominatore 2, 4, 8 o 16)');
  }
  if (obj.transpose !== undefined && !(Number.isInteger(obj.transpose) && Math.abs(obj.transpose) <= 12)) errors.push('transpose non valido (intero tra −12 e +12)');
  if (obj.capo !== undefined && !(Number.isInteger(obj.capo) && obj.capo >= 0 && obj.capo <= 12)) errors.push('capo non valido (intero tra 0 e 12)');
  if (obj.audio !== null && obj.audio !== undefined && !isObj(obj.audio)) errors.push('audio non valido');
  if (obj.kind === 'tab' && !(isObj(obj.tab) && Array.isArray(obj.tab.parts))) errors.push('tab non valida (mancano le parti)');
  if (obj.kind === 'sheet') errors.push(...validateSheetData(obj.sheet));
  if (obj.kind === 'own') errors.push(...validateOwnData(obj.own));
  if (!Array.isArray(obj.chords)) errors.push('chords deve essere un array');
  if (!Array.isArray(obj.strumming)) errors.push('strumming deve essere un array');
  if (!Array.isArray(obj.sections)) {
    errors.push('sections deve essere un array');
  } else {
    obj.sections.forEach((s, si) => {
      if (!isObj(s) || typeof s.name !== 'string' || !Array.isArray(s.lines)) {
        errors.push(`sezione ${si} non valida`);
        return;
      }
      s.lines.forEach((l, li) => {
        if (!isObj(l) || typeof l.lyric !== 'string' || !Array.isArray(l.chords)) {
          errors.push(`riga ${si}.${li} non valida`);
          return;
        }
        if (s.bpm !== undefined && s.bpm !== null && !validBpm(s.bpm)) errors.push(`bpm della sezione ${si} non valido (${BPM_LIMITS[0]}–${BPM_LIMITS[1]})`);
        l.chords.forEach((c, ci) => {
          if (!isObj(c) || typeof c.name !== 'string' || !Number.isInteger(c.col) || c.col < 0 || !Number.isInteger(c.beats) || c.beats < 1 || c.beats > 64) {
            errors.push(`accordo ${si}.${li}.${ci} non valido`);
          }
        });
      });
    });
  }
  return { ok: errors.length === 0, errors };
}

// Fills in missing fields so that older or hand-edited objects load safely.
// Schema 1 -> 2: sections gain bpm/bpmSource/strumIndex and get the tempo proposed from the
// strumming patterns.
export function migrateSong(obj) {
  const base = createSong({ id: obj && obj.id ? obj.id : undefined });
  const merged = { ...base, ...obj };
  merged.view = { ...base.view, ...(obj && obj.view ? obj.view : {}) };
  merged.source = { ...base.source, ...(obj && obj.source ? obj.source : {}) };
  merged.importInfo = { ...base.importInfo, ...(obj && obj.importInfo ? obj.importInfo : {}) };
  const oldVersion = obj && Number.isInteger(obj.schemaVersion) ? obj.schemaVersion : 1;
  merged.schemaVersion = SONG_SCHEMA_VERSION;
  if (merged.kind === 'sheet') merged.sheet = normalizeSheetData(merged.sheet);
  else if (merged.kind === 'own') merged.own = normalizeOwnData(merged.own);
  else if (merged.kind !== 'tab') merged.kind = 'chords';
  merged.audio = normalizeAudio(merged.audio);
  if (Array.isArray(merged.sections)) {
    merged.sections = merged.sections.map((sec) => ({
      ...sec,
      bpm: sec.bpm === undefined ? null : sec.bpm,
      bpmSource: sec.bpmSource === undefined ? null : sec.bpmSource,
      strumIndex: sec.strumIndex === undefined ? null : sec.strumIndex,
    }));
    if (oldVersion < 2) applySectionTempos(merged);
    // Schema 2 -> 3: songs still on the default durations get the ones estimated from the text.
    if (oldVersion < 3 && merged.timingSource === 'default') {
      const est = estimateSongDurations(merged, { beatsPerChordAvg: merged.view.beatsPerChord || 4 });
      merged.sections = est.sections;
      merged.timingSource = 'estimated';
      merged.view.durationMode = 'estimated';
    }
  }
  return merged;
}

const ONWARDS_RE = /^(.*?)\s+on(?:wards)?$/i;
const norm = (str) => String(str).trim().replace(/\s+/g, ' ').toLowerCase();

// Proposes a tempo and a rhythm pattern for every section from the Ultimate Guitar strumming
// patterns (pure). Returns [{ bpm: number|null, strumIndex: number|null }] (one per section).
// Rules, most specific first: 1) pattern named like the section ("Verse 1"); 2) pattern named
// like its base name ("Chorus"); 3) "<Name> onwards" / "<Name> on": that section and all the
// following ones not already covered by 1 or 2.
export function proposeSectionTempos(song) {
  const pats = song.strumming || [];
  const out = song.sections.map(() => ({ rule: 0, strumIndex: null }));
  const put = (i, rule, idx) => {
    if (out[i].rule === 0 || rule < out[i].rule) out[i] = { rule, strumIndex: idx };
  };
  song.sections.forEach((sec, i) => {
    const full = norm(sec.name);
    const base = norm(baseSectionName(sec.name));
    const r1 = pats.findIndex((p) => norm(p.section) === full);
    if (r1 !== -1) return put(i, 1, r1);
    const r2 = pats.findIndex((p) => norm(p.section) === base);
    if (r2 !== -1) put(i, 2, r2);
  });
  const onsets = [];
  pats.forEach((p, idx) => {
    const m = ONWARDS_RE.exec(String(p.section).trim());
    if (!m) return;
    const start = song.sections.findIndex((sec) => norm(sec.name) === norm(m[1]));
    if (start !== -1) onsets.push({ start, idx });
  });
  onsets.sort((a, b) => a.start - b.start);
  for (let i = 0; i < out.length; i++) {
    if (out[i].rule !== 0) continue;
    let pick = null;
    for (const o of onsets) if (o.start <= i) pick = o;
    if (pick) out[i] = { rule: 3, strumIndex: pick.idx };
  }
  return out.map((o) => {
    const p = o.strumIndex === null ? null : pats[o.strumIndex];
    return { bpm: p && p.bpm > 0 ? p.bpm : null, strumIndex: o.strumIndex };
  });
}

// Writes the proposal into the sections (only where the user has not edited the tempo).
export function applySectionTempos(song) {
  const prop = proposeSectionTempos(song);
  song.sections.forEach((sec, i) => {
    sec.strumIndex = prop[i].strumIndex;
    if (sec.bpmSource === 'edited') return;
    sec.bpm = prop[i].bpm;
    sec.bpmSource = prop[i].bpm === null ? null : 'strumming';
  });
}

// Effective BPM of every section: its own, else the previous section's, else song.bpm, else 80.
export function effectiveSectionBpms(song) {
  const out = [];
  let prev = song.bpm > 0 ? song.bpm : DEFAULT_BPM;
  for (const sec of song.sections) {
    if (sec.bpm > 0) prev = sec.bpm;
    out.push(prev);
  }
  return out;
}

// True when the durations were typed or recorded by the user (not default or estimated).
export function hasEditedDurations(song) {
  return song.timingSource === 'edited' || song.timingSource === 'recorded';
}

// Sets the beats of every chord (global "beats per chord" setting).
export function setAllChordBeats(song, beats) {
  for (const sec of song.sections) for (const l of sec.lines) for (const c of l.chords) c.beats = beats;
}

// Chord durations of the whole song as a flat array (reading order), and the inverse.
export function readChordBeats(song) {
  const out = [];
  for (const sec of song.sections) for (const l of sec.lines) for (const c of l.chords) out.push(c.beats);
  return out;
}

export function sameChordStructure(a, b) {
  if (a.sections.length !== b.sections.length) return false;
  for (let i = 0; i < a.sections.length; i++) {
    const x = a.sections[i];
    const y = b.sections[i];
    if (x.lines.length !== y.lines.length) return false;
    for (let j = 0; j < x.lines.length; j++) {
      const p = x.lines[j].chords;
      const q = y.lines[j].chords;
      if (p.length !== q.length) return false;
      for (let k = 0; k < p.length; k++) if (p[k].name !== q[k].name) return false;
    }
  }
  return true;
}

export function countChords(song) {
  let n = 0;
  for (const s of song.sections) for (const l of s.lines) n += l.chords.length;
  return n;
}

export function listChordNames(song) {
  const seen = [];
  for (const s of song.sections) {
    for (const l of s.lines) {
      for (const c of l.chords) if (!seen.includes(c.name)) seen.push(c.name);
    }
  }
  return seen;
}

// Chord names in order, used to recognise identical choruses.
export function sectionSignature(section) {
  const names = [];
  for (const l of section.lines) for (const c of l.chords) names.push(c.name);
  return names.join(' ');
}

// Signature that also covers lyrics and chord columns (identical repeated sections).
export function sectionContentKey(section) {
  return baseSectionName(section.name) + '\n' + section.lines
    .map((l) => l.lyric + '\u0001' + l.chords.map((c) => c.name + '@' + c.col + (c.mark || '')).join(','))
    .join('\n');
}

export function baseSectionName(name) {
  return name.replace(/\s*\d+\s*$/, '').trim();
}

// Groups consecutive identical sections ("Chorus (x2)") and flags groups whose content already
// appeared earlier (`repeat: true`). Each group: { key, section, indices, count, repeat }.
export function groupRepeatedSections(sections) {
  const groups = [];
  sections.forEach((section, index) => {
    const key = sectionContentKey(section);
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.count++;
      last.indices.push(index);
    } else {
      groups.push({ key, section, indices: [index], count: 1, repeat: false });
    }
  });
  const seen = new Set();
  for (const g of groups) {
    g.repeat = seen.has(g.key);
    seen.add(g.key);
  }
  return groups;
}

// Songs already in the library that come from the same page as `song`: same source URL (when both
// have one), else same title and artist. `stored` = full songs. Newest import first.
export function findDuplicateSongs(song, stored) {
  const norm2 = (v) => String(v || '').trim().toLowerCase();
  const out = stored.filter((s) => {
    if (!s) return false;
    if ((s.kind || 'chords') !== (song.kind || 'chords')) return false;
    const url = s.source && s.source.url;
    if (song.source && song.source.url && url) return url === song.source.url;
    return norm2(s.title) === norm2(song.title) && norm2(s.artist) === norm2(song.artist);
  });
  const when = (s) => (s.source && s.source.importedAt) || s.updatedAt || '';
  return out.sort((a, b) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0));
}

// Total length in beats and in bars (rounded) of the chord sequence.
export function countBeats(song) {
  let n = 0;
  for (const s of song.sections) for (const l of s.lines) for (const c of l.chords) n += Number.isInteger(c.beats) ? c.beats : 1;
  return n;
}

export function countBars(song) {
  const perBar = Math.max(1, (song.timeSignature && song.timeSignature[0]) || 4);
  return Math.round(countBeats(song) / perBar);
}

// Labels that tell duplicate copies apart: «title» importato il <when>, plus "(copia N)" for copies
// whose label would still be identical. `formatWhen(iso)` gives date and time.
export function labelCopies(copies, formatWhen) {
  const base = copies.map((c) => `«${c.title}» importato il ${formatWhen(c.source && c.source.importedAt) || '?'}`);
  const total = new Map();
  for (const b of base) total.set(b, (total.get(b) || 0) + 1);
  const seen = new Map();
  return base.map((b) => {
    if (total.get(b) === 1) return b;
    const n = (seen.get(b) || 0) + 1;
    seen.set(b, n);
    return `${b} (copia ${n})`;
  });
}

// Replacing keeps id, view (incl. showShapes), transpose, capo, audio, edited tempos and (if the
// chord structure is identical) the durations.
export function mergeIntoExisting(fresh, old) {
  const oldSong = migrateSong(old);
  const sameStructure = sameChordStructure(oldSong, fresh);
  const merged = { ...fresh, id: oldSong.id, view: { ...fresh.view, ...oldSong.view }, source: { ...fresh.source, importedAt: oldSong.source.importedAt },
    transpose: oldSong.transpose || 0, capo: oldSong.capo || 0, audio: oldSong.audio || null };
  if (sameStructure) {
    const beats = readChordBeats(oldSong);
    let k = 0;
    for (const sec of merged.sections) for (const l of sec.lines) for (const c of l.chords) c.beats = beats[k++];
    merged.timingSource = oldSong.timingSource;
    merged.sections.forEach((sec, i) => {
      if (oldSong.sections[i].bpmSource === 'edited') {
        sec.bpm = oldSong.sections[i].bpm;
        sec.bpmSource = 'edited';
      }
    });
    if (oldSong.bpm) merged.bpm = oldSong.bpm;
  }
  if (!sameStructure && oldSong.view.durationMode === 'fixed') {
    setAllChordBeats(merged, oldSong.view.beatsPerChord || 4);
    merged.timingSource = 'default';
  }
  return { merged, sameStructure, hadEdits: hasEditedDurations(oldSong) };
}

// Cleans the audio metadata of a song (import, migration). Returns null for anything unusable.
export function normalizeAudio(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const num = (v, d) => (Number.isFinite(v) ? v : d);
  const out = {
    fileName: typeof raw.fileName === 'string' ? raw.fileName.slice(0, 200) : '',
    mimeType: typeof raw.mimeType === 'string' ? raw.mimeType.slice(0, 100) : '',
    size: Math.max(0, num(raw.size, 0)),
    durationSec: Math.max(0, num(raw.durationSec, 0)),
    offsetSec: Math.max(0, num(raw.offsetSec, 0)),
    anchors: {},
    metronome: !!raw.metronome,
    addedAt: typeof raw.addedAt === 'string' ? raw.addedAt : '',
  };
  if (Number.isFinite(raw.endSec) && raw.endSec > out.offsetSec) out.endSec = raw.endSec;
  const alignment = normalizeAlignment(raw.alignment);
  if (alignment) out.alignment = alignment;
  if (raw.anchors && typeof raw.anchors === 'object') {
    for (const [k, v] of Object.entries(raw.anchors)) {
      if (Number.isInteger(Number(k)) && Number(k) > 0 && Number.isFinite(v) && v >= 0) out.anchors[Number(k)] = v;
    }
  }
  return out;
}

// A rest bar ("pausa") for intros and solos without chords: one N.C. event of 4 beats.
export function makePauseLine(beats = 4) {
  return { lyric: '', chords: [{ name: 'N.C.', rest: true, beats, col: 0 }] };
}

export function insertPause(song, sectionIndex) {
  const sec = song.sections[sectionIndex];
  if (!sec) return;
  sec.lines.unshift(makePauseLine(4));
}

// Removes the line holding a rest chord ({ lyric: '' } only) at section/line/chord indices.
export function removePause(song, si, li, ci) {
  const line = song.sections[si] && song.sections[si].lines[li];
  if (!line || !line.chords[ci] || !line.chords[ci].rest) return false;
  line.chords.splice(ci, 1);
  if (line.chords.length === 0 && !line.lyric) song.sections[si].lines.splice(li, 1);
  return true;
}

// ---- BPM scaling from the play panel ----

export const BPM_SCALE_MIN = 30;
export const BPM_SCALE_MAX = 300;
const roundTenth = (v) => Math.round(v * 10) / 10;
const clampBpm = (v) => Math.min(BPM_SCALE_MAX, Math.max(BPM_SCALE_MIN, v));

// Copy of the tempo fields (undo of a BPM change).
export function snapshotBpms(song) {
  return { bpm: song.bpm, sections: song.sections.map((s) => ({ bpm: s.bpm, bpmSource: s.bpmSource })) };
}

export function restoreBpms(song, snap) {
  song.bpm = snap.bpm;
  song.sections.forEach((s, i) => {
    s.bpm = snap.sections[i].bpm;
    s.bpmSource = snap.sections[i].bpmSource;
  });
}

// Tempo the section `index` can take when the whole song is scaled: the factor is limited (not the single
// sections) so that no section leaves 30-300 and the ratios between sections survive.
export function limitedBpmTarget(eff, index, newBpm) {
  const want = clampBpm(newBpm);
  let k = want / eff[index];
  let kMin = 0;
  let kMax = Infinity;
  for (const v of eff) { kMin = Math.max(kMin, BPM_SCALE_MIN / v); kMax = Math.min(kMax, BPM_SCALE_MAX / v); }
  if (kMin <= kMax) k = Math.min(kMax, Math.max(kMin, k));
  return eff[index] * k;
}

// Sets the tempo of section `index` to `newBpm`. scope 'all': every section is scaled by the same
// factor newBpm / (effective tempo of that section), so the ratios between sections stay; 'section':
// only that one. Values are rounded to 0.1 and kept in 30-300. Returns the factor applied.
export function applyBpmChange(song, index, newBpm, scope = 'all') {
  const eff = effectiveSectionBpms(song);
  if (!song.sections[index]) return 1;
  const target = scope === 'section' ? clampBpm(newBpm) : limitedBpmTarget(eff, index, newBpm);
  const k = target / eff[index];
  const setSec = (i, v) => {
    song.sections[i].bpm = roundTenth(clampBpm(v));
    song.sections[i].bpmSource = 'edited';
  };
  if (scope === 'section') {
    setSec(index, target);
  } else {
    song.sections.forEach((_, i) => setSec(i, i === index ? target : eff[i] * k));
    if (song.bpm > 0) song.bpm = roundTenth(clampBpm(song.bpm * k));
  }
  return k;
}
