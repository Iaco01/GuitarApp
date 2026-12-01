# Round 17 — Schede accordi: piano di implementazione

> **Per l'agente:** esegui il piano un compito alla volta, nell'ordine. I passi usano le caselle (`- [ ]`). Leggi prima `CLAUDE.md` e lo spec.

**Obiettivo:** una "scheda accordi", cioè un progetto nella libreria in cui l'utente mette accordi pronti o disegnati su un manico interattivo (capo, dita, barré, corde a vuoto e mute). Gli accordi si vedono affiancati, suonano al tocco e si riordinano.

**Architettura:**
- un modulo puro `src/sheet.js`: modello, operazioni sul manico, nomi, piano di pennata;
- due schermate UI: `src/ui/sheetview.js` (la scheda) e `src/ui/fretboard.js` (l'editor del manico);
- l'aggancio alla libreria, allo storage e al backup.

Riusa `diagram.js`, `chords-db.js`, `chordrec.js` e il motore a campioni (`samplevoice.js`).

**Tecnologia:** moduli ES senza dipendenze, Web Audio, `node:test`, Playwright/Chromium per gli e2e (con `test/e2e/serve.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-01-chord-sheets-design.md`. Leggilo tutto: gli **anti-obiettivi** e i **principi di usabilità** sono requisiti.

## Vincoli globali
- Zero dipendenze npm. Rispetta le convenzioni dei moduli di `CLAUDE.md`: nomi top-level univoci fra tutti i moduli (attenzione: esiste già `src/ui/chordsheet.js`).
- `src/sheet.js` è un modulo puro: aggiungilo all'elenco in `CLAUDE.md`.
- UI in italiano, codice e commit in inglese. Temi chiaro e scuro.
- Le schermate funzionano a 320, 360, SE, 13, 13 orizzontale e tablet. Nessuno scorrimento orizzontale della pagina.
- **Bersagli touch ≥ 44 px**; caselle del manico ≥ 40 × 40 px a 360 px.
- **Salvataggio automatico** a ogni modifica. Nessuna finestra di conferma per azioni annullabili: si usa Annulla.
- Accordatura standard, MIDI delle corde vuote `[40, 45, 50, 55, 59, 64]` (E2 A2 D3 G3 B3 E4). Capo da 0 a 12. Tasti da 0 a 15 sopra il capo.
- Il nuovo tipo di brano è `kind: 'sheet'`. `'chords'` e `'tab'` esistono già e non cambiano.
- `npm test` verde a ogni commit. Commit per percorso, con le righe di attribuzione abituali. Niente push.

## Punti da controllare in revisione
1. **Trascinare per il barré e scorrere il manico non si confondono.** Un trascinamento orizzontale su un tasto fa il barré; uno verticale fa scorrere. Su touch: `touch-action: pan-y` sul manico e una soglia di direzione di 10 px. Test nel compito 4.
2. **Una sola nota per corda.** Mettere un dito su una corda che ne ha già uno lo sposta, e il barré rimane. Test nel compito 1.
3. **Il capo cambia dopo che gli accordi ci sono.** Le forme restano uguali; il nome "suona come" e il suono si aggiornano. Gli accordi pronti aggiunti dopo restano forme relative al capo. Test nei compiti 1 e 3.
4. **Accordi incompleti o strani.** Tutte mute, una sola nota, o note che il riconoscitore non nomina: il nome resta vuoto ("?") e si può scrivere a mano, senza crash. La carta si salva e suona le note che ci sono. Test nei compiti 1 e 3.
5. **Uscire a metà.** Indietro del browser, ricarica o chiusura della scheda durante la modifica di un accordo: la modifica c'è al ritorno (salvataggio automatico). Test nei compiti 4 e 5.

---

### Compito 1: modello e operazioni pure (`src/sheet.js`)

**File:**
- Crea `src/sheet.js` e `test/sheet.test.js`.
- Modifica `src/model.js`: in `validateSong` e `migrateSong` accetta `kind: 'sheet'` con `sheet: { capo, chords[] }`.
- Modifica `CLAUDE.md`: aggiungi `sheet` ai moduli puri.

**Interfacce prodotte:**
- Accordo di una scheda: `SheetChord = { id: string, name: string, nameAuto: boolean, frets: Array<'x'|number> (6, dal Mi basso, 0 = vuota, relativi al capo), fingers: Array<null|1|2|3|4> (6), barre: null | { fret: number, from: number, to: number } }`.
- `createSheet({ title = 'Nuova scheda', capo = 0 } = {}) -> song`: `kind: 'sheet'`, `sheet: { capo, chords: [] }`, senza `sections` da riempire.
- `emptyChord() -> SheetChord`: tutte le corde `0` (vuote), nessun dito, `nameAuto: true`.
- `toggleDot(chord, string, fret) -> SheetChord`:
  - casella vuota: mette il dito, al posto di un eventuale dito della stessa corda;
  - su un dito: il dito cambia 1→2→3→4, poi la casella si libera e la corda torna `0`;
  - il primo numero proposto è quello di `defaultFingers` sulla forma risultante.
- `toggleOpen(chord, string) -> SheetChord`: alterna `0` ↔ `'x'` su una corda senza dito; su una corda con un dito, toglie il dito e mette `'x'`.
- `setBarre(chord, fret, from, to) -> SheetChord`: corde da `from` a `to` (con `from ≤ to`, almeno 2) al tasto `fret` con il dito 1. Le note più alte già presenti su quelle corde restano.
- `clearBarre(chord) -> SheetChord`.
- `chordShape(chord) -> { frets, baseFret, barres, fingers }`, per `renderDiagramSvg`.
- `chordMidi(chord, capo) -> number[]` (solo le corde non mute).
- `chordNames(chord, capo) -> { shape: string, sounds: string | null }`:
  - `shape` dal riconoscitore sulle note senza capo, `'?'` se non riconosciuto;
  - `sounds` è il nome reale con il capo, e vale `null` quando il capo è 0.
- `presetChords(query) -> Array<{ name, chord: SheetChord }>`: dalle forme di `getChordShapes`, comprese le posizioni alternative.
- `strumPlan(midi, { startSec = 0, staggerSec = 0.012, durSec = 2.5, vel = 0.8 } = {}) -> note[]`: il formato di nota di `samplevoice.play`, `{ hz, vel, startSec, endSec, string }`, dal basso verso l'alto.
- `addChord(song, chord, index?)`, `moveChord(song, from, to)`, `duplicateChord(song, index)`, `removeChord(song, index)`: restituiscono un nuovo `song`. Gli `id` sono univoci.

- [ ] **Passo 1: scrivi i test che falliscono** in `test/sheet.test.js`:
  - `emptyChord` ha 6 corde vuote;
  - `toggleDot(c, 1, 3)` mette il tasto 3 sulla corda A; toccandolo ancora 4 volte il dito fa 1→2→3→4 e poi la casella si libera;
  - un secondo dito sulla stessa corda sposta il primo (punto di revisione 2);
  - `setBarre(c, 5, 0, 5)` più `toggleDot` su D al 7 e G al 7 dà la forma `[5, 7, 7, 5, 5, 5]`, con barré `{ fret: 5, from: 0, to: 5 }`;
  - `chordNames` della forma di Am (`x 0 2 2 1 0`) con capo 0 dà `{ shape: 'Am', sounds: null }`, con capo 2 dà `{ shape: 'Am', sounds: 'Bm' }`;
  - `chordNames` con tutte le corde mute dà `{ shape: '?', sounds: null }` (punto di revisione 4);
  - `chordMidi` della forma di G (`3 2 0 0 0 3`) con capo 0 dà `[43, 47, 50, 55, 59, 67]`;
  - `presetChords('F')` contiene un barré al 1° tasto;
  - `strumPlan`: 6 note in ordine crescente, `startSec` distanziati di 0,012;
  - `moveChord(song, 0, 2)` riordina;
  - `migrateSong(createSheet())` rimane `kind: 'sheet'`.
- [ ] **Passo 2:** `npm test`: falliscono.
- [ ] **Passo 3:** implementa `src/sheet.js` e le modifiche a `model.js` e `CLAUDE.md`.
- [ ] **Passo 4:** `npm test`: tutto verde.
- [ ] **Passo 5:** commit.

### Compito 2: libreria, storage e backup

**File:**
- Modifica `src/ui/library.js`, `src/libio.js`, `src/main.js`, `src/storage.js` se serve.
- Test: `test/sheet-library.test.js`.

**Interfacce:**
- Usa `createSheet` dal compito 1.
- Produce la rotta `#/sheet/<id>`, aperta da `main.js` con `showSheetScreen(root, songId)` (compito 3).

- [ ] **Passo 1: test.**
  - `buildExport`/`parseExport`/`applyImport` conservano una scheda con 3 accordi.
  - `filterLibrary` trova la scheda per titolo.
  - Le voci della libreria per una scheda hanno `kind: 'sheet'` e il numero di accordi.
- [ ] **Passo 2:** implementa.
  - Pulsante **"+ Nuova scheda accordi"** in libreria, accanto all'import: crea, salva e apre la scheda.
  - Nella riga di una scheda: un'icona di griglia, "Scheda accordi · N accordi" e il capo se c'è.
  - Elimina come per i brani.
- [ ] **Passo 3:** `npm test` verde, poi commit.

### Compito 3: la scheda (`src/ui/sheetview.js`)

**File:**
- Crea `src/ui/sheetview.js`. Modifica `src/styles.css`.
- Test e2e: `test/e2e/round17.cjs`.

**Interfacce:**
- Usa: `chordShape`, `chordNames`, `chordMidi`, `strumPlan`, `presetChords`, le operazioni sugli accordi (compito 1); `renderDiagramSvg` con il parametro `fingers: true`; `createGuitarEngine(ctx, { instrument })` e `engine.ready()` / `engine.play(note, when)`.
- Produce: `showSheetScreen(root, songId)`. Apre l'editor con `openFretboard({ song, index | null, onDone })` (compito 4).

Requisiti di comportamento:
- **Intestazione**:
  - titolo modificabile al tocco, sul posto;
  - capo predefinito − / + con l'etichetta "Capo 2° tasto" o "Senza capo";
  - suono (Classica / Acustica / Elettrica pulita / Crunch), salvato nella scheda.
- **Griglia** adattiva, come la colonna laterale del round 13: 2 carte per riga a 320–390 px, di più se lo schermo è più largo. Ogni carta ha:
  - il diagramma grande con le dita;
  - il nome in grande;
  - "suona Bb" in piccolo se c'è il capo;
  - un pulsante ⋯ di 44 px.
- **Tocco su una carta**: suona `strumPlan(chordMidi(chord, capo))`. La carta si illumina per circa 300 ms. Il primo tocco carica i campioni; nel frattempo si vede "Suono in caricamento…" e la carta non resta muta senza spiegazione.
- **Menu ⋯** in un foglio dal basso: Modifica sul manico, Duplica, Sposta ◀, Sposta ▶, Elimina. Elimina è immediato, con un avviso "Accordo eliminato · Annulla" per 5 s.
- **Riordino**: pressione lunga (≥ 400 ms) e trascinamento della carta, con le altre che si spostano dal vivo. Al rilascio salva.
- **"+ Accordo"**: carta tratteggiata in fondo alla griglia e pulsante fisso in basso. Apre un foglio con:
  - **ricerca** "Cerca un accordo (es. Am, F, C7)": tastiera con suggerimenti dei nomi comuni; i risultati sono le forme con un diagramma piccolo;
  - un tocco su un risultato **aggiunge e chiude**, cioè 3 tocchi in tutto (anti-obiettivo);
  - pressione lunga o "Modifica" su un risultato lo apre nel manico;
  - **"Disegna sul manico"** apre l'editor vuoto con il capo della scheda.
- **Scheda vuota**: messaggio grande "Aggiungi il primo accordo" con due pulsanti grandi, "Scegli un accordo" e "Disegna sul manico".
- **Annulla** per l'ultima azione (aggiungi, elimina, sposta, modifica), nella barra in basso.

- [ ] **Passo 1: test e2e** (servito via HTTP), su 360 e SE:
  - crea una scheda e aggiungi "Am" dalla ricerca con ≤ 3 tocchi dal pulsante "+ Accordo";
  - aggiungi "F" e "C";
  - riordina con pressione lunga e trascinamento;
  - con il capo a 2 compare "suona Bm" sotto Am (punto di revisione 3);
  - il tocco su una carta programma 6 note (intercetta `engine.play`);
  - dopo un reload la scheda è uguale;
  - Annulla annulla un'eliminazione;
  - nessuno scorrimento orizzontale, bersagli ≥ 44 px.
- [ ] **Passo 2:** implementa `sheetview.js` e gli stili.
- [ ] **Passo 3:** e2e verdi, guarda gli screenshot (chiaro e scuro, 320 e tablet), poi commit.

### Compito 4: editor del manico (`src/ui/fretboard.js`)

**File:**
- Crea `src/ui/fretboard.js`. Modifica `src/styles.css`.
- Test: aggiungi i casi a `test/e2e/round17.cjs`.

**Interfacce:**
- Usa: `emptyChord`, `toggleDot`, `toggleOpen`, `setBarre`, `clearBarre`, `chordShape`, `chordNames`, `chordMidi`, `strumPlan`, `addChord` / sostituzione dell'accordo (compito 1); il motore audio come nel compito 3.
- Produce: `openFretboard({ song, index = null, onDone })`. Con `index` modifica l'accordo; senza, ne crea uno nuovo. **Salva a ogni modifica.**

Requisiti:
- **Manico verticale** a schermo pieno:
  - 6 colonne di corde, Mi basso a sinistra, e righe di tasti da 1 a 15 con il numero a sinistra e i segni ai tasti 3, 5, 7, 9, 12, 15;
  - capotasto in cima, oppure **barra del capo** colorata con l'etichetta "Capo N";
  - caselle ≥ 40 × 40 px; il manico scorre in verticale.
- **Riga sopra il capotasto**: per ogni corda ○ / ×; un tocco alterna.
- **Tocco su una casella** → `toggleDot`.
  - Il dito si vede come un pallino con il numero.
  - Suona subito la corda: una nota di `strumPlan` con una sola nota, durata 1,2 s.
  - Il pallino "fa un piccolo pop" (≤ 150 ms).
- **Trascinamento orizzontale** su una riga di tasto, su almeno 2 corde → `setBarre`, con la barra disegnata dal vivo mentre trascini. Sotto i 10 px di movimento conta come tocco. Il movimento verticale fa scorrere (punto di revisione 1).
- **Tocco sulla barra** di un barré: la rimuove (`clearBarre`).
- **In cima, sempre visibili**:
  - un'anteprima del diagramma piccolo;
  - il **nome** proposto (aggiornato dal vivo) e "suona …" con il capo;
  - un tocco sul nome permette di scriverlo a mano (`nameAuto: false`); "Usa il nome automatico" lo ripristina.
- **Barra in basso**, a portata di pollice: Capo − / +, Annulla, Ascolta (pennata intera), **Fatto** (torna alla scheda).
- Prima volta (impostazione del dispositivo): una riga di aiuto "Tocca per mettere un dito · trascina lungo un tasto per il barré · tocca ○/× sopra per vuota o muta". Si chiude con ✕ e non ricompare.
- Accordo nuovo e vuoto: il nome mostra "Tocca il manico".

- [ ] **Passo 1: test e2e**, su 360 con `hasTouch`:
  - disegna un C (`x 3 2 0 1 0`) con 3 tocchi più 1 tocco su × di Mi basso, in meno di 30 s simulati: il nome è "C";
  - trascinamento orizzontale sul tasto 1 → barré da Mi a Mi cantino; più tre dita (La al 3, Re al 3, Sol al 2) → nome "F";
  - lo scorrimento verticale con il dito non crea barré né dita;
  - Annulla annulla l'ultima azione;
  - un reload a metà modifica conserva l'accordo (punto di revisione 5);
  - caselle ≥ 40 px a 360;
  - la barra del capo si vede con capo 3 e il nome dice "suona …".
- [ ] **Passo 2:** implementa.
- [ ] **Passo 3:** e2e verdi; guarda gli screenshot e giudicali come un chitarrista al telefono: si capisce cosa toccare? Poi commit.

### Compito 5: rifinitura dell'usabilità e report

**File:**
- Crea `docs/reports/round-17-impl.md`.
- Modifica `docs/DECISIONS.md` (sezione "Round 17") e i file UI dei compiti 3–4, se servono correzioni.

- [ ] **Passo 1: prova "da utente"** scritta come e2e, su SE e 13. Conta i tocchi e il tempo di ogni compito:
  1. creare una scheda e aggiungere Am, F, C, G pronti;
  2. disegnare un Em7 da zero;
  3. mettere il capo 2 e ascoltare la sequenza toccando le carte;
  4. riordinare;
  5. uscire e rientrare (punto di revisione 5).

  Correggi tutto ciò che supera gli anti-obiettivi dello spec: più di 3 tocchi per un accordo pronto, più di 30 s per uno semplice.
- [ ] **Passo 2:** `npm test` e gli e2e dei round 14–16 (accordi e tab non devono cambiare).
- [ ] **Passo 3:** scrivi il report, con le misure di tocchi e tempi, gli screenshot descritti, cosa va verificato sul telefono e le decisioni. Poi commit.
