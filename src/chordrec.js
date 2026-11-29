// Chords recognised in a tab (pure, runs in Node).
//
// A column of a tab with 3 or more notes sounding together is a chord (a strum). Its name is the one written above it, else it
// is identified from the pitch classes (tuning + frets, the capo being left out: the frets of a tab are shapes relative to the
// capo, and so are the chord names written in it). Consecutive chord columns with the same voice are the strokes of one chord.

import { tabRowTuning, shapeFromFrets } from './tab.js';

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const chordNoteName = (pc) => NOTE_NAMES[((pc % 12) + 12) % 12];

// Qualities: the intervals above the root, the suffix of the name, which of the intervals may be missing (the fifth, in voicings
// that leave it out) and a small cost so that the simplest reading wins when two fit.
const QUALITIES = [
  { id: 'maj', suffix: '', iv: [0, 4, 7], opt: [], cost: 0 },
  { id: 'min', suffix: 'm', iv: [0, 3, 7], opt: [], cost: 0 },
  { id: '7', suffix: '7', iv: [0, 4, 7, 10], opt: [7], cost: 1 },
  { id: 'm7', suffix: 'm7', iv: [0, 3, 7, 10], opt: [7], cost: 1 },
  { id: 'maj7', suffix: 'maj7', iv: [0, 4, 7, 11], opt: [7], cost: 1 },
  { id: 'sus2', suffix: 'sus2', iv: [0, 2, 7], opt: [], cost: 1.5 },
  { id: 'sus4', suffix: 'sus4', iv: [0, 5, 7], opt: [], cost: 1.5 },
  { id: '6', suffix: '6', iv: [0, 4, 7, 9], opt: [7], cost: 1.2 },
  { id: 'add9', suffix: 'add9', iv: [0, 2, 4, 7], opt: [7], cost: 1.3 },
  { id: 'dim', suffix: 'dim', iv: [0, 3, 6], opt: [], cost: 1.6 },
  { id: 'aug', suffix: 'aug', iv: [0, 4, 8], opt: [], cost: 1.6 },
  { id: '5', suffix: '5', iv: [0, 7], opt: [], cost: 0.5 },
];
export const CHORD_QUALITIES = QUALITIES.map((q) => q.id);

// Name of the chord that the MIDI notes make: { name, root, bass, quality, slash } or null. `bass` = the pitch class of the
// lowest note; a lowest note that is not the root makes a slash chord ("C/E") when it is one of the notes of the chord.
export function identifyChord(midiNotes) {
  const notes = midiNotes.filter((m) => Number.isFinite(m));
  if (notes.length < 2) return null;
  const bassMidi = Math.min(...notes);
  const bass = ((bassMidi % 12) + 12) % 12;
  const pcs = new Set(notes.map((m) => ((m % 12) + 12) % 12));
  let best = null;
  for (let root = 0; root < 12; root++) {
    if (!pcs.has(root)) continue;
    for (const q of QUALITIES) {
      const tones = new Set(q.iv.map((i) => (root + i) % 12));
      let missing = 0;
      let missingKey = false;
      for (const i of q.iv) {
        if (!pcs.has((root + i) % 12)) { if (q.opt.includes(i)) missing++; else { missingKey = true; break; } }
      }
      if (missingKey) continue;
      let extras = 0;
      for (const p of pcs) if (!tones.has(p)) extras++;
      if (extras) continue;
      // a 5 chord is the root and the fifth only (possibly doubled); a triad needs its third (the loop above)
      if (q.id === '5' && pcs.size > 2) continue;
      const rel = (bass - root + 12) % 12;
      const inChord = tones.has(bass);
      let score = 10 - q.cost - missing * 1.5;
      if (rel === 0) score += 3; else if (inChord) score += 0.5; else score -= 5;
      if (!inChord) continue;
      // a note count that fills the chord is better than a bare one
      score += Math.min(pcs.size, q.iv.length) * 0.2;
      if (!best || score > best.score) best = { score, root, q, rel };
    }
  }
  if (!best) return null;
  const slash = best.rel !== 0;
  const name = chordNoteName(best.root) + best.q.suffix + (slash ? '/' + chordNoteName(bass) : '');
  return { name, root: best.root, bass, quality: best.q.id, slash };
}

// Down strokes on the beat, up strokes in between.
export function strumDirection(pos, beats) {
  const b = pos * (Number(beats) || 4);
  return Math.abs(b - Math.round(b)) < 0.13 ? 'D' : 'U';
}

export const TAB_CHORD_MIN_NOTES = 3;

const recLowEIndex = (row, n) => n - 1 - row;

// What the columns of a measure are: [{ col, x, pos, kind, notes, chord, run, first, dir }].
//   kind: 'note' (one), 'dyad' (two), 'chord' (3+ played notes: chord set, or the 3+ notes that no name explains: 'stack'),
//         'muted' (3+ muted strings: a dead strum)
//   chord: { name, written, recognized, frets (from the low string, 'x' for the strings not played) } for 'chord'
//   run: the index (in the measure) of the chord that the stroke belongs to; first: the first stroke of its run
// Also `runs`: [{ name, written, recognized, frets, strokes: [item index], shape }].
export function analyzeTabMeasure(measure, { tuningMidi = null, rowCount = 6 } = {}) {
  const tun = tabRowTuning(tuningMidi, rowCount);
  const items = [];
  const runs = [];
  let current = null;
  const beats = measure.beats || 4;
  measure.columns.forEach((col, ci) => {
    const played = col.notes.filter((n) => n.fret !== null);
    const muted = col.notes.filter((n) => n.fret === null);
    const item = { col: ci, x: col.x, pos: col.pos, kind: 'note', notes: col.notes.map((n) => ({ ...n, midi: n.fret === null ? null : tun[n.string] + n.fret })), chord: null, run: -1, first: false, dir: strumDirection(col.pos, beats) };
    if (played.length >= TAB_CHORD_MIN_NOTES) {
      const frets = new Array(rowCount).fill('x');
      for (const n of played) frets[recLowEIndex(n.string, rowCount)] = n.fret;
      const midi = played.map((n) => tun[n.string] + n.fret);
      const writtenChord = [...measure.chords].reverse().find((c) => c.x <= col.x) || measure.chords[0] || null;
      const rec = identifyChord(midi);
      const name = writtenChord ? writtenChord.name : rec ? rec.name : null;
      if (name) {
        item.kind = 'chord';
        item.chord = { name, written: !!writtenChord, recognized: !writtenChord, frets, root: rec ? rec.root : null, bass: rec ? rec.bass : null };
      } else item.kind = 'stack';
    } else if (played.length === 2) item.kind = 'dyad';
    else if (muted.length >= TAB_CHORD_MIN_NOTES && played.length === 0) item.kind = 'muted';
    if (item.kind === 'chord') {
      // consecutive strokes with the same name are one chord (a bass note and then the strum: the fuller voice is the voicing)
      const key = item.chord.name;
      if (!current || current.key !== key) {
        current = { key, name: item.chord.name, written: item.chord.written, recognized: item.chord.recognized, frets: item.chord.frets, strokes: [], shape: null };
        runs.push(current);
        item.first = true;
      } else if (item.chord.frets.filter((f) => f !== 'x').length > current.frets.filter((f) => f !== 'x').length) current.frets = item.chord.frets;
      item.run = runs.length - 1;
      current.strokes.push(items.length);
    } else if (item.kind === 'muted' && current) {
      item.run = runs.length - 1; // a dead strum between the strokes of a chord does not end it
      current.strokes.push(items.length);
    } else if (item.kind !== 'muted') current = null;
    items.push(item);
  });
  if (rowCount === 6) for (const r of runs) r.shape = shapeFromFrets(r.frets);
  return { items, runs };
}

// The chords of a whole tab song with the written ones first: [{ name, shape, key, recognized }], in order of appearance, one per
// (name, voice). `partIndex` null = all the parts. Chords with no written name only appear with the "recognized" mark.
export function tabRecognizedVoices(song, partIndex = null) {
  const out = [];
  const seen = new Set();
  const tuning = song.tab.tuning && song.tab.tuning.midi;
  song.tab.parts.forEach((p, pi) => {
    if (partIndex !== null && pi !== partIndex) return;
    for (const s of p.sections) {
      for (const m of s.measures) {
        const a = analyzeTabMeasure(m, { tuningMidi: tuning, rowCount: m.rowCount || m.rows.length });
        for (const r of a.runs) {
          if (r.written) continue;
          const key = r.name + '|' + (r.shape ? r.shape.frets.join('.') : r.frets.join('.'));
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ name: r.name, shape: r.shape, key, recognized: true });
        }
      }
    }
  });
  return out;
}

// Counts of the chord strokes by name in a part (the tests on the real tab use counts only).
export function tabStrokeCounts(song, partIndex = null) {
  const counts = {};
  const tuning = song.tab.tuning && song.tab.tuning.midi;
  song.tab.parts.forEach((p, pi) => {
    if (partIndex !== null && pi !== partIndex) return;
    for (const s of p.sections) {
      for (const m of s.measures) {
        const a = analyzeTabMeasure(m, { tuningMidi: tuning, rowCount: m.rowCount || m.rows.length });
        for (const it of a.items) if (it.kind === 'chord') counts[it.chord.name] = (counts[it.chord.name] || 0) + 1;
      }
    }
  });
  return counts;
}
