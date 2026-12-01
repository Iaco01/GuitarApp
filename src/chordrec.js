// Chords recognised in a tab (pure, runs in Node).
//
// A column of a tab with 3 or more notes sounding together is a chord (a strum). Its name is the one written above it, else it
// is identified from the pitch classes (tuning + frets, the capo being left out: the frets of a tab are shapes relative to the
// capo, and so are the chord names written in it). Consecutive chord columns with the same voice are the strokes of one chord.

import { tabRowTuning, shapeFromFrets } from './tab.js';

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const chordNoteName = (pc) => NOTE_NAMES[((pc % 12) + 12) % 12];

// ---- the recogniser ----
// A chord quality: the semitones above the root that must sound (`iv`), those that may be left out (`opt`: the fifth, and the
// 9th/11th of the big chords) and a cost: the simpler and the more common the quality, the smaller. The name of a set of notes is
// the cheapest reading with the root in the bass, else the cheapest slash chord; whatever no quality explains still gets a name
// ("approx": the nearest triad or seventh with the extra notes written in brackets), so 2 or more distinct notes never give "?".
const Q = (id, suffix, iv, opt, cost) => ({ id, suffix, iv, opt, cost });
const QUALITIES = [
  Q('maj', '', [0, 4, 7], [], 0),
  Q('min', 'm', [0, 3, 7], [], 0.3),
  Q('sus4', 'sus4', [0, 5, 7], [], 1),
  Q('sus2', 'sus2', [0, 2, 7], [], 1.2),
  Q('dim', 'dim', [0, 3, 6], [], 1.6),
  Q('aug', 'aug', [0, 4, 8], [], 1.6),
  Q('b5', 'b5', [0, 4, 6], [], 2.6),
  Q('7', '7', [0, 4, 7, 10], [7], 1),
  Q('m7', 'm7', [0, 3, 7, 10], [7], 0.9),
  Q('maj7', 'maj7', [0, 4, 7, 11], [7], 1),
  Q('mMaj7', 'm(maj7)', [0, 3, 7, 11], [7], 2.2),
  Q('dim7', 'dim7', [0, 3, 6, 9], [], 1.6),
  Q('m7b5', 'm7b5', [0, 3, 6, 10], [], 1.5),
  Q('6', '6', [0, 4, 7, 9], [], 1.6),
  Q('m6', 'm6', [0, 3, 7, 9], [], 1.9),
  Q('7sus4', '7sus4', [0, 5, 7, 10], [7], 1.8),
  Q('7sus2', '7sus2', [0, 2, 7, 10], [7], 2.3),
  Q('maj7sus4', 'maj7sus4', [0, 5, 7, 11], [7], 3.2),
  Q('maj7sus2', 'maj7sus2', [0, 2, 7, 11], [7], 3.2),
  Q('add9', 'add9', [0, 4, 7, 2], [7], 1.8),
  Q('madd9', 'madd9', [0, 3, 7, 2], [7], 2),
  Q('add11', 'add11', [0, 4, 7, 5], [7], 2.6),
  Q('madd11', 'madd11', [0, 3, 7, 5], [7], 2.8),
  Q('69', '6/9', [0, 4, 7, 9, 2], [7], 2.6),
  Q('m69', 'm6/9', [0, 3, 7, 9, 2], [7], 3),
  Q('7b5', '7b5', [0, 4, 6, 10], [], 2.4),
  Q('7#5', '7#5', [0, 4, 8, 10], [], 2.2),
  Q('maj7#5', 'maj7#5', [0, 4, 8, 11], [], 2.8),
  Q('maj7b5', 'maj7b5', [0, 4, 6, 11], [], 3.4),
  Q('m7#5', 'm7#5', [0, 3, 8, 10], [], 3.2),
  Q('9', '9', [0, 4, 7, 10, 2], [7], 2.2),
  Q('m9', 'm9', [0, 3, 7, 10, 2], [7], 2.2),
  Q('maj9', 'maj9', [0, 4, 7, 11, 2], [7], 2.2),
  Q('mMaj9', 'm(maj9)', [0, 3, 7, 11, 2], [7], 3.4),
  Q('9sus4', '9sus4', [0, 5, 7, 10, 2], [7], 3),
  Q('7b9', '7b9', [0, 4, 7, 10, 1], [7], 2.8),
  Q('7#9', '7#9', [0, 4, 7, 10, 3], [7], 2.8),
  Q('9b5', '9b5', [0, 4, 6, 10, 2], [], 3.4),
  Q('9#5', '9#5', [0, 4, 8, 10, 2], [], 3.2),
  Q('7b5b9', '7b5b9', [0, 4, 6, 10, 1], [], 3.6),
  Q('7b5#9', '7b5#9', [0, 4, 6, 10, 3], [], 3.6),
  Q('7#5b9', '7#5b9', [0, 4, 8, 10, 1], [], 3.6),
  Q('7#5#9', '7#5#9', [0, 4, 8, 10, 3], [], 3.6),
  Q('7b13', '7b13', [0, 4, 7, 10, 8], [7], 3.4),
  Q('7#11', '7#11', [0, 4, 7, 10, 6], [7], 3),
  Q('maj7#11', 'maj7#11', [0, 4, 7, 11, 6], [7], 3),
  Q('m7#11', 'm7#11', [0, 3, 7, 10, 6], [7], 3.6),
  Q('9#11', '9#11', [0, 4, 7, 10, 2, 6], [7], 3.6),
  Q('maj9#11', 'maj9#11', [0, 4, 7, 11, 2, 6], [7], 3.6),
  Q('11', '11', [0, 4, 7, 10, 5], [7, 2], 3.2),
  Q('m11', 'm11', [0, 3, 7, 10, 5], [7, 2], 3),
  Q('maj11', 'maj11', [0, 4, 7, 11, 5], [7, 2], 3.8),
  Q('13', '13', [0, 4, 7, 10, 9], [7, 2, 5], 3.4),
  Q('m13', 'm13', [0, 3, 7, 10, 9], [7, 2, 5], 3.6),
  Q('maj13', 'maj13', [0, 4, 7, 11, 9], [7, 2, 5], 3.6),
  Q('13b9', '13b9', [0, 4, 7, 10, 9, 1], [7, 5], 3.9),
  Q('7b9b13', '7b9b13', [0, 4, 7, 10, 1, 8], [7], 4),
];
export const CHORD_QUALITIES = QUALITIES.map((q) => q.id);

const BASS_ROLE_COST = { 3: 3, 4: 3, 7: 3.5, 10: 4, 11: 4 }; // the bass is the third / the fifth / the seventh of the chord (slash chord)
const DYAD_NAMES = ['', 'seconda minore', 'seconda maggiore', 'terza minore', 'terza maggiore', 'quarta giusta', 'quarta aumentata', 'quinta giusta', 'sesta minore', 'sesta maggiore', 'settima minore', 'settima maggiore'];

// The nearest triad or seventh with the other notes written as extensions, for the sets of notes that no quality explains.
function approximateName(rootPc, pcs) {
  const has = (i) => pcs.has((rootPc + i) % 12);
  let suffix = has(4) ? '' : has(3) ? 'm' : '';
  const extras = [];
  if (has(11)) suffix += has(10) ? '7' : 'maj7';
  else if (has(10)) suffix += '7';
  for (const [i, label] of [[1, 'b9'], [2, '9'], [3, 'b3'], [5, '11'], [6, has(7) ? '#11' : 'b5'], [8, has(7) ? 'b13' : '#5'], [9, has(10) || has(11) ? '13' : '6']]) {
    if (!has(i)) continue;
    if (i === 3 && !has(4)) continue; // the minor third of a minor chord is in the name
    extras.push(i === 3 ? '#9' : label);
  }
  if (has(11) && has(10)) extras.push('maj7');
  if (!has(3) && !has(4) && !has(7)) extras.unshift('no5');
  return chordNoteName(rootPc) + suffix + (extras.length ? '(' + extras.join(',') + ')' : '');
}

// Name of the chord that the MIDI notes make: { name, root, bass, quality, slash, approx?, dyad?, interval? } or null (fewer than 2
// distinct notes). `bass` = the pitch class of the lowest note; a lowest note that is not the root makes a slash chord ("C/E").
// Two distinct notes: "E5" for a fifth, else the two names with the interval ("C–E", terza maggiore).
export function identifyChord(midiNotes) {
  const notes = midiNotes.filter((m) => Number.isFinite(m));
  if (notes.length < 2) return null;
  const bassMidi = Math.min(...notes);
  const bass = ((bassMidi % 12) + 12) % 12;
  const pcs = new Set(notes.map((m) => ((m % 12) + 12) % 12));
  if (pcs.size < 2) return null;
  if (pcs.size === 2) {
    const other = [...pcs].find((p) => p !== bass);
    const d = (other - bass + 12) % 12;
    if (d === 7) return { name: chordNoteName(bass) + '5', root: bass, bass, quality: '5', slash: false, dyad: true, interval: DYAD_NAMES[7] };
    return { name: chordNoteName(bass) + '–' + chordNoteName(other), root: bass, bass, quality: 'dyad', slash: false, dyad: true, interval: DYAD_NAMES[d] };
  }
  let best = null;
  for (let root = 0; root < 12; root++) {
    if (!pcs.has(root)) continue;
    const rel = (bass - root + 12) % 12;
    for (const q of QUALITIES) {
      const allowed = new Set([...q.iv, ...q.opt].map((i) => (root + i) % 12));
      let ok = true;
      for (const p of pcs) if (!allowed.has(p)) { ok = false; break; }
      if (!ok) continue;
      let missingCost = 0;
      for (const i of q.iv) {
        if (pcs.has((root + i) % 12)) continue;
        if (!q.opt.includes(i)) { ok = false; break; }
        missingCost += i === 7 ? 1 : 0.6;
      }
      if (!ok) continue;
      let score = 100 - q.cost - missingCost;
      if (rel === 0) score += 8;
      else score -= BASS_ROLE_COST[rel] !== undefined ? BASS_ROLE_COST[rel] : 5;
      if (!best || score > best.score) best = { score, root, q, rel };
    }
  }
  if (best) {
    const slash = best.rel !== 0;
    return { name: chordNoteName(best.root) + best.q.suffix + (slash ? '/' + chordNoteName(bass) : ''), root: best.root, bass, quality: best.q.id, slash };
  }
  return { name: approximateName(bass, pcs), root: bass, bass, quality: 'approx', slash: false, approx: true };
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
