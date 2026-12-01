// Chord shape -> inline SVG string (pure). Everything is drawn with currentColor so the diagram
// follows the page theme; `theme` ('light' | 'dark') forces a colour for use outside a themed page.

const DG_W = 100;
const DG_GRID_X = 24; // left edge of the first string
const DG_STRING_GAP = 13;
const DG_DOT_R = 6.4;
const DG_FINGERS_FROM = 40; // px width from which finger numbers are drawn inside the dots
const DG_ROW_H = 17;
const DG_ROWS = 5;
const DG_TOP = 34; // top of the grid (without label)
const DG_LABEL_H = 20;
const DG_SMALL_BELOW = 48; // px width under which the fret number moves below the grid
const DG_MIN_NUM_PX = 10;

function dgNum(n) {
  return String(Math.round(n * 100) / 100);
}

function dgEscape(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// Options: size = width in px (height follows the aspect ratio), label = chord name drawn on top,
// theme = 'light' | 'dark' (optional).
// fingers = false hides the finger numbers (shape.fingers: per string 1..4 or null).
// capo = N > 0: the shape is relative to a capo on the Nth fret (the frets are counted from it, as in a tab): the first line is the capo
// (drawn in the accent colour) and the description says so.
export function renderDiagramSvg(shape, { size = 64, label = '', theme = '', fingers = true, capo = 0 } = {}) {
  const top = DG_TOP + (label ? DG_LABEL_H : 0);
  const gridH = DG_ROWS * DG_ROW_H;
  // below 48 px the fret number would be unreadable inside the grid margin: it is drawn under the
  // diagram ("5fr") with a font that renders at 10 px at least
  const small = size < DG_SMALL_BELOW && shape.baseFret > 1;
  const numPx = Math.max(19, (DG_MIN_NUM_PX * DG_W) / size);
  const height = top + gridH + 8 + (small ? numPx + 2 : 0);
  const sx = (i) => DG_GRID_X + i * DG_STRING_GAP;
  const rowY = (fret) => top + (fret - shape.baseFret + 0.5) * DG_ROW_H;
  const parts = [];
  const color = theme === 'dark' ? ' style="color:#eceff3"' : theme === 'light' ? ' style="color:#1d2127"' : '';
  const aspect = height / DG_W;
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DG_W} ${dgNum(height)}" width="${dgNum(size)}" height="${dgNum(size * aspect)}" role="img" aria-label="${dgEscape((label ? 'Diagramma ' + label : 'Diagramma accordo') + (capo > 0 ? `, capo al ${capo}° tasto, tasti contati dal capo` : ''))}" class="dg"${color}>`);
  if (label) parts.push(`<text x="${DG_W / 2}" y="15" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor" font-family="ui-monospace,Menlo,Consolas,monospace">${dgEscape(label)}</text>`);
  const left = sx(0);
  const right = sx(5);
  // frets (horizontal lines) and strings
  for (let r = 0; r <= DG_ROWS; r++) {
    const y = top + r * DG_ROW_H;
    const thick = r === 0 && shape.baseFret === 1;
    parts.push(`<line x1="${dgNum(left)}" y1="${dgNum(y)}" x2="${dgNum(right)}" y2="${dgNum(y)}" stroke="currentColor" stroke-width="${thick ? 5 : 1.4}" stroke-linecap="${thick ? 'butt' : 'round'}"${thick ? (capo > 0 ? ' style="stroke:var(--accent, currentColor)"' : '') : ' opacity="0.75"'}/>`);
  }
  for (let i = 0; i < 6; i++) {
    parts.push(`<line x1="${dgNum(sx(i))}" y1="${top}" x2="${dgNum(sx(i))}" y2="${top + gridH}" stroke="currentColor" stroke-width="1.4" opacity="0.75"/>`);
  }
  if (small) {
    const y = top + gridH + 6 + numPx * 0.8;
    parts.push(`<text x="${DG_W / 2 + 2}" y="${dgNum(y)}" text-anchor="end" font-size="${dgNum(numPx)}" font-weight="700" fill="currentColor" font-family="system-ui,sans-serif">${shape.baseFret}</text>`);
    parts.push(`<text x="${DG_W / 2 + 4}" y="${dgNum(y)}" text-anchor="start" font-size="${dgNum(numPx * 0.7)}" font-weight="700" fill="currentColor" font-family="system-ui,sans-serif">fr</text>`);
  } else if (shape.baseFret > 1) {
    parts.push(`<text x="${left - 9.5}" y="${dgNum(top + DG_ROW_H * 0.5 + 5.5)}" text-anchor="end" font-size="${shape.baseFret >= 10 ? 13 : 16}" font-weight="700" fill="currentColor" font-family="system-ui,sans-serif">${shape.baseFret}</text>`);
  }
  // barres
  for (const b of shape.barres || []) {
    const y = rowY(b.fret);
    if (b.to <= b.from) continue; // a single string is just a dot (drawn below)
    // the bar stays between the outer strings (it used to stick out by a dot radius on both sides)
    parts.push(`<rect x="${dgNum(sx(b.from))}" y="${dgNum(y - DG_DOT_R)}" width="${dgNum(sx(b.to) - sx(b.from))}" height="${dgNum(2 * DG_DOT_R)}" rx="${DG_DOT_R}" fill="currentColor"/>`);
  }
  // dots and markers
  shape.frets.forEach((f, i) => {
    const x = sx(i);
    if (f === 'x') {
      parts.push(`<path d="M${dgNum(x - 4)} ${top - 12}l8 8m0-8l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`);
    } else if (f === 0) {
      parts.push(`<circle cx="${dgNum(x)}" cy="${top - 8}" r="4" fill="none" stroke="currentColor" stroke-width="2"/>`);
    } else if (!(shape.barres || []).some((b) => b.to > b.from && b.fret === f && i >= b.from && i <= b.to)) {
      parts.push(`<circle cx="${dgNum(x)}" cy="${dgNum(rowY(f))}" r="${DG_DOT_R}" fill="currentColor"/>`);
    }
  });
  // finger numbers inside the dots, on the fret where each finger goes (a barre shows its number once, on its first string)
  const fg = fingers && size >= DG_FINGERS_FROM && Array.isArray(shape.fingers) ? shape.fingers : null;
  if (fg) {
    const numFill = theme === 'dark' ? '#1d2127' : theme === 'light' ? '#ffffff' : 'var(--bg, #ffffff)';
    shape.frets.forEach((f, i) => {
      const n = fg[i];
      if (f === 'x' || f === 0 || !n) return;
      const inBarre = (shape.barres || []).some((b) => b.fret === f && i > b.from && i <= b.to && n === 1);
      if (inBarre) return;
      const bar = (shape.barres || []).find((b) => b.to > b.from && b.fret === f && i === b.from && n === 1);
      const tx = bar ? (sx(bar.from) + sx(bar.to)) / 2 : sx(i); // a barre shows its number in the middle of the bar
      parts.push(`<text x="${dgNum(tx)}" y="${dgNum(rowY(f) + 3.6)}" class="dg-fn" text-anchor="middle" font-size="10.5" font-weight="700" style="fill:${numFill}" font-family="system-ui,sans-serif">${dgEscape(n)}</text>`);
    });
  }
  parts.push('</svg>');
  return parts.join('');
}
