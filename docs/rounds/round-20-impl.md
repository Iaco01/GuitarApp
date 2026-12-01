# Round 20 — Pennate "insieme", libreria divisa e brani propri: piano

> **Per l'agente:** esegui i compiti uno alla volta, nell'ordine, con i test prima e un commit per compito. I passi usano le caselle (`- [ ]`). Leggi prima `CLAUDE.md` e lo spec.

**Obiettivo:**
- pennate credibili, con le corde che partono "insieme";
- homepage con le sezioni Brani e Schede accordi;
- un nuovo tipo di brano costruito dagli accordi di una scheda: sezioni, battute, ritmi pronti o su griglia, play della synth.

**Architettura:**
- un modulo puro unico per le pennate (`src/strum.js`), usato da tab, schede e brani propri;
- un modulo puro per il modello del brano proprio, i preset e la timeline (`src/own.js`);
- le schermate UI `src/ui/ownview.js` (brano) e `src/ui/rhythmsheet.js` (foglio battuta/ritmo);
- modifiche a `library.js` e `sheetview.js`.

Riusa il motore a campioni (`createGuitarEngine`), lo scheduler e l'orologio del player delle tab (round 14–16), la velocità del round 13, `chordMidi`/`chordShape` di `sheet.js` e `renderDiagramSvg`.

**Spec:** `docs/superpowers/specs/2026-12-01-strums-and-own-songs-design.md`. Leggilo tutto: **i principi di UI sono requisiti**.

## Vincoli globali
- Zero dipendenze npm. Convenzioni dei moduli di `CLAUDE.md` (nomi top-level univoci). `strum` e `own` vanno aggiunti ai moduli puri in `CLAUDE.md`.
- UI in italiano semplice, bersagli ≥ 44 px, nessuno scorrimento orizzontale della pagina a 320–430 px, temi chiaro e scuro.
- **Salvataggio automatico** e **Annulla**, senza finestre di conferma.
- Tempi supportati: `'4/4'`, `'3/4'`, `'6/8'`. Griglie:

  | tempo | ottavi | sedicesimi |
  |---|---|---|
  | 4/4 | 8 caselle | 16 |
  | 3/4 | 6 | 12 |
  | 6/8 | 6, gruppi 3 + 3 | 12 |

- Valori di una casella: `'D'` (↓), `'U'` (↑), `'-'` (pausa, l'accordo continua a suonare), `'x'` (stoppata).
- Pennata "insieme": sfasamento **totale** 12–25 ms sulle corde suonate, più corto a BPM alto.
  - ↓ dal basso all'alto;
  - ↑ dall'alto al basso, vel × 0,7, salta la corda più bassa;
  - accento +15% sui tempi forti (casella 0 di ogni battito);
  - `x`: tutte le corde smorzate, ≤ 60 ms, con un transiente percussivo leggero.
- `npm test` verde a ogni commit, commit per percorso con le righe di attribuzione abituali, niente push.

## Punti da controllare in revisione
1. **Cambio di tempo musicale** con battute già scritte (4/4 → 3/4): le griglie vengono convertite (troncate o allungate con pause) senza errori, con l'avviso "Ritmi adattati · Annulla". Test nel compito 3.
2. **Un accordo eliminato o cambiato nella scheda** dopo aver creato il brano: il brano ha una **copia** della tavolozza e continua a suonare uguale. Test nel compito 3.
3. **Una battuta senza accordo** (nuova o con l'accordo tolto): si vede "—", suona solo il metronomo o resta in silenzio, nessun crash. Test nei compiti 3 e 4.
4. **BPM estremi** (40 e 220) e velocità al 50%: le pennate restano "insieme", perché lo sfasamento non scala con la velocità, e non si sovrappongono a quella successiva. Test nei compiti 1 e 4.
5. **Sezione ripetuta ×N e loop**: nessuna pennata doppia o persa al giro; la battuta e la casella accese restano giuste. Test nel compito 4.

---

### Compito 1: pennate "insieme" (`src/strum.js`)
**File:**
- Crea `src/strum.js` e `test/strum.test.js`.
- Modifica `src/tabsynth.js` (usa `strumNotes` al posto di `SYNTH_STAGGER_SEC`) e `src/sheet.js` (`strumPlan` delega a `strumNotes`).

**Interfacce prodotte:**
- `strumNotes(midiByString, { dir = 'D', startSec, bpm = 100, vel = 0.8, accent = false, mute = false, durSec, seed = 1 }) -> note[]`
  - `midiByString`: 6 voci, dal Mi basso, `null` = corda non suonata;
  - restituisce note nel formato di `samplevoice.play`: `{ hz, vel, startSec, endSec, string, mute }`.
- `strumSpreadSec(bpm) -> number`: totale fra 0,012 e 0,025, decrescente con il BPM.

- [ ] **Test** (scrivili prima):
  - accordo di 6 corde con ↓: la prima nota è la corda 0 e l'ultima la 5; `last.startSec − first.startSec` sta fra 0,012 e 0,025;
  - ↑: ordine inverso, vel ≤ 0,7 × vel di ↓, la corda più bassa suonata è esclusa;
  - `accent` aumenta vel del 15%;
  - `mute`: `endSec − startSec` ≤ 0,06 e `mute: true`;
  - `strumSpreadSec(60) > strumSpreadSec(200)`;
  - 4 corde: lo sfasamento totale resta nel limite.
- [ ] **Implementa**; i test delle tab e delle schede restano verdi (aggiorna solo le attese dello sfasamento, motivandolo nel commit).
- [ ] **WAV** prima/dopo in `test-artifacts/round-20/`: accordo G, ↓ ↓↑ ↑↓↑, con elettrica e classica.
- [ ] **Commit.**

### Compito 2: homepage divisa
**File:** modifica `src/ui/library.js` e `src/styles.css`; test in `test/e2e/round20.cjs`.
- **Due sezioni con intestazione**:
  - **"Brani"**: canzoni, tab, brani propri, ordinati come oggi; pulsanti "Importa" e "+ Nuovo brano";
  - **"Schede accordi"**: le schede, con "+ Nuova scheda".
- Ogni intestazione si comprime con ▸/▾, e lo stato resta salvato sul dispositivo.
- La ricerca filtra entrambe le sezioni; una sezione vuota mostra una riga di invito, non un vuoto.
- [ ] e2e: le due sezioni sono presenti; comprimi e ricarica; la ricerca trova in entrambe; a 320 px niente scorrimento orizzontale. Poi commit.

### Compito 3: modello del brano proprio (`src/own.js`, puro)
**File:**
- Crea `src/own.js` e `test/own.test.js`.
- Modifica `src/model.js` (`kind: 'own'` in `validateSong`/`migrateSong`), `src/libio.js` (backup).

**Interfacce prodotte:**
- Modello:
  - `song.own = { bpm, meter: '4/4'|'3/4'|'6/8', sub: 8|16, capo, sound, palette: SheetChord[] (copie), rhythms: [{ id, name, cells: string[] }], sections: [{ id, name, bars: [{ chords: [{ chordId, fromCell }], rhythmId?, cells? }] }], order: [{ sectionId, times }] }`;
  - una battuta usa `rhythmId` (preset o ritmo salvato) **oppure** `cells` proprie.
- `RHYTHM_PRESETS: { '4/4': [...], '3/4': [...], '6/8': [...] }`. Ogni preset è `{ id, name, cells }` in ottavi, con nomi italiani (per esempio "Tutti in giù", "Pop", "Ballata", "Folk", "Rock", "Reggae", "Valzer", "6/8 lento"). 8–10 per il 4/4, 4–5 per gli altri.
- `cellsPerBar(meter, sub) -> number`.
- `createOwnSong({ title, sheet = null, meter = '4/4' }) -> song`:
  - la tavolozza è la copia degli accordi della scheda;
  - una sezione "Strofa" di 4 battute con i primi 4 accordi (o meno);
  - il preset più comune del tempo;
  - `order` = [Strofa ×1].
- `barCells(song, bar) -> string[]`, `setBarChord(song, s, b, chordId, half?)`, `setBarCells(song, s, b, cells)`, `applyRhythmToSection(song, s, rhythmIdOrCells)`, `copyBarToNext(song, s, b)`, `addBar`, `removeBar`, `moveBar`, `addSection`, `renameSection`, `setOrder`, `saveRhythm(song, name, cells) -> id`, `setMeter(song, meter) -> { song, adapted: boolean }`, `setSub(song, sub)`.
- `buildOwnTimeline(song, { speed = 1 }) -> { bars: [{ startSec, endSec, sectionIndex, barIndex, rep }], cells: [{ timeSec, barIdx, cellIdx, value, chordId }], totalSec, beats: [...] }`, con lo stesso formato dei battiti usato dal metronomo.
- `buildOwnNotePlan(song, timeline) -> note[]`: per ogni cella `D`/`U`/`x` usa `strumNotes` con l'accordo della battuta (`chordMidi(chord, capo)`) e l'accento sulla prima cella di ogni battito. Una pausa non genera note: l'accordo precedente continua a suonare.

- [ ] **Test**:
  - `createOwnSong` con una scheda di 3 accordi: 4 battute, la quarta riusa il primo o resta senza accordo ("—"), come preferisci purché documentato;
  - `cellsPerBar('6/8', 16) === 12`;
  - ogni preset ha la lunghezza giusta;
  - `setMeter` da 4/4 a 3/4 adatta le celle e restituisce `adapted: true` (revisione 1);
  - modificare la scheda dopo non cambia la tavolozza (revisione 2);
  - una battuta senza accordo genera 0 note (revisione 3);
  - in `buildOwnTimeline` a 120 BPM in 4/4 ogni battuta dura 2 s e le celle sono a 0,25 s;
  - con `order` = [Strofa ×2] le battute sono 8;
  - `migrateSong` mantiene `kind: 'own'`;
  - export/import conservano il brano.
- [ ] **Implementa** e poi **commit.**

### Compito 4: schermata del brano proprio (`src/ui/ownview.js`) e play
**Interfacce:**
- usa il compito 3, `createGuitarEngine`, lo scheduler a lookahead come in `tabview.js`, il controllo "Tempo" del round 13 e il metronomo;
- produce `showOwnScreen(root, song, { onBack })` e la rotta in `main.js`.

**Schermata** (UI semplice: un'azione principale per zona):
- **In alto**: titolo (al tocco si seleziona tutto), "♩=92 · 4/4 · Capo 2", da toccare per aprire un foglio con BPM − / +, tempo, ottavi o sedicesimi, capo e suono.
- **Sezioni**: una scheda per sezione, con il nome e "×2" toccabile per ripetere.
  - Battute in griglia: 2 per riga a 360 px, 4 sul tablet.
  - Ogni battuta mostra il nome dell'accordo (o i due a metà), la fila di frecce ↓↑ del ritmo in piccolo e il numero della battuta.
  - In fondo alla sezione: "+ Battuta".
- **"+ Sezione"** (Intro, Strofa, Ritornello, Ponte, Finale o un nome libero) e "Ordine" (lista trascinabile con ×N).
- **Barra in basso**: Play/Pausa (principale), Tempo %, Loop sezione, Metronomo, Annulla.
- **In play**: la battuta corrente è evidenziata, la casella corrente si accende sotto l'accordo, e il foglio scorre con anticipo.

- [ ] **e2e** (servito via HTTP):
  - crea un brano da una scheda con Am, F, C, G: si apre con la Strofa di 4 battute e Play suona subito;
  - le note programmate in una battuta di "Pop" a 100 BPM sono quelle attese (intercetta `engine.play`), con lo sfasamento totale ≤ 25 ms (revisione 4);
  - ×2 e loop senza pennate doppie o perse (revisione 5);
  - una battuta vuota non rompe nulla (revisione 3);
  - nessuno scorrimento orizzontale a 320 px;
  - 50% di velocità.
- [ ] **Implementa**, guarda gli screenshot a 360, SE e tablet, in chiaro e scuro, poi **commit**.

### Compito 5: foglio della battuta e del ritmo (`src/ui/rhythmsheet.js`)
**Interfacce:** produce `openBarSheet({ song, sectionIndex, barIndex, onChange })`, aperto dal tocco su una battuta del compito 4.

**Foglio dal basso:**
1. **"Accordo"**:
   - chip grandi con nome e mini diagramma, presi dalla tavolozza;
   - "+ altro accordo" apre la ricerca dei pronti o il disegno sul manico (riusa i fogli del round 17–18) e aggiunge l'accordo alla tavolozza;
   - "Dividi a metà": 2 accordi nella battuta.
2. **"Ritmo"**:
   - riga di preset scorrevole in orizzontale **dentro il foglio**, ognuno con il nome e l'anteprima ↓↑ in piccolo; in cima, "I miei ritmi" salvati;
   - **griglia** con le caselle grandi (≥ 40 px, numerate 1 e 2 3 e 4 e…); ogni tocco cicla ↓ → ↑ → pausa → × → ↓;
   - "Svuota" (parti da zero) e "Salva questo ritmo…" (nome).
3. **Azioni rapide**: "Copia nella battuta dopo", "Usa per tutta la sezione".
4. **Anteprima**:
   - ogni scelta (chip, preset, casella) suona subito la battuta una volta al BPM del brano;
   - un pulsante ▶ ripete la battuta in loop finché il foglio è aperto.
5. **"Fatto"** chiude. Tutto è salvato da subito, e Annulla resta disponibile.

- [ ] **e2e**:
  - tocco su una battuta → cambia l'accordo in F → scegli "Ballata" → modifica la casella 4 in × → "Usa per tutta la sezione"; le battute della sezione mostrano le stesse frecce;
  - salva un ritmo "Mio" e riusalo in un'altra sezione;
  - "Svuota" lascia 8 pause;
  - griglia in sedicesimi;
  - 6/8 con 2 gruppi da 3 ben visibili.
- [ ] **Implementa** e poi **commit.**

### Compito 6: dalla scheda al brano, rifinitura e report
- Nella scheda (round 17–19): pulsante **"Crea brano"** nel menu o nella barra. Crea il brano proprio dalla scheda e lo apre.
- **Prova "da utente"** come e2e su SE, 13 e Pixel 7 con gesti touch. Conta tocchi e tempo per:
  1. creare un brano dalla scheda e premere Play;
  2. mettere "Ritornello" ×2 con 4 battute e un ritmo diverso;
  3. disegnare un ritmo da zero e salvarlo;
  4. passare a 3/4 e annullare.

  Correggi tutto ciò che non è immediato: più di 2 tocchi per ascoltare, testi poco chiari, pulsanti piccoli.
- `npm test` e gli e2e dei round 14–19: tab, canzoni e schede non cambiano, salvo lo sfasamento delle pennate, che è voluto.
- `docs/reports/round-20-impl.md` con:
  - le misure (sfasamento, note per battuta, tocchi e tempi);
  - gli screenshot descritti;
  - i percorsi assoluti dei WAV;
  - cosa provare sul telefono;
  - le decisioni, riportate anche in `docs/DECISIONS.md`.
