// Own songs (round 20, pure, runs in Node): a song of kind 'own' is built by the user from the chords of a chord sheet.
//
// song.own = { bpm, meter: '4/4'|'3/4'|'6/8', sub: 8|16, capo, tuning, sound?, palette: SheetChord[] (copies, the song keeps playing
// the same if the sheet changes later), rhythms: [{ id, name, cells }] (the rhythms saved by the user), sections: [{ id, name,
// bars: [{ chords: [{ chordId, fromCell }], rhythmId?, cells? }] }], order: [{ sectionId, times }] }.
// A bar has one chord, or two split in half (fromCell 0 and the middle); no chords = "—", silent. It uses a rhythm by `rhythmId`
// (a preset of the meter or a saved rhythm) OR its own `cells`. A cell is 'D' (down), 'U' (up), '-' (pause: the chord rings on),
// 'x' (damped). Cells of presets are in eighths; they are widened to sixteenths when `sub` is 16.
// BPM is the pulse: the quarter note in 4/4 and 3/4, the dotted quarter (3 eighths) in 6/8.
// Every operation returns a new song; operations that give more than a song return { song, ... }.

import { createSong, SHEET_TUNING } from './model.js';
import { chordNotes, presetChords, sheetId, sheetParts } from './sheet.js';
import { strumNotes } from './strum.js';

export const OWN_METERS = ['4/4', '3/4', '6/8'];
export const OWN_BPM_MIN = 30;
export const OWN_BPM_MAX = 300;
export const OWN_DEFAULT_BPM = 92;
export const OWN_TIMES_MAX = 16;
export const OWN_DEFAULT_BARS = 4;

const ownMeterKey = (m) => ({ '4/4': '44', '3/4': '34', '6/8': '68' })[m] || '44';
const ownPreset = (meter, slug, name, cells) => ({ id: ownMeterKey(meter) + '-' + slug, name, cells: cells.split(' ') });

// Presets in eighths (8 cells in 4/4: 1 & 2 & 3 & 4 &; 6 in 3/4; 6 in 6/8 as 3 + 3). The first of each meter is the usual one.
export const RHYTHM_PRESETS = {
  '4/4': [
    ownPreset('4/4', 'pop', 'Pop', 'D - D U - U D U'),
    ownPreset('4/4', 'giu', 'Tutti in giù', 'D - D - D - D -'),
    ownPreset('4/4', 'ottavi', 'Giù e su', 'D U D U D U D U'),
    ownPreset('4/4', 'ballata', 'Ballata', 'D - - U - U D U'),
    ownPreset('4/4', 'folk', 'Folk', 'D - D U D U D U'),
    ownPreset('4/4', 'rock', 'Rock', 'D - D D U - D U'),
    ownPreset('4/4', 'reggae', 'Reggae', '- U - U - U - U'),
    ownPreset('4/4', 'funk', 'Funk', 'D - x U - U x U'),
    ownPreset('4/4', 'lento', 'Lento', 'D - - - D - - -'),
  ],
  '3/4': [
    ownPreset('3/4', 'valzer', 'Valzer', 'D - D - D -'),
    ownPreset('3/4', 'vivo', 'Valzer vivo', 'D - D U D U'),
    ownPreset('3/4', 'ballata', 'Ballata in 3', 'D - - U D U'),
    ownPreset('3/4', 'giuesu', 'Giù e su', 'D U D U D U'),
    ownPreset('3/4', 'lento', 'Un colpo', 'D - - - - -'),
  ],
  '6/8': [
    ownPreset('6/8', 'ballata', 'Ballata 6/8', 'D - - D U D'),
    ownPreset('6/8', 'lento', '6/8 lento', 'D - - D - -'),
    ownPreset('6/8', 'dondolo', 'Dondolo', 'D - D D - D'),
    ownPreset('6/8', 'giu', 'Tutti in giù', 'D D D D D D'),
    ownPreset('6/8', 'giuesu', 'Giù e su', 'D U D U D U'),
  ],
};

export const ownIsMeter = (m) => OWN_METERS.includes(m);
// Eighths per bar: 8 in 4/4, 6 in 3/4 and 6/8; sixteenths: 16 and 12.
export function cellsPerBar(meter, sub = 8) {
  const eighths = meter === '3/4' || meter === '6/8' ? 6 : 8;
  return sub === 16 ? eighths * 2 : eighths;
}
// Pulses per bar: 4, 3 and 2 (6/8 counts in two, the dotted quarter).
export const ownBeatsPerBar = (meter) => (meter === '3/4' ? 3 : meter === '6/8' ? 2 : 4);
export const ownTimeSignature = (meter) => (meter === '3/4' ? [3, 4] : meter === '6/8' ? [6, 8] : [4, 4]);
export const ownDefaultRhythmId = (meter) => RHYTHM_PRESETS[meter][0].id;
// What a tap does to a cell: pause -> down -> up -> damped -> pause. A pause comes first because "start from zero" is a bar of pauses:
// the first tap on it must give a down stroke (found in the touch trial: with the order down-up-pause-damped it gave x).
export const ownNextCell = (v) => (v === '-' ? 'D' : v === 'D' ? 'U' : v === 'U' ? 'x' : '-');
// How a cell is counted under the grid: "1 e 2 e 3 e 4 e" for eighths, "1 e & a" for sixteenths, "1 2 3 4 5 6" in 6/8.
export function cellLabel(meter, sub, i) {
  if (sub === 16) {
    if (meter === '6/8') return i % 2 === 0 ? String(i / 2 + 1) : 'e';
    return i % 4 === 0 ? String(i / 4 + 1) : ['', 'e', '&', 'a'][i % 4];
  }
  if (meter === '6/8') return String(i + 1);
  return i % 2 === 0 ? String(i / 2 + 1) : 'e';
}
export const cellGlyph = (v) => (v === 'D' ? '↓' : v === 'U' ? '↑' : v === 'x' ? '×' : '·');
const OWN_VALID_CELL = (v) => v === 'D' || v === 'U' || v === '-' || v === 'x';

// ---- cells ----

// Cells of `from` entries as `to` entries: eighths <-> sixteenths widen/narrow, a different bar length cuts or pads with pauses.
export function ownConvertCells(cells, to) {
  let c = cells.slice();
  if (c.length === to) return c;
  if (to === c.length * 2) return c.flatMap((v) => [v, '-']);
  if (c.length === to * 2) return Array.from({ length: to }, (_, i) => (c[2 * i] !== '-' ? c[2 * i] : c[2 * i + 1]));
  c = c.slice(0, to);
  while (c.length < to) c.push('-');
  return c;
}

const ownClone = (x) => JSON.parse(JSON.stringify(x));
function ownWith(song, patch) {
  return { ...song, own: { ...song.own, ...patch } };
}
function ownMapSection(song, s, fn) {
  const sections = song.own.sections.map((sec, i) => (i === s ? fn(sec) : sec));
  return ownWith(song, { sections });
}
function ownMapBar(song, s, b, fn) {
  return ownMapSection(song, s, (sec) => ({ ...sec, bars: sec.bars.map((bar, i) => (i === b ? fn(bar) : bar)) }));
}
const ownHasBar = (song, s, b) => !!(song.own.sections[s] && song.own.sections[s].bars[b]);

// The rhythm with this id for the meter of the song: a saved one, else a preset. Cells in eighths for the presets.
export function ownRhythmById(song, id) {
  const saved = song.own.rhythms.find((r) => r.id === id);
  if (saved) return { id, name: saved.name, cells: ownConvertCells(saved.cells, cellsPerBar(song.own.meter, song.own.sub)), saved: true };
  const pre = RHYTHM_PRESETS[song.own.meter].find((r) => r.id === id);
  if (pre) return { id, name: pre.name, cells: ownConvertCells(pre.cells, cellsPerBar(song.own.meter, song.own.sub)), saved: false };
  return null;
}

// The cells (as many as the grid of the song) played by a bar. A bar with nothing set is silent.
export function barCells(song, bar) {
  const n = cellsPerBar(song.own.meter, song.own.sub);
  if (Array.isArray(bar.cells)) return ownConvertCells(bar.cells.map((v) => (OWN_VALID_CELL(v) ? v : '-')), n);
  const r = bar.rhythmId ? ownRhythmById(song, bar.rhythmId) : null;
  return r ? r.cells : Array(n).fill('-');
}

// The id of the preset or saved rhythm that has exactly these cells (saved ones first), else null.
export function ownMatchRhythm(song, cells) {
  const same = (a) => a.length === cells.length && a.every((v, i) => v === cells[i]);
  for (const r of song.own.rhythms) if (same(ownRhythmById(song, r.id).cells)) return r.id;
  for (const r of RHYTHM_PRESETS[song.own.meter]) if (same(ownRhythmById(song, r.id).cells)) return r.id;
  return null;
}

// The chord (id, or null) sounding at a cell of the bar.
export function chordAtCell(bar, cellIdx) {
  let id = null;
  for (const c of bar.chords || []) if (c.fromCell <= cellIdx) id = c.chordId;
  return id;
}
export const paletteChord = (song, id) => (id ? song.own.palette.find((c) => c.id === id) || null : null);

// ---- creation ----

const ownNewBar = (chordId, rhythmId) => ({ chords: chordId ? [{ chordId, fromCell: 0 }] : [], rhythmId });
const ownNewSection = (name, bars) => ({ id: sheetId(), name, bars });

const OWN_READY = ['C', 'G', 'Am', 'F'];
function ownReadyChords() {
  return OWN_READY.map((n) => presetChords(n)[0]).filter(Boolean).map((p) => ({ ...ownClone(p.chord), id: sheetId() }));
}

// A new song: the palette is a copy of the chords of the sheet (or ready chords C G Am F), a section "Strofa" of 4 bars with the first
// four chords (with fewer chords the bars start over from the first one; with none they are empty "—"), the usual rhythm of the meter.
export function createOwnSong({ title = 'Nuovo brano', sheet = null, meter = '4/4' } = {}) {
  const m = ownIsMeter(meter) ? meter : '4/4';
  const sh = sheet && sheet.sheet ? sheet.sheet : null;
  const palette = sh && sh.chords.length ? ownClone(sh.chords) : sh ? [] : ownReadyChords();
  const rhythmId = ownDefaultRhythmId(m);
  // round 21: a section per part that has chords (a bar per chord, 1-3 chords repeat up to 4 bars); no chords at all: an empty Strofa
  const sections = [];
  if (sh) {
    for (const part of sheetParts(sheet)) {
      if (!part.chordIds.length) continue;
      const n = Math.max(OWN_DEFAULT_BARS, part.chordIds.length);
      const bars = Array.from({ length: n }, (_, i) => ownNewBar(part.chordIds[i % part.chordIds.length], rhythmId));
      sections.push(ownNewSection(part.name || 'Strofa', bars));
    }
  }
  if (!sections.length) sections.push(ownNewSection('Strofa', Array.from({ length: OWN_DEFAULT_BARS }, (_, i) => ownNewBar(palette.length ? palette[i % palette.length].id : null, rhythmId))));
  const capo = sh && Number.isInteger(sh.capo) ? sh.capo : 0;
  const song = createSong({
    kind: 'own',
    title,
    capo,
    bpm: null,
    timeSignature: ownTimeSignature(m),
    own: {
      bpm: OWN_DEFAULT_BPM,
      meter: m,
      sub: 8,
      capo,
      tuning: sh && Array.isArray(sh.tuning) ? sh.tuning.slice() : SHEET_TUNING.slice(),
      palette,
      rhythms: [],
      sections,
      order: sections.map((x) => ({ sectionId: x.id, times: 1 })),
    },
  });
  if (sh && typeof sh.sound === 'string') song.own.sound = sh.sound;
  song.view = { ...song.view, theme: sheet && sheet.view ? sheet.view.theme : song.view.theme };
  return song;
}

// ---- operations ----

export function setOwnTitle(song, title) { return { ...song, title: String(title) }; }

// key: 'bpm' | 'capo' | 'sound'. Out of range values are clamped.
export function setOwnSetting(song, key, value) {
  if (key === 'bpm') return ownWith(song, { bpm: Math.min(OWN_BPM_MAX, Math.max(OWN_BPM_MIN, Math.round(Number(value)) || OWN_DEFAULT_BPM)) });
  if (key === 'capo') {
    const capo = Math.min(12, Math.max(0, Math.round(Number(value)) || 0));
    return { ...ownWith(song, { capo }), capo };
  }
  if (key === 'sound') return ownWith(song, { sound: String(value) });
  return song;
}

// A chord of the palette: a copy of `chord` with a new id.
export function addToPalette(song, chord) {
  const copy = { ...ownClone(chord), id: sheetId() };
  return { song: ownWith(song, { palette: [...song.own.palette, copy] }), chordId: copy.id };
}

// Chord of a whole bar (`half` undefined) or of one half of it (0 or 1, the bar becomes split). chordId null = no chord.
export function setBarChord(song, s, b, chordId, half) {
  if (!ownHasBar(song, s, b)) return song;
  const n = cellsPerBar(song.own.meter, song.own.sub);
  return ownMapBar(song, s, b, (bar) => {
    if (half === 0 || half === 1) {
      const cur = [chordAtCell(bar, 0), chordAtCell(bar, n / 2)];
      if (!(bar.chords || []).length) { cur[0] = null; cur[1] = null; }
      cur[half] = chordId || null;
      if (!cur[0] && !cur[1]) return { ...bar, chords: [] };
      return { ...bar, chords: [{ chordId: cur[0], fromCell: 0 }, { chordId: cur[1], fromCell: n / 2 }] };
    }
    return { ...bar, chords: chordId ? [{ chordId, fromCell: 0 }] : [] };
  });
}

// Back to one chord in the bar (the first half's).
export function joinBarChords(song, s, b) {
  if (!ownHasBar(song, s, b)) return song;
  return ownMapBar(song, s, b, (bar) => {
    const first = (bar.chords || []).find((c) => c.chordId) || null;
    return { ...bar, chords: first ? [{ chordId: first.chordId, fromCell: 0 }] : [] };
  });
}

export function setBarCells(song, s, b, cells) {
  if (!ownHasBar(song, s, b)) return song;
  const n = cellsPerBar(song.own.meter, song.own.sub);
  const own = ownConvertCells(cells.map((v) => (OWN_VALID_CELL(v) ? v : '-')), n);
  return ownMapBar(song, s, b, (bar) => {
    const { rhythmId, ...rest } = bar;
    return { ...rest, cells: own };
  });
}

// A bar plays the preset or saved rhythm with this id.
export function setBarRhythm(song, s, b, rhythmId) {
  if (!ownHasBar(song, s, b) || !ownRhythmById(song, rhythmId)) return song;
  return ownMapBar(song, s, b, (bar) => { const { cells, ...rest } = bar; return { ...rest, rhythmId }; });
}

// Uses a rhythm (an id of a preset or saved rhythm, or an array of cells) in every bar of the section.
export function applyRhythmToSection(song, s, rhythmIdOrCells) {
  if (!song.own.sections[s]) return song;
  const n = cellsPerBar(song.own.meter, song.own.sub);
  return ownMapSection(song, s, (sec) => ({
    ...sec,
    bars: sec.bars.map((bar) => {
      const { rhythmId, cells, ...rest } = bar;
      return typeof rhythmIdOrCells === 'string' ? { ...rest, rhythmId: rhythmIdOrCells } : { ...rest, cells: ownConvertCells(rhythmIdOrCells, n) };
    }),
  }));
}

// The same chords and rhythm in the next bar (a new bar at the end of the section when there is none).
export function copyBarToNext(song, s, b) {
  if (!ownHasBar(song, s, b)) return song;
  const sec = song.own.sections[s];
  const src = ownClone(sec.bars[b]);
  const bars = sec.bars.slice();
  if (b + 1 < bars.length) bars[b + 1] = src; else bars.push(src);
  return ownMapSection(song, s, (x) => ({ ...x, bars }));
}

// A new bar without chord, with the rhythm of the last one of the section (else the usual one), at the end or at `at`.
export function addBar(song, s, at) {
  const sec = song.own.sections[s];
  if (!sec) return song;
  const last = sec.bars[sec.bars.length - 1];
  const bar = last ? { chords: [], ...(last.cells ? { cells: last.cells.slice() } : { rhythmId: last.rhythmId || ownDefaultRhythmId(song.own.meter) }) } : ownNewBar(null, ownDefaultRhythmId(song.own.meter));
  const bars = sec.bars.slice();
  bars.splice(at === undefined ? bars.length : Math.min(bars.length, Math.max(0, at)), 0, bar);
  return ownMapSection(song, s, (x) => ({ ...x, bars }));
}

export function duplicateBar(song, s, b) {
  if (!ownHasBar(song, s, b)) return song;
  const sec = song.own.sections[s];
  const bars = sec.bars.slice();
  bars.splice(b + 1, 0, ownClone(sec.bars[b]));
  return ownMapSection(song, s, (x) => ({ ...x, bars }));
}

// A section keeps at least one bar.
export function removeBar(song, s, b) {
  const sec = song.own.sections[s];
  if (!sec || !sec.bars[b] || sec.bars.length < 2) return song;
  return ownMapSection(song, s, (x) => ({ ...x, bars: x.bars.filter((_, i) => i !== b) }));
}

export function moveBar(song, s, from, to) {
  const sec = song.own.sections[s];
  if (!sec || from === to || !sec.bars[from] || to < 0 || to >= sec.bars.length) return song;
  const bars = sec.bars.slice();
  const [x] = bars.splice(from, 1);
  bars.splice(to, 0, x);
  return ownMapSection(song, s, (y) => ({ ...y, bars }));
}

// A new section: 4 bars with the first chords of the palette (as a new song) and the rhythm of the last section, added to the order once.
export function addSection(song, name = 'Strofa') {
  const lastSec = song.own.sections[song.own.sections.length - 1];
  const lastBar = lastSec && lastSec.bars[lastSec.bars.length - 1];
  const proto = lastBar && lastBar.cells ? { cells: lastBar.cells.slice() } : { rhythmId: (lastBar && lastBar.rhythmId) || ownDefaultRhythmId(song.own.meter) };
  const pal = song.own.palette;
  const sec = ownNewSection(String(name).trim() || 'Sezione', Array.from({ length: OWN_DEFAULT_BARS }, (_, i) => ({ chords: pal.length ? [{ chordId: pal[i % pal.length].id, fromCell: 0 }] : [], ...proto })));
  return ownWith(song, { sections: [...song.own.sections, sec], order: [...song.own.order, { sectionId: sec.id, times: 1 }] });
}

export function renameSection(song, s, name) {
  if (!song.own.sections[s]) return song;
  return ownMapSection(song, s, (x) => ({ ...x, name: String(name).trim() || x.name }));
}

// Removes a section and its entries in the order (the last section cannot be removed).
export function removeSection(song, s) {
  const sec = song.own.sections[s];
  if (!sec || song.own.sections.length < 2) return song;
  return ownWith(song, { sections: song.own.sections.filter((_, i) => i !== s), order: song.own.order.filter((o) => o.sectionId !== sec.id) });
}

// The order: entries { sectionId, times }; unknown sections go away and times are 1..16. An empty order plays every section once.
export function setOrder(song, order) {
  const ids = new Set(song.own.sections.map((x) => x.id));
  let o = (order || []).filter((e) => e && ids.has(e.sectionId)).map((e) => ({ sectionId: e.sectionId, times: Math.min(OWN_TIMES_MAX, Math.max(1, Math.round(Number(e.times)) || 1)) }));
  if (!o.length) o = song.own.sections.map((x) => ({ sectionId: x.id, times: 1 }));
  return ownWith(song, { order: o });
}

// How many times the section is played when it is the only entry or the first: used by the "×2" of the section card.
export function setSectionTimes(song, s, times) {
  const sec = song.own.sections[s];
  if (!sec) return song;
  const t = Math.min(OWN_TIMES_MAX, Math.max(1, Math.round(Number(times)) || 1));
  const has = song.own.order.some((e) => e.sectionId === sec.id);
  const order = has ? song.own.order.map((e) => (e.sectionId === sec.id ? { ...e, times: t } : e)) : [...song.own.order, { sectionId: sec.id, times: t }];
  return ownWith(song, { order });
}
export const ownSectionTimes = (song, s) => {
  const sec = song.own.sections[s];
  const e = sec && song.own.order.find((x) => x.sectionId === sec.id);
  return e ? e.times : 0;
};

// A rhythm saved with a name (a new one, or the one with this name replaced). -> { song, id }
export function saveRhythm(song, name, cells) {
  const n = cellsPerBar(song.own.meter, song.own.sub);
  const nm = String(name).trim() || 'Il mio ritmo';
  const own = ownConvertCells(cells.map((v) => (OWN_VALID_CELL(v) ? v : '-')), n);
  const old = song.own.rhythms.find((r) => r.name === nm);
  const id = old ? old.id : sheetId();
  const rhythms = old ? song.own.rhythms.map((r) => (r.id === id ? { ...r, cells: own } : r)) : [...song.own.rhythms, { id, name: nm, cells: own }];
  return { song: ownWith(song, { rhythms }), id };
}

export function deleteRhythm(song, id) {
  // the bars that used it keep their cells
  const r = song.own.rhythms.find((x) => x.id === id);
  if (!r) return song;
  const cells = ownRhythmById(song, id).cells;
  const sections = song.own.sections.map((sec) => ({ ...sec, bars: sec.bars.map((bar) => (bar.rhythmId === id ? (({ rhythmId, ...rest }) => ({ ...rest, cells }))(bar) : bar)) }));
  return ownWith(song, { sections, rhythms: song.own.rhythms.filter((x) => x.id !== id) });
}

// Another meter: the cells are cut or padded with pauses, the chords of a split bar are split again in the middle.
// -> { song, adapted } (adapted: the song has bars or saved rhythms that were converted: the app says "Ritmi adattati").
export function setMeter(song, meter) {
  if (!ownIsMeter(meter) || meter === song.own.meter) return { song, adapted: false };
  const from = cellsPerBar(song.own.meter, song.own.sub);
  const to = cellsPerBar(meter, song.own.sub);
  const oldMeter = song.own.meter;
  const oldIds = new Set(RHYTHM_PRESETS[oldMeter].map((r) => r.id));
  const base = { ...song, own: { ...song.own, meter } };
  const sections = song.own.sections.map((sec) => ({
    ...sec,
    bars: sec.bars.map((bar) => {
      const next = { ...bar };
      // a preset of the old meter is written down as cells of the old bar, then converted
      if (!Array.isArray(next.cells) && next.rhythmId && oldIds.has(next.rhythmId)) {
        next.cells = ownConvertCells(RHYTHM_PRESETS[oldMeter].find((r) => r.id === next.rhythmId).cells, from);
        delete next.rhythmId;
      }
      if (Array.isArray(next.cells)) next.cells = ownConvertCells(next.cells, to);
      next.chords = (bar.chords || []).map((c) => ({ ...c, fromCell: Math.round((c.fromCell / from) * to) }));
      return next;
    }),
  }));
  const rhythms = song.own.rhythms.map((r) => ({ ...r, cells: ownConvertCells(r.cells, to) }));
  const adapted = sections.some((sec) => sec.bars.length) || rhythms.length > 0;
  return { song: { ...ownWith(base, { sections, rhythms }), timeSignature: ownTimeSignature(meter) }, adapted };
}

// Eighths or sixteenths: every cell list is widened or narrowed (a sixteenth pair narrows to its first sounding cell).
export function setSub(song, sub) {
  if ((sub !== 8 && sub !== 16) || sub === song.own.sub) return song;
  const from = cellsPerBar(song.own.meter, song.own.sub);
  const to = cellsPerBar(song.own.meter, sub);
  const sections = song.own.sections.map((sec) => ({
    ...sec,
    bars: sec.bars.map((bar) => ({
      ...bar,
      ...(Array.isArray(bar.cells) ? { cells: ownConvertCells(bar.cells, to) } : {}),
      chords: (bar.chords || []).map((c) => ({ ...c, fromCell: Math.round((c.fromCell / from) * to) })),
    })),
  }));
  const rhythms = song.own.rhythms.map((r) => ({ ...r, cells: ownConvertCells(r.cells, to) }));
  return ownWith(song, { sub, sections, rhythms });
}

// ---- play ----

// The order unrolled: [{ sectionIndex, barIndex, rep, orderIndex }] for every bar played (orderIndex: place among the entries of the order).
export function ownPlayedBars(song) {
  const out = [];
  let orderIndex = -1;
  for (const e of song.own.order) {
    const sectionIndex = song.own.sections.findIndex((x) => x.id === e.sectionId);
    if (sectionIndex < 0) continue;
    orderIndex++;
    for (let rep = 0; rep < e.times; rep++) song.own.sections[sectionIndex].bars.forEach((_, barIndex) => out.push({ sectionIndex, barIndex, rep, orderIndex }));
  }
  return out;
}
export const ownTotalBars = (song) => ownPlayedBars(song).length;

// The time grid of the song at `speed`, in the shape of the other timelines (events = one per bar, beats, sections = one per entry of
// the order, so that the player of the tabs, its clicks and its loop work unchanged):
// { bars: [{ startSec, endSec, sectionIndex, barIndex, rep, orderIndex }], cells: [{ timeSec, endSec, barIdx, cellIdx, value, chordId }],
// events, beats: [{ index, timeSec, sectionIndex (of the order), eventIndex, beatInBar, isDownbeat }], sections, totalSec, totalBeats }.
// `barIdx` is the index in `bars` (= the index of the event).
export function buildOwnTimeline(song, { speed = 1 } = {}) {
  const sp = speed > 0 ? speed : 1;
  const { meter, sub } = song.own;
  const bpb = ownBeatsPerBar(meter);
  const spb = 60 / song.own.bpm / sp;
  const barSec = bpb * spb;
  const n = cellsPerBar(meter, sub);
  const bars = [];
  const cells = [];
  const beats = [];
  const events = [];
  const sections = [];
  ownPlayedBars(song).forEach((pb, k) => {
    const sec = song.own.sections[pb.sectionIndex];
    const bar = sec.bars[pb.barIndex];
    const start = k * barSec;
    bars.push({ ...pb, startSec: start, endSec: start + barSec });
    events.push({ ref: `${pb.sectionIndex}.${pb.barIndex}.${pb.rep}`, name: '', mark: '', rest: false, sectionIndex: pb.orderIndex, sectionRef: pb.sectionIndex, measureIndex: pb.barIndex, startBeat: k * bpb, beats: bpb, startSec: start, durSec: barSec, bpm: song.own.bpm });
    const vals = barCells(song, bar);
    for (let c = 0; c < n; c++) cells.push({ timeSec: start + (c * barSec) / n, endSec: start + ((c + 1) * barSec) / n, barIdx: k, cellIdx: c, value: vals[c], chordId: chordAtCell(bar, c) });
    for (let b = 0; b < bpb; b++) beats.push({ index: k * bpb + b, timeSec: start + b * spb, sectionIndex: pb.orderIndex, eventIndex: k, beatInBar: b, isDownbeat: b === 0 });
    let ts = sections[pb.orderIndex];
    if (!ts) {
      ts = { index: pb.orderIndex, sectionRef: pb.sectionIndex, name: sec.name, startSec: start, endSec: start, startBeat: k * bpb, endBeat: k * bpb, bpm: song.own.bpm, savedBpm: song.own.bpm, scale: 1, spb, anchored: false };
      sections[pb.orderIndex] = ts;
    }
    ts.endSec = start + barSec;
    ts.endBeat = (k + 1) * bpb;
  });
  return { bars, cells, events, beats, sections, totalSec: bars.length * barSec, totalBeats: bars.length * bpb, speed: sp, barSec, cellsPerBeat: n / bpb, warnings: [] };
}

const ownMidiByString = (chord, capo, tuning) => {
  const out = [null, null, null, null, null, null];
  for (const nt of chordNotes(chord, capo, tuning)) out[nt.string] = nt.midi;
  return out;
};

// The notes to play: every D / U / x cell strikes the chord of its bar (strum.js: together, up lighter, x damped), the first cell of each
// pulse is accented. A pause makes no notes (the chord rings on); a strum lasts until the next one. A bar without chord is silent.
// Each note carries `ci`, the index of its cell in timeline.cells.
export function buildOwnNotePlan(song, timeline) {
  const capo = song.own.capo || 0;
  const tuning = song.own.tuning;
  const strikes = [];
  timeline.cells.forEach((c, ci) => { if (c.value === 'D' || c.value === 'U' || c.value === 'x') strikes.push({ c, ci }); });
  const plan = [];
  strikes.forEach(({ c, ci }, i) => {
    const chord = paletteChord(song, c.chordId);
    if (!chord) return;
    const next = strikes[i + 1];
    const endAt = next ? next.c.timeSec : timeline.totalSec + 0.6;
    const notes = strumNotes(ownMidiByString(chord, capo, tuning), {
      dir: c.value === 'U' ? 'U' : 'D', mute: c.value === 'x', startSec: c.timeSec, bpm: song.own.bpm, vel: 0.8,
      accent: c.cellIdx % timeline.cellsPerBeat === 0, durSec: Math.max(0.06, endAt - c.timeSec), seed: ci + 1,
    });
    for (const nt of notes) plan.push({ ...nt, damp: !nt.mute, ci });
  });
  plan.sort((a, b) => a.startSec - b.startSec);
  return plan;
}

// The line of the library row of an own song: "Brano proprio · 92 BPM · 4/4 · 8 battute".
export function ownLibraryMeta(entry) {
  const bars = entry.ownBars || 0;
  return ['Brano proprio', (entry.ownBpm || OWN_DEFAULT_BPM) + ' BPM', entry.ownMeter || '4/4', bars === 1 ? '1 battuta' : bars + ' battute'].join(' · ');
}
