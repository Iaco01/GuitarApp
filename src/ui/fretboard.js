// Fretboard editor (round 17): draw a chord on a vertical fretboard. Tap a cell = a finger (tap again: finger number 1-2-3-4, then it is
// freed); drag sideways along a fret = barre; the circle/cross row above the nut = open/muted string. Every change is saved at once
// (onChange), sounds the string, and updates the name; Undo instead of confirmations.

import { domEl, domClear } from './dom.js';
import { renderDiagramSvg } from '../diagram.js';
import { getDevice, saveDevice } from '../storage.js';
import { emptyChord, toggleDot, toggleOpen, setBarre, setChordName, chordShape, chordLabel, chordNotes, strumPlan, addChordWithId, updateChord, removeChord, setSheetCapo, SHEET_MAX_FRET } from '../sheet.js';

const FB_MOVE_PX = 10;
const FB_STRING_NAMES = ['Mi basso', 'La', 'Re', 'Sol', 'Si', 'Mi cantino'];
const FB_STRING_LETTERS = ['Mi', 'La', 'Re', 'Sol', 'Si', 'Mi']; // same notation as the labels above (the UI is Italian)
const FB_NOTICE_MS = 4000;
const FB_INLAYS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24, 27]; // real frets with a dot; 12 and 24 have two
const FB_HELP = 'Tocca un tasto per il dito · trascina lungo un tasto per il barré · ○/× sopra: corda vuota o muta · i numeri sono i tasti veri del manico';
const FB_UNDO_MAX = 60;
const FB_UNDO_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';
const FB_PLAY_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

const fbBlank = (c) => c.frets.every((f) => f === 0);

// Opens the editor over the current screen. `index`: the chord to edit, or null for a new one (added to the sheet at the first change;
// `startChord` = a ready chord to start from, added at once). Returns close({ silent }).
export function openFretboard({ song, index = null, startChord = null, partId, audio, onChange, onDone }) {
  let cur = song;
  let idx = index;
  let chord = index !== null && song.sheet.chords[index] ? song.sheet.chords[index] : startChord ? { ...startChord } : emptyChord();
  if (index !== null && !song.sheet.chords[index]) idx = null;
  const undoStack = []; // { chord, capo, had }
  let lastCapoAt = 0;
  let closed = false;
  let editingName = false;

  function store() {
    if (idx === null) {
      const r = addChordWithId(cur, chord, { partId }); // in the part it was started from, at its end
      cur = r.song;
      idx = cur.sheet.chords.findIndex((c) => c.id === r.chordId);
      chord = cur.sheet.chords[idx];
    } else cur = updateChord(cur, idx, chord);
    onChange(cur);
  }
  const capo = () => cur.sheet.capo;
  const tuning = () => cur.sheet.tuning;

  function push(entry) {
    undoStack.push(entry);
    if (undoStack.length > FB_UNDO_MAX) undoStack.shift();
  }
  function change(next) {
    push({ chord, capo: capo(), had: idx !== null });
    chord = next;
    store();
    paint();
  }
  function undo() {
    const e = undoStack.pop();
    if (!e) return;
    cur = setSheetCapo(cur, e.capo);
    chord = e.chord;
    if (!e.had && idx !== null) {
      cur = removeChord(cur, idx);
      idx = null;
    } else if (idx !== null) cur = updateChord(cur, idx, chord);
    onChange(cur);
    paint();
  }
  function stepCapo(d) {
    const next = Math.min(12, Math.max(0, capo() + d));
    if (next === capo()) return;
    if (!(undoStack.length && undoStack[undoStack.length - 1].capoOnly && Date.now() - lastCapoAt < 1500)) push({ chord, capo: capo(), had: idx !== null, capoOnly: true });
    lastCapoAt = Date.now();
    cur = setSheetCapo(cur, next);
    onChange(cur);
    paint();
    showCapo();
  }
  // brings the capo bar (just under the strip of open strings) into view
  function showCapo() {
    const to = () => { scroller.scrollTop = capo() > 0 ? Math.max(0, (capo() - 1) * rowPx()) : 0; };
    to();
    requestAnimationFrame(to); // once more after the layout, in case the first call came before the new rows had a height
  }

  // ---- sound ----
  function sing(string, fret) {
    const midi = tuning()[string] + capo() + fret;
    audio.play(strumPlan([{ string, midi }], { durSec: 1.2 }), { tag: 'fret' });
  }
  function listen() {
    audio.play(strumPlan(chordNotes(chord, capo(), tuning())), { cut: true, tag: 'listen' });
  }

  // ---- DOM ----
  const prev = domEl('span', { class: 'fb-prev', id: 'fb-prev' });
  const nameBtn = domEl('button', { type: 'button', class: 'fb-name', id: 'fb-name', onclick: () => startNameEdit() });
  const soundsEl = domEl('span', { class: 'fb-sounds', id: 'fb-sounds' });
  const autoBtn = domEl('button', { type: 'button', class: 'btn small fb-auto', id: 'fb-auto', onclick: () => { change(setChordName(chord, '')); } }, 'Usa il nome automatico');
  // fixed height, always there even when empty: the neck below must not move while a chord is drawn
  const nameBox = domEl('div', { class: 'fb-namebox' }, nameBtn, domEl('div', { class: 'fb-line2' }, soundsEl, autoBtn));
  const top = domEl('div', { class: 'fb-top' }, prev, nameBox);

  let helpEl = null;
  if (!getDevice().fretHelpSeen) {
    helpEl = domEl('div', { class: 'fb-help', id: 'fb-help' }, domEl('span', null, FB_HELP),
      domEl('button', { type: 'button', class: 'btn icon', 'aria-label': 'Chiudi il suggerimento', id: 'fb-help-close', onclick: () => {
        helpEl.remove();
        helpEl = null;
        try { saveDevice({ ...getDevice(), fretHelpSeen: true }); } catch { /* not essential */ }
      } }, '✕'));
  }

  // The touch is read from the pointer events, not from "click": a phone moves the click of a tap near the top of the first fret to the
  // nearest button (these ones), which would mute a string that nobody touched. A click from the keyboard (detail 0) still works.
  let markDown = -1;
  const marks = FB_STRING_LETTERS.map((l, s) => domEl('button', {
    type: 'button', class: 'fb-mark', 'data-s': String(s),
    onpointerdown: () => { markDown = s; },
    onpointerup: () => { if (markDown === s) { markDown = -1; tapMark(s); } },
    onpointercancel: () => { markDown = -1; },
    onclick: (e) => { if (e.detail === 0) tapMark(s); },
  }));
  const band = domEl('div', { class: 'fb-band', id: 'fb-band' });
  const head = domEl('div', { class: 'fb-head' }, domEl('div', { class: 'fb-marks' }, marks), band);

  const board = domEl('div', { class: 'fb-board', id: 'fb-board', 'aria-label': 'Manico: tocca una casella per mettere un dito' });
  const dotsEl = domEl('div', { class: 'fb-dots', id: 'fb-dots' });
  const press = domEl('span', { class: 'fb-press', hidden: true });
  const ghost = domEl('span', { class: 'fb-barre ghost', hidden: true });
  const deadEl = domEl('span', { class: 'fb-dead', id: 'fb-dead', hidden: true });
  const capoBar = domEl('span', { class: 'fb-capobar', id: 'fb-capobar', hidden: true });
  // The neck is drawn in REAL frets: with a capo on the Nth fret the rows above it are switched off and the bar sits on row N.
  // Everything at or below the capo is relative to it (what is stored), the row numbers are the real ones.
  let builtFor = -1;
  const rows = () => capo() + SHEET_MAX_FRET;
  function buildBoard() {
    if (builtFor === capo()) return;
    builtFor = capo();
    domClear(board);
    board.style.setProperty('--rows', String(rows()));
    board.style.setProperty('--cap', String(capo()));
    for (let s = 0; s < 6; s++) board.append(domEl('span', { class: 'fb-str', style: { '--s': String(s) } }));
    for (let f = 1; f <= rows(); f++) {
      board.append(domEl('span', { class: 'fb-num' + (FB_INLAYS.includes(f) ? ' inlay' : '') + (f <= capo() ? ' off' : ''), style: { '--fr': String(f - 1) } }, String(f)));
      if (FB_INLAYS.includes(f) && f > capo()) {
        for (const x of f === 12 || f === 24 ? [2, 4] : [3]) board.append(domEl('span', { class: 'fb-inlay', style: { '--fr': String(f - 1), '--x': String(x) } }));
      }
    }
    board.append(deadEl, capoBar, dotsEl, press, ghost);
    deadEl.hidden = capo() < 2;
    capoBar.hidden = capo() < 1;
    capoBar.textContent = capo() > 0 ? `Capo ${capo()}°` : '';
  }
  const notice = domEl('div', { class: 'fb-notice', id: 'fb-notice', role: 'status', hidden: true });
  const scroller = domEl('div', { class: 'fb-scroll', id: 'fb-scroll' }, domEl('div', { class: 'fb-inner' }, head, board));
  const rowPx = () => parseFloat(getComputedStyle(board).getPropertyValue('--row')) || 44;

  const capoMinus = domEl('button', { type: 'button', class: 'btn icon', id: 'fb-capo-minus', 'aria-label': 'Capo più basso', onclick: () => stepCapo(-1) }, '−');
  const capoPlus = domEl('button', { type: 'button', class: 'btn icon', id: 'fb-capo-plus', 'aria-label': 'Capo più alto', onclick: () => stepCapo(1) }, '+');
  const capoLabel = domEl('span', { class: 'fb-capo-label', id: 'fb-capo-label' });
  const undoBtn = domEl('button', { type: 'button', class: 'btn', id: 'fb-undo', onclick: undo }, domEl('span', { class: 'ico' }), 'Annulla');
  undoBtn.firstChild.innerHTML = FB_UNDO_ICON;
  const listenBtn = domEl('button', { type: 'button', class: 'btn', id: 'fb-listen', onclick: listen }, domEl('span', { class: 'ico' }), 'Ascolta');
  listenBtn.firstChild.innerHTML = FB_PLAY_ICON;
  const doneBtn = domEl('button', { type: 'button', class: 'btn primary', id: 'fb-done', onclick: () => finish() }, 'Fatto');
  const bar = domEl('div', { class: 'fb-bar' }, domEl('div', { class: 'fb-bar-in' },
    domEl('div', { class: 'fb-capo' }, capoMinus, capoLabel, capoPlus),
    domEl('div', { class: 'fb-actions' }, undoBtn, listenBtn, doneBtn)));

  const root = domEl('div', { class: 'fb', id: 'fb', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Disegna un accordo sul manico' }, top, helpEl, scroller, notice, bar);

  // ---- painting ----
  let shown = null; // the chord of the last paint, to make the changed dots pop
  function paint() {
    const lab = chordLabel(chord, capo());
    const blank = fbBlank(chord) && idx === null;
    buildBoard();
    prev.innerHTML = renderDiagramSvg(chordShape(chord), { size: 64, fingers: true, capo: capo() });
    if (!editingName) {
      nameBtn.textContent = blank ? 'Tocca il manico' : lab.name;
      nameBtn.classList.toggle('unnamed', blank || lab.name === '?');
      nameBtn.setAttribute('aria-label', blank ? 'Nessun accordo ancora' : `Nome: ${lab.name}. Tocca per scriverlo a mano`);
    }
    soundsEl.textContent = blank ? '' : lab.shape ? 'forma di ' + lab.shape : lab.interval ? lab.interval : lab.name === '?' ? 'Nessuna nota: tocca per scrivere il nome' : '';
    autoBtn.hidden = chord.nameAuto || editingName;
    capoLabel.textContent = capo() > 0 ? `Capo ${capo()}°` : 'Senza capo';
    capoMinus.disabled = capo() <= 0;
    capoPlus.disabled = capo() >= 12;
    undoBtn.disabled = undoStack.length === 0;
    // the strip above the nut: open / muted / (empty when a finger is on the string)
    marks.forEach((m, s) => {
      const f = chord.frets[s];
      m.classList.toggle('muted', f === 'x');
      m.classList.toggle('open', f === 0);
      m.innerHTML = '';
      m.append(domEl('span', { class: 'fb-mk' }, f === 'x' ? '×' : f === 0 ? '○' : ''), domEl('span', { class: 'fb-sl' }, FB_STRING_LETTERS[s]));
      m.setAttribute('aria-label', `Corda ${FB_STRING_NAMES[s]}: ${f === 'x' ? 'muta' : f === 0 ? 'vuota' : 'tasto ' + (f + capo())}. Tocca per ${f === 'x' ? 'suonarla vuota' : 'metterla muta'}`);
    });
    band.className = 'fb-band';
    band.textContent = '';
    // fingers and barre
    dotsEl.innerHTML = '';
    const b = chord.barre;
    const changed = (s, f, n) => !shown || shown.frets[s] !== f || shown.fingers[s] !== n || (shown.barre ? JSON.stringify(shown.barre) : '') !== (b ? JSON.stringify(b) : '');
    if (b) {
      const el = domEl('span', { class: 'fb-barre' + (changed(b.from, b.fret, 1) ? ' pop' : ''), 'data-fret': String(b.fret), style: { '--fr': String(b.fret - 1 + capo()), '--a': String(b.from), '--n': String(b.to - b.from) } }, domEl('span', null, '1'));
      dotsEl.append(el);
    }
    chord.frets.forEach((f, s) => {
      if (f === 'x' || f === 0) return;
      if (b && f === b.fret && s >= b.from && s <= b.to) return;
      const n = chord.fingers[s];
      dotsEl.append(domEl('span', { class: 'fb-dot' + (changed(s, f, n) ? ' pop' : ''), 'data-s': String(s), 'data-fret': String(f), style: { '--fr': String(f - 1 + capo()), '--s': String(s) } }, n ? String(n) : ''));
    });
    shown = { frets: chord.frets.slice(), fingers: chord.fingers.slice(), barre: b ? { ...b } : null };
  }

  function startNameEdit() {
    if (editingName) return;
    editingName = true;
    const input = domEl('input', { type: 'text', class: 'fb-name-input', id: 'fb-name-input', maxlength: '14', 'aria-label': 'Nome dell’accordo', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'done' });
    const lab = chordLabel(chord, capo());
    input.value = chord.nameAuto ? '' : chord.name;
    input.placeholder = lab.name === '?' ? 'Nome' : lab.name;
    let done = false;
    const commit = () => {
      if (done) return;
      done = true;
      editingName = false;
      const text = input.value.trim();
      input.replaceWith(nameBtn);
      if (text !== (chord.nameAuto ? '' : chord.name)) change(setChordName(chord, text));
      else paint();
    };
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } else if (e.key === 'Escape') { e.stopPropagation(); input.value = chord.nameAuto ? '' : chord.name; input.blur(); } });
    nameBtn.replaceWith(input);
    autoBtn.hidden = true;
    input.focus();
  }

  // ---- touching the board ----
  function tapMark(s) {
    const next = toggleOpen(chord, s);
    change(next);
    if (next.frets[s] === 0) sing(s, 0);
  }
  function tapCell(s, fret) {
    const next = toggleDot(chord, s, fret);
    change(next);
    if (next.frets[s] !== 'x') sing(s, next.frets[s]);
  }
  let noticeTimer = null;
  function hideNotice() { clearTimeout(noticeTimer); notice.hidden = true; }
  function showNotice(text) {
    domClear(notice);
    notice.append(domEl('span', null, text), domEl('button', { type: 'button', class: 'btn small', id: 'fb-notice-undo', onclick: () => { hideNotice(); undo(); } }, 'Annulla'));
    notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(hideNotice, FB_NOTICE_MS);
  }
  function applyBarre(fret, a, b) {
    const had = !!chord.barre;
    const next = setBarre(chord, fret, a, b);
    if (next.barre) {
      change(next);
      if (had) showNotice('Barré spostato');
      const notes = chordNotes(next, capo(), tuning()).filter((n) => n.string >= next.barre.from && n.string <= next.barre.to);
      audio.play(strumPlan(notes), { cut: false, tag: 'barre' });
    }
  }
  const geom = () => {
    const r = board.getBoundingClientRect();
    const row = r.height / rows();
    return { r, row, colW: r.width / 6 };
  };
  const colAt = (g, x) => Math.min(5, Math.max(0, Math.floor((x - g.r.left) / g.colW)));
  const rowAt = (g, y) => Math.min(rows() - 1, Math.max(0, Math.floor((y - g.r.top) / g.row)));

  let st = null;
  function hidePress() { press.hidden = true; ghost.hidden = true; }
  board.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const g = geom();
    if (rowAt(g, e.clientY) + 1 <= capo()) return; // at or above the capo nothing can be pressed
    st = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, col: colAt(g, e.clientX), row: rowAt(g, e.clientY), barre: false, cur: colAt(g, e.clientX) };
    press.style.setProperty('--fr', String(st.row));
    press.style.setProperty('--s', String(st.col));
    press.hidden = false;
  });
  board.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.pid) return;
    const dx = e.clientX - st.x0;
    const dy = e.clientY - st.y0;
    if (!st.barre) {
      if (Math.abs(dx) >= FB_MOVE_PX && Math.abs(dx) > Math.abs(dy)) {
        st.barre = true;
        try { board.setPointerCapture(st.pid); } catch { /* ignore */ }
        press.hidden = true;
      } else if (Math.abs(dy) >= FB_MOVE_PX) { st = null; hidePress(); return; } // a vertical move scrolls the neck
      else return;
    }
    e.preventDefault();
    st.cur = colAt(geom(), e.clientX);
    const a = Math.min(st.col, st.cur);
    const b = Math.max(st.col, st.cur);
    ghost.style.setProperty('--fr', String(st.row));
    ghost.style.setProperty('--a', String(a));
    ghost.style.setProperty('--n', String(b - a));
    ghost.hidden = false;
  });
  board.addEventListener('pointerup', (e) => {
    if (!st || e.pointerId !== st.pid) return;
    const s = st;
    st = null;
    hidePress();
    const rel = s.row + 1 - capo(); // the real fret under the finger, counted from the capo
    if (s.barre && s.cur !== s.col) applyBarre(rel, Math.min(s.col, s.cur), Math.max(s.col, s.cur));
    else tapCell(s.col, rel);
  });
  board.addEventListener('pointercancel', () => { st = null; hidePress(); });
  board.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---- leaving: Fatto, Back, Escape ----
  const onKey = (e) => { if (e.key === 'Escape' && !editingName) finish(); };
  const onPop = () => { finish({ fromPop: true }); };
  function detach() {
    closed = true;
    clearTimeout(noticeTimer);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    root.remove();
  }
  function finish({ fromPop = false } = {}) {
    if (closed) return;
    if (editingName) { const i = root.querySelector('#fb-name-input'); if (i) i.blur(); }
    detach();
    if (!fromPop && window.history.state && window.history.state.fretboard) window.history.back();
    onDone(cur);
  }

  document.body.append(root);
  try { window.history.pushState({ fretboard: true }, ''); } catch { /* history not available */ }
  window.addEventListener('popstate', onPop);
  document.addEventListener('keydown', onKey);
  if (startChord && idx === null) store();
  paint();
  // bring the capo and the first fingered fret into view
  const lowest = Math.min(...chord.frets.filter((f) => f !== 'x' && f > 0), Infinity);
  if (lowest !== Infinity && capo() + lowest > 4) scroller.scrollTop = Math.max(0, (capo() + lowest - 2) * rowPx());
  else showCapo();
  return ({ silent = false } = {}) => { if (silent) { detach(); } else finish(); };
}
