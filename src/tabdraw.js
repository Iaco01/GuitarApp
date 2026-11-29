// SVG of a system of the tab staff (pure, runs in Node: it builds strings). The geometry comes from tablayout.js. Colors and fonts
// are CSS (classes tb-*), so that the themes and the part colors apply without redrawing.

import { TAB_STAFF, pillWidth, staffTop, systemHeight } from './tablayout.js';

const num = (v) => Math.round(v * 100) / 100;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The label of a bend from the distance (in frets) to the note it reaches.
export function bendLabel(semitones) {
  if (!(semitones > 0)) return '1';
  if (semitones === 1) return '½';
  if (semitones === 2) return '1';
  if (semitones === 3) return '1½';
  return '2';
}

// The next note on a string after column `ci`: { ci, note } or null.
function nextOnString(measure, ci, string) {
  for (let k = ci + 1; k < measure.columns.length; k++) {
    const n = measure.columns[k].notes.find((q) => q.string === string);
    if (n) return { ci: k, note: n };
  }
  return null;
}

function techniqueSvg(n, x, y, w, measure, ci, colX) {
  const out = [];
  const t = n.tech;
  if (!t || n.fret === null) return out;
  const r = x + w / 2;
  const l = x - w / 2;
  if (n.pre) {
    // a slide into the note: a short oblique line before the pill
    const up = t === '/' || t === 's';
    out.push(`<path class="tb-tech" d="M${num(l - 12)} ${num(y + (up ? 5 : -5))}L${num(l - 1)} ${num(y + (up ? -4 : 4))}"/>`);
    return out;
  }
  const target = nextOnString(measure, ci, n.string);
  const tx = target && colX.has(target.ci) ? colX.get(target.ci) : null;
  const tw = target ? pillWidth(target.note.fret === null ? 0 : target.note.fret) : 0;
  if (t === 'h' || t === 'p') {
    const x1 = r - 2;
    const x2 = tx !== null ? tx - tw / 2 + 2 : r + 14;
    const top = y - 11;
    out.push(`<path class="tb-tech tb-arc" d="M${num(x1)} ${num(top + 2)}Q${num((x1 + x2) / 2)} ${num(top - 12)} ${num(x2)} ${num(top + 2)}"/>`);
    out.push(`<text class="tb-tech-lbl" x="${num((x1 + x2) / 2)}" y="${num(top - 5)}" text-anchor="middle">${t}</text>`);
  } else if (t === '/' || t === '\\' || t === 's') {
    const up = t === '/' || (t === 's' && target && target.note.fret > n.fret);
    const x1 = r + 1;
    const x2 = tx !== null ? tx - tw / 2 - 1 : r + 13;
    out.push(`<path class="tb-tech" d="M${num(x1)} ${num(y + (up ? 5 : -5))}L${num(x2)} ${num(y + (up ? -5 : 5))}"/>`);
  } else if (t === 'b' || t === '^') {
    const d = target && target.note.fret !== null ? target.note.fret - n.fret : 2;
    const bx = r + 2;
    out.push(`<path class="tb-tech tb-bend" d="M${num(bx)} ${num(y - 7)}C${num(bx + 9)} ${num(y - 9)} ${num(bx + 11)} ${num(y - 17)} ${num(bx + 11)} ${num(y - 26)}"/>`);
    out.push(`<path class="tb-tech-fill" d="M${num(bx + 6.5)} ${num(y - 25)}L${num(bx + 11)} ${num(y - 33)}L${num(bx + 15.5)} ${num(y - 25)}Z"/>`);
    out.push(`<text class="tb-tech-lbl" x="${num(bx + 11)}" y="${num(y - 36)}" text-anchor="middle">${bendLabel(d)}</text>`);
  } else if (t === 'r') {
    const bx = r + 2;
    out.push(`<path class="tb-tech tb-rel" d="M${num(bx)} ${num(y - 18)}C${num(bx + 9)} ${num(y - 16)} ${num(bx + 11)} ${num(y - 8)} ${num(bx + 11)} ${num(y + 2)}"/>`);
    out.push(`<path class="tb-tech-fill" d="M${num(bx + 6.5)} ${num(y)}L${num(bx + 11)} ${num(y + 8)}L${num(bx + 15.5)} ${num(y)}Z"/>`);
  } else if (t === '~') {
    const bx = r + 2;
    out.push(`<path class="tb-tech tb-vib" d="M${num(bx)} ${num(y)}q3.2 -5 6.4 0t6.4 0t6.4 0t6.4 0"/>`);
  }
  return out;
}

// svg string of a system. `opts`: { rows, letters: [string], width }
export function renderSystemSvg(sys, measures, analyses, { rows = 6, letters = [], width = 320 } = {}) {
  const S = TAB_STAFF;
  const top = staffTop(sys);
  const gap = S.stringGap;
  const bottom = top + (rows - 1) * gap;
  const height = systemHeight(sys, rows);
  const rowY = (r) => top + r * gap;
  const tickY = bottom + 9;
  const stemTop = bottom + 18;
  const stemBot = bottom + 34;
  const p = [];
  p.push(`<svg class="tb-svg" xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}" role="img" aria-label="Rigo della tab">`);
  for (const pc of sys.pieces) {
    const meas = measures[pc.m];
    const an = analyses ? analyses[pc.m] : null;
    const x0 = pc.x0;
    const x1 = pc.x0 + pc.w;
    const colX = new Map(pc.cols.map((c) => [c.ci, c.x]));
    p.push(`<g class="tb-piece" data-m="${pc.m}" data-p="${pc.c0}">`);
    p.push(`<rect class="tb-mbg" x="${num(x0)}" y="${num(top - 12)}" width="${num(pc.w)}" height="${num(bottom - top + 24 + 42)}" rx="6"/>`);
    // the beat grid under the staff
    for (const t of pc.ticks) {
      if (t.level === 0) {
        p.push(`<line class="tb-tick" x1="${num(t.x)}" y1="${num(tickY)}" x2="${num(t.x)}" y2="${num(tickY + 7)}"/>`);
        p.push(`<text class="tb-beatn" x="${num(t.x + 3)}" y="${num(tickY + 7)}">${t.beat}</text>`);
      } else p.push(`<line class="tb-tick sub" x1="${num(t.x)}" y1="${num(tickY + 2)}" x2="${num(t.x)}" y2="${num(tickY + 6)}"/>`);
    }
    // strings
    for (let r = 0; r < rows; r++) {
      p.push(`<line class="tb-str" x1="${num(x0)}" y1="${num(rowY(r))}" x2="${num(x1)}" y2="${num(rowY(r))}" stroke-width="${num(0.9 + (r * 0.9) / Math.max(1, rows - 1))}"/>`);
    }
    // bars
    if (pc.startsM) p.push(`<line class="tb-bar" x1="${num(x0 + 0.5)}" y1="${num(top)}" x2="${num(x0 + 0.5)}" y2="${num(bottom)}"/>`);
    if (pc.endsM) p.push(`<line class="tb-bar" x1="${num(x1 - 0.5)}" y1="${num(top)}" x2="${num(x1 - 0.5)}" y2="${num(bottom)}"/>`);
    else p.push(`<line class="tb-bar cont" x1="${num(x1 - 0.5)}" y1="${num(top)}" x2="${num(x1 - 0.5)}" y2="${num(bottom)}"/>`);
    if (pc.startsM) p.push(`<text class="tb-mnum" x="${num(x0 + 4)}" y="${num(top - 5)}">${pc.m + 1}</text>`);
    // the stems of the rhythm and their beams
    for (let i = 0; i < pc.stems.length; i++) {
      const s = pc.stems[i];
      p.push(`<line class="tb-stem" data-m="${pc.m}" data-c="${s.ci}" x1="${num(s.x)}" y1="${num(stemTop)}" x2="${num(s.x)}" y2="${num(stemBot)}"/>`);
      const nx = pc.stems[i + 1];
      if (s.beam > 0 && nx) {
        p.push(`<line class="tb-beam" x1="${num(s.x)}" y1="${num(stemBot)}" x2="${num(nx.x)}" y2="${num(stemBot)}"/>`);
        if (s.beam > 1) p.push(`<line class="tb-beam" x1="${num(s.x)}" y1="${num(stemBot - 5)}" x2="${num(nx.x)}" y2="${num(stemBot - 5)}"/>`);
      } else if (s.level > 0 && !(i > 0 && pc.stems[i - 1].beam > 0)) {
        p.push(`<path class="tb-flag" d="M${num(s.x)} ${num(stemBot)}l6 -6"/>`);
        if (s.level > 1) p.push(`<path class="tb-flag" d="M${num(s.x)} ${num(stemBot - 5)}l6 -6"/>`);
      }
    }
    // the columns
    pc.cols.forEach((c) => {
      const col = meas.columns[c.ci];
      const item = an ? an.items[c.ci] : null;
      const x = c.x;
      const key = `data-m="${pc.m}" data-c="${c.ci}"`;
      if (item && (item.kind === 'chord' || item.kind === 'muted')) {
        const strings = col.notes.map((n) => n.string);
        const y1 = rowY(Math.min(...strings));
        const y2 = rowY(Math.max(...strings));
        const down = item.dir === 'D';
        const muted = item.kind === 'muted';
        p.push(`<g class="tb-col tb-stroke${muted ? ' muted' : ''}" ${key} data-dir="${item.dir}">`);
        p.push(`<rect class="tb-rake" x="${num(x - 6)}" y="${num(y1 - 6)}" width="12" height="${num(y2 - y1 + 12)}" rx="6"/>`);
        if (muted) {
          for (const n of col.notes) p.push(`<path class="tb-x" d="M${num(x - 3.5)} ${num(rowY(n.string) - 3.5)}l7 7m0 -7l-7 7"/>`);
        } else {
          p.push(`<line class="tb-shaft" x1="${num(x)}" y1="${num(y1 - 1)}" x2="${num(x)}" y2="${num(y2 + 1)}"/>`);
          p.push(down
            ? `<path class="tb-head" d="M${num(x - 5.5)} ${num(y2 - 6)}L${num(x)} ${num(y2 + 4.5)}L${num(x + 5.5)} ${num(y2 - 6)}Z"/>`
            : `<path class="tb-head" d="M${num(x - 5.5)} ${num(y1 + 6)}L${num(x)} ${num(y1 - 4.5)}L${num(x + 5.5)} ${num(y1 + 6)}Z"/>`);
        }
        p.push(`<rect class="tb-hit" ${key} x="${num(x - 13)}" y="${num(y1 - 10)}" width="26" height="${num(y2 - y1 + 20)}" fill="transparent"/>`);
        p.push('</g>');
        return;
      }
      p.push(`<g class="tb-col" ${key}>`);
      const strs = col.notes.map((n) => n.string);
      if (col.notes.length >= 2) {
        const wmax = Math.max(...col.notes.map((n) => (n.fret === null ? 14 : pillWidth(n.fret))));
        const ya = rowY(Math.min(...strs));
        const yb = rowY(Math.max(...strs));
        p.push(`<path class="tb-dyad" d="M${num(x - wmax / 2 - 3)} ${num(ya - 4)}q-3 0 -3 3v${num(yb - ya - 6)}q0 3 3 3"/>`);
      }
      for (const n of col.notes) {
        const y = rowY(n.string);
        if (n.fret === null) {
          p.push(`<path class="tb-x" d="M${num(x - 5)} ${num(y - 5)}l10 10m0 -10l-10 10"/>`);
          continue;
        }
        const w = pillWidth(n.fret);
        p.push(`<rect class="tb-pill" x="${num(x - w / 2)}" y="${num(y - S.pillH / 2)}" width="${w}" height="${S.pillH}" rx="${S.pillH / 2}"/>`);
        p.push(`<text class="tb-fret" x="${num(x)}" y="${num(y + 4.8)}" text-anchor="middle">${n.fret}</text>`);
        for (const t of techniqueSvg(n, x, y, w, meas, c.ci, colX)) p.push(t);
      }
      p.push('</g>');
    });
    p.push('</g>');
  }
  // the letters of the strings (once per system)
  for (let r = 0; r < rows; r++) {
    p.push(`<text class="tb-lbl" x="${S.labelW / 2 - 1}" y="${num(rowY(r) + 4.5)}" text-anchor="middle">${esc(letters[r] || '')}</text>`);
  }
  p.push('</svg>');
  return p.join('');
}

// The text of the bubble of a stroke: the notes, string by string, from the bass.
export function strokeSummary(item, letters) {
  const bits = [];
  const sorted = item.notes.slice().sort((a, b) => b.string - a.string);
  for (const n of sorted) bits.push(`${letters[n.string] || n.string + 1} ${n.fret === null ? 'x' : n.fret}`);
  return bits.join(' · ');
}
