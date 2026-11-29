// Layout of a tab staff in pixels (pure, runs in Node): measures reflowed to the width of the screen, the position of every
// column, the beat ticks, the stems of the rhythm and the chord labels. The drawing itself is in tabdraw.js.
//
// A system (a line of the staff) = the string letters + as many measures as fit. A measure is never wider than the screen: it is
// packed as tight as the marks allow (the columns keep their order, the spacing follows the time as far as it can), and when
// even that is too wide it is cut between two columns into pieces, one per system.

export const TAB_STAFF = {
  labelW: 20, // the letters of the strings
  padL: 9,
  padR: 9,
  charPx: 7.4, // natural width of a character of the tab
  minMeasure: 64,
  stringGap: 17,
  pillH: 16,
  pillBase: 10, // the pill is `pillBase + digitPx * digits` wide
  digitPx: 8,
  strokeW: 18, // a chord stroke
  labelZone: 26, // above the staff, no diagram
  labelZoneDiagram: 46,
  staffPad: 14, // between the label zone and the first string
  rhythmH: 36, // below the staff: ticks and stems
  tail: 8,
};

// Letters of the rows from the top: from the tuning notes (low to high) when they are known, else the standard ones.
export function tabRowLabels(rowCount, tuningNotes) {
  if (Array.isArray(tuningNotes) && tuningNotes.length === rowCount) {
    return tuningNotes.slice().reverse().map((n, i) => (i === 0 && n === 'E' ? 'e' : n));
  }
  if (rowCount === 6) return ['e', 'B', 'G', 'D', 'A', 'E'];
  if (rowCount === 4) return ['G', 'D', 'A', 'E'];
  if (rowCount === 5) return ['e', 'B', 'G', 'D', 'A'];
  if (rowCount === 7) return ['e', 'B', 'G', 'D', 'A', 'E', 'B'];
  return Array.from({ length: rowCount }, () => '-');
}

export const pillWidth = (fret) => TAB_STAFF.pillBase + TAB_STAFF.digitPx * String(fret).length;

// What the marks of a note need to the left and to the right of its pill.
function noteExtents(n) {
  const w = n.fret === null ? 14 : pillWidth(n.fret);
  let before = 0;
  let after = 0;
  if (n.pre && n.tech) before = 12;
  else if (n.tech === '~') after = 26;
  else if (n.tech === 'b' || n.tech === '^' || n.tech === 'r') after = 14;
  return { w, before, after };
}

// The visual spec of the columns of a measure: width of the mark, space before and after it, the gap that a link (an arc, a
// slide) to the next column needs.
export function columnSpecs(measure, analysis) {
  return measure.columns.map((col, ci) => {
    const item = analysis ? analysis.items[ci] : null;
    if (item && (item.kind === 'chord' || item.kind === 'muted')) return { w: TAB_STAFF.strokeW, before: 0, after: 0, link: false };
    let w = 0; let before = 0; let after = 0; let link = false;
    for (const n of col.notes) {
      const e = noteExtents(n);
      w = Math.max(w, e.w); before = Math.max(before, e.before); after = Math.max(after, e.after);
      if (n.tech && !n.pre && 'hp/\\s'.includes(n.tech)) link = true;
    }
    return { w, before, after, link };
  });
}

const gapBetween = (a, b) => a.w / 2 + a.after + b.before + b.w / 2 + 4 + (a.link ? 12 : 0);

// The smallest width of the columns c0..c1-1 of a measure.
function packedWidth(specs, c0, c1) {
  if (c1 <= c0) return 0;
  let x = specs[c0].before + specs[c0].w / 2;
  for (let i = c0 + 1; i < c1; i++) x += gapBetween(specs[i - 1], specs[i]);
  return TAB_STAFF.padL + x + specs[c1 - 1].w / 2 + specs[c1 - 1].after + TAB_STAFF.padR;
}

// Pieces of a measure that each fit in `avail` pixels: [[c0, c1], ...]
function splitMeasure(specs, c0, c1, avail) {
  if (packedWidth(specs, c0, c1) <= avail || c1 - c0 < 2) return [[c0, c1]];
  let best = -1;
  let bestScore = Infinity;
  for (let c = c0 + 1; c < c1; c++) {
    const l = packedWidth(specs, c0, c);
    const r = packedWidth(specs, c, c1);
    // balanced halves; do not cut a link (a hammer-on, a slide) if another place is almost as good
    const score = Math.abs(l - r) + (specs[c - 1].link ? 40 : 0);
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return [...splitMeasure(specs, c0, best, avail), ...splitMeasure(specs, best, c1, avail)];
}

// measures: [{ columns, chords, len, beats }]; analyses: analyzeTabMeasure results (or null). width: px of the whole line.
// Returns { systems: [{ pieces, labels, hasDiagram, width }] }. A piece:
//   { m, c0, c1, x0, w, startsM, endsM, posStart, posEnd, cols: [{ ci, x }] (x: from the left of the system), knots, ticks, stems }
// `knots` map the time in the measure (0..1) to x in px (the cursor follows them), `ticks` are the beats and the eighths.
export function layoutTabStaff(measures, analyses, { width = 320, justifyLast = false } = {}) {
  const S = TAB_STAFF;
  const avail = Math.max(120, Math.floor(width) - S.labelW);
  const all = [];
  measures.forEach((meas, m) => {
    const an = analyses ? analyses[m] : null;
    const specs = columnSpecs(meas, an);
    const n = meas.columns.length;
    const len = Math.max(1, meas.len);
    const natFull = Math.max(S.minMeasure, S.padL + S.padR + len * S.charPx);
    const ranges = n ? splitMeasure(specs, 0, n, avail) : [[0, 0]];
    ranges.forEach(([c0, c1], k) => {
      const posStart = c0 === 0 ? 0 : (meas.columns[c0 - 1].pos + meas.columns[c0].pos) / 2;
      const posEnd = c1 >= n ? 1 : (meas.columns[c1 - 1].pos + meas.columns[c1].pos) / 2;
      const minW = n ? Math.max(packedWidth(specs, c0, c1), S.minMeasure * (ranges.length > 1 ? 0.6 : 0.7)) : S.minMeasure;
      const natW = Math.max(minW, S.padL + S.padR + (natFull - S.padL - S.padR) * (posEnd - posStart));
      all.push({ m, c0, c1, specs, minW: Math.min(minW, avail), natW: Math.min(Math.max(natW, minW), avail), startsM: c0 === 0, endsM: c1 >= n, posStart, posEnd, k, of: ranges.length });
    });
  });
  // fill the systems
  const systems = [];
  let cur = null;
  for (const pc of all) {
    // a measure joins the line while the natural widths fit (squeezed by up to 8 %) and the packed ones fit for sure
    if (cur && (cur.min + pc.minW > avail || cur.nat + pc.natW > avail * 1.08)) cur = null;
    if (!cur) { cur = { pcs: [], min: 0, nat: 0 }; systems.push(cur); }
    cur.pcs.push(pc);
    cur.min += pc.minW;
    cur.nat += pc.natW;
  }
  const out = systems.map((sys, si) => {
    const last = si === systems.length - 1;
    const sumNat = sys.pcs.reduce((a, p) => a + p.natW, 0);
    const sumMin = sys.min;
    let widths;
    if (sumNat <= avail) {
      // everything at its natural width; stretch the lines that are not the last one so that they fill the line
      const scale = last && !justifyLast ? 1 : Math.min(1.8, avail / sumNat);
      widths = sys.pcs.map((p) => p.natW * scale);
    } else {
      const t = sumNat > sumMin ? (avail - sumMin) / (sumNat - sumMin) : 0;
      widths = sys.pcs.map((p) => p.minW + t * (p.natW - p.minW));
    }
    let x = S.labelW;
    const pieces = sys.pcs.map((pc, i) => {
      const meas = measures[pc.m];
      const piece = buildPiece(meas, pc, x, widths[i]);
      x += widths[i];
      return piece;
    });
    return { pieces, width: x, labels: [], hasDiagram: false };
  });
  for (const sys of out) layoutLabels(sys, measures, analyses, width);
  return { systems: out };
}

function buildPiece(meas, pc, x0, w) {
  const S = TAB_STAFF;
  const { c0, c1, specs } = pc;
  const n = c1 - c0;
  const span = Math.max(1e-6, pc.posEnd - pc.posStart);
  const xs = [];
  if (n) {
    const innerL = S.padL;
    const innerW = w - S.padL - S.padR;
    // the last position that column i may take so that the ones after it still fit
    const upper = new Array(n);
    upper[n - 1] = w - S.padR - specs[c1 - 1].w / 2 - specs[c1 - 1].after;
    for (let i = n - 2; i >= 0; i--) upper[i] = upper[i + 1] - gapBetween(specs[c0 + i], specs[c0 + i + 1]);
    for (let i = 0; i < n; i++) {
      const sp = specs[c0 + i];
      const prop = innerL + ((meas.columns[c0 + i].pos - pc.posStart) / span) * innerW;
      const low = i === 0 ? innerL + sp.before + sp.w / 2 : xs[i - 1] + gapBetween(specs[c0 + i - 1], sp);
      xs.push(Math.min(Math.max(prop, low), upper[i]));
    }
  }
  const knots = [[pc.posStart, S.padL]];
  for (let i = 0; i < n; i++) knots.push([meas.columns[c0 + i].pos, xs[i]]);
  knots.push([pc.posEnd, w - S.padR]);
  // keep the knots strictly increasing in x (a column at the very edge)
  for (let i = 1; i < knots.length; i++) if (knots[i][1] < knots[i - 1][1]) knots[i][1] = knots[i - 1][1];
  const xAt = (pos) => {
    for (let i = 1; i < knots.length; i++) {
      if (pos <= knots[i][0] + 1e-9) {
        const [p0, a] = knots[i - 1];
        const [p1, b] = knots[i];
        return p1 > p0 ? a + ((pos - p0) / (p1 - p0)) * (b - a) : b;
      }
    }
    return knots[knots.length - 1][1];
  };
  const beats = Math.max(1, Math.round(Number(meas.beats) || 4));
  const ticks = [];
  for (let b = 0; b < beats * 2; b++) {
    const pos = b / (beats * 2);
    if (pos < pc.posStart - 1e-9 || pos >= pc.posEnd - 1e-9) continue;
    ticks.push({ x: x0 + xAt(pos), level: b % 2 === 0 ? 0 : 1, beat: b % 2 === 0 ? b / 2 + 1 : 0 });
  }
  // stems: how long a note lasts in sixteenths (to the next column or the end of the bar), beams inside a beat
  const stems = [];
  for (let i = 0; i < n; i++) {
    const ci = c0 + i;
    const pos = meas.columns[ci].pos;
    const next = ci + 1 < meas.columns.length ? meas.columns[ci + 1].pos : 1;
    const slots = Math.max(1, Math.round((next - pos) * beats * 4));
    stems.push({ ci, x: x0 + xs[i], level: slots >= 4 ? 0 : slots >= 2 ? 1 : 2, beat: Math.floor(pos * beats + 1e-6), beam: 0 });
  }
  for (let i = 0; i + 1 < stems.length; i++) {
    if (stems[i].beat === stems[i + 1].beat && stems[i].level > 0 && stems[i + 1].level > 0) stems[i].beam = Math.min(stems[i].level, stems[i + 1].level);
  }
  return {
    m: pc.m, c0, c1, x0, w, startsM: pc.startsM, endsM: pc.endsM, posStart: pc.posStart, posEnd: pc.posEnd,
    cols: xs.map((x, i) => ({ ci: c0 + i, x: x0 + x })), knots: knots.map(([p, x]) => [p, x0 + x]), ticks, stems,
  };
}

// x (px from the left of the system) of the time `pos` (0..1 of the measure) in a piece, or null when it is not in it.
export function pieceXAt(piece, pos) {
  if (pos < piece.posStart - 1e-9 || pos > piece.posEnd + 1e-9) return null;
  const k = piece.knots;
  for (let i = 1; i < k.length; i++) {
    if (pos <= k[i][0] + 1e-9) {
      const [p0, a] = k[i - 1];
      const [p1, b] = k[i];
      return p1 > p0 ? a + ((pos - p0) / (p1 - p0)) * (b - a) : b;
    }
  }
  return k[k.length - 1][1];
}

// Where the time `pos` of measure `m` is: { system, piece, x } in the layout, or null.
export function tabCursorPlace(layout, m, pos) {
  for (let si = 0; si < layout.systems.length; si++) {
    const sys = layout.systems[si];
    for (let pi = 0; pi < sys.pieces.length; pi++) {
      const pc = sys.pieces[pi];
      if (pc.m !== m) continue;
      const x = pieceXAt(pc, pos);
      if (x !== null && (pos < pc.posEnd - 1e-9 || pc.endsM)) return { system: si, piece: pi, x };
    }
  }
  return null;
}

const nameWidth = (name) => Math.round(8.8 * name.length + 12);
const DIAGRAM_W = 30;

// The chord labels of a system: the written names and the chords recognized from the strokes, each over its column; the voice
// (a small diagram) the first time it shows in the system. They never overlap and never leave the line.
function layoutLabels(sys, measures, analyses, width) {
  const cand = [];
  for (const pc of sys.pieces) {
    const meas = measures[pc.m];
    const an = analyses ? analyses[pc.m] : null;
    const colX = new Map(pc.cols.map((c) => [c.ci, c.x]));
    const seenAt = new Set();
    const add = (ci, name, written, shape, key) => {
      const x = colX.get(ci);
      if (x === undefined) return;
      const id = ci + '|' + name;
      if (seenAt.has(id)) return;
      seenAt.add(id);
      cand.push({ name, x, m: pc.m, ci, written, recognized: !written, shape: shape || null, key: key || name });
    };
    meas.chords.forEach((c) => {
      if (c.col < pc.c0 || c.col >= pc.c1) return;
      const item = an ? an.items[c.col] : null;
      const run = item && item.run >= 0 && an.runs[item.run] && an.runs[item.run].name === c.name ? an.runs[item.run] : null;
      add(c.col, c.name, true, c.shape || (run && run.shape), c.name + '|' + (c.shape ? c.shape.frets.join('.') : ''));
    });
    if (an) {
      let labelledRun = -1;
      for (let ci = pc.c0; ci < pc.c1; ci++) {
        const it = an.items[ci];
        if (it.kind !== 'chord') continue;
        const run = an.runs[it.run];
        if (it.first || (labelledRun !== it.run && !cand.some((c) => c.m === pc.m && c.ci === ci))) {
          if (!run.written || !meas.chords.some((c) => c.col === ci)) add(ci, run.name, run.written, run.shape, run.name + '|' + run.frets.join('.'));
          labelledRun = it.run;
        }
      }
    }
  }
  cand.sort((a, b) => a.x - b.x);
  // the same chord twice in a row, close together (a strummed bar written chord by chord): one label
  const kept = [];
  const shownKeys = new Set();
  let end = -1e9;
  for (const c of cand) {
    const prev = kept[kept.length - 1];
    if (prev && prev.name === c.name && c.x - prev.x < 90 && !c.written) continue;
    let w = nameWidth(c.name);
    const diagram = !!c.shape && !shownKeys.has(c.key);
    let x = Math.max(c.x - w / 2 + 6, end + 3, 1);
    let withDiagram = diagram;
    const total = () => w + (withDiagram ? DIAGRAM_W + 2 : 0);
    if (x + total() > width - 1) x = Math.max(1, width - 1 - total());
    if (x < end + 3 && withDiagram) { withDiagram = false; x = Math.max(c.x - w / 2 + 6, end + 3, 1); if (x + total() > width - 1) x = Math.max(1, width - 1 - total()); }
    if (x < end + 1 && kept.length && kept[kept.length - 1].diagram) {
      // the diagram of the previous chord gives way to the name of this one
      const pv = kept[kept.length - 1];
      shownKeys.delete(pv.key);
      pv.diagram = false;
      pv.lw = pv.nameW;
      end = pv.lx + pv.lw;
      x = Math.max(c.x - w / 2 + 6, end + 3, 1);
      if (x + total() > width - 1) x = Math.max(1, width - 1 - total());
    }
    if (x < end + 1) x = end + 3; // pushed right; the pass below moves the labels left together
    if (withDiagram) shownKeys.add(c.key);
    kept.push({ ...c, lx: x, lw: total(), nameW: w, diagram: withDiagram });
    end = x + total();
  }
  // labels pushed past the right edge: shift them left together while there is room, else drop the last recognized ones
  for (let guard = 0; guard < kept.length; guard++) {
    for (let i = kept.length - 1; i >= 0; i--) {
      const limit = i === kept.length - 1 ? width - 1 : kept[i + 1].lx - 3;
      if (kept[i].lx + kept[i].lw > limit) kept[i].lx = limit - kept[i].lw;
    }
    if (kept.length && kept[0].lx < 1) {
      const idx = kept.map((k, i) => (k.recognized ? i : -1)).filter((i) => i >= 0).pop();
      kept.splice(idx === undefined ? kept.length - 1 : idx, 1);
      for (let i = 0, e = 0; i < kept.length; i++) { kept[i].lx = Math.max(kept[i].lx, e + 0); e = kept[i].lx + kept[i].lw + 3; }
    } else break;
  }
  sys.labels = kept;
  sys.hasDiagram = kept.some((l) => l.diagram);
}

// Height of a system in px.
export function systemHeight(sys, rows = 6) {
  const S = TAB_STAFF;
  return (sys.hasDiagram ? S.labelZoneDiagram : S.labelZone) + S.staffPad + (rows - 1) * S.stringGap + S.rhythmH + S.tail;
}

export function staffTop(sys) {
  return (sys.hasDiagram ? TAB_STAFF.labelZoneDiagram : TAB_STAFF.labelZone) + TAB_STAFF.staffPad;
}
