// Chord sheet screen (round 17): the chords of a sheet side by side as cards. Tap = it sounds, long press + drag = reorder,
// "..." = menu, "+ Accordo" = ready chords by name or the fretboard. Everything is saved at once; Undo instead of confirmations.

import { domEl, domClear } from './dom.js';
import { getSong, saveSong } from '../storage.js';
import { migrateSong } from '../model.js';
import { renderDiagramSvg } from '../diagram.js';
import { SOUND_LIST, DEFAULT_SOUND, isSound } from '../samples.js';
import { addChord, moveChord, duplicateChord, removeChord, setSheetCapo, setSheetCols, sheetCols, SHEET_COLS_MIN, SHEET_COLS_MAX, chordShape, chordLabel, chordMidi, strumPlan, presetChords, chordSuggestions, nearbyChords } from '../sheet.js';
import { createSheetAudio } from './sheetaudio.js';
import { openFretboard } from './fretboard.js';
import { applyTheme } from './songview.js';
import { createOwnSong } from '../own.js';

const SV_HOLD_MS = 400;
const SV_MOVE_PX = 10;
const SV_UNDO_MAX = 40;
const SV_SCROLL_ZONE = 110; // px from the edge where the page starts to scroll under a dragged card
const SV_SCROLL_MAX = 600; // px/s at the very edge
const SV_TOAST_MS = 5000;
const SV_SUN = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>';
const SV_MOON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
const SV_PLAY_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const SV_UNDO_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';

let svActive = null;

export function leaveSheetScreen() {
  if (svActive) svActive.destroy();
  svActive = null;
}

export function capoText(capo) {
  return capo > 0 ? `Capo ${capo}° tasto` : 'Senza capo';
}

// A chord drawing as an inline SVG holder (the CSS scales it to the width of its box).
function diagramHolder(chord, size, capo = 0) {
  const holder = domEl('span', { class: 'sc-dg' });
  // the empty band above the markers is cropped away (the card is narrow)
  holder.innerHTML = renderDiagramSvg(chordShape(chord), { size, fingers: true, capo }).replace(/viewBox="0 0 100 ([\d.]+)"/, (m, h) => `viewBox="0 14 100 ${Number(h) - 14}"`);
  return holder;
}

export function showSheetScreen(root, songId) {
  leaveSheetScreen();
  domClear(root);
  const stored = getSong(songId);
  if (!stored) {
    window.location.hash = '#/';
    return;
  }
  let song = migrateSong(stored);
  applyTheme(song.view.theme);
  const history = []; // { song, kind, at }: the sheet before each action, for Undo
  const gapp = { plays: [], get song() { return song; }, undoDepth: () => history.length };
  window.__gapp = { ...(window.__gapp || {}), sheet: gapp };
  let destroyed = false;
  let editorClose = null;

  // ---- sound ----
  const hint = domEl('p', { class: 'sv-hint', id: 'sv-hint', role: 'status', 'aria-live': 'polite', hidden: true });
  const instrument = () => (isSound(song.sheet.sound) ? song.sheet.sound : DEFAULT_SOUND);
  const audio = createSheetAudio({
    instrument: instrument(),
    onStatus: (e) => {
      if (destroyed) return;
      if (e.state === 'loading') { hint.textContent = 'Suono in caricamento…'; hint.hidden = false; } else if (e.state === 'failed') { hint.textContent = 'Suono di riserva (campioni non scaricati)'; hint.hidden = false; setTimeout(() => { hint.hidden = true; }, 4000); } else hint.hidden = true;
    },
  });
  gapp.audio = audio;
  const warm = () => audio.warm();
  root.addEventListener('pointerdown', warm, { once: true, capture: true });

  // ---- saving and undo ----
  const msg = domEl('p', { class: 'msg error', id: 'sv-msg', role: 'alert' }, '');
  function persist() {
    try {
      song = saveSong(song);
      msg.textContent = '';
    } catch (err) {
      msg.textContent = err.message || String(err);
    }
  }
  function commit(next, kind) {
    const last = history[history.length - 1];
    if (!(kind === 'capo' && last && last.kind === 'capo' && Date.now() - last.at < 1500)) {
      history.push({ song, kind, at: Date.now() });
      if (history.length > SV_UNDO_MAX) history.shift();
    } else last.at = Date.now();
    song = next;
    persist();
    paint();
  }
  function undo() {
    const h = history.pop();
    if (!h) return;
    song = h.song;
    persist();
    hideToast();
    paint();
  }

  // ---- toast with Undo ----
  let toastTimer = null;
  const toast = domEl('div', { class: 'sv-toast', id: 'sv-toast', role: 'status', hidden: true });
  function showToast(text) {
    domClear(toast);
    toast.append(domEl('span', null, text), domEl('button', { type: 'button', class: 'btn small', id: 'sv-toast-undo', onclick: undo }, 'Annulla'));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, SV_TOAST_MS);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    toast.hidden = true;
  }

  // ---- header ----
  const back = domEl('button', { type: 'button', class: 'btn icon', id: 'sv-back', 'aria-label': 'Torna alla libreria', onclick: () => { window.location.hash = '#/'; } }, '←');
  const title = domEl('input', {
    type: 'text', class: 'sv-title', id: 'sheet-title', 'aria-label': 'Titolo della scheda', placeholder: 'Titolo della scheda', maxlength: '60', autocomplete: 'off', enterkeyhint: 'done',
    onchange: () => { song = { ...song, title: title.value.trim() || 'Nuova scheda' }; title.value = song.title; persist(); },
    onkeydown: (e) => {
      if (e.key === 'Enter') title.blur();
      else if (e.key === 'Escape') { title.value = song.title; title.blur(); }
    },
    // the whole name is selected at the first touch: the new one is typed at once (the caret would stay inside "Nuova scheda")
    onfocus: () => { title.select(); setTimeout(() => { if (document.activeElement === title) title.select(); }, 0); },
    onpointerup: (e) => { if (document.activeElement === title && title.selectionStart === title.selectionEnd && !title.dataset.sel) { title.dataset.sel = '1'; e.preventDefault(); title.select(); } },
    onblur: () => { delete title.dataset.sel; },
  });
  title.value = song.title;
  const themeBtn = domEl('button', {
    type: 'button', class: 'btn icon', id: 'sv-theme',
    onclick: () => {
      song = { ...song, view: { ...song.view, theme: song.view.theme === 'dark' ? 'light' : 'dark' } };
      applyTheme(song.view.theme);
      persist();
      paintHeader();
    },
  });
  const capoMinus = domEl('button', { type: 'button', class: 'btn icon', id: 'capo-minus', 'aria-label': 'Capo più basso', onclick: () => stepCapo(-1) }, '−');
  const capoPlus = domEl('button', { type: 'button', class: 'btn icon', id: 'capo-plus', 'aria-label': 'Capo più alto', onclick: () => stepCapo(1) }, '+');
  const capoLabel = domEl('span', { class: 'sv-capo-label', id: 'capo-label' });
  const soundSel = domEl('select', {
    id: 'sheet-sound', class: 'sv-sound', 'aria-label': 'Suono',
    onchange: () => {
      song = { ...song, sheet: { ...song.sheet, sound: soundSel.value } };
      audio.setInstrument(soundSel.value);
      persist();
    },
  }, SOUND_LIST.map((s) => domEl('option', { value: s.id }, s.short || s.label)));
  const colsMinus = domEl('button', { type: 'button', class: 'btn icon', id: 'cols-minus', 'aria-label': 'Carte più grandi (meno per riga)', onclick: () => stepCols(-1) }, '−');
  const colsPlus = domEl('button', { type: 'button', class: 'btn icon', id: 'cols-plus', 'aria-label': 'Carte più piccole (più per riga)', onclick: () => stepCols(1) }, '+');
  const colsLabel = domEl('span', { class: 'sv-cols-label', id: 'cols-label' });
  // the size of the cards is a view setting of the sheet: saved, but not an edit of the chords (no Undo step)
  function stepCols(d) {
    const next = Math.min(SHEET_COLS_MAX, Math.max(SHEET_COLS_MIN, sheetCols(song) + d));
    if (next === sheetCols(song)) return;
    song = setSheetCols(song, next);
    persist();
    paintHeader();
    paintCols();
  }
  function paintCols() {
    grid.style.setProperty('--n', String(sheetCols(song)));
    grid.dataset.cols = String(sheetCols(song));
  }
  function stepCapo(d) {
    const next = Math.min(12, Math.max(0, song.sheet.capo + d));
    if (next !== song.sheet.capo) commit(setSheetCapo(song, next), 'capo');
  }
  function paintHeader() {
    capoLabel.textContent = capoText(song.sheet.capo);
    capoMinus.disabled = song.sheet.capo <= 0;
    capoPlus.disabled = song.sheet.capo >= 12;
    capoNote.hidden = song.sheet.capo <= 0;
    capoNote.textContent = `Capo al ${song.sheet.capo}° tasto: i diagrammi contano i tasti dal capo. Il nome grande è l’accordo che suona.`;
    const n = sheetCols(song);
    colsLabel.textContent = `${n} per riga`;
    colsMinus.disabled = n <= SHEET_COLS_MIN;
    colsPlus.disabled = n >= SHEET_COLS_MAX;
    soundSel.value = instrument();
    const toLight = song.view.theme === 'dark';
    themeBtn.innerHTML = toLight ? SV_SUN : SV_MOON;
    themeBtn.setAttribute('aria-label', toLight ? 'Passa al tema chiaro' : 'Passa al tema scuro');
  }

  const capoNote = domEl('p', { class: 'sv-capo-note', id: 'capo-note', hidden: true });

  // ---- bottom bar ----
  const undoBtn = domEl('button', { type: 'button', class: 'btn', id: 'btn-undo', onclick: undo }, [domEl('span', { class: 'ico' }), 'Annulla']);
  undoBtn.firstChild.innerHTML = SV_UNDO_ICON;
  const addBtn = domEl('button', { type: 'button', class: 'btn primary', id: 'btn-add-chord', onclick: () => openAddSheet() }, '+ Accordo');
  // a song of your own from these chords: bars with a chord and a rhythm each, ready to play
  const makeBtn = domEl('button', { type: 'button', class: 'btn', id: 'btn-make-song', onclick: () => makeSong() }, 'Crea brano');
  function makeSong() {
    try {
      const own = createOwnSong({ title: song.title && song.title !== 'Nuova scheda' ? song.title : 'Nuovo brano', sheet: song });
      own.view.theme = song.view.theme;
      const saved = saveSong(own);
      window.location.hash = '#/own/' + encodeURIComponent(saved.id);
    } catch (err) {
      msg.textContent = err.message || String(err);
    }
  }
  const bar = domEl('div', { class: 'sv-bar' }, domEl('div', { class: 'sv-bar-in' }, undoBtn, makeBtn, addBtn));

  // ---- cards ----
  const grid = domEl('div', { class: 'sc-grid', id: 'sc-grid' });
  let dragging = null;
  let swallowClick = false;

  function playChord(chord, cardEl) {
    audio.play(strumPlan(chordMidi(chord, song.sheet.capo, song.sheet.tuning)), { cut: true, tag: 'card:' + chord.id });
    if (cardEl) {
      cardEl.classList.add('hit');
      setTimeout(() => cardEl.classList.remove('hit'), 300);
    }
  }

  function buildCard(chord, i) {
    const lab = chordLabel(chord, song.sheet.capo);
    const play = domEl('button', {
      type: 'button', class: 'sc-play', 'data-id': chord.id, 'aria-label': `Suona ${lab.name}${lab.shape ? ', forma di ' + lab.shape : ''}`,
      onclick: () => { if (swallowClick) return; playChord(chord, card); },
      oncontextmenu: (e) => e.preventDefault(),
    },
    diagramHolder(chord, 100, song.sheet.capo),
    domEl('span', { class: 'sc-name' }, lab.name),
    domEl('span', { class: 'sc-shape' }, lab.shape ? 'forma di ' + lab.shape : lab.interval || ''));
    const go = domEl('button', { type: 'button', class: 'sc-go', 'aria-label': `Suona ${lab.name}`, onclick: () => { if (!swallowClick) playChord(chord, card); } }, domEl('span', { class: 'sc-go-in' }));
    go.firstChild.innerHTML = SV_PLAY_ICON;
    const menu = domEl('button', { type: 'button', class: 'sc-menu', 'aria-label': `Altro per ${lab.name}`, onclick: () => openMenu(i) }, '⋯');
    const card = domEl('div', { class: 'sc', 'data-id': chord.id }, play, domEl('div', { class: 'sc-actions' }, go, menu));
    attachReorder(card, play);
    return card;
  }

  function paintGrid() {
    domClear(grid);
    const chords = song.sheet.chords;
    if (!chords.length) {
      grid.append(domEl('div', { class: 'sv-empty', id: 'sv-empty' },
        domEl('h2', null, 'Aggiungi il primo accordo'),
        domEl('p', { class: 'muted' }, 'Scegli un accordo pronto oppure disegnalo sul manico.'),
        domEl('button', { type: 'button', class: 'btn primary big', id: 'empty-pick', onclick: () => openAddSheet() }, 'Scegli un accordo'),
        domEl('button', { type: 'button', class: 'btn big', id: 'empty-draw', onclick: () => openEditor(null) }, 'Disegna sul manico')));
      return;
    }
    chords.forEach((c, i) => grid.append(buildCard(c, i)));
    grid.append(domEl('button', { type: 'button', class: 'sc sc-add', id: 'sc-add', 'aria-label': 'Aggiungi un accordo', onclick: () => openAddSheet() }, domEl('span', { class: 'sc-add-plus' }, '+'), domEl('span', null, 'Accordo')));
  }

  function paint() {
    paintHeader();
    paintCols();
    paintGrid();
    undoBtn.disabled = history.length === 0;
    makeBtn.hidden = song.sheet.chords.length === 0;
  }

  // ---- reorder: long press, then drag ----
  const blockTouch = (e) => { if (dragging) e.preventDefault(); };
  document.addEventListener('touchmove', blockTouch, { passive: false });

  // One gesture at a time: `st` belongs to the card that was pressed. The pointer is captured by the grid (not by the card), because
  // moving the card in the DOM while it is reordered would drop a capture held by the card itself.
  let st = null;
  const cancelHold = () => { if (st) clearTimeout(st.timer); };
  function attachReorder(card, btn) {
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      cancelHold();
      st = { card, pid: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, drag: false, timer: setTimeout(() => startDrag(), SV_HOLD_MS) };
    });
  }
  grid.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.pid) return;
    st.x = e.clientX;
    st.y = e.clientY;
    if (!st.drag) {
      if (Math.hypot(st.x - st.x0, st.y - st.y0) > SV_MOVE_PX) { cancelHold(); st = null; }
      return;
    }
    e.preventDefault();
    moveDrag();
  });
  const endGesture = (e) => {
    if (!st || e.pointerId !== st.pid) return;
    cancelHold();
    const was = st;
    st = null;
    if (was.drag) finishDrag(was, e.type === 'pointercancel');
  };
  grid.addEventListener('pointerup', endGesture);
  grid.addEventListener('pointercancel', endGesture);

  function startDrag() {
    if (!st) return;
    const card = st.card;
    st.drag = true;
    try { grid.setPointerCapture(st.pid); } catch { /* the pointer may be gone */ }
    const r = card.getBoundingClientRect();
    const from = [...grid.querySelectorAll('.sc[data-id]')].indexOf(card);
    dragging = { card, from, grabX: st.x - r.left, grabY: st.y - r.top };
    card.classList.add('dragging');
    grid.classList.add('reordering');
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch { /* ignore */ } }
    moveDrag();
    autoScroll();
  }
  function moveDrag() {
    if (!dragging || !st) return;
    const card = dragging.card;
    const { x, y } = st;
    const others = [...grid.querySelectorAll('.sc[data-id]')].filter((c) => c !== card);
    // layout boxes (offset*), not the drawn ones: the cards that are sliding to their place must not count as being under the finger
    const gr = grid.getBoundingClientRect();
    const px = x - gr.left;
    const py = y - gr.top;
    const target = others.find((c) => { const l = c.offsetLeft - grid.offsetLeft; const t = c.offsetTop - grid.offsetTop; return px >= l && px <= l + c.offsetWidth && py >= t && py <= t + c.offsetHeight; });
    if (target) {
      const all = [...grid.querySelectorAll('.sc[data-id]')];
      const before = new Map(others.map((c) => [c, c.getBoundingClientRect()]));
      if (all.indexOf(target) < all.indexOf(card)) grid.insertBefore(card, target);
      else target.after(card);
      for (const c of others) {
        const a = before.get(c);
        const b = c.getBoundingClientRect();
        const dx = a.left - b.left;
        const dy = a.top - b.top;
        if (dx || dy) {
          c.style.transition = 'none';
          c.style.transform = `translate(${dx}px, ${dy}px)`;
          requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transition = 'transform .16s ease'; c.style.transform = ''; }));
        }
      }
    }
    card.style.transform = 'none';
    const r = card.getBoundingClientRect();
    card.style.transform = `translate(${x - dragging.grabX - r.left}px, ${y - dragging.grabY - r.top}px) scale(1.04)`;
  }
  // The speed grows with how deep the finger is in the edge zone (0 at its inner border, SV_SCROLL_MAX px/s at the screen edge).
  function autoScroll(now) {
    if (!dragging || !st) return;
    const t = typeof now === 'number' ? now : performance.now();
    const dt = st.scrollAt ? Math.min(0.05, (t - st.scrollAt) / 1000) : 0.016;
    st.scrollAt = t;
    const top = SV_SCROLL_ZONE - st.y;
    const bottom = st.y - (window.innerHeight - SV_SCROLL_ZONE);
    const depth = Math.min(1, Math.max(top, bottom, 0) / SV_SCROLL_ZONE);
    if (depth > 0) {
      st.carry = (st.carry || 0) + SV_SCROLL_MAX * depth * depth * dt; // squared: a gentle start near the inner border
      const px = Math.floor(st.carry);
      if (px >= 1) { st.carry -= px; window.scrollBy(0, top > bottom ? -px : px); }
    }
    moveDrag(); // also settles the cards after a reflow, when the finger rests
    requestAnimationFrame(autoScroll);
  }
  function finishDrag(was, cancelled) {
    const d = dragging;
    dragging = null;
    const card = was.card;
    card.classList.remove('dragging');
    grid.classList.remove('reordering');
    card.style.transform = '';
    for (const c of grid.querySelectorAll('.sc')) { c.style.transition = ''; c.style.transform = ''; }
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 60);
    const to = [...grid.querySelectorAll('.sc[data-id]')].indexOf(card);
    if (!cancelled && d && to !== d.from) commit(moveChord(song, d.from, to), 'move');
    else paintGrid();
  }

  // ---- sheets (bottom panels) ----
  function openPanel(label, build) {
    const close = () => {
      panel.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const card = domEl('div', { class: 'sheet-card sv-panel' });
    const panel = domEl('div', { class: 'sheet sv-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, onclick: (e) => { if (e.target === panel) close(); } }, card);
    build(card, close);
    document.addEventListener('keydown', onKey);
    document.body.append(panel);
    return close;
  }

  function openMenu(i) {
    const chord = song.sheet.chords[i];
    if (!chord) return;
    const lab = chordLabel(chord, song.sheet.capo);
    openPanel('Accordo ' + lab.name, (card, close) => {
      const item = (id, text, fn, disabled = false) => domEl('button', { type: 'button', class: 'btn sv-item', id, disabled, onclick: () => { close(); fn(); } }, text);
      const n = song.sheet.chords.length;
      card.append(
        domEl('h2', { class: 'dlg-title' }, lab.name),
        item('mn-edit', 'Modifica sul manico', () => openEditor(i)),
        item('mn-dup', 'Duplica', () => commit(duplicateChord(song, i), 'dup')),
        domEl('div', { class: 'sv-item-row' },
          item('mn-left', '◀ Sposta', () => commit(moveChord(song, i, i - 1), 'move'), i === 0),
          item('mn-right', 'Sposta ▶', () => commit(moveChord(song, i, i + 1), 'move'), i >= n - 1)),
        item('mn-del', 'Elimina', () => { commit(removeChord(song, i), 'remove'); showToast('Accordo eliminato'); }),
        domEl('button', { type: 'button', class: 'btn sv-item', onclick: close }, 'Chiudi'));
      card.querySelector('#mn-del').classList.add('danger');
    });
  }

  function openAddSheet() {
    openPanel('Aggiungi un accordo', (card, close) => {
      const results = domEl('div', { class: 'ad-results', id: 'ad-results' });
      const chips = domEl('div', { class: 'ad-chips', id: 'ad-chips' });
      const input = domEl('input', {
        type: 'search', id: 'add-search', class: 'ad-search', placeholder: 'Cerca un accordo (es. Am, F, C7)', 'aria-label': 'Cerca un accordo',
        autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'search', oninput: () => update(),
      });
      const add = (chord, edit) => {
        close();
        if (edit) { openEditor(null, chord); return; }
        const next = addChord(song, chord);
        commit(next, 'add');
        const made = next.sheet.chords[next.sheet.chords.length - 1];
        audio.play(strumPlan(chordMidi(made, next.sheet.capo, next.sheet.tuning)), { cut: true, tag: 'add' });
        const el = grid.querySelector(`.sc[data-id="${made.id}"]`);
        if (el) { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 600); }
      };
      function update() {
        const q = input.value;
        domClear(chips);
        for (const name of chordSuggestions(q)) {
          chips.append(domEl('button', { type: 'button', class: 'btn ad-chip', 'data-name': name, onclick: () => { input.value = name; update(); } }, name));
        }
        domClear(results);
        if (!q.trim()) return;
        const list = presetChords(q);
        if (!list.length) {
          const near = domEl('div', { class: 'ad-chips' });
          for (const name of nearbyChords(q, 3)) near.append(domEl('button', { type: 'button', class: 'btn ad-chip', 'data-name': name, onclick: () => { input.value = name; update(); } }, name));
          results.append(domEl('div', { class: 'ad-none', id: 'ad-none' }, domEl('p', { class: 'muted' }, 'Non conosco questo accordo. Prova uno di questi, scrivi un altro nome o disegnalo sul manico.'), near));
          return;
        }
        for (const p of list) {
          let held = false;
          let timer = null;
          const pick = domEl('button', {
            type: 'button', class: 'ad-pick', 'aria-label': `Aggiungi ${p.name}${p.chord.barre ? ' (barré)' : ''}`,
            onclick: () => { if (!held) add(p.chord, false); },
            onpointerdown: () => { held = false; timer = setTimeout(() => { held = true; add(p.chord, true); }, 500); },
            onpointerup: () => clearTimeout(timer),
            onpointerleave: () => clearTimeout(timer),
            onpointercancel: () => clearTimeout(timer),
            oncontextmenu: (e) => e.preventDefault(),
          }, diagramHolder(p.chord, 100), domEl('span', { class: 'ad-name' }, p.name));
          results.append(domEl('div', { class: 'ad-res' }, pick,
            domEl('button', { type: 'button', class: 'btn small ad-edit', 'aria-label': `Modifica ${p.name} sul manico`, onclick: () => add(p.chord, true) }, 'Modifica')));
        }
      }
      card.append(
        domEl('div', { class: 'ad-head' }, domEl('h2', { class: 'dlg-title' }, 'Aggiungi un accordo'), domEl('button', { type: 'button', class: 'btn icon', 'aria-label': 'Chiudi', onclick: close }, '✕')),
        input, chips, results,
        domEl('button', { type: 'button', class: 'btn big', id: 'add-draw', onclick: () => { close(); openEditor(null); } }, 'Disegna sul manico'));
      update();
    });
  }

  // ---- fretboard editor ----
  function openEditor(index, startChord = null) {
    const before = song;
    editorClose = openFretboard({
      song, index, startChord, audio,
      onChange: (next) => { song = next; persist(); },
      onDone: (final) => {
        editorClose = null;
        song = final;
        if (JSON.stringify(before.sheet) !== JSON.stringify(final.sheet)) {
          history.push({ song: before, kind: 'edit', at: Date.now() });
          if (history.length > SV_UNDO_MAX) history.shift();
        }
        persist();
        paint();
      },
    });
  }

  // ---- assemble ----
  root.append(domEl('div', { class: 'screen sheet-screen' },
    domEl('header', { class: 'sv-head' }, back, title, themeBtn),
    domEl('div', { class: 'sv-tools' },
      domEl('div', { class: 'sv-capo' }, capoMinus, capoLabel, capoPlus),
      domEl('div', { class: 'sv-capo sv-cols' }, colsMinus, colsLabel, colsPlus),
      soundSel),
    capoNote, hint, msg, grid, toast, bar));
  paint();

  svActive = {
    destroy() {
      destroyed = true;
      clearTimeout(toastTimer);
      document.removeEventListener('touchmove', blockTouch);
      if (editorClose) editorClose({ silent: true });
      for (const p of document.querySelectorAll('.sv-sheet')) p.remove();
      audio.destroy();
      if (window.__gapp && window.__gapp.sheet === gapp) delete window.__gapp.sheet;
    },
  };
}
