// Library screen: search, sort, list of imported songs, backup (JSON export/import), storage use.

import { domEl, domClear } from './dom.js';
import { listLibrary, saveSong, deleteSong, getSettings, saveSettings, storageUsedBytes, getDevice, getDiag, listSongs, getSong } from '../storage.js';
import { buildDiagnostics } from '../diagnostics.js';
import { createSheet, sheetLibraryMeta } from '../sheet.js';
import { createOwnSong, ownLibraryMeta } from '../own.js';
import { ownPanel } from './ownui.js';
import { filterLibrary, sortLibrary, SORT_MODES, buildExport, exportFileName, parseExport, planImport, applyImport } from '../libio.js';
import { choiceDialog } from './dialog.js';
import { openCalibration } from './calibrate.js';
import { openCredits } from './credits.js';
import { audioStoreDelete, audioStoreHas, audioStoreTotals, audioStoreQuota } from '../audiostore.js';

const MONTHS_IT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

export function formatDateIt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS_IT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTimeIt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${formatDateIt(iso)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatMb(bytes) {
  const mb = bytes / (1024 * 1024);
  return mb < 10 ? mb.toFixed(1).replace('.', ',') + ' MB' : Math.round(mb).toLocaleString('it-IT') + ' MB';
}

function formatKb(bytes) {
  const kb = bytes / 1024;
  return kb < 10 ? kb.toFixed(1).replace('.', ',') + ' KB' : Math.round(kb) + ' KB';
}

// Sends the file to the user: share sheet on iOS (where downloads from a web app may do nothing),
// otherwise a normal download.
async function deliverFile(name, text) {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios && typeof File === 'function' && navigator.canShare && navigator.share) {
    const file = new File([text], name, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // fall through to the download
      }
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = domEl('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 2000);
}

export function showLibraryScreen(root, { onImportFile, onPasteTab = null, message }) {
  domClear(root);
  const msg = domEl('div', { class: 'msg' + (message ? ' error' : ''), role: 'alert', id: 'lib-msg' }, message || '');
  const setMsg = (text, error = false) => {
    msg.className = 'msg' + (error ? ' error' : '');
    msg.textContent = text;
  };
  const input = domEl('input', {
    type: 'file',
    id: 'import-input',
    class: 'file-input',
    accept: '.mht,.mhtml,.html,.pdf,.txt,message/rfc822,multipart/related,application/pdf,text/plain',
    onchange: async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      setMsg('Importazione in corso…');
      try {
        await onImportFile(file);
      } catch (err) {
        setMsg(`Impossibile importare «${file.name}»: ${err.message || err}`, true);
      }
      input.value = '';
    },
  });

  const header = domEl('header', { class: 'lib-head' }, domEl('h1', null, 'Accordi a tempo'));
  const importBtn = domEl('label', { class: 'btn primary', for: 'import-input', id: 'lbl-import' }, 'Importa');
  const songActions = domEl('div', { class: 'lib-actions' },
    importBtn,
    input,
    domEl('button', { type: 'button', class: 'btn', id: 'btn-new-own', onclick: () => openNewOwn() }, '+ Nuovo brano'),
    onPasteTab ? domEl('button', { type: 'button', class: 'btn', id: 'btn-paste-tab', onclick: () => openPasteTab() }, 'Incolla una tab') : null);
  const sheetActions = domEl('div', { class: 'lib-actions' },
    domEl('button', { type: 'button', class: 'btn primary', id: 'btn-new-sheet', onclick: () => newSheet() }, '+ Nuova scheda'));

  // a new, empty chord sheet: created and saved at once, then opened (nothing to fill in first)
  function newSheet() {
    try {
      const song = createSheet();
      const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      song.view.theme = dark ? 'dark' : 'light';
      const saved = saveSong(song);
      window.location.hash = '#/sheet/' + encodeURIComponent(saved.id);
    } catch (err) {
      setMsg(err.message || String(err), true);
    }
  }

  // a new own song: built from the chords of a sheet (or ready chords), created and opened at once
  function openNewOwn() {
    const sheets = listLibrary().filter((e) => e.kind === 'sheet');
    ownPanel('Nuovo brano', (card, close) => {
      const go = (sheetId) => {
        close();
        try {
          const sheet = sheetId ? getSong(sheetId) : null;
          const song = createOwnSong({ title: sheet ? sheet.title : 'Nuovo brano', sheet });
          const dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
          song.view.theme = sheet && sheet.view ? sheet.view.theme : dark ? 'dark' : 'light';
          const saved = saveSong(song);
          window.location.hash = '#/own/' + encodeURIComponent(saved.id);
        } catch (err) {
          setMsg(err.message || String(err), true);
        }
      };
      card.append(domEl('h2', { class: 'dlg-title' }, 'Nuovo brano'));
      if (sheets.length) {
        card.append(domEl('p', { class: 'muted' }, 'Da quale scheda prendo gli accordi?'));
        for (const sh of sheets) card.append(domEl('button', { type: 'button', class: 'btn sv-item new-own-sheet', 'data-id': sh.id, onclick: () => go(sh.id) }, (sh.title || 'Senza titolo') + ' · ' + (sh.chordCount || 0) + (sh.chordCount === 1 ? ' accordo' : ' accordi')));
      }
      card.append(domEl('button', { type: 'button', class: 'btn sv-item', id: 'new-own-ready', onclick: () => go(null) }, 'Con accordi pronti (Do, Sol, La minore, Fa)'));
    });
  }

  // a tab pasted as text (the alternative when the PDF cannot be read)
  function openPasteTab() {
    const area = domEl('textarea', { id: 'paste-tab-text', class: 'paste-area', rows: '10', placeholder: 'Incolla qui il testo della tab (le righe e|B|G|D|A|E|)', 'aria-label': 'Testo della tab', spellcheck: 'false' });
    const title = domEl('input', { type: 'text', id: 'paste-tab-title', class: 'paste-title', placeholder: 'Titolo (facoltativo)', 'aria-label': 'Titolo' });
    const err = domEl('p', { class: 'msg error', id: 'paste-tab-err', role: 'alert' }, '');
    const close = () => sheet.remove();
    const go = domEl('button', {
      type: 'button', class: 'btn primary', id: 'paste-tab-go',
      onclick: async () => {
        err.textContent = '';
        if (!area.value.trim()) { err.textContent = 'Incolla prima il testo della tab'; return; }
        try {
          await onPasteTab(area.value, title.value.trim());
          close();
        } catch (e) {
          err.textContent = e.message || String(e);
        }
      },
    }, 'Importa');
    const sheet = domEl('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Incolla una tab' },
      domEl('div', { class: 'sheet-card dlg' }, domEl('h2', { class: 'dlg-title' }, 'Incolla una tab'), title, area, err,
        domEl('div', { class: 'dlg-btns' }, go, domEl('button', { type: 'button', class: 'btn', onclick: close }, 'Annulla'))));
    document.body.append(sheet);
    area.focus();
  }

  const settings = getSettings();
  let sortMode = SORT_MODES.some(([k]) => k === settings.librarySort) ? settings.librarySort : 'opened';
  let query = '';
  const entries = listLibrary();

  const search = domEl('input', { type: 'search', id: 'lib-search', placeholder: 'Cerca…', 'aria-label': 'Cerca titolo o artista', autocomplete: 'off', oninput: () => { query = search.value; renderList(); } });
  const sort = domEl('select', {
    id: 'lib-sort',
    'aria-label': 'Ordina per',
    onchange: () => {
      sortMode = sort.value;
      try { saveSettings({ ...getSettings(), librarySort: sortMode }); } catch { /* not essential */ }
      renderList();
    },
  }, SORT_MODES.map(([k, label]) => domEl('option', { value: k, selected: k === sortMode }, label)));
  const tools = domEl('div', { class: 'lib-tools' }, search, sort);

  const listHolder = domEl('div', { class: 'list-holder' });
  // does the audio file really exist in IndexedDB? Checked after the list is on screen.
  const audioPresent = new Map();
  const paintAudioBadge = (badge, present) => {
    badge.textContent = present === undefined ? 'audio' : present ? 'audio ✓' : 'audio mancante';
    badge.classList.toggle('missing', present === false);
  };
  async function checkAudioBadges() {
    for (const badge of listHolder.querySelectorAll('.badge[data-badge="audio"]')) {
      const id = badge.closest('li').getAttribute('data-id');
      if (!audioPresent.has(id)) {
        let ok = false;
        try { ok = await audioStoreHas(id); } catch (err) { ok = false; }
        audioPresent.set(id, ok);
      }
      if (badge.isConnected) paintAudioBadge(badge, audioPresent.get(id));
    }
  }
  // collapsed sections, remembered on the device
  const collapsed = { songs: !!(settings.libCollapsed && settings.libCollapsed.songs), sheets: !!(settings.libCollapsed && settings.libCollapsed.sheets) };
  function toggleSection(key) {
    collapsed[key] = !collapsed[key];
    try { saveSettings({ ...getSettings(), libCollapsed: { ...collapsed } }); } catch { /* not essential */ }
    renderList();
  }
  function rowOf(s) {
    const isSheet = s.kind === 'sheet';
    const isOwn = s.kind === 'own';
    const meta = isSheet ? sheetLibraryMeta(s) : isOwn ? ownLibraryMeta(s) : [s.kind === 'tab' ? 'Tab' : '', s.artist, s.difficulty, formatDateIt(s.importedAt)].filter(Boolean).join(' · ');
    const edited = s.timingSource === 'edited' || s.timingSource === 'recorded';
    return domEl('li', { 'data-id': s.id },
      domEl('a', { class: 'song-row' + (isSheet ? ' sheet-row' : ''), href: (isSheet ? '#/sheet/' : isOwn ? '#/own/' : '#/song/') + encodeURIComponent(s.id) },
        domEl('span', { class: 'song-title' }, isSheet ? [domEl('span', { class: 'grid-ico', 'aria-hidden': 'true' }, '▦'), ' '] : isOwn ? [domEl('span', { class: 'grid-ico', 'aria-hidden': 'true' }, '♫'), ' '] : null, s.title || 'Senza titolo'),
        domEl('span', { class: 'song-meta' }, meta),
        edited || s.hasAudio ? domEl('span', { class: 'song-badges' }, edited ? domEl('span', { class: 'badge', 'data-badge': 'durate' }, `durate ✓${s.bars ? ' · ' + s.bars + ' battute' : ''}`) : null, s.hasAudio ? domEl('span', { class: 'badge', 'data-badge': 'audio' }, audioPresent.has(s.id) ? (audioPresent.get(s.id) ? 'audio ✓' : 'audio mancante') : 'audio') : null) : null),
      domEl('button', {
        type: 'button',
        class: 'btn icon danger',
        'aria-label': `Elimina ${s.title}`,
        onclick: () => {
          if (!window.confirm(`Eliminare «${s.title}» dalla libreria?`)) return;
          try {
            deleteSong(s.id);
          } catch (err) {
            setMsg(err.message, true);
            return;
          }
          audioStoreDelete(s.id).then(() => {});
          showLibraryScreen(root, { onImportFile, onPasteTab });
        },
      }, '✕'));
  }
  function sectionOf(key, title, rows, total, actions, invite) {
    const open = !collapsed[key];
    const head = domEl('h2', { class: 'lib-sec-head' },
      domEl('button', { type: 'button', class: 'lib-sec-toggle', id: 'toggle-' + key, 'aria-expanded': String(open), onclick: () => toggleSection(key) },
        domEl('span', { class: 'lib-sec-arrow', 'aria-hidden': 'true' }, open ? '▾' : '▸'), ' ', title, ' ', domEl('span', { class: 'lib-sec-count' }, String(total))));
    const body = domEl('div', { class: 'lib-sec-body' }, actions);
    if (open) {
      if (rows.length) {
        const list = domEl('ul', { class: 'songs' });
        for (const r of rows) list.append(rowOf(r));
        body.append(list);
      } else body.append(domEl('p', { class: 'lib-invite', id: 'invite-' + key }, query.trim() && total ? 'Nessun risultato in questa sezione.' : invite));
    }
    return domEl('section', { class: 'lib-sec', id: 'sec-' + key }, head, body);
  }
  function renderList() {
    domClear(listHolder);
    const shown = sortLibrary(filterLibrary(entries, query), sortMode);
    if (query.trim() && !shown.length) listHolder.append(domEl('p', { class: 'no-results', id: 'lib-none' }, 'Nessun brano corrisponde alla ricerca.'));
    const songs = shown.filter((e) => e.kind !== 'sheet');
    const sheets = shown.filter((e) => e.kind === 'sheet');
    const allSongs = entries.filter((e) => e.kind !== 'sheet').length;
    const allSheets = entries.length - allSongs;
    // the actions live in the sections (they are moved, not copied, so the file input keeps working)
    listHolder.append(
      sectionOf('songs', 'Brani', songs, allSongs, songActions, 'Nessun brano. Importa una pagina di Ultimate Guitar salvata, oppure tocca «+ Nuovo brano» per costruirne uno tuo.'),
      sectionOf('sheets', 'Schede accordi', sheets, allSheets, sheetActions, 'Nessuna scheda. Tocca «+ Nuova scheda» per mettere insieme i tuoi accordi.'));
    for (const b of listHolder.querySelectorAll('.badge[data-badge="audio"]')) if (audioPresent.get(b.closest('li').getAttribute('data-id')) === false) b.classList.add('missing');
    checkAudioBadges();
  }

  // ---- backup ----
  const used = domEl('p', { class: 'muted small', id: 'storage-used' }, '');
  const paintUsed = async () => {
    const base = `Spazio usato nel browser: circa ${formatKb(storageUsedBytes())} (${entries.length} ${entries.length === 1 ? 'brano' : 'brani'}).`;
    used.textContent = base;
    const totals = await audioStoreTotals();
    const quota = await audioStoreQuota();
    const parts = [];
    if (totals.count) parts.push(`Audio: ${totals.count} ${totals.count === 1 ? 'file' : 'file'}, ${formatMb(totals.bytes)}.`);
    if (quota && quota.quota) parts.push(`Il browser ha usato ${formatMb(quota.usage)} su ${formatMb(quota.quota)} disponibili.`);
    if (parts.length) used.textContent = `${base} ${parts.join(' ')}`;
  };
  const jsonInput = domEl('input', {
    type: 'file',
    id: 'import-json',
    class: 'file-input',
    accept: '.json,application/json',
    onchange: async () => {
      const file = jsonInput.files && jsonInput.files[0];
      if (!file) return;
      try {
        await importLibraryFile(file);
      } catch (err) {
        setMsg(`Importazione non riuscita: ${err.message || err}. La libreria non è stata modificata.`, true);
      }
      jsonInput.value = '';
    },
  });

  async function importLibraryFile(file) {
    const parsed = parseExport(await file.text());
    if (parsed.error) {
      setMsg(parsed.error, true);
      return;
    }
    const plan = planImport(parsed);
    const details = parsed.invalid.map((x) => `Saltato ${x.label}: ${x.errors.slice(0, 2).join('; ')}`);
    const summary = `${plan.fresh.length} nuovi, ${plan.present.length} già presenti${parsed.invalid.length ? `, ${parsed.invalid.length} non validi` : ''}.`;
    if (!plan.fresh.length && !plan.present.length) {
      setMsg(parsed.invalid.length ? `Nessun brano valido nel file. ${details.join(' ')}` : 'Il file non contiene brani.', true);
      return;
    }
    let mode = 'newer';
    const buttons = plan.present.length
      ? [
        { label: 'Sostituisci se più recenti', value: 'newer', primary: true },
        { label: 'Sostituisci tutti', value: 'all' },
        { label: 'Salta quelli già presenti', value: 'skip' },
        { label: 'Annulla', value: 'cancel' },
      ]
      : [{ label: 'Importa', value: 'newer', primary: true }, { label: 'Annulla', value: 'cancel' }];
    mode = await choiceDialog({ title: 'Importa libreria', message: summary, details, buttons, cancel: 'cancel' });
    if (mode === 'cancel') {
      setMsg('Importazione annullata.');
      return;
    }
    const r = applyImport(plan, mode, parsed.settings);
    showLibraryScreen(root, { onImportFile, onPasteTab });
    const m = document.getElementById('lib-msg');
    if (m) {
      m.className = 'msg';
      m.textContent = `Importazione completata: ${r.added} nuovi, ${r.replaced} sostituiti, ${r.skipped} saltati.`;
    }
  }

  const backup = domEl('section', { class: 'lib-backup' },
    domEl('h2', null, 'Copia di sicurezza'),
    domEl('div', { class: 'row' },
      domEl('button', {
        type: 'button',
        class: 'btn',
        id: 'btn-export',
        disabled: entries.length === 0,
        onclick: async () => {
          try {
            const data = buildExport();
            await deliverFile(exportFileName(), JSON.stringify(data));
            setMsg(`Esportati ${data.songs.length} ${data.songs.length === 1 ? 'brano' : 'brani'} in ${exportFileName()}.`);
          } catch (err) {
            setMsg(`Esportazione non riuscita: ${err.message || err}`, true);
          }
        },
      }, 'Esporta libreria'),
      domEl('label', { class: 'btn', for: 'import-json' }, 'Importa libreria'),
      jsonInput),
    used);
  paintUsed();

  const latencyNote = domEl('p', { class: 'muted small', id: 'device-latency' }, '');
  const paintLatency = () => {
    const ms = getDevice().latencyMs;
    latencyNote.textContent = Number.isFinite(ms) ? `Latenza dell’audio su questo dispositivo: ${ms} ms.` : 'Latenza dell’audio non ancora calibrata (0 ms).';
  };
  paintLatency();
  const device = domEl('section', { class: 'lib-backup', id: 'lib-device' },
    domEl('h2', null, 'Audio e cuffie'),
    latencyNote,
    domEl('div', { class: 'row' },
      domEl('button', { type: 'button', class: 'btn', id: 'btn-calibrate', onclick: () => openCalibration({ onSaved: paintLatency }) }, 'Calibra la latenza')));

  // technical information: a JSON without any text of the song, to send to whoever looks after the app
  const diagOut = domEl('textarea', { class: 'diag-out', id: 'diag-out', readonly: true, rows: 8, hidden: true, 'aria-label': 'Informazioni tecniche' });
  const diagMsg = domEl('p', { class: 'muted small', id: 'diag-msg' }, '');
  async function exportDiagnostics() {
    try {
      const stored = getDiag();
      const idx = listSongs();
      const withAl = idx.map((e) => getSong(e.id)).filter((s) => s && s.audio && s.audio.alignment);
      const song = (stored && getSong(stored.songId)) || withAl[0] || null;
      let audioContext = stored && stored.player ? stored.player.audioContext : null;
      if (!audioContext && typeof AudioContext === 'function') {
        try { const c = new AudioContext(); audioContext = { sampleRate: c.sampleRate, baseLatency: c.baseLatency ?? null, outputLatency: c.outputLatency ?? null }; c.close(); } catch { /* none */ }
      }
      const data = buildDiagnostics({
        userAgent: navigator.userAgent, platform: navigator.platform || '', language: navigator.language || '',
        audioContext, device: getDevice(), player: stored ? stored.player : null, drift: stored && stored.player ? stored.player.drift : null, song, nowIso: new Date().toISOString(),
      });
      const text = JSON.stringify(data, null, 1);
      diagOut.value = text;
      diagOut.hidden = false;
      await deliverFile('guitarapp-diagnostica.json', text);
      diagMsg.textContent = stored ? 'Informazioni tecniche pronte (file scaricato o condiviso; puoi anche copiare il testo qui sotto).' : 'Informazioni tecniche pronte. Per i dati di riproduzione ascolta prima un brano con audio per almeno 30 secondi.';
    } catch (err) {
      diagMsg.textContent = `Non riesco a preparare le informazioni tecniche: ${err.message || err}`;
    }
  }
  device.append(
    domEl('div', { class: 'row' }, domEl('button', { type: 'button', class: 'btn', id: 'btn-diag', onclick: exportDiagnostics }, 'Informazioni tecniche')),
    domEl('p', { class: 'muted small' }, 'Un file con i dati tecnici del telefono e della riproduzione (nessun testo del brano), da mandare a chi cura l’app.'),
    diagMsg,
    diagOut,
    domEl('div', { class: 'row' }, domEl('button', { type: 'button', class: 'btn', id: 'btn-credits', onclick: () => openCredits() }, 'Crediti')),
    domEl('p', { class: 'muted small' }, 'Le registrazioni di chitarra usate per il suono e la loro licenza.'));

  renderList();
  root.append(domEl('div', { class: 'screen lib' }, header, msg, entries.length ? tools : null, listHolder, device, backup));
}
