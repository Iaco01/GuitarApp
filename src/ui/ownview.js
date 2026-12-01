// Screen of an own song (round 20): sections of bars, each with a chord and a rhythm. Tap a bar to change it, "Suona" to hear the song
// (the sampled guitar, the clicks and the clock of the tab player). Everything is saved at once; Undo instead of confirmations.

import { domEl, domClear } from './dom.js';
import { getSong, saveSong, getDevice, saveDevice } from '../storage.js';
import { migrateSong } from '../model.js';
import { createPlayer } from '../player.js';
import { createGuitarEngine } from '../samplevoice.js';
import { SOUND_LIST, DEFAULT_SOUND, isSound } from '../samples.js';
import { chordLabel } from '../sheet.js';
import { barCells, chordAtCell, paletteChord, cellGlyph, cellsPerBar, ownBeatsPerBar, buildOwnTimeline, buildOwnNotePlan, setOwnSetting, setMeter, setSub, addSection, renameSection, removeSection, setOrder, setSectionTimes, ownSectionTimes, addBar, removeBar, duplicateBar, moveBar, setOwnTitle, ownPlayedBars, OWN_METERS, OWN_BPM_MIN, OWN_BPM_MAX, OWN_TIMES_MAX } from '../own.js';
import { createSheetAudio } from './sheetaudio.js';
import { applyTheme } from './songview.js';
import { ownPanel, ownStepper, ownSegment } from './ownui.js';
import { openBarSheet } from './rhythmsheet.js';

const OW_UNDO_MAX = 40;
const OW_TOAST_MS = 5000;
const OW_HOLD_MS = 450;
const OW_SECTION_NAMES = ['Intro', 'Strofa', 'Ritornello', 'Ponte', 'Finale'];
const OW_SUN = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>';
const OW_MOON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
const OW_PLAY_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const OW_PAUSE_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
const OW_UNDO_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>';

let owActive = null;

export function leaveOwnScreen() {
  if (owActive) owActive.destroy();
  owActive = null;
}

export const ownChordNames = (song, bar) => (bar.chords || []).map((c) => {
  const chord = paletteChord(song, c.chordId);
  return chord ? chordLabel(chord, song.own.capo).name : '—';
});

// "92 BPM · 4/4 · Capo 2" (in 6/8 a beat is a dotted quarter)
export const ownSummary = (song) => `${song.own.bpm} BPM · ${song.own.meter} · ${song.own.capo > 0 ? 'Capo ' + song.own.capo : 'Senza capo'}`;

// the small row of arrows of a rhythm: the cells, a little gap at every beat
export function ownCellRow(cells, perBeat, cls = '') {
  const row = domEl('span', { class: 'ob-cells ' + cls, 'aria-hidden': 'true' });
  cells.forEach((v, i) => row.append(domEl('span', { class: 'oc v-' + (v === '-' ? 'p' : v) + (i > 0 && i % perBeat === 0 ? ' bs' : ''), 'data-c': String(i) }, cellGlyph(v))));
  return row;
}

export function showOwnScreen(root, songIn, { onBack = () => { window.location.hash = '#/'; } } = {}) {
  leaveOwnScreen();
  domClear(root);
  let song = migrateSong(songIn);
  applyTheme(song.view.theme);
  const history = [];
  let destroyed = false;
  let speed = Number.isFinite(Number(song.view.speedPct)) ? Math.min(100, Math.max(25, Math.round(Number(song.view.speedPct)))) / 100 : 1;
  let clickOn = song.view.ownClick === true;
  let countIn = song.view.ownCountIn === true;
  let loopOrder = null; // index of the entry of the order that is looped
  let timeline = buildOwnTimeline(song, { speed });
  let plan = buildOwnNotePlan(song, timeline);
  const gapp = { played: [], get song() { return song; }, get timeline() { return timeline; }, get plan() { return plan; }, undoDepth: () => history.length, player: { state: 'stopped' }, scrolls: 0 };
  window.__gapp = { ...(window.__gapp || {}), own: gapp };
  const instrument = () => (isSound(song.own.sound) ? song.own.sound : DEFAULT_SOUND);

  // ---- sound: the player has its own engine for the song, the preview (taps in the sheets) another one ----
  const hint = domEl('p', { class: 'sv-hint', id: 'ow-hint', role: 'status', 'aria-live': 'polite', hidden: true });
  const onSound = (e) => {
    if (destroyed) return;
    if (e.state === 'loading') { hint.textContent = 'Suono in caricamento…'; hint.hidden = false; } else if (e.state === 'failed') { hint.textContent = 'Suono di riserva (campioni non scaricati)'; hint.hidden = false; setTimeout(() => { hint.hidden = true; }, 4000); } else hint.hidden = true;
  };
  const audio = createSheetAudio({ instrument: instrument(), onStatus: onSound });
  gapp.audio = audio;
  root.addEventListener('pointerdown', () => audio.warm(), { once: true, capture: true });

  const player = createPlayer({
    timeline, timeSignature: [ownBeatsPerBar(song.own.meter), 4], onFrame: (info) => onFrame(info), onState: (st) => onState(st), onNotice: () => {},
    synth: {
      create: (c) => {
        const e = createGuitarEngine(c, { instrument: instrument(), onStatus: onSound });
        const play = e.play.bind(e);
        e.play = (n, when) => { gapp.played.push({ ci: n.ci, hz: n.hz, vel: n.vel, mute: !!n.mute, startSec: n.startSec, when, now: c.currentTime }); if (gapp.played.length > 4000) gapp.played.shift(); return play(n, when); };
        return e;
      },
    },
  });
  player.setSynth(true);
  player.setSynthVolume(0.9);
  player.setSynthInstrument(instrument());
  player.setMetronome(clickOn);
  player.setNotePlan(plan);
  gapp.engineStats = () => player.synthStats();

  // ---- saving, undo, toast ----
  const msg = domEl('p', { class: 'msg error', id: 'ow-msg', role: 'alert' }, '');
  function persist() {
    try { song = saveSong(song); msg.textContent = ''; } catch (err) { msg.textContent = err.message || String(err); }
  }
  function rebuild() {
    timeline = buildOwnTimeline(song, { speed });
    plan = buildOwnNotePlan(song, timeline);
    if (loopOrder !== null && !timeline.sections[loopOrder]) { loopOrder = null; player.setLoop(null); }
    player.setNotePlan(plan);
    player.setTimeline(timeline);
    lastKey = '';
  }
  // next: the new song; kind groups quick repeated changes (a BPM held down is one step of Undo)
  function commit(next, kind = 'edit') {
    const last = history[history.length - 1];
    if (!((kind === 'bpm' || kind === 'capo' || kind === 'cells') && last && last.kind === kind && Date.now() - last.at < 1500)) {
      history.push({ song, kind, at: Date.now() });
      if (history.length > OW_UNDO_MAX) history.shift();
    } else last.at = Date.now();
    song = next;
    persist();
    rebuild();
    paint();
  }
  function undo() {
    const h = history.pop();
    if (!h) return;
    song = h.song;
    persist();
    hideToast();
    rebuild();
    paint();
    for (const fn of changeListeners) fn();
  }
  const changeListeners = new Set();
  let toastTimer = null;
  const toast = domEl('div', { class: 'sv-toast ow-toast', id: 'ow-toast', role: 'status', hidden: true });
  function showToast(text, withUndo = true) {
    domClear(toast);
    toast.append(domEl('span', null, text), withUndo ? domEl('button', { type: 'button', class: 'btn small', id: 'ow-toast-undo', onclick: undo }, 'Annulla') : null);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, OW_TOAST_MS);
  }
  function hideToast() { clearTimeout(toastTimer); toast.hidden = true; }

  // ---- header ----
  const back = domEl('button', { type: 'button', class: 'btn icon', id: 'ow-back', 'aria-label': 'Torna alla libreria', onclick: () => { player.stop(); onBack(); } }, '←');
  const title = domEl('input', {
    type: 'text', class: 'sv-title', id: 'own-title', 'aria-label': 'Titolo del brano', placeholder: 'Titolo del brano', maxlength: '60', autocomplete: 'off', enterkeyhint: 'done',
    onchange: () => { song = setOwnTitle(song, title.value.trim() || 'Nuovo brano'); title.value = song.title; persist(); },
    onkeydown: (e) => {
      if (e.key === 'Enter') title.blur();
      else if (e.key === 'Escape') { title.value = song.title; title.blur(); }
    },
    onfocus: () => { title.select(); setTimeout(() => { if (document.activeElement === title) title.select(); }, 0); },
    onpointerup: (e) => { if (document.activeElement === title && title.selectionStart === title.selectionEnd && !title.dataset.sel) { title.dataset.sel = '1'; e.preventDefault(); title.select(); } },
    onblur: () => { delete title.dataset.sel; },
  });
  title.value = song.title;
  const themeBtn = domEl('button', {
    type: 'button', class: 'btn icon', id: 'ow-theme',
    onclick: () => { song = { ...song, view: { ...song.view, theme: song.view.theme === 'dark' ? 'light' : 'dark' } }; applyTheme(song.view.theme); persist(); paintHeader(); },
  });
  const summaryBtn = domEl('button', { type: 'button', class: 'btn ow-summary', id: 'ow-summary', 'aria-label': 'Impostazioni del brano: tempo, battiti, capotasto, suono', onclick: () => openSettings() });
  function paintHeader() {
    if (document.activeElement !== title) title.value = song.title;
    summaryBtn.textContent = '';
    summaryBtn.append(domEl('span', { id: 'ow-summary-text' }, ownSummary(song)), domEl('span', { class: 'ow-caret', 'aria-hidden': 'true' }, '▾'));
    const toLight = song.view.theme === 'dark';
    themeBtn.innerHTML = toLight ? OW_SUN : OW_MOON;
    themeBtn.setAttribute('aria-label', toLight ? 'Passa al tema chiaro' : 'Passa al tema scuro');
  }

  // ---- sections ----
  const body = domEl('div', { class: 'ow-body', id: 'ow-body' });
  const orderLine = domEl('p', { class: 'ow-order-line', id: 'ow-order-line' });
  const barEls = new Map(); // "s.b" -> { el, cells: [spans] }
  const perBeat = () => cellsPerBar(song.own.meter, song.own.sub) / ownBeatsPerBar(song.own.meter);

  function barTile(s, b) {
    const bar = song.own.sections[s].bars[b];
    const names = ownChordNames(song, bar);
    const chords = domEl('span', { class: 'ob-chords' });
    if (!names.length) chords.append(domEl('span', { class: 'ob-none' }, '—'));
    else names.forEach((n, i) => { if (i) chords.append(domEl('span', { class: 'ob-sep', 'aria-hidden': 'true' }, '|')); chords.append(domEl('span', { class: 'ob-name' + (n === '—' ? ' ob-none' : '') }, n)); });
    const cells = barCells(song, bar);
    const row = ownCellRow(cells, perBeat());
    if (bar.chords && bar.chords.length === 2) {
      // the second chord starts under its cell: a thin mark in the row of arrows
      const at = bar.chords[1].fromCell;
      const el = row.children[at];
      if (el) el.classList.add('half');
    }
    let timer = null;
    let held = false;
    const el = domEl('button', {
      type: 'button', class: 'ob', 'data-s': String(s), 'data-b': String(b),
      'aria-label': `Battuta ${b + 1}: ${names.length ? names.join(' e ') : 'senza accordo'}. Tocca per cambiare accordo e ritmo`,
      onclick: () => { if (held) { held = false; return; } onBarTap(s, b); },
      onpointerdown: () => { held = false; timer = setTimeout(() => { held = true; openBarMenu(s, b); }, OW_HOLD_MS); },
      onpointerup: () => clearTimeout(timer),
      onpointerleave: () => clearTimeout(timer),
      onpointercancel: () => clearTimeout(timer),
      oncontextmenu: (e) => e.preventDefault(),
    }, domEl('span', { class: 'ob-top' }, domEl('span', { class: 'ob-num' }, String(b + 1)), chords), row);
    barEls.set(`${s}.${b}`, { el, cells: [...row.children] });
    return el;
  }

  function sectionCard(s) {
    const sec = song.own.sections[s];
    const times = ownSectionTimes(song, s);
    const orderIdx = song.own.order.findIndex((e) => e.sectionId === sec.id);
    const looping = loopOrder !== null && timeline.sections[loopOrder] && timeline.sections[loopOrder].sectionRef === s;
    const head = domEl('div', { class: 'ow-sec-head' },
      domEl('button', { type: 'button', class: 'ow-sec-name', 'data-s': String(s), 'aria-label': `Sezione ${sec.name}: cambia nome o ripetizioni`, onclick: () => openSectionSheet(s) }, sec.name, domEl('span', { class: 'ow-pen', 'aria-hidden': 'true' }, ' ✎')),
      orderIdx < 0
        ? domEl('span', { class: 'ow-out' }, 'non suona')
        : domEl('button', { type: 'button', class: 'btn ow-times', 'data-s': String(s), 'aria-label': `Ripeti ${times} volte. Tocca per cambiare`, onclick: () => commit(setSectionTimes(song, s, times >= 4 ? 1 : times + 1), 'times') }, `Ripeti ×${times}`),
      orderIdx < 0 ? null : domEl('button', { type: 'button', class: 'btn ow-loop', 'data-s': String(s), 'aria-pressed': String(!!looping), 'aria-label': looping ? 'Smetti di ripetere in loop questa sezione' : 'Ripeti in loop solo questa sezione', onclick: () => toggleLoop(orderIdx) }, '↻ Loop'));
    const grid = domEl('div', { class: 'ow-bars' });
    sec.bars.forEach((_, b) => grid.append(barTile(s, b)));
    return domEl('section', { class: 'ow-sec' + (looping ? ' looping' : ''), 'data-s': String(s) }, head, grid,
      domEl('button', { type: 'button', class: 'btn ow-add-bar', 'data-s': String(s), onclick: () => { commit(addBar(song, s), 'bar'); const nb = song.own.sections[s].bars.length - 1; const t = barEls.get(`${s}.${nb}`); if (t) t.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, '+ Battuta'));
  }

  function paintBody() {
    domClear(body);
    barEls.clear();
    song.own.sections.forEach((_, s) => body.append(sectionCard(s)));
    body.append(domEl('div', { class: 'ow-row' },
      domEl('button', { type: 'button', class: 'btn big', id: 'ow-add-section', onclick: () => openAddSection() }, '+ Sezione'),
      domEl('button', { type: 'button', class: 'btn big', id: 'ow-order', onclick: () => openOrder() }, 'Ordine')));
    const parts = song.own.order.map((e) => { const sec = song.own.sections.find((x) => x.id === e.sectionId); return sec ? sec.name + (e.times > 1 ? ' ×' + e.times : '') : null; }).filter(Boolean);
    orderLine.textContent = parts.length > 1 || song.own.order.some((e) => e.times > 1) ? 'Suona: ' + parts.join(' → ') : '';
    body.append(orderLine);
  }

  // ---- play ----
  const playBtn = domEl('button', { type: 'button', class: 'btn primary ow-play', id: 'ow-play', onclick: () => togglePlay() });
  const undoBtn = domEl('button', { type: 'button', class: 'btn ow-undo', id: 'ow-undo', onclick: undo }, [domEl('span', { class: 'ico' }), 'Annulla']);
  undoBtn.firstChild.innerHTML = OW_UNDO_ICON;
  const moreBtn = domEl('button', { type: 'button', class: 'btn', id: 'ow-more', onclick: () => openMore() }, 'Altro');
  const bar = domEl('div', { class: 'sv-bar ow-bar' }, domEl('div', { class: 'sv-bar-in' }, playBtn, undoBtn, moreBtn));
  const loopChip = domEl('button', { type: 'button', class: 'btn small ow-loop-chip', id: 'ow-loop-chip', hidden: true, onclick: () => toggleLoop(null) });

  function paintPlay() {
    const st = player.getState();
    const on = st === 'playing' || st === 'counting';
    playBtn.innerHTML = on ? OW_PAUSE_ICON : OW_PLAY_ICON;
    playBtn.append(domEl('span', null, on ? 'Pausa' : 'Suona'));
    playBtn.setAttribute('aria-label', on ? 'Pausa' : 'Suona il brano');
  }
  function togglePlay() {
    const st = player.getState();
    if (st === 'playing' || st === 'counting') { player.pause(); return; }
    audio.warm();
    const loopStart = loopOrder !== null && timeline.sections[loopOrder] ? timeline.sections[loopOrder].startSec : 0;
    const from = st === 'paused' ? player.currentTime() : loopStart;
    player.playFromTime(from, { count: st === 'paused' ? false : countIn });
  }
  function toggleLoop(orderIdx) {
    loopOrder = orderIdx === null || loopOrder === orderIdx ? null : orderIdx;
    player.setLoop(loopOrder);
    paintBody();
    paintLoop();
  }
  function paintLoop() {
    const sec = loopOrder !== null ? timeline.sections[loopOrder] : null;
    loopChip.hidden = !sec;
    loopChip.textContent = sec ? `↻ Ripeto solo «${sec.name}» · smetti` : '';
  }

  let lastKey = '';
  let manualUntil = 0;
  let nowEl = null;
  let nowCell = null;
  function clearNow() {
    if (nowEl) nowEl.classList.remove('now');
    if (nowCell) nowCell.classList.remove('now');
    nowEl = nowCell = null;
  }
  function onFrame(info) {
    gapp.player = { state: info.state, timeSec: info.timeSec, eventIndex: info.eventIndex, beatIndex: info.beatIndex, countdown: info.countdown };
    if (info.state === 'stopped') { clearNow(); lastKey = ''; return; }
    if (info.state === 'counting') { clearNow(); lastKey = ''; return; }
    const bar = timeline.bars[info.eventIndex];
    if (!bar) { clearNow(); return; }
    const n = cellsPerBar(song.own.meter, song.own.sub);
    const cell = Math.min(n - 1, Math.max(0, Math.floor(((info.timeSec - bar.startSec) / timeline.barSec) * n)));
    const key = `${bar.sectionIndex}.${bar.barIndex}.${cell}`;
    if (key === lastKey) return;
    const sameBar = lastKey.split('.').slice(0, 2).join('.') === key.split('.').slice(0, 2).join('.');
    lastKey = key;
    const t = barEls.get(`${bar.sectionIndex}.${bar.barIndex}`);
    clearNow();
    if (!t) return;
    nowEl = t.el;
    nowEl.classList.add('now');
    nowCell = t.cells[cell] || null;
    if (nowCell) nowCell.classList.add('now');
    gapp.now = { section: bar.sectionIndex, bar: bar.barIndex, cell, rep: bar.rep };
    if (!sameBar) followScroll(info.eventIndex);
  }
  // the page moves ahead of the music: when the next bar is not comfortably on screen the current one goes to the upper third
  function followScroll(ev) {
    if (Date.now() < manualUntil) return;
    const ahead = timeline.bars[ev + 1] || timeline.bars[ev];
    const t = ahead && barEls.get(`${ahead.sectionIndex}.${ahead.barIndex}`);
    const cur = barEls.get(`${timeline.bars[ev].sectionIndex}.${timeline.bars[ev].barIndex}`);
    if (!t || !cur) return;
    const r = t.el.getBoundingClientRect();
    const barH = bar.getBoundingClientRect().height + 12;
    const top = 130;
    if (r.bottom > window.innerHeight - barH || r.top < top) {
      gapp.scrolls++;
      const c = cur.el.getBoundingClientRect();
      window.scrollBy({ top: c.top - window.innerHeight * 0.3, behavior: 'smooth' });
    }
  }
  const onManual = () => { manualUntil = Date.now() + 3500; };
  window.addEventListener('wheel', onManual, { passive: true });
  window.addEventListener('touchmove', onManual, { passive: true });
  function onState() {
    paintPlay();
    if (player.getState() === 'stopped') { clearNow(); lastKey = ''; }
  }

  // ---- taps on bars ----
  let sheetClose = null;
  function onBarTap(s, b) {
    player.pause();
    if (sheetClose) sheetClose();
    sheetClose = openBarSheet({
      getSong: () => song, sectionIndex: s, barIndex: b, audio,
      onChange: (next, kind) => commit(next, kind || 'bar'),
      onToast: (text) => showToast(text),
      onClose: () => { sheetClose = null; },
      subscribe: (fn) => { changeListeners.add(fn); return () => changeListeners.delete(fn); },
    });
  }

  // long press on a bar: duplicate, move, delete
  function openBarMenu(s, b) {
    const n = song.own.sections[s].bars.length;
    ownPanel(`Battuta ${b + 1}`, (card, close) => {
      const item = (id, text, fn, disabled = false, cls = '') => domEl('button', { type: 'button', class: 'btn sv-item ' + cls, id, disabled, onclick: () => { close(); fn(); } }, text);
      card.append(
        domEl('h2', { class: 'dlg-title' }, `Battuta ${b + 1}`),
        item('bm-edit', 'Cambia accordo e ritmo', () => onBarTap(s, b)),
        item('bm-dup', 'Duplica', () => commit(duplicateBar(song, s, b), 'bar')),
        domEl('div', { class: 'sv-item-row' },
          item('bm-left', '← Sposta prima', () => commit(moveBar(song, s, b, b - 1), 'bar'), b === 0),
          item('bm-right', 'Sposta dopo →', () => commit(moveBar(song, s, b, b + 1), 'bar'), b >= n - 1)),
        item('bm-del', 'Elimina', () => { commit(removeBar(song, s, b), 'bar'); showToast('Battuta eliminata'); }, n < 2, 'danger'));
    });
  }

  // ---- sheets ----
  function openSettings() {
    let fillFn = null;
    ownPanel('Impostazioni del brano', (card, close) => {
      function fill() {
        domClear(card);
        const bpm = ownStepper({ id: 'set-bpm', value: song.own.bpm, min: OWN_BPM_MIN, max: OWN_BPM_MAX, label: 'Velocità', format: (v) => v + ' BPM', onChange: (v) => commit(setOwnSetting(song, 'bpm', v), 'bpm') });
        const capo = ownStepper({ id: 'set-capo', value: song.own.capo, min: 0, max: 12, label: 'Capotasto', format: (v) => (v ? v + '° tasto' : 'Senza capo'), onChange: (v) => commit(setOwnSetting(song, 'capo', v), 'capo') });
        const sound = domEl('select', { id: 'set-sound', class: 'sv-sound ow-sound', 'aria-label': 'Suono', onchange: () => { commit(setOwnSetting(song, 'sound', sound.value), 'sound'); audio.setInstrument(sound.value); player.setSynthInstrument(sound.value); } }, SOUND_LIST.map((x) => domEl('option', { value: x.id }, x.label)));
        sound.value = instrument();
        const adapted = domEl('p', { class: 'ow-adapted', id: 'set-adapted', hidden: true }, domEl('span', null, 'Ritmi adattati al nuovo tempo.'), domEl('button', { type: 'button', class: 'btn small', id: 'set-adapted-undo', onclick: () => { undo(); } }, 'Annulla'));
        card.append(
          domEl('h2', { class: 'dlg-title' }, 'Impostazioni'),
          domEl('div', { class: 'ow-set' }, domEl('span', { class: 'ow-set-lbl' }, 'Velocità del brano'), bpm.el),
          domEl('div', { class: 'ow-set' }, domEl('span', { class: 'ow-set-lbl' }, 'Tempo'),
            ownSegment({ id: 'set-meter', label: 'Tempo', options: OWN_METERS.map((m) => ({ value: m, label: m })), value: song.own.meter, onPick: (m) => { const r = setMeter(song, m); commit(r.song, 'meter'); adapted.hidden = !r.adapted; } }), adapted),
          domEl('div', { class: 'ow-set' }, domEl('span', { class: 'ow-set-lbl' }, 'Caselle del ritmo'),
            ownSegment({ id: 'set-sub', label: 'Caselle del ritmo', options: [{ value: 8, label: 'Ottavi' }, { value: 16, label: 'Sedicesimi' }], value: song.own.sub, onPick: (v) => commit(setSub(song, v), 'sub') })),
          domEl('div', { class: 'ow-set' }, domEl('span', { class: 'ow-set-lbl' }, 'Capotasto'), capo.el),
          domEl('div', { class: 'ow-set' }, domEl('span', { class: 'ow-set-lbl' }, 'Suono'), sound),
          domEl('button', { type: 'button', class: 'btn primary big', id: 'set-done', onclick: close }, 'Fatto'));
      }
      fillFn = fill;
      fill();
      changeListeners.add(fill);
    }, { onClose: () => { changeListeners.delete(fillFn); } });
  }

  function openMore() {
    ownPanel('Altro', (card, close) => {
      const sp = domEl('input', { type: 'range', id: 'more-speed', class: 'ow-range', min: '25', max: '100', step: '5', value: String(Math.round(speed * 100)), 'aria-label': 'Velocità di riproduzione' });
      const spText = domEl('span', { class: 'ow-set-val', id: 'more-speed-val' }, Math.round(speed * 100) + '%');
      sp.addEventListener('input', () => {
        speed = Number(sp.value) / 100;
        spText.textContent = sp.value + '%';
        song = { ...song, view: { ...song.view, speedPct: Number(sp.value) } };
        persist();
        rebuild();
      });
      const toggle = (id, text, get, set) => {
        const b = domEl('button', { type: 'button', class: 'btn ow-toggle', id, 'aria-pressed': String(get()), onclick: () => { set(!get()); b.setAttribute('aria-pressed', String(get())); b.textContent = text + ': ' + (get() ? 'sì' : 'no'); } }, text + ': ' + (get() ? 'sì' : 'no'));
        return b;
      };
      card.append(
        domEl('h2', { class: 'dlg-title' }, 'Altro'),
        domEl('div', { class: 'ow-set' }, domEl('span', { class: 'ow-set-lbl' }, 'Più lento per esercitarti'), domEl('div', { class: 'ow-speed' }, sp, spText)),
        toggle('more-click', 'Metronomo', () => clickOn, (v) => { clickOn = v; player.setMetronome(v); song = { ...song, view: { ...song.view, ownClick: v } }; persist(); }),
        toggle('more-count', 'Conteggio prima di partire', () => countIn, (v) => { countIn = v; song = { ...song, view: { ...song.view, ownCountIn: v } }; persist(); }),
        domEl('button', { type: 'button', class: 'btn primary big', id: 'more-done', onclick: close }, 'Fatto'));
    });
  }

  function openSectionSheet(s) {
    ownPanel('Sezione', (card, close) => {
      const sec = song.own.sections[s];
      const input = domEl('input', { type: 'text', id: 'sec-name', class: 'ad-search', value: sec.name, maxlength: '30', 'aria-label': 'Nome della sezione', enterkeyhint: 'done',
        onchange: () => commit(renameSection(song, s, input.value), 'rename') });
      const chips = domEl('div', { class: 'ad-chips' }, OW_SECTION_NAMES.map((n) => domEl('button', { type: 'button', class: 'btn ad-chip', 'data-name': n, onclick: () => { input.value = n; commit(renameSection(song, s, n), 'rename'); } }, n)));
      const times = ownSectionTimes(song, s);
      const inOrder = song.own.order.some((e) => e.sectionId === sec.id);
      const rep = inOrder ? ownStepper({ id: 'sec-times', value: times, min: 1, max: OW_TIMES_MAX, label: 'Ripetizioni', format: (v) => 'Ripeti ×' + v, onChange: (v) => commit(setSectionTimes(song, s, v), 'times') }) : null;
      card.append(
        domEl('h2', { class: 'dlg-title' }, 'Sezione'),
        input, chips,
        rep ? domEl('div', { class: 'ow-set' }, domEl('span', { class: 'ow-set-lbl' }, 'Quante volte'), rep.el) : domEl('p', { class: 'muted' }, 'Questa sezione non è nell’ordine: tocca «Ordine» per aggiungerla.'),
        domEl('button', { type: 'button', class: 'btn sv-item danger', id: 'sec-del', disabled: song.own.sections.length < 2, onclick: () => { close(); commit(removeSection(song, s), 'section'); showToast('Sezione eliminata'); } }, 'Elimina la sezione'),
        domEl('button', { type: 'button', class: 'btn primary big', id: 'sec-done', onclick: close }, 'Fatto'));
    });
  }

  function openAddSection() {
    ownPanel('Nuova sezione', (card, close) => {
      const add = (name) => { close(); commit(addSection(song, name), 'section'); const sidx = song.own.sections.length - 1; const t = barEls.get(`${sidx}.0`); if (t) t.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
      const input = domEl('input', { type: 'text', id: 'newsec-name', class: 'ad-search', placeholder: 'Un altro nome', maxlength: '30', 'aria-label': 'Nome della nuova sezione', enterkeyhint: 'done', onkeydown: (e) => { if (e.key === 'Enter' && input.value.trim()) add(input.value.trim()); } });
      card.append(
        domEl('h2', { class: 'dlg-title' }, 'Nuova sezione'),
        domEl('div', { class: 'ad-chips ow-chips-big' }, OW_SECTION_NAMES.map((n) => domEl('button', { type: 'button', class: 'btn ad-chip', 'data-name': n, onclick: () => add(n) }, n))),
        input,
        domEl('button', { type: 'button', class: 'btn big', id: 'newsec-go', onclick: () => { if (input.value.trim()) add(input.value.trim()); } }, 'Aggiungi con questo nome'));
    });
  }

  function openOrder() {
    ownPanel('Ordine', (card, close) => {
      const list = domEl('div', { class: 'ow-order', id: 'ow-order-list' });
      const secName = (id) => (song.own.sections.find((x) => x.id === id) || { name: '?' }).name;
      const apply = (order) => { commit(setOrder(song, order), 'order'); paint2(); };
      function paint2() {
        domClear(list);
        const o = song.own.order;
        o.forEach((e, i) => {
          const rep = ownStepper({ id: 'ord-times-' + i, value: e.times, min: 1, max: OW_TIMES_MAX, label: 'Ripetizioni', format: (v) => '×' + v, onChange: (v) => apply(o.map((x, j) => (j === i ? { ...x, times: v } : x))) });
          const swap = (d) => { const c = o.slice(); const [x] = c.splice(i, 1); c.splice(i + d, 0, x); apply(c); };
          list.append(domEl('div', { class: 'ow-ord-row', 'data-i': String(i) },
            domEl('span', { class: 'ow-ord-name' }, secName(e.sectionId)),
            rep.el,
            domEl('span', { class: 'ow-ord-mv' },
              domEl('button', { type: 'button', class: 'btn icon', 'aria-label': 'Prima', disabled: i === 0, onclick: () => swap(-1) }, '↑'),
              domEl('button', { type: 'button', class: 'btn icon', 'aria-label': 'Dopo', disabled: i === o.length - 1, onclick: () => swap(1) }, '↓'),
              domEl('button', { type: 'button', class: 'btn icon', 'aria-label': 'Togli dall’ordine', disabled: o.length < 2, onclick: () => apply(o.filter((_, j) => j !== i)) }, '✕'))));
        });
        const sel = domEl('select', { id: 'ord-add-sel', class: 'sv-sound', 'aria-label': 'Sezione da aggiungere' }, song.own.sections.map((x) => domEl('option', { value: x.id }, x.name)));
        list.append(domEl('div', { class: 'ow-ord-add' }, sel, domEl('button', { type: 'button', class: 'btn', id: 'ord-add', onclick: () => apply([...o, { sectionId: sel.value, times: 1 }]) }, '+ Aggiungi')));
      }
      paint2();
      card.append(domEl('h2', { class: 'dlg-title' }, 'Ordine delle sezioni'), domEl('p', { class: 'muted' }, 'Il brano suona le sezioni in questo ordine, ognuna per il numero di volte scelto.'), list,
        domEl('button', { type: 'button', class: 'btn primary big', id: 'ord-done', onclick: close }, 'Fatto'));
    });
  }

  // ---- first start: one line that says what to do ----
  const intro = domEl('p', { class: 'ow-intro', id: 'ow-intro', hidden: true },
    domEl('span', null, 'Premi «Suona» per sentirlo. Tocca una battuta per cambiare accordo e ritmo.'),
    domEl('button', { type: 'button', class: 'btn small', id: 'ow-intro-ok', onclick: () => { intro.hidden = true; song = { ...song, view: { ...song.view, ownIntroClosed: true } }; persist(); } }, 'Ho capito'));

  function paint() {
    paintHeader();
    paintBody();
    paintPlay();
    paintLoop();
    undoBtn.disabled = history.length === 0;
    intro.hidden = song.view.ownIntroClosed === true;
  }

  root.append(domEl('div', { class: 'screen sheet-screen own-screen' },
    domEl('header', { class: 'sv-head' }, back, title, themeBtn),
    summaryBtn, intro, msg, loopChip, body, hint, toast, bar));
  paint();
  onState();

  owActive = {
    destroy() {
      destroyed = true;
      clearTimeout(toastTimer);
      window.removeEventListener('wheel', onManual);
      window.removeEventListener('touchmove', onManual);
      if (sheetClose) sheetClose();
      for (const p of document.querySelectorAll('.ow-sheet')) p.remove();
      try { player.destroy(); } catch { /* ignore */ }
      audio.destroy();
      if (window.__gapp && window.__gapp.own === gapp) delete window.__gapp.own;
    },
  };
}
