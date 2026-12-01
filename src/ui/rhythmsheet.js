// The sheet of a bar (round 20): "Accordo" (big chips of the palette, a second chord for the second half, more chords) and "Ritmo"
// (ready rhythms with their arrows, the grid of cells, saved rhythms). Every choice is saved at once and sounds the bar once.

import { domEl, domClear } from './dom.js';
import { ownPanel } from './ownui.js';
import { openFretboard } from './fretboard.js';
import { renderDiagramSvg } from '../diagram.js';
import { chordShape, chordLabel, chordSuggestions, presetChords, nearbyChords, createSheet } from '../sheet.js';
import { RHYTHM_PRESETS, barCells, cellsPerBar, ownBeatsPerBar, ownRhythmById, ownMatchRhythm, ownNextCell, cellLabel, cellGlyph, setBarChord, joinBarChords, setBarCells, setBarRhythm, saveRhythm, deleteRhythm, applyRhythmToSection, copyBarToNext, addToPalette, chordAtCell, paletteChord, buildOwnTimeline, buildOwnNotePlan } from '../own.js';

function rsDiagram(chord, capo) {
  const holder = domEl('span', { class: 'rs-dg' });
  holder.innerHTML = renderDiagramSvg(chordShape(chord), { size: 56, fingers: false, capo }).replace(/viewBox="0 0 100 ([\d.]+)"/, (m, h) => `viewBox="0 14 100 ${Number(h) - 14}"`);
  return holder;
}

// A song with only this bar, played once from the start: the preview of the sheet.
function rsBarPlan(song, s, b) {
  const sec = song.own.sections[s];
  const one = { ...song, own: { ...song.own, sections: [{ ...sec, bars: [sec.bars[b]] }], order: [{ sectionId: sec.id, times: 1 }] } };
  const tl = buildOwnTimeline(one);
  return { plan: buildOwnNotePlan(one, tl), sec: tl.barSec };
}

// opens the sheet of bar `barIndex` of section `sectionIndex`. getSong() gives the current song, onChange(next, kind) saves a new one,
// onToast(text) shows a message with Undo. -> close()
export function openBarSheet({ getSong, sectionIndex, barIndex, audio, onChange, onToast = () => {}, onClose = null, subscribe = () => () => {} }) {
  let s = sectionIndex;
  let b = barIndex;
  let half = 0; // the half that the chord chips change (0 or 1) when the bar has two chords
  let splitPending = false; // "Dividi a metà" on a bar that has no chord yet
  let loopTimer = null;
  let namingOpen = false;
  let closed = false;
  let closePanel = null;
  let body = null;
  const cur = () => getSong();
  const bar = () => { const sg = cur(); return sg.own.sections[s] && sg.own.sections[s].bars[b] ? sg.own.sections[s].bars[b] : null; };

  function preview() {
    const sg = cur();
    if (!bar()) return;
    const { plan } = rsBarPlan(sg, s, b);
    audio.play(plan.map((n) => ({ ...n, exact: true })), { cut: true, tag: 'bar:' + s + '.' + b });
  }
  function stopLoop() {
    clearInterval(loopTimer);
    loopTimer = null;
  }
  function startLoop() {
    stopLoop();
    preview();
    const { sec } = rsBarPlan(cur(), s, b);
    loopTimer = setInterval(preview, Math.max(400, sec * 1000));
  }
  // after a change: it sounds (again, from the start of the loop when the loop is on)
  function heard() { if (loopTimer) startLoop(); else preview(); }
  function change(next, kind, { silent = false } = {}) {
    onChange(next, kind);
    paintBody();
    if (!silent) heard();
  }

  function chordChip(c, selected, onPick) {
    const sg = cur();
    const lab = chordLabel(c, sg.own.capo);
    return domEl('button', { type: 'button', class: 'rs-chip', 'data-id': c.id, 'aria-pressed': String(selected), 'aria-label': 'Accordo ' + lab.name, onclick: onPick }, rsDiagram(c, sg.own.capo), domEl('span', { class: 'rs-chip-name' }, lab.name));
  }

  function rhythmRow(sg) {
    const cells = barCells(sg, bar());
    const matched = ownMatchRhythm(sg, cells);
    const perBeat = cellsPerBar(sg.own.meter, sg.own.sub) / ownBeatsPerBar(sg.own.meter);
    const list = [...sg.own.rhythms.map((r) => ({ ...ownRhythmById(sg, r.id), mine: true })), ...RHYTHM_PRESETS[sg.own.meter].map((p) => ({ ...ownRhythmById(sg, p.id), mine: false }))];
    const row = domEl('div', { class: 'rs-presets', id: 'rs-presets', role: 'group', 'aria-label': 'Ritmi pronti' });
    for (const r of list) {
      const mini = domEl('span', { class: 'rs-mini', 'aria-hidden': 'true' });
      r.cells.forEach((v, i) => mini.append(domEl('span', { class: 'rs-mc v-' + (v === '-' ? 'p' : v) + (i > 0 && i % perBeat === 0 ? ' bs' : '') }, cellGlyph(v))));
      row.append(domEl('button', { type: 'button', class: 'rs-preset' + (r.mine ? ' mine' : ''), 'data-id': r.id, 'aria-pressed': String(matched === r.id), 'aria-label': `Ritmo ${r.name}`, onclick: () => change(setBarRhythm(cur(), s, b, r.id), 'bar') },
        domEl('span', { class: 'rs-preset-name' }, r.name), mini));
    }
    return { row, matched };
  }

  function gridEl(sg) {
    const cells = barCells(sg, bar());
    const n = cells.length;
    const perBeat = n / ownBeatsPerBar(sg.own.meter);
    // rows that keep every cell a comfortable target: 4 per row in 4/4 (two beats of eighths, or one beat of sixteenths), the 6 of 3/4 or 6/8 in one row
    const perRow = sg.own.meter === '4/4' ? 4 : sg.own.sub === 16 && sg.own.meter === '3/4' ? 4 : n > 6 ? 6 : n;
    const grid = domEl('div', { class: 'rs-grid', id: 'rs-grid', 'data-n': String(n), style: { '--per-row': String(perRow) } });
    cells.forEach((v, i) => {
      const lab = cellLabel(sg.own.meter, sg.own.sub, i);
      const name = { D: 'giù', U: 'su', '-': 'pausa', x: 'stoppata' }[v];
      grid.append(domEl('button', {
        type: 'button', class: 'rs-cell v-' + (v === '-' ? 'p' : v) + (i > 0 && i % perBeat === 0 ? ' bs' : '') + (i > 0 && i % perRow === 0 ? ' nl' : ''), 'data-c': String(i), 'data-v': v,
        'aria-label': `Casella ${i + 1}${lab && lab !== String(i + 1) ? ' (' + lab + ')' : ''}: ${name}. Tocca per cambiare`,
        onclick: () => { const next = barCells(cur(), bar()).slice(); next[i] = ownNextCell(next[i]); change(setBarCells(cur(), s, b, next), 'cells'); },
      }, domEl('span', { class: 'rs-glyph' }, cellGlyph(v)), domEl('span', { class: 'rs-lab' }, lab)));
    });
    return grid;
  }

  function paintBody() {
    if (closed || !body) return;
    const sg = cur();
    const bb = bar();
    if (!bb) { if (closePanel) closePanel(); return; }
    domClear(body);
    const sec = sg.own.sections[s];
    const two = bb.chords.length === 2 || splitPending;
    const names = (bb.chords || []).map((c) => (paletteChord(sg, c.chordId) ? chordLabel(paletteChord(sg, c.chordId), sg.own.capo).name : '—'));
    const nChords = sg.own.palette.length;
    // ---- header: where we are, and the neighbours ----
    const nBars = sec.bars.length;
    body.append(domEl('div', { class: 'rs-head' },
      domEl('button', { type: 'button', class: 'btn icon', id: 'rs-prev', 'aria-label': 'Battuta prima', disabled: b === 0, onclick: () => go(b - 1) }, '‹'),
      domEl('h2', { class: 'dlg-title rs-title', id: 'rs-title' }, `Battuta ${b + 1} di ${nBars} · ${sec.name}`),
      domEl('button', { type: 'button', class: 'btn icon', id: 'rs-next', 'aria-label': 'Battuta dopo', disabled: b >= nBars - 1, onclick: () => go(b + 1) }, '›')));

    // ---- Accordo ----
    const chordBox = domEl('div', { class: 'rs-chips', id: 'rs-chips' });
    const chordAt = (h) => (two ? (bb.chords.length === 2 ? bb.chords[h].chordId : h === 0 ? (bb.chords[0] && bb.chords[0].chordId) || null : null) : (bb.chords[0] && bb.chords[0].chordId) || null);
    const selId = chordAt(two ? half : 0);
    for (const c of sg.own.palette) {
      chordBox.append(chordChip(c, selId === c.id, () => {
        splitPending = false;
        if (two) change(setBarChord(cur(), s, b, c.id, half), 'bar'); else change(setBarChord(cur(), s, b, c.id), 'bar');
        audioChord(c);
      }));
    }
    chordBox.append(domEl('button', { type: 'button', class: 'rs-chip rs-more', id: 'rs-more-chord', 'aria-label': 'Aggiungi un altro accordo', onclick: () => openAddChord() }, domEl('span', { class: 'rs-plus' }, '+'), domEl('span', { class: 'rs-chip-name' }, 'altro')));
    const sub = [];
    if (two) {
      sub.push(domEl('div', { class: 'ow-seg rs-halves', id: 'rs-halves', role: 'group', 'aria-label': 'Quale metà' },
        [0, 1].map((h) => domEl('button', { type: 'button', class: 'btn ow-seg-btn', 'data-half': String(h), 'aria-pressed': String(half === h), onclick: () => { half = h; paintBody(); } }, (h === 0 ? 'Prima metà: ' : 'Seconda metà: ') + (bb.chords.length === 2 ? names[h] : h === 0 ? names[0] || '—' : '—')))));
    }
    const splitBtn = domEl('button', { type: 'button', class: 'btn small rs-split', id: 'rs-split', 'aria-pressed': String(two), onclick: () => toggleSplit() }, two ? 'Un solo accordo' : 'Dividi a metà');
    body.append(domEl('section', { class: 'rs-sec' }, domEl('div', { class: 'rs-h-row' }, domEl('h3', { class: 'rs-h' }, 'Accordo'), splitBtn), ...sub, chordBox));

    // ---- Ritmo ----
    const { row, matched } = rhythmRow(sg);
    const savedHere = matched && sg.own.rhythms.some((r) => r.id === matched);
    body.append(domEl('section', { class: 'rs-sec' },
      domEl('div', { class: 'rs-h-row' }, domEl('h3', { class: 'rs-h' }, 'Ritmo'),
        domEl('button', { type: 'button', class: 'btn small', id: 'rs-loop', 'aria-pressed': String(!!loopTimer), onclick: () => { if (loopTimer) stopLoop(); else startLoop(); paintBody(); } }, loopTimer ? '■ Ferma' : '▶ Ripeti')),
      row,
      domEl('p', { class: 'rs-hint' }, 'Tocca una casella per cambiarla: ↓ ↑ pausa ×'),
      gridEl(sg),
      domEl('div', { class: 'rs-row2' },
        domEl('button', { type: 'button', class: 'btn', id: 'rs-clear', onclick: () => change(setBarCells(cur(), s, b, Array(cellsPerBar(sg.own.meter, sg.own.sub)).fill('-')), 'cells', { silent: true }) }, 'Parti da zero'),
        domEl('button', { type: 'button', class: 'btn', id: 'rs-save', 'aria-expanded': String(namingOpen), onclick: () => { namingOpen = !namingOpen; paintBody(); if (namingOpen) { const i = body.querySelector('#rs-name'); if (i) i.focus(); } } }, 'Salva questo ritmo…')),
      namingOpen ? namingRow() : null,
      savedHere ? domEl('button', { type: 'button', class: 'btn small danger', id: 'rs-del-rhythm', onclick: () => { change(deleteRhythm(cur(), matched), 'rhythm', { silent: true }); onToast('Ritmo eliminato'); } }, 'Elimina questo ritmo salvato') : null));

    // ---- quick actions ----
    body.append(domEl('section', { class: 'rs-sec rs-quick' },
      domEl('div', { class: 'rs-row2' },
        domEl('button', { type: 'button', class: 'btn', id: 'rs-copy', onclick: () => copyNext() }, b < nBars - 1 ? 'Copia nella battuta dopo' : 'Copia in una nuova battuta'),
        domEl('button', { type: 'button', class: 'btn', id: 'rs-section', onclick: () => useForSection() }, 'Usa questo ritmo in tutta la sezione')),
      domEl('button', { type: 'button', class: 'btn primary big rs-done', id: 'rs-done', onclick: () => closePanel() }, 'Fatto')));
  }

  function namingRow() {
    const input = domEl('input', { type: 'text', id: 'rs-name', class: 'ad-search', placeholder: 'Nome del ritmo (es. Il mio)', maxlength: '24', 'aria-label': 'Nome del ritmo', enterkeyhint: 'done', onkeydown: (e) => { if (e.key === 'Enter') save(); } });
    function save() {
      const name = input.value.trim() || 'Il mio ritmo';
      const sg = cur();
      const r = saveRhythm(sg, name, barCells(sg, bar()));
      namingOpen = false;
      change(setBarRhythm(r.song, s, b, r.id), 'rhythm', { silent: true });
      onToast(`Ritmo «${name}» salvato`);
    }
    return domEl('div', { class: 'rs-naming' }, input, domEl('button', { type: 'button', class: 'btn primary', id: 'rs-name-ok', onclick: save }, 'Salva'));
  }

  function audioChord() { /* the sound of a choice is the bar itself (heard()) */ }

  function toggleSplit() {
    const bb = bar();
    if (bb.chords.length === 2 || splitPending) {
      splitPending = false;
      half = 0;
      change(joinBarChords(cur(), s, b), 'bar');
    } else if (bb.chords.length === 1) {
      half = 1;
      change(setBarChord(cur(), s, b, bb.chords[0].chordId, 1), 'bar', { silent: true }); // [A, A]: pick the other chord for the second half
    } else {
      splitPending = true;
      half = 0;
      paintBody();
    }
  }
  function go(nb) {
    const sec = cur().own.sections[s];
    if (nb < 0 || nb >= sec.bars.length) return;
    b = nb;
    half = 0;
    splitPending = false;
    paintBody();
    heard();
  }
  function copyNext() {
    const before = cur().own.sections[s].bars.length;
    const next = copyBarToNext(cur(), s, b);
    onChange(next, 'bar');
    const grew = next.own.sections[s].bars.length > before;
    b += 1;
    half = 0;
    splitPending = false;
    paintBody();
    onToast(grew ? `Nuova battuta ${b + 1} uguale alla ${b}` : `Copiata nella battuta ${b + 1}`);
    heard();
  }
  function useForSection() {
    const sg = cur();
    const cells = barCells(sg, bar());
    const id = ownMatchRhythm(sg, cells);
    onChange(applyRhythmToSection(sg, s, id || cells), 'rhythm');
    paintBody();
    onToast(`Ritmo usato in tutte le ${sg.own.sections[s].bars.length} battute`);
  }

  // ---- more chords: ready chords by name, or drawn on the neck ----
  function openAddChord() {
    const sgNow = cur();
    ownPanel('Aggiungi un accordo', (card, close) => {
      const results = domEl('div', { class: 'ad-results', id: 'rs-ad-results' });
      const chips = domEl('div', { class: 'ad-chips', id: 'rs-ad-chips' });
      const input = domEl('input', { type: 'search', id: 'rs-ad-search', class: 'ad-search', placeholder: 'Cerca un accordo (es. Am, F, C7)', 'aria-label': 'Cerca un accordo', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: () => update() });
      const pick = (chord) => {
        close();
        const r = addToPalette(cur(), chord);
        let next = r.song;
        const two = bar().chords.length === 2 || splitPending;
        next = two ? setBarChord(next, s, b, r.chordId, half) : setBarChord(next, s, b, r.chordId);
        splitPending = false;
        change(next, 'bar');
      };
      function update() {
        const q = input.value;
        domClear(chips);
        for (const name of chordSuggestions(q)) chips.append(domEl('button', { type: 'button', class: 'btn ad-chip', 'data-name': name, onclick: () => { input.value = name; update(); } }, name));
        domClear(results);
        if (!q.trim()) return;
        const list = presetChords(q);
        if (!list.length) {
          const near = domEl('div', { class: 'ad-chips' });
          for (const name of nearbyChords(q, 3)) near.append(domEl('button', { type: 'button', class: 'btn ad-chip', 'data-name': name, onclick: () => { input.value = name; update(); } }, name));
          results.append(domEl('div', { class: 'ad-none' }, domEl('p', { class: 'muted' }, 'Non conosco questo accordo. Prova uno di questi, o disegnalo sul manico.'), near));
          return;
        }
        for (const p of list) {
          results.append(domEl('button', { type: 'button', class: 'ad-pick', 'aria-label': `Aggiungi ${p.name}${p.chord.barre ? ' (barré)' : ''}`, onclick: () => pick(p.chord) }, rsDiagramBig(p.chord, sgNow.own.capo), domEl('span', { class: 'ad-name' }, p.name)));
        }
      }
      card.append(
        domEl('div', { class: 'ad-head' }, domEl('h2', { class: 'dlg-title' }, 'Aggiungi un accordo'), domEl('button', { type: 'button', class: 'btn icon', 'aria-label': 'Chiudi', onclick: close }, '✕')),
        input, chips, results,
        domEl('button', { type: 'button', class: 'btn big', id: 'rs-ad-draw', onclick: () => { close(); draw(); } }, 'Disegna sul manico'));
      update();
    });
  }
  function rsDiagramBig(chord, capo) {
    const holder = domEl('span', { class: 'sc-dg' });
    holder.innerHTML = renderDiagramSvg(chordShape(chord), { size: 100, fingers: true, capo }).replace(/viewBox="0 0 100 ([\d.]+)"/, (m, h) => `viewBox="0 14 100 ${Number(h) - 14}"`);
    return holder;
  }
  // the fretboard editor covers the sheet: the sheet closes and comes back with the new chord in the bar
  function draw() {
    const sg = cur();
    const tmp = { ...createSheet({ capo: sg.own.capo }), view: sg.view };
    tmp.sheet.tuning = sg.own.tuning.slice();
    const keep = { s, b, half, split: splitPending };
    const wasClosed = closePanel;
    if (wasClosed) wasClosed({ quiet: true });
    openFretboard({
      song: tmp, index: null, startChord: null, audio,
      onChange: () => {},
      onDone: (final) => {
        const drawn = final.sheet.chords[0];
        if (drawn) {
          const r = addToPalette(cur(), drawn);
          const two = (cur().own.sections[keep.s].bars[keep.b].chords.length === 2) || keep.split;
          onChange(two ? setBarChord(r.song, keep.s, keep.b, r.chordId, keep.half) : setBarChord(r.song, keep.s, keep.b, r.chordId), 'bar');
        }
        openBarSheet({ getSong, sectionIndex: keep.s, barIndex: keep.b, audio, onChange, onToast, onClose, subscribe });
      },
    });
  }

  // ---- the panel ----
  let quiet = false;
  const unsub = subscribe(() => { if (!closed) paintBody(); });
  closePanel = ownPanel('Battuta', (card) => {
    body = card;
    paintBody();
  }, { cls: 'rs-panel', onClose: () => { closed = true; stopLoop(); unsub(); if (onClose && !quiet) onClose(); } });
  const realClose = closePanel;
  closePanel = (opts) => { if (opts && opts.quiet) quiet = true; realClose(); };
  return closePanel;
}
