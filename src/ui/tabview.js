// Tab song screen (round 14, graphics redone in round 15): the tab drawn as an SVG staff of the app (fret pills, strokes for the
// chords, drawn techniques, a rhythm grid), measures reflowed to the width, a soft cursor that moves with the play, the chord
// diagrams (written and recognized), the part selector, the order of the sections and the choice of the guitar sound.

import { domEl, domClear } from './dom.js';
import { saveSong, deleteSong, getDevice, saveDevice } from '../storage.js';
import { createPlayer } from '../player.js';
import { createPlayPanel } from './playpanel.js';
import { applyTheme } from './songview.js';
import { createGuitarEngine } from '../samplevoice.js';
import { openCredits } from './credits.js';
import { buildNotePlan, buildDemoPlan } from '../tabsynth.js';
import { SOUND_LIST, DEFAULT_SOUND, isSound } from '../samples.js';
import { analyzeTabMeasure, tabRecognizedVoices } from '../chordrec.js';
import { renderSystemSvg, strokeSummary } from '../tabdraw.js';
import { renderDiagramSvg } from '../diagram.js';
import { getChordShapes } from '../chords-db.js';
import { formatBpm } from '../render.js';
import { buildTabTimeline, tabColumnAt, tabChordAt, tabSectionBpm, arrangementRepeat, arrangementRemove, arrangementMove, arrangementAdd, TAB_BPM_MIN, TAB_BPM_MAX } from '../tabplay.js';
import { layoutTabStaff, tabCursorPlace, tabRowLabels, staffTop, systemHeight, TAB_STAFF } from '../tablayout.js';
import { tabChordVoices, tabPartHasChords, tabArrangement, tabDefaultArrangement, tabSectionTitle, tabTechniquesUsed, TAB_TECHNIQUES, normalizeTab, tabMeasureCount } from '../tab.js';

const TB_FONT_MIN = 0.7;
const TB_FONT_MAX = 2.0;
const TB_SCROLL_PAUSE_MS = 4000;
const TB_LOW_SCREEN_PX = 700;
const TB_PART_COLORS = [5, 6, 3, 1, 7, 4];

let tbActive = null;

export function leaveTabScreen() {
  if (tbActive) tbActive.destroy();
  tbActive = null;
}

const tbClampFont = (v) => Math.round(Math.min(TB_FONT_MAX, Math.max(TB_FONT_MIN, v)) * 10) / 10;

const TB_SUN_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>';
const TB_MOON_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';

export function showTabScreen(root, song, { onBack, onDeleted }) {
  leaveTabScreen();
  domClear(root);
  normalizeTab(song);
  const tab = song.tab;
  const partCount = tab.parts.length;

  const devPref = (key, fallback) => { try { const v = getDevice()[key]; return v === undefined ? fallback : v; } catch { return fallback; } };
  const setDevPref = (key, value) => { try { saveDevice({ ...getDevice(), [key]: value }); } catch { /* no storage */ }};
  let dgMode = ['side', 'top', 'none'].includes(devPref('diagramMode', 'side')) ? devPref('diagramMode', 'side') : 'side';
  let barAuto = devPref('barAutoCollapse', true) !== false;
  const savedPct = Number(song.view.speedPct);
  let speed = Number.isFinite(savedPct) ? Math.min(100, Math.max(25, Math.round(savedPct))) / 100 : 1;
  let partSel = song.view.tabPart === 'all' ? 'all' : Number.isInteger(song.view.tabPart) && song.view.tabPart < partCount ? song.view.tabPart : tab.guide;
  if (partCount < 2) partSel = 0;
  let panel = null;
  let manualScrollUntil = 0;
  let curKey = null;
  let nextKey = null;
  let lastFrameKey = '';
  let lastCursor = '';
  let countScrolled = -1;
  let layouts = new Map(); // "part.sec" -> { layout, sysEls, measures, analyses }
  let segEls = new Map(); // "part.sec.measure" -> [{ hl }]  (the pieces of the measure)
  let colEls = new Map(); // "part.sec.measure.column" -> [elements that light up]
  let litCols = [];
  let layoutWidth = 0;
  let bubble = null;
  let voiceBtns = new Map();
  let sideNames = { cur: null, next: null };
  let sideCur = null;
  let sideNext = null;

  const guideIndex = () => (partSel === 'all' ? Math.min(Math.max(0, tab.guide), partCount - 1) : partSel);
  const notice = domEl('div', { class: 'msg', role: 'alert' });
  const showError = (text) => { notice.textContent = text; notice.className = 'msg error'; };
  const showNote = (text) => { notice.textContent = text; notice.className = 'msg'; };
  const persist = () => {
    try { saveSong(song); } catch (err) { showError(err.message); }
  };

  let timeline = buildTabTimeline(song, { speed, guide: guideIndex() });
  const gapp = { player: { state: 'stopped', timeSec: 0, eventIndex: -1, beatIndex: -1 }, timeline, tab: { part: partSel, guide: guideIndex() }, synth: { on: true, volume: 0.8, click: false, capo: 0, instrument: 'clean' } };
  window.__gapp = gapp;
  gapp.engineStats = () => player.synthStats();

  const onNotice = (text) => { if (!song.view.wakeNoticeClosed && panel) panel.showNotice(text); };
  // the synth guitar plays the tab (it takes the place of the recording); the click is optional and off by default
  let synthOn = song.view.synthOn !== false;
  let synthVol = Number.isFinite(song.view.synthVolume) ? Math.min(1, Math.max(0, song.view.synthVolume)) : 0.8;
  let clickOn = song.view.tabClick === true;
  const player = createPlayer({ timeline, timeSignature: song.timeSignature, onFrame: (info) => onFrame(info), onState: (st) => onState(st), onNotice, synth: { create: (c) => createGuitarEngine(c, { onStatus: onSoundStatus }) } });
  player.setMetronome(clickOn);
  player.setSynth(synthOn);
  player.setSynthVolume(synthVol);
  let instrument = isSound(song.view.tabInstrument) ? song.view.tabInstrument : DEFAULT_SOUND;
  player.setSynthInstrument(instrument);
  const synthParts = () => {
    if (partSel !== 'all') return [partSel];
    const sel = Array.isArray(song.view.synthParts) ? song.view.synthParts : [];
    const on = tab.parts.map((_, i) => i).filter((i) => sel.length === 0 || sel.includes(i));
    return on.length ? on : [guideIndex()];
  };
  let notePlan = [];

  function rebuildTimeline() {
    timeline = buildTabTimeline(song, { speed, guide: guideIndex() });
    notePlan = buildNotePlan(song, timeline, { guide: guideIndex(), parts: synthParts(), human: true });
    player.setNotePlan(notePlan);
    player.setTimeline(timeline);
    gapp.timeline = timeline;
    gapp.plan = notePlan;
    gapp.synth = { on: synthOn, volume: synthVol, click: clickOn, capo: song.capo || 0, instrument };
    gapp.tab.part = partSel;
    gapp.tab.guide = guideIndex();
    lastFrameKey = '';
    lastCursor = '';
    if (player.getState() === 'stopped') idlePanel();
  }

  // loading of the recorded samples (samplevoice.js): a small bar in the sound settings and a notice on the play panel
  let soundState = { state: 'idle', done: 0, total: 0 };
  let soundNotice = false;
  function paintSoundStatus() {
    const el = document.getElementById('sound-status');
    if (!el) return;
    const st = soundState;
    domClear(el);
    el.hidden = st.state === 'idle';
    if (st.state === 'loading') {
      el.append(domEl('span', null, st.total ? `Suono in caricamento… ${st.done}/${st.total}` : 'Suono in caricamento…'),
        domEl('progress', { class: 'snd-bar', max: String(Math.max(1, st.total)), value: String(st.done), 'aria-label': 'Caricamento del suono' }));
    } else if (st.state === 'ready') {
      el.append(domEl('span', null, st.fromCache ? 'Suono pronto (dalla memoria del telefono, anche senza rete)' : 'Suono pronto'));
    } else if (st.state === 'failed') {
      el.append(domEl('span', null, 'Non riesco a caricare le registrazioni: suona la chitarra sintetica.'));
    }
  }
  function onSoundStatus(e) {
    soundState = e;
    gapp.sound = { state: e.state, instrument: e.instrument, set: e.set, done: e.done, total: e.total, ms: e.ms, bytes: e.bytes, fromCache: e.fromCache, memoryBytes: e.memoryBytes, error: e.error };
    paintSoundStatus();
    if (typeof panel === 'undefined' || !panel) return;
    if (e.state === 'loading') { panel.showNotice('Suono in caricamento…'); soundNotice = true; } else if (e.state === 'failed') { panel.showNotice('Non riesco a caricare le registrazioni: suona la chitarra sintetica.'); soundNotice = true; } else if (soundNotice) { panel.showNotice(''); soundNotice = false; }
  }

  // ---- voices (chord diagrams as written in the tab) ----
  function diagramPartIndex() {
    if (partSel === 'all') return null;
    if (tabPartHasChords(tab.parts[partSel])) return partSel;
    // a part without chord names (a riff) shows the diagrams of the first part that has them
    const first = tab.parts.findIndex((p) => tabPartHasChords(p));
    return first >= 0 ? first : partSel;
  }
  const voiceKeyOf = (c) => c.name + '|' + (c.shape ? c.shape.frets.join('.') : '');
  let voices = [];
  const shapeOfVoice = (v) => v.shape || getChordShapes(v.name)[0] || null;
  function voiceByName(name) {
    return voices.find((v) => v.name === name) || tabChordVoices(song).find((v) => v.name === name) || { name, shape: null };
  }
  function smallDiagram(label) {
    const shape = shapeOfVoice(voiceByName(label));
    return shape ? renderDiagramSvg(shape, { size: 30 }) : '';
  }
  const colorOf = (name) => {
    const i = song.chords.indexOf(name);
    if (i >= 0) return `var(--c${i % 10})`;
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `var(--c${h % 10})`;
  };

  function openVoiceSheet(v) {
    const shape = shapeOfVoice(v);
    const close = () => { sheet.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const dgBox = domEl('div', { class: 'sheet-dg', style: { '--cc': colorOf(v.name) } });
    if (shape) dgBox.innerHTML = renderDiagramSvg(shape, { size: 200 });
    const card = domEl('div', { class: 'sheet-card' },
      domEl('div', { class: 'sheet-name', style: { '--cc': colorOf(v.name) } }, v.name),
      shape ? dgBox : domEl('p', null, 'Diagramma non disponibile'),
      domEl('p', { class: 'tb-voice-note' }, v.recognized ? `Riconosciuto dalle note della tab${v.shape && v.shape.baseFret > 1 ? ' (dal tasto ' + v.shape.baseFret + ')' : ''}: il nome non è scritto sopra` : v.shape ? `Come è scritto nella tab${v.shape.baseFret > 1 ? ' (dal tasto ' + v.shape.baseFret + ')' : ''}` : 'Forma del dizionario: la tab non dà una voce chiara'),
      domEl('button', { type: 'button', class: 'btn primary', onclick: close }, 'Chiudi'));
    const sheet = domEl('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Accordo ' + v.name, onclick: (e) => { if (e.target === sheet) close(); } }, card);
    document.addEventListener('keydown', onKey);
    document.body.append(sheet);
    card.querySelector('button').focus();
  }

  // ---- diagrams: side column / row ----
  const dgHolder = domEl('div', { class: 'dg-holder' });
  const sideHolder = domEl('aside', { class: 'side-holder' });
  let sideCol = null;
  function buildDiagrams() {
    domClear(dgHolder);
    domClear(sideHolder);
    sideCol = null;
    voiceBtns = new Map();
    sideCur = sideNext = null;
    const dp = diagramPartIndex();
    voices = [...tabChordVoices(song, dp), ...tabRecognizedVoices(song, dp).filter((r) => !tabChordVoices(song, dp).some((w) => w.name === r.name && w.shape && r.shape && w.shape.frets.join('.') === r.shape.frets.join('.')))];
    if (dgMode === 'none') return;
    const col = domEl('div', { class: dgMode === 'side' ? 'dg-col' : 'dg-row', id: dgMode === 'side' ? 'dg-col' : 'dg-row', 'aria-label': 'Accordi della tab' });
    voices.forEach((v) => {
      const shape = shapeOfVoice(v);
      const btn = domEl('button', {
        type: 'button',
        class: (dgMode === 'side' ? 'dg-btn dg-side-btn' : 'dg-btn') + (shape ? '' : ' none') + (v.shape ? ' from-tab' : '') + (v.recognized ? ' recognized' : ''),
        'data-chord': v.name,
        'data-orig': v.name,
        'data-key': v.key,
        'aria-label': 'Accordo ' + v.name + (v.recognized ? ' riconosciuto dalle note' : v.shape ? ' come nella tab' : ''),
        style: { '--cc': colorOf(v.name) },
        onclick: () => openVoiceSheet(v),
      });
      if (dgMode === 'side') {
        const holder = domEl('span', { class: 'dg-svg' });
        if (shape) holder.innerHTML = renderDiagramSvg(shape, { size: 64 });
        btn.append(holder, domEl('span', { class: 'dg-name' }, v.name));
        if (v.recognized) btn.append(domEl('span', { class: 'dg-rec' }, 'riconosciuto'));
      } else if (shape) { btn.innerHTML = renderDiagramSvg(shape, { size: 64, label: v.name }); if (v.recognized) btn.append(domEl('span', { class: 'dg-rec' }, 'riconosciuto')); }
      else btn.append(domEl('span', { class: 'dg-name' }, v.name), domEl('span', { class: 'dg-na' }, 'diagramma non disponibile'));
      voiceBtns.set(v.key, btn);
      col.append(btn);
    });
    if (dgMode === 'side') { sideCol = col; sideHolder.append(col); } else dgHolder.append(col);
    paintSideChords();
  }
  function paintSideChords() {
    const c = sideNames.cur ? voiceBtns.get(sideNames.cur) || null : null;
    const n = sideNames.next ? voiceBtns.get(sideNames.next) || null : null;
    if (sideCur && sideCur !== c) sideCur.classList.remove('cur');
    if (sideNext && sideNext !== n) sideNext.classList.remove('next');
    sideCur = c;
    sideNext = n && n !== c ? n : null;
    if (sideCur) sideCur.classList.add('cur');
    if (sideNext) sideNext.classList.add('next');
    const target = sideCur || sideNext;
    if (target && sideCol) {
      const top = target.offsetTop;
      const h = target.offsetHeight;
      const view = sideCol.clientHeight;
      if (top < sideCol.scrollTop + 6 || top + h > sideCol.scrollTop + view - 6) sideCol.scrollTo({ top: Math.max(0, top - Math.max(6, (view - h) / 3)), behavior: 'smooth' });
    }
  }

  // ---- the tab ----
  const bodyHolder = domEl('div', { class: 'body-holder tb-body' });
  const visibleParts = () => (partSel === 'all' ? tab.parts.map((_, i) => i) : [partSel]);
  const fontScale = () => Math.min(TB_FONT_MAX, Math.max(TB_FONT_MIN, Number(song.view.fontScale) || 1));
  const partColor = (pi) => `var(--c${TB_PART_COLORS[pi % TB_PART_COLORS.length]})`;
  const rowsOf = (sec) => (sec.measures[0] && (sec.measures[0].rowCount || sec.measures[0].rows.length)) || 6;

  function buildBody() {
    domClear(bodyHolder);
    layouts = new Map();
    segEls = new Map();
    colEls = new Map();
    litCols = [];
    curKey = nextKey = null;
    lastCursor = '';
    closeBubble();
    const guide = guideIndex();
    const multi = visibleParts().length > 1;
    const arr = tabArrangement(song, guide);
    const containers = [];
    for (const pi of visibleParts()) {
      const part = tab.parts[pi];
      const wrap = domEl('div', { class: 'tb-part' + (multi && pi !== guide ? ' dim' : ''), 'data-part': pi, style: { '--pc': partColor(pi) } });
      if (multi) wrap.append(domEl('h2', { class: 'tb-part-title' }, part.label || part.name));
      part.sections.forEach((sec, si) => {
        const box = domEl('div', { class: 'tb-lines' });
        const times = pi === guide ? arr.filter((k) => k === si).length : 0;
        const head = domEl('div', { class: 'sec-head', 'data-sec': si },
          domEl('span', { class: 'sec-title' }, tabSectionTitle(sec, si)),
          times > 1 ? domEl('span', { class: 'sec-times', title: 'Si ripete nell’ordine di riproduzione' }, `×${times}`) : null,
          pi === guide ? domEl('button', { type: 'button', class: 'btn small sec-bpm', 'data-sec': si, onclick: () => openBpmEditor(sec, head) }, `♩ = ${formatBpm(tabSectionBpm(song, sec))}`) : null,
          pi === guide ? domEl('button', { type: 'button', class: 'btn small tb-loop', 'data-sec': si, onclick: () => startLoop(si) }, 'Loop') : null);
        const card = domEl('section', { class: 'sec tb-sec', 'data-part': pi, 'data-sec': si }, head, box);
        wrap.append(card);
        containers.push({ pi, si, box });
      });
      bodyHolder.append(wrap);
    }
    const first = containers[0];
    if (!first) {
      bodyHolder.append(domEl('p', { class: 'no-results' }, 'Nessuna battuta riconosciuta in questa tab.'));
      return;
    }
    const w = Math.floor(first.box.clientWidth);
    layoutWidth = w;
    for (const { pi, si, box } of containers) fillSection(pi, si, box, w);
    paintLoopUi();
    refreshHighlight();
  }

  // the staff is laid out for the width of the page: drawn again when the text size or the diagram column change, and when the width
  // changes (rotation, window)
  let relayoutTimer = null;
  let resizeObs = null;
  function relayout() { buildBody(); }
  function onResize() {
    if (relayoutTimer !== null) clearTimeout(relayoutTimer);
    relayoutTimer = setTimeout(() => {
      relayoutTimer = null;
      const first = bodyHolder.querySelector('.tb-lines');
      if (first && Math.floor(first.clientWidth) !== layoutWidth) relayout();
    }, 150);
  }
  window.addEventListener('resize', onResize);

  const analysesOf = (sec) => sec.measures.map((m) => analyzeTabMeasure(m, { tuningMidi: tab.tuning && tab.tuning.midi, rowCount: m.rowCount || m.rows.length }));

  function fillSection(pi, si, box, widthPx) {
    const sec = tab.parts[pi].sections[si];
    const scale = fontScale();
    const logical = Math.max(160, Math.floor(widthPx / scale));
    const rows = rowsOf(sec);
    const letters = tabRowLabels(rows, tab.tuning && tab.tuning.notes);
    const analyses = analysesOf(sec);
    const layout = layoutTabStaff(sec.measures, analyses, { width: logical });
    const sysEls = [];
    layout.systems.forEach((sys, li) => {
      const h = systemHeight(sys, rows);
      const inner = domEl('div', { class: 'tb-sys', 'data-line': li, style: { width: logical + 'px', height: h + 'px', transform: scale === 1 ? '' : `scale(${scale})` } });
      inner.innerHTML = renderSystemSvg(sys, sec.measures, analyses, { rows, letters, width: logical });
      const lbls = domEl('div', { class: 'tb-lbls' });
      for (const l of sys.labels) {
        const meas = sec.measures[l.m];
        const written = meas.chords.find((c) => c.name === l.name);
        const voice = { name: l.name, shape: l.shape, key: l.key, recognized: l.recognized };
        const btn = domEl('button', {
          type: 'button', class: 'tb-chord' + (l.recognized ? ' rec' : ''), 'data-chord': l.name, 'data-x': String(Math.round(l.lx)),
          'aria-label': `Accordo ${l.name}${l.recognized ? ' riconosciuto dalle note' : ''}`,
          style: { left: l.lx + 'px', '--cc': colorOf(l.name) },
          onclick: () => openVoiceSheet(written && written.shape && !l.recognized ? { name: l.name, shape: written.shape, key: voiceKeyOf(written) } : voice),
        }, domEl('span', { class: 'tb-cn' }, l.name));
        if (l.diagram && l.shape) { const dg = domEl('span', { class: 'tb-dg' }); dg.innerHTML = renderDiagramSvg(l.shape, { size: 28, fingers: false }); btn.append(dg); }
        lbls.append(btn);
      }
      inner.prepend(lbls);
      const wrapEl = domEl('div', { class: 'tb-syswrap', style: { height: h * scale + 'px' } }, inner);
      box.append(wrapEl);
      sysEls.push({ wrap: wrapEl, inner, h });
      // the elements that light up, and the pieces of the measures
      for (const g of inner.querySelectorAll('.tb-piece')) {
        const key = `${pi}.${si}.${g.getAttribute('data-m')}`;
        if (!segEls.has(key)) segEls.set(key, []);
        segEls.get(key).push({ hl: g });
      }
      for (const el of inner.querySelectorAll('.tb-col, .tb-stem')) {
        const key = `${pi}.${si}.${el.getAttribute('data-m')}.${el.getAttribute('data-c')}`;
        if (!colEls.has(key)) colEls.set(key, []);
        colEls.get(key).push(el);
      }
    });
    layouts.set(`${pi}.${si}`, { layout, sysEls, sec, analyses, letters, pi, si });
  }

  // a tap on a measure plays from there; a tap on a stroke shows its notes
  bodyHolder.addEventListener('click', (e) => {
    const t = e.target;
    const hit = t.closest ? t.closest('.tb-hit') : null;
    const sysEl = t.closest ? t.closest('.tb-sys') : null;
    if (!sysEl) { closeBubble(); return; }
    const card = sysEl.closest('.tb-sec');
    const pi = Number(card.getAttribute('data-part'));
    const si = Number(card.getAttribute('data-sec'));
    if (hit) { openBubble(pi, si, sysEl, Number(hit.getAttribute('data-m')), Number(hit.getAttribute('data-c'))); return; }
    closeBubble();
    const piece = t.closest('.tb-piece');
    if (piece) seekToMeasure(pi, si, Number(piece.getAttribute('data-m')));
  });

  function closeBubble() { if (bubble) { bubble.remove(); bubble = null; } }
  function openBubble(pi, si, sysEl, m, ci) {
    closeBubble();
    const lay = layouts.get(`${pi}.${si}`);
    if (!lay) return;
    const item = lay.analyses[m].items[ci];
    const sys = lay.layout.systems[Number(sysEl.getAttribute('data-line'))];
    const pc = sys.pieces.find((q) => q.m === m && ci >= q.c0 && ci < q.c1);
    const col = pc && pc.cols.find((c) => c.ci === ci);
    if (!item || !col) return;
    const name = item.chord ? item.chord.name : item.kind === 'muted' ? 'Colpo smorzato' : 'Note';
    const logicalW = parseFloat(sysEl.style.width) || 300;
    bubble = domEl('div', { class: 'tb-bubble', role: 'status' },
      domEl('strong', null, name),
      domEl('span', { class: 'tb-bub-dir' }, item.kind === 'chord' ? (item.dir === 'D' ? ' ↓ giù' : ' ↑ su') : ''),
      domEl('div', { class: 'tb-bub-notes' }, strokeSummary(item, lay.letters)));
    sysEl.append(bubble);
    const bw = Math.min(logicalW - 8, bubble.offsetWidth || 160);
    bubble.style.left = Math.max(4, Math.min(col.x - bw / 2, logicalW - bw - 4)) + 'px';
    bubble.style.top = (staffTop(sys) - 4) + 'px';
    clearTimeout(openBubble.t);
    openBubble.t = setTimeout(closeBubble, 6000);
  }

  function seekToMeasure(pi, si, mi) {
    const st = player.getState();
    if (pi !== guideIndex() || (st !== 'playing' && st !== 'counting' && st !== 'paused')) return;
    const i = timeline.events.findIndex((e) => e.sectionRef === si && e.measureIndex === mi);
    if (i >= 0) player.playFromEvent(i);
  }

  // ---- cursor and highlight ----
  const cursorEl = domEl('div', { class: 'tb-cursor', 'aria-hidden': 'true' });
  function refreshHighlight() {
    // the elements were rebuilt: put the current/next marks back
    const k1 = curKey;
    const k2 = nextKey;
    curKey = nextKey = null;
    markMeasure(k1, k2);
    lastCursor = '';
  }
  function markMeasure(cur, next) {
    if (curKey && curKey !== cur) for (const s of segEls.get(curKey) || []) s.hl.classList.remove('cur');
    if (nextKey && nextKey !== next) for (const s of segEls.get(nextKey) || []) s.hl.classList.remove('next');
    curKey = cur;
    nextKey = next;
    for (const s of segEls.get(cur) || []) s.hl.classList.add('cur');
    for (const s of segEls.get(next) || []) if (next !== cur) s.hl.classList.add('next');
  }
  const keyOfEvent = (e) => (e ? `${guideIndex()}.${e.sectionRef}.${e.measureIndex}` : null);
  // the pills and strokes of the sounding column light up
  function lightColumns(ev, col) {
    for (const el of litCols) el.classList.remove('on');
    litCols = [];
    if (!ev || col < 0) return;
    const key = `${guideIndex()}.${ev.sectionRef}.${ev.measureIndex}.${col}`;
    for (const el of colEls.get(key) || []) { el.classList.add('on'); litCols.push(el); }
  }
  // the soft band follows the time inside the measure (it glides between the columns)
  function placeCursor(ev, progress) {
    const lay = layouts.get(`${guideIndex()}.${ev.sectionRef}`);
    if (!lay) return null;
    const place = tabCursorPlace(lay.layout, ev.measureIndex, progress);
    if (!place) { cursorEl.remove(); return null; }
    const se = lay.sysEls[place.system];
    if (cursorEl.parentNode !== se.inner) {
      const sys = lay.layout.systems[place.system];
      cursorEl.style.top = (staffTop(sys) - 16) + 'px';
      cursorEl.style.height = ((lay.letters.length - 1) * TAB_STAFF.stringGap + 32 + 36) + 'px';
      se.inner.append(cursorEl);
    }
    cursorEl.style.transform = `translateX(${place.x.toFixed(1)}px)`;
    cursorEl.hidden = false;
    return se.wrap;
  }
  function hideCursor() { cursorEl.remove(); lastCursor = ''; lightColumns(null, -1); }

  // the sheet follows the cursor; a touch or a scroll of the user pauses it for a few seconds, then it comes back to the line
  let wantScroll = null;
  let wantRatio = 0.25;
  function autoScroll(el, ratio = 0.25) {
    wantScroll = el;
    wantRatio = ratio;
    flushScroll();
  }
  function flushScroll() {
    if (!wantScroll || Date.now() < manualScrollUntil) return;
    const el = wantScroll;
    wantScroll = null;
    if (!el.isConnected) return;
    const panelH = panel.el.getBoundingClientRect().height;
    const target = el.getBoundingClientRect().top + window.scrollY - wantRatio * (window.innerHeight - panelH);
    window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  }
  const noteManualScroll = () => { manualScrollUntil = Date.now() + TB_SCROLL_PAUSE_MS; };
  for (const ev of ['wheel', 'touchstart', 'touchmove', 'keydown']) window.addEventListener(ev, noteManualScroll, { passive: true });

  const measureOf = (e) => tab.parts[guideIndex()].sections[e.sectionRef].measures[e.measureIndex];
  const firstChordName = (e) => {
    if (!e) return '';
    const m = measureOf(e);
    return m.chords.length ? m.chords[0].name : `Batt. ${e.measureIndex + 1}`;
  };

  // chord recognized from the notes (no name written over the measure): at the stroke that sounds, or the first one of the measure
  function recognizedAt(ev, col) {
    const lay = layouts.get(`${guideIndex()}.${ev.sectionRef}`);
    const an = lay ? lay.analyses[ev.measureIndex] : null;
    if (!an || !an.runs.length) return null;
    let it = col >= 0 ? an.items[col] : null;
    if (!it || it.run < 0) it = an.items.slice(0, col >= 0 ? col : 0).reverse().find((q) => q.run >= 0) || an.items.find((q) => q.run >= 0) || null;
    const run = it && it.run >= 0 ? an.runs[it.run] : null;
    if (!run || run.written) return null;
    return { name: run.name, key: run.name + '|' + (run.shape ? run.shape.frets.join('.') : run.frets.join('.')) };
  }

  function onFrame(info) {
    gapp.player.state = info.state;
    gapp.player.timeSec = info.timeSec;
    gapp.player.eventIndex = info.eventIndex;
    gapp.player.beatIndex = info.beatIndex;
    if (!panel) return;
    panel.setTime(Math.max(0, info.timeSec), timeline.totalSec);
    flushScroll();
    const counting = info.state === 'counting';
    const eventIndex = counting ? -1 : info.eventIndex;
    const ev = eventIndex >= 0 ? timeline.events[eventIndex] : null;
    const startEv = counting ? timeline.events[info.startEvent] : null;
    const nextEvent = counting ? startEv : timeline.events[eventIndex + 1] || null;
    let progress = 0;
    let col = -1;
    let chordNow = null;
    if (ev) {
      progress = Math.min(1, Math.max(0, (info.timeSec - ev.startSec) / ev.durSec));
      const m = measureOf(ev);
      col = tabColumnAt(m, progress);
      chordNow = tabChordAt(m, progress);
    }
    const recNow = ev && !chordNow ? recognizedAt(ev, col) : null;
    const chordName = chordNow ? chordNow.name : recNow ? recNow.name : '';
    const key = `${info.state}|${eventIndex}|${info.beatIndex}|${info.countdown}|${chordName}`;
    if (key !== lastFrameKey) {
      lastFrameKey = key;
      markMeasure(counting ? null : keyOfEvent(ev), keyOfEvent(nextEvent));
      const beat = info.beatIndex >= 0 ? timeline.beats[info.beatIndex] : null;
      const secIdx = (ev || startEv || timeline.events[0] || { sectionIndex: 0 }).sectionIndex;
      const tsec = timeline.sections[secIdx];
      const label = ev ? (chordName || `Batt. ${ev.measureIndex + 1}`) : undefined;
      panel.update({
        state: info.state,
        countdown: info.countdown,
        event: ev ? { ...ev, name: chordName || ev.name } : null,
        nextEvent,
        beatsLeft: ev && beat ? Math.max(0, ev.startBeat + ev.beats - beat.index) : 0,
        gap: null,
        curLabel: label,
        nextLabel: nextEvent ? firstChordName(nextEvent) : undefined,
        beatInBar: counting ? (song.timeSignature[0] || 4) - info.countdown : beat ? beat.beatInBar : -1,
        bpm: tsec ? tsec.bpm : 100,
        savedBpm: tsec ? tsec.savedBpm : undefined,
        strum: null,
        strumId: null,
        strumCell: -1,
        free: false,
      });
      const dp = diagramPartIndex();
      const sameSet = dp === null || dp === guideIndex();
      const keyOf = (c) => (c ? voiceKeyOf(c) : null);
      const nextWritten = nextEvent ? tabChordAt(measureOf(nextEvent), 0) : null;
      const nextRec = nextEvent && !nextWritten ? recognizedAt(nextEvent, 0) : null;
      sideNames = {
        cur: !counting && sameSet ? (chordNow ? keyOf(chordNow) : recNow ? recNow.key : null) : null,
        next: nextEvent && sameSet ? (nextWritten ? keyOf(nextWritten) : nextRec ? nextRec.key : null) : null,
      };
      paintSideChords();
    }
    if (ev) {
      const cursorKey = `${eventIndex}|${col}`;
      const moved = !lastCursor || lastCursor.split('|')[0] !== String(eventIndex);
      const wrapEl = placeCursor(ev, progress);
      if (cursorKey !== lastCursor) {
        lastCursor = cursorKey;
        lightColumns(ev, col);
        if (wrapEl && moved) {
          // the line of the measure; in the last measure of a line the sheet already moves to show the next one
          const lay = layouts.get(`${guideIndex()}.${ev.sectionRef}`);
          const place = lay ? tabCursorPlace(lay.layout, ev.measureIndex, progress) : null;
          const sys = lay && place ? lay.layout.systems[place.system] : null;
          const lastOfLine = sys && sys.pieces[sys.pieces.length - 1].m === ev.measureIndex && sys.pieces[sys.pieces.length - 1].endsM;
          const nextWrap = lay && place && lastOfLine ? (lay.sysEls[place.system + 1] || null) : null;
          if (nextWrap) autoScroll(nextWrap.wrap, 0.3); else autoScroll(wrapEl);
        }
      }
      panel.setProgress(progress);
    } else if (counting) {
      hideCursor();
      const el = nextEvent ? (segEls.get(keyOfEvent(nextEvent)) || [])[0] : null;
      if (el && countScrolled !== info.startEvent) { countScrolled = info.startEvent; autoScroll(el.hl.closest('.tb-syswrap') || el.hl); }
    }
  }

  function onState(st) {
    if (panel) panel.setPlayLabel(st);
    screen.classList.toggle('is-playing', st === 'counting' || st === 'playing');
    if (typeof syncPad === 'function' && panel) syncPad();
    if (st === 'counting' || st === 'playing') { lastFrameKey = ''; lastCursor = ''; }
    if (st !== 'counting') countScrolled = -1;
    if (st === 'stopped') {
      markMeasure(null, null);
      hideCursor();
      lastFrameKey = '';
      sideNames = { cur: null, next: null };
      paintSideChords();
      idlePanel();
      if (panel) panel.setProgress(0);
    }
  }

  function idlePanel() {
    if (!panel) return;
    panel.setTime(0, timeline.totalSec);
    const first = timeline.events[0] || null;
    panel.update({
      state: 'stopped', countdown: 0, event: null, nextEvent: first, nextLabel: first ? firstChordName(first) : undefined, beatsLeft: 0, beatInBar: -1,
      bpm: timeline.sections[0] ? timeline.sections[0].bpm : tab.bpm, savedBpm: timeline.sections[0] ? timeline.sections[0].savedBpm : undefined, strum: null, strumId: null, strumCell: -1, free: false,
    });
  }

  // ---- tempo ----
  const bpmScope = () => (song.view.bpmScope === 'section' ? 'section' : 'all');
  function currentSectionRef() {
    const info = player.getInfo();
    const i = info.state === 'counting' ? info.startEvent : info.eventIndex;
    const ev = timeline.events[i >= 0 ? i : 0];
    return ev ? ev.sectionRef : 0;
  }
  function refreshBpmButtons() {
    const g = tab.parts[guideIndex()];
    for (const b of bodyHolder.querySelectorAll('.sec-bpm')) b.textContent = `♩ = ${formatBpm(tabSectionBpm(song, g.sections[Number(b.getAttribute('data-sec'))]))}`;
  }
  function setBpm(v, scope, secIndex) {
    const g = tab.parts[guideIndex()];
    if (scope === 'section') g.sections[secIndex].bpm = v;
    else {
      tab.bpm = v;
      for (const p of tab.parts) for (const s of p.sections) s.bpm = null;
    }
    persist();
    rebuildTimeline();
    refreshBpmButtons();
  }
  function stepBpm(dir) {
    const g = tab.parts[guideIndex()];
    const si = currentSectionRef();
    const cur = tabSectionBpm(song, g.sections[si]);
    const v = Math.min(TAB_BPM_MAX, Math.max(TAB_BPM_MIN, Math.round(cur) + dir));
    setBpm(v, bpmScope(), si);
  }
  function openBpmEditor(sec, head) {
    const open = head.parentElement.querySelector('.bpm-edit');
    if (open) { open.remove(); return; }
    const si = Number(head.getAttribute('data-sec'));
    const input = domEl('input', { type: 'number', inputmode: 'decimal', min: String(TAB_BPM_MIN), max: String(TAB_BPM_MAX), step: '1', class: 'bpm-field', 'aria-label': 'BPM della sezione', value: String(tabSectionBpm(song, sec)) });
    const apply = (scope) => {
      const v = parseFloat(String(input.value).replace(',', '.'));
      if (!(v >= TAB_BPM_MIN && v <= TAB_BPM_MAX)) { showError(`Inserisci un BPM tra ${TAB_BPM_MIN} e ${TAB_BPM_MAX}`); return; }
      showNote('');
      setBpm(v, scope, si);
      box.remove();
    };
    const box = domEl('div', { class: 'bpm-edit' },
      domEl('label', null, 'BPM', input),
      domEl('button', { type: 'button', class: 'btn primary small', onclick: () => apply('section') }, 'Applica a questa sezione'),
      domEl('button', { type: 'button', class: 'btn small apply-all', onclick: () => apply('all') }, 'Applica a tutto il brano'),
      domEl('button', { type: 'button', class: 'btn small', onclick: () => box.remove() }, 'Annulla'));
    head.after(box);
    input.focus();
  }

  // ---- loop ----
  function startLoop(si) {
    const k = timeline.sections.findIndex((s) => s.sectionRef === si);
    if (k < 0) { showNote('Questa sezione non è nell’ordine di riproduzione: aggiungila da «Ordine delle sezioni»'); return; }
    const st = player.getState();
    player.setLoop(k);
    if (st === 'stopped' || st === 'paused') player.playFromTime(timeline.sections[k].startSec);
    paintLoopUi();
  }
  function paintLoopUi() {
    const k = player.getLoop();
    for (const el of bodyHolder.querySelectorAll('.looping')) el.classList.remove('looping');
    for (const el of bodyHolder.querySelectorAll('.loop-x')) el.remove();
    const s = k === null || k === undefined ? null : timeline.sections[k];
    if (panel) panel.setLoop(s ? s.name : null);
    if (!s) return;
    const head = bodyHolder.querySelector(`.tb-sec[data-part="${guideIndex()}"] .sec-head[data-sec="${s.sectionRef}"]`);
    if (!head) return;
    head.parentElement.classList.add('looping');
    head.append(domEl('button', { type: 'button', class: 'btn small loop-x', 'aria-label': 'Esci dal loop', onclick: () => { player.setLoop(null); paintLoopUi(); } }, '× Loop'));
  }

  // ---- play panel ----
  panel = createPlayPanel(song, {
    diagramSvg: smallDiagram,
    onLoopExit: () => { player.setLoop(null); paintLoopUi(); },
    onPlayPause: () => {
      const st = player.getState();
      if (st === 'playing' || st === 'counting') player.pause();
      else player.play();
    },
    onStop: () => { player.setLoop(null); paintLoopUi(); player.stop(); },
    onSpeed: (v) => {
      speed = v;
      song.view.speedPct = Math.round(v * 100);
      persist();
      rebuildTimeline();
    },
    onMetronome: (on) => { clickOn = on; player.setMetronome(on); song.view.tabClick = on; persist(); gapp.synth.click = on; },
    synthOn,
    onSynth: (on) => setSynth(on),
    synthVolume: synthVol,
    onSynthVolume: (v) => setVolume(v),
    onTap: () => {},
    bpmScope: bpmScope(),
    onBpmStep: (dir) => stepBpm(dir),
    onBpmSet: (v) => {
      if (!(v >= TAB_BPM_MIN && v <= TAB_BPM_MAX)) { showError(`Inserisci un BPM tra ${TAB_BPM_MIN} e ${TAB_BPM_MAX}`); return false; }
      showNote('');
      setBpm(v, bpmScope(), currentSectionRef());
      return true;
    },
    onScope: (scope) => { song.view.bpmScope = scope; persist(); },
    speedPct: Math.round(speed * 100),
    autoCollapse: barAuto,
    metronomeOn: clickOn,
    diagramsOn: typeof song.view.panelDiagrams === 'boolean' ? song.view.panelDiagrams : window.innerHeight >= TB_LOW_SCREEN_PX,
    onDiagrams: (on) => { song.view.panelDiagrams = on; persist(); },
    rhythmOn: false,
    onRhythm: () => {},
    onNoticeClosed: () => { song.view.wakeNoticeClosed = true; persist(); },
  });

  // ---- part selector, legend, arrangement, settings ----
  const partRow = domEl('div', { class: 'tb-parts', role: 'group', 'aria-label': 'Parte da seguire' });
  function buildPartRow() {
    domClear(partRow);
    if (partCount < 2) return;
    const opts = [...tab.parts.map((p, i) => ({ v: i, label: p.label || p.name })), { v: 'all', label: 'Tutte' }];
    for (const o of opts) {
      partRow.append(domEl('button', {
        type: 'button', class: 'btn tb-part-opt', id: 'btn-part-' + o.v, 'data-part': String(o.v), 'aria-pressed': String(partSel === o.v),
        onclick: () => setPart(o.v),
      }, o.label));
    }
  }
  function setPart(v) {
    if (partSel === v) return;
    player.stop();
    player.setLoop(null);
    partSel = v;
    song.view.tabPart = v;
    if (v !== 'all') tab.guide = v;
    persist();
    buildPartRow();
    buildDiagrams();
    buildBody();
    buildArrangement();
    rebuildTimeline();
    paintLoopUi();
  }

  const legendText = domEl('p', { class: 'tb-legend-text', id: 'tb-legend-text', role: 'status' }, '');
  const legendRow = domEl('div', { class: 'tb-legend', id: 'tb-legend' });
  function buildLegend() {
    domClear(legendRow);
    const used = tabTechniquesUsed(song);
    if (!used.length) { legendRow.hidden = true; legendText.hidden = true; return; }
    legendRow.append(domEl('span', { class: 'tb-legend-lbl' }, 'Simboli'));
    for (const k of used) {
      legendRow.append(domEl('button', {
        type: 'button', class: 'btn small tb-sym', 'data-sym': k, 'aria-label': `${k}: ${TAB_TECHNIQUES[k]}`,
        onclick: () => { legendText.textContent = `${k} = ${TAB_TECHNIQUES[k]}`; },
      }, k));
    }
    legendRow.title = 'Tocca un simbolo per sapere cosa vuol dire';
  }

  const arrHolder = domEl('div', { class: 'tb-arr-holder' });
  function buildArrangement() {
    domClear(arrHolder);
    const gi = guideIndex();
    const part = tab.parts[gi];
    if (!part) return;
    const arr = tabArrangement(song, gi);
    const apply = (next) => {
      player.stop();
      player.setLoop(null);
      tab.arrangement[gi] = next;
      persist();
      rebuildTimeline();
      buildArrangement();
      paintLoopUi();
    };
    const rows = arr.map((si, i) => domEl('li', { class: 'tb-arr-row', 'data-i': i },
      domEl('span', { class: 'tb-arr-n' }, String(i + 1)),
      domEl('span', { class: 'tb-arr-name' }, tabSectionTitle(part.sections[si], si)),
      domEl('button', { type: 'button', class: 'btn icon tb-arr-up', 'aria-label': 'Sposta su', disabled: i === 0, onclick: () => apply(arrangementMove(arr, i, -1)) }, '↑'),
      domEl('button', { type: 'button', class: 'btn icon tb-arr-down', 'aria-label': 'Sposta giù', disabled: i === arr.length - 1, onclick: () => apply(arrangementMove(arr, i, 1)) }, '↓'),
      domEl('button', { type: 'button', class: 'btn icon tb-arr-rep', 'aria-label': 'Ripeti questa sezione', onclick: () => apply(arrangementRepeat(arr, i)) }, '⧉'),
      domEl('button', { type: 'button', class: 'btn icon tb-arr-del', 'aria-label': 'Togli questa sezione', onclick: () => apply(arrangementRemove(arr, i)) }, '✕')));
    const select = domEl('select', { id: 'tb-arr-add', 'aria-label': 'Sezione da aggiungere' }, part.sections.map((s, si) => domEl('option', { value: String(si) }, tabSectionTitle(s, si))));
    const details = domEl('div', { class: 'tb-arr', id: 'tb-arr' },
      domEl('h3', { class: 'tb-sub' }, `Ordine delle sezioni (${arr.length})`),
      domEl('p', { class: 'tb-arr-hint' }, 'È l’ordine in cui suona il metronomo. Per ora lo scrivi tu; dall’mp3 verrà proposto dal motore.'),
      domEl('ol', { class: 'tb-arr-list' }, rows),
      domEl('div', { class: 'set-row' },
        select,
        domEl('button', { type: 'button', class: 'btn', id: 'tb-arr-add-btn', onclick: () => apply(arrangementAdd(arr, Number(select.value))) }, 'Aggiungi'),
        domEl('button', { type: 'button', class: 'btn', id: 'tb-arr-reset', onclick: () => apply(tabDefaultArrangement(song, gi)) }, 'Ordine della tab')));
    arrHolder.append(details);
  }

  const settingsHolder = domEl('div', { class: 'settings-holder' });
  function buildSettings() {
    domClear(settingsHolder);
    const synthBtn = domEl('button', { type: 'button', class: 'btn', id: 'btn-synth', 'aria-pressed': String(synthOn), onclick: () => setSynth(!synthOn) }, synthOn ? 'Chitarra synth: sì' : 'Chitarra synth: no');
    const vol = domEl('input', { type: 'range', id: 'synth-vol', class: 'pp-vol', min: '0', max: '100', step: '1', value: String(Math.round(synthVol * 100)), 'aria-label': 'Volume della chitarra', oninput: () => setVolume(Number(vol.value) / 100) });
    const clickBtn = domEl('button', { type: 'button', class: 'btn', id: 'btn-synth-click', 'aria-pressed': String(clickOn), onclick: () => { clickOn = !clickOn; player.setMetronome(clickOn); song.view.tabClick = clickOn; persist(); panel.setMetronomeState(clickOn); gapp.synth.click = clickOn; buildSettings(); } }, clickOn ? 'Con il metronomo' : 'Solo chitarra');
    const partChecks = partSel === 'all' && partCount > 1 ? domEl('div', { class: 'set-row' }, domEl('span', null, 'Suona'), tab.parts.map((p, i) => domEl('label', { class: 'tb-chk' }, domEl('input', {
      type: 'checkbox', class: 'synth-part', 'data-part': String(i), checked: synthParts().includes(i),
      onchange: (e) => {
        const cur = new Set(synthParts());
        if (e.target.checked) cur.add(i); else cur.delete(i);
        song.view.synthParts = [...cur].sort();
        persist();
        rebuildTimeline();
        buildSettings();
      },
    }), ' ' + (p.label || p.name)))) : null;
    settingsHolder.append(domEl('div', { class: 'tb-settings' },
      domEl('h3', { class: 'tb-sub' }, 'Suono'),
      domEl('div', { class: 'tb-synth-row' }, synthBtn, domEl('label', { class: 'pp-vol-lbl' }, 'Volume', vol), clickBtn),
      domEl('div', { class: 'set-row' },
        domEl('span', null, 'Strumento'),
        domEl('div', { class: 'seg-btns', role: 'group', 'aria-label': 'Suono della chitarra' },
          SOUND_LIST.map((o) => domEl('button', {
            type: 'button', class: 'btn inst-opt', id: 'btn-inst-' + o.id, 'data-inst': o.id, 'aria-pressed': String(instrument === o.id),
            onclick: () => setInstrument(o.id),
          }, o.label)))),
      domEl('div', { class: 'set-row' },
        domEl('button', { type: 'button', class: 'btn', id: 'btn-test-sound', onclick: () => testSound() }, 'Prova suono'),
        domEl('button', { type: 'button', class: 'btn', id: 'btn-credits', onclick: () => openCredits() }, 'Crediti'),
        domEl('span', { class: 'tb-note', id: 'test-sound-msg', role: 'status' }, '')),
      domEl('div', { class: 'tb-note snd-status', id: 'sound-status', role: 'status', hidden: true }),
      partChecks,
      domEl('h3', { class: 'tb-sub' }, 'Impostazioni'),
      domEl('div', { class: 'set-row' },
        domEl('span', null, 'Diagrammi'),
        domEl('div', { class: 'seg-btns', role: 'group', 'aria-label': 'Posizione dei diagrammi' },
          [['side', 'Di lato'], ['top', 'In cima'], ['none', 'Nascosti']].map(([m, label]) => domEl('button', {
            type: 'button', class: 'btn dg-mode-opt', 'data-dgmode': m, 'aria-pressed': String(dgMode === m),
            onclick: () => { dgMode = m; setDevPref('diagramMode', m); buildSettings(); applyDgMode(); },
          }, label)))),
      domEl('div', { class: 'set-row' },
        domEl('span', null, 'Barra in basso'),
        domEl('div', { class: 'seg-btns', role: 'group', 'aria-label': 'Barra in basso' },
          [[true, 'Si riduce da sola'], [false, 'Sempre aperta']].map(([v, label]) => domEl('button', {
            type: 'button', class: 'btn bar-auto-opt', 'data-barauto': String(v), 'aria-pressed': String(barAuto === v),
            onclick: () => { barAuto = v; setDevPref('barAutoCollapse', v); buildSettings(); panel.setAutoCollapse(v); },
          }, label)))),
      domEl('div', { class: 'set-row' },
        domEl('span', null, 'Tono'),
        domEl('span', { class: 'tb-note' }, 'La tab scrive i tasti da premere: non si trasporta. Il capotasto è solo un’informazione.'))));
    paintSoundStatus();
  }
  function setSynth(on) {
    synthOn = !!on;
    song.view.synthOn = synthOn;
    persist();
    player.setSynth(synthOn);
    panel.setSynthState(synthOn);
    gapp.synth.on = synthOn;
    buildSettings();
  }
  function setInstrument(id) {
    if (!isSound(id) || id === instrument) return;
    instrument = id;
    song.view.tabInstrument = id;
    persist();
    player.setSynthInstrument(id);
    gapp.synth.instrument = id;
    buildSettings();
  }
  // plays a chord and a short riff with the chosen timbre, on a context of its own (it works also when the play is stopped)
  let testCtx = null;
  let testEngine = null;
  let testTimer = null;
  async function testSound() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const msg = document.getElementById('test-sound-msg');
    if (!AC) { if (msg) msg.textContent = 'Audio non disponibile su questo dispositivo'; return; }
    try {
      if (!testCtx) testCtx = new AC();
      if (testCtx.state !== 'running') testCtx.resume();
      if (!testEngine) {
        testEngine = createGuitarEngine(testCtx, { instrument, onStatus: onSoundStatus });
        testEngine.setVolume(synthVol);
      } else {
        testEngine.silence(false);
        testEngine.setInstrument(instrument);
        testEngine.setVolume(synthVol);
      }
      if (msg) msg.textContent = 'Suono in caricamento…';
      const mode = await testEngine.ready();
      const t0 = testCtx.currentTime + 0.08;
      const plan = buildDemoPlan();
      for (const n of plan) testEngine.play(n, t0 + n.startSec);
      gapp.testSound = { instrument, notes: plan.length, mode, at: Date.now() };
      if (msg) msg.textContent = 'Suona un accordo e un giro di note…';
      clearTimeout(testTimer);
      testTimer = setTimeout(() => { if (msg) msg.textContent = ''; }, 5000);
    } catch (err) {
      if (msg) msg.textContent = 'Non riesco a suonare: ' + err.message;
    }
  }
  function setVolume(v) {
    synthVol = Math.min(1, Math.max(0, v));
    song.view.synthVolume = synthVol;
    player.setSynthVolume(synthVol);
    gapp.synth.volume = synthVol;
    persist();
  }
  function applyDgMode() {
    screen.dataset.dg = dgMode;
    buildDiagrams();
    relayout();
    syncPad();
  }

  // ---- chrome ----
  const themeBtn = domEl('button', {
    type: 'button', class: 'btn theme-btn', id: 'btn-theme',
    onclick: () => {
      song.view.theme = song.view.theme === 'dark' ? 'light' : 'dark';
      applyTheme(song.view.theme);
      paintTheme();
      persist();
    },
  });
  function paintTheme() {
    const toLight = song.view.theme === 'dark';
    themeBtn.innerHTML = (toLight ? TB_SUN_ICON : TB_MOON_ICON) + `<span>${toLight ? 'Chiaro' : 'Scuro'}</span>`;
    themeBtn.setAttribute('aria-label', toLight ? 'Passa al tema chiaro' : 'Passa al tema scuro');
  }
  const setScale = (v) => {
    song.view.fontScale = tbClampFont(v);
    screen.style.setProperty('--fs', String(song.view.fontScale));
    persist();
    relayout();
  };
  const topbar = domEl('div', { class: 'topbar' },
    domEl('button', { type: 'button', class: 'btn', id: 'btn-back', onclick: onBack }, '‹ Libreria'),
    domEl('span', { class: 'spacer' }),
    domEl('button', { type: 'button', class: 'btn icon', id: 'btn-font-down', 'aria-label': 'Testo più piccolo', onclick: () => setScale(song.view.fontScale - 0.1) }, 'A−'),
    domEl('button', { type: 'button', class: 'btn icon', id: 'btn-font-up', 'aria-label': 'Testo più grande', onclick: () => setScale(song.view.fontScale + 0.1) }, 'A+'),
    themeBtn);

  // ---- capo: read from the page, editable here; the frets of a tab are written relative to it ----
  const metaText = domEl('span', { id: 'tb-meta-text' }, '');
  const capoBtn = domEl('button', { type: 'button', class: 'btn small', id: 'btn-capo', onclick: () => openCapo() });
  const meta = domEl('div', { class: 'tb-meta', id: 'tb-meta' }, metaText, capoBtn);
  function paintMeta() {
    metaText.textContent = `Accordatura: ${tab.tuning && tab.tuning.name ? tab.tuning.name : 'Standard'} · ${tabMeasureCount(song)} battute`;
    capoBtn.textContent = song.capo ? `Capo ${song.capo}° tasto` : 'Capotasto: nessuno';
    capoBtn.setAttribute('aria-label', song.capo ? `Capotasto al ${song.capo}° tasto: tocca per cambiarlo` : 'Nessun capotasto: tocca per impostarlo');
  }
  function openCapo() {
    const close = () => { sheet.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const sel = domEl('select', {
      id: 'capo-free', 'aria-label': 'Capotasto, tasto da 0 a 12',
      onchange: () => {
        const v = Number(sel.value);
        song.capo = v;
        tab.capo = v;
        persist();
        paintMeta();
        player.stop();
        rebuildTimeline();
        close();
      },
    }, Array.from({ length: 13 }, (_, i) => domEl('option', { value: String(i), selected: i === (song.capo || 0) }, i === 0 ? '0 (nessuno)' : String(i))));
    const card = domEl('div', { class: 'sheet-card dlg' },
      domEl('h2', { class: 'dlg-title' }, 'Capotasto'),
      domEl('p', { class: 'tb-note' }, 'I numeri della tab sono i tasti contati dal capotasto: con il capo al 2° tasto un 0 scritto suona due semitoni sopra la corda vuota. I diagrammi restano relativi al capo, come la tab.'),
      domEl('label', { class: 'capo-free' }, 'Tasto: ', sel),
      domEl('button', { type: 'button', class: 'btn primary', id: 'capo-close', onclick: close }, 'Chiudi'));
    const sheet = domEl('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Capotasto', onclick: (e) => { if (e.target === sheet) close(); } }, card);
    document.addEventListener('keydown', onKey);
    document.body.append(sheet);
    sel.focus();
  }
  paintMeta();
  const warnings = song.importInfo && song.importInfo.warnings && song.importInfo.warnings.length
    ? domEl('details', { class: 'warnings' },
      domEl('summary', null, `Avvisi di importazione (${song.importInfo.warnings.length})`),
      domEl('ul', null, song.importInfo.warnings.map((w) => domEl('li', null, w))))
    : null;

  const bottom = domEl('div', { class: 'bottombar' }, panel.el);
  const screen = domEl('div', { class: 'screen song tab', 'data-dg': dgMode, style: { '--fs': String(song.view.fontScale) } },
    topbar,
    domEl('header', { class: 'song-head' },
      domEl('h1', { id: 'song-title' }, song.title),
      song.artist ? domEl('p', { class: 'artist', id: 'song-artist' }, song.artist) : null,
      meta,
      partRow,
      dgHolder,
      domEl('details', { class: 'settings tb-tools', id: 'tb-tools' },
        domEl('summary', null, 'Ordine, simboli e impostazioni'),
        arrHolder,
        domEl('h3', { class: 'tb-sub' }, 'Simboli della tab'),
        legendRow,
        legendText,
        settingsHolder)),
    notice,
    domEl('div', { class: 'song-main' }, bodyHolder, sideHolder),
    warnings,
    domEl('footer', { class: 'song-foot' },
      domEl('button', {
        type: 'button', class: 'btn danger', id: 'btn-delete',
        onclick: () => {
          if (!window.confirm(`Eliminare «${song.title}» dalla libreria?`)) return;
          try { deleteSong(song.id); } catch (err) { showError(err.message); return; }
          onDeleted();
        },
      }, 'Elimina brano')),
    bottom);

  function syncPad() {
    const ph = Math.ceil(panel.el.getBoundingClientRect().height);
    screen.style.setProperty('--pp-h', ph + 'px');
    const playing = screen.classList.contains('is-playing');
    const tb = playing ? 0 : Math.ceil(topbar.getBoundingClientRect().height);
    screen.style.setProperty('--side-top', tb + 'px');
    screen.style.setProperty('--side-h', Math.max(120, window.innerHeight - ph - tb - 8) + 'px');
  }

  applyTheme(song.view.theme);
  paintTheme();
  buildPartRow();
  buildSettings();
  buildLegend();
  buildArrangement();
  buildDiagrams();
  root.append(screen);
  buildBody();
  rebuildTimeline();
  idlePanel();
  panel.setPlayLabel('stopped');
  syncPad();

  tbActive = {
    destroy() {
      player.destroy();
      if (testEngine) testEngine.destroy();
      if (testCtx) { try { testCtx.close(); } catch { /* ignore */ } }
      closeBubble();
      if (relayoutTimer !== null) clearTimeout(relayoutTimer);
      if (resizeObs) resizeObs.disconnect();
      window.removeEventListener('resize', onResize);
      for (const ev of ['wheel', 'touchstart', 'touchmove', 'keydown']) window.removeEventListener(ev, noteManualScroll);
      if (window.__gapp === gapp) delete window.__gapp;
    },
  };
}
