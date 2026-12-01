# Round 19 — Implementatore: capo e nomi degli accordi esatti, grandezza delle carte, pulsante ▶, suono più legato

Leggi `CLAUDE.md`, **`docs/rounds/backlog-utente.md`** (note 1–5 dell'utente, con l'analisi dello screenshot del coordinatore), lo spec `docs/superpowers/specs/2026-12-01-chord-sheets-design.md`, `docs/DECISIONS.md` (sezioni "Round 17"–"Round 18") e il codice di `src/sheet.js`, `src/chordrec.js`, `src/ui/fretboard.js`, `src/ui/sheetview.js`, `src/diagram.js`, `src/samplevoice.js` e `src/samples.js`.

Ordine e priorità: **1 e 2 prima di tutto** (l'utente dice "molto importante"), poi 3 e 4, poi 5 con un limite di tempo.

## 1. Una sola convenzione per il capo (note 1 e 2a)
Bug confermato dallo screenshot. Con il capo 9:
- le dita finiscono salvate o mostrate in tasti **assoluti** (il diagramma parte da "10");
- il nome è calcolato con le corde vuote senza capo e i tasti assoluti, così una forma di C/E diventa "A7/E";
- nel manico il capo resta in cima invece di stare al 9° tasto.

Da fare:
- **Convenzione unica, scritta in `DECISIONS.md`**. Nel modello `frets` sono **relativi al capo** (0 = corda vuota = capo), come nelle tab. Migra i dati già salvati: le schede esistenti con dita assolute vanno riconosciute e convertite. Scrivi la regola di riconoscimento e mettila in un test.
- **Editor del manico** (nota 1): il manico è disegnato in **tasti reali**, da 0 a 15 o più.
  - Il **capo è una barra al tasto N**, e la zona sopra il capo è spenta e non toccabile.
  - Un tocco al tasto reale T con capo N salva `T − N`.
  - I numeri dei tasti a lato sono quelli reali.
  - Al cambio del capo le dita restano nella **stessa forma**: si spostano con il capo.
- **Diagramma della carta**: è la forma relativa al capo, con l'indicazione "capo N" sopra o accanto. Per un accordo che parte oltre il 1° tasto dal capo, il numero di tasto è relativo al capo, come nelle tab. Va detto in modo chiaro nel diagramma.
- **Nome e suono**:
  - il **nome principale** è l'accordo **che suona davvero**: corde vuote + capo + tasto relativo;
  - sotto, piccolo, "forma di C". Senza capo c'è un solo nome;
  - il suono usa le stesse altezze del nome.
- **Test** (unità + e2e), con capo 0, 2, 5, 9 e 12 e le forme dello screenshot:

  | forma relativa | capo 0 | capo 9 |
  |---|---|---|
  | `0 3 2 0 1 0` | C/E | suona A/C# (forma di C/E) |
  | `0 0 2 0 1 0` | Am7/E | F#m7/C# |
  | `0 0 3 2 1 0` | Fmaj7/E | Dmaj7/C# |
  | `0 2 0 0 1 0` | Cmaj9/E (o il nome scelto dal punto 2) | — |

  - Il diagramma con capo 9 non mostra "10" se la forma è al 1° tasto dal capo.
  - Il manico disegna il capo al 9° tasto.

## 2. Riconoscitore di accordi completo (nota 2b)
- Nessun "?" per **2 o più note distinte**:
  - due note: nome dell'intervallo, oppure "5" per la quinta giusta (per esempio "E5", "C (terza)" o la convenzione che scegli, documentata);
  - tre o più note: sempre un nome.
- Copertura minima:
  - triadi maggiori, minori, dim e aug; sus2 e sus4; 5;
  - 6, m6, 6/9, m6/9;
  - 7, maj7, m7, m(maj7), dim7, m7b5, 7sus4, 7sus2;
  - 9, maj9, m9, add9, madd9, 7#9, 7b9;
  - 11, m11, add11, maj7#11, 7#11;
  - 13, maj13, m13, 7b13;
  - 7b5, 7#5, aug7;
  - accordi senza quinta; senza terza solo se è un sus o un power chord;
  - slash e rivolti con il basso indicato ("/E").
- **Scelta del nome**: un punteggio che preferisce, nell'ordine:
  1. la radice nel basso;
  2. meno note "fuori" dall'accordo;
  3. il nome più semplice e comune, con penalità per le estensioni e le alterazioni.

  Ispirati ai riconoscitori pubblici (per esempio le tabelle di tonal/Tonal.js o di music21: **rileggi, non copiare codice**). Mantieni coerenza con i nomi del dizionario `chords-db`.
- Test con **almeno 120 voicing noti** (forme aperte, barré di forma E/A/C/G/D, jazz, power chord, slash) scritti a mano con il nome atteso. Lo stesso riconoscitore deve dare il nome giusto alle forme pronte del dizionario: verifica tutte le forme di `getChordShapes` sulle 12 radici e sulle qualità supportate.
- Lo usano la scheda, le tab (accordi riconosciuti del round 15) e ovunque si dia un nome dalle note.

## 3. Grandezza delle carte (nota 3)
- Nella scheda, controllo **− / +** (pulsanti ≥ 44 px nell'intestazione o nel menu) per **2, 3, 4, 5, 6 carte per riga** sul telefono, e di più sul tablet. Il valore è salvato per scheda.
- Nelle carte piccole il nome resta leggibile (≥ 12 px) e il ⋯ resta toccabile: diventa un'area più grande su tutta la riga del nome se serve. Le dita nei diagrammi piccoli diventano solo pallini senza numero sotto una soglia di grandezza.
- Facoltativo, se semplice e solido: pizzico con due dita sulla griglia.

## 4. Pulsante ▶ sulla carta (nota 4)
Un pulsante ▶ ben visibile su ogni carta, che suona l'accordo; il tocco sulla carta continua a suonare. In carte piccole il ▶ resta ≥ 32 px con un'area di tocco ≥ 44 px. **Non** aggiungere "suona tutte di fila": è per un round futuro, dopo il controllo delle pennate.

## 5. Suono più naturale e legato (nota 5, al massimo ~25% del round)
L'utente sente note "a sé stanti". Prova, in quest'ordine, e tieni solo ciò che migliora in modo misurabile:
1. **Le corde continuano a suonare** finché non le smorza una nuova nota sulla stessa corda, o la mano dopo un tempo lungo. Niente tagli prematuri: verifica i rilasci attuali.
2. **Bus comune**: riverbero di stanza (risposta sintetica breve, 0,8–1,2 s, mix basso) e un leggero filtro "corpo" condivisi, così le note si fondono.
3. **Risonanza per simpatia**: le corde vuote risuonano piano quando suonano altre note della loro famiglia armonica.
4. **Legato sulla stessa corda**: dissolvenza incrociata di 20–40 ms invece di un taglio netto.
5. Facoltativo: rumore di dita e corde molto basso fra due accordi.

Misure: la sovrapposizione media delle note (deve crescere) e l'energia nei tagli (deve calare). Rendi di nuovo i WAV del round 16 (stesso riff e accordo inventati) **prima e dopo** in `test-artifacts/round-19/`. Se non migliora, lascia com'era e scrivilo.

## Consegna
- Commit piccoli, `npm test` verde, niente push.
- e2e `test/e2e/round19.cjs`: capo sul manico, nomi con capo, carte da 2 a 6 per riga, ▶.
- Rilancia `round17.cjs`, `round18.cjs` e gli e2e del tester del round 17.
- `docs/reports/round-19-impl.md` con:
  - la tabella dei nomi (con capo 0 e 9) per le forme dello screenshot;
  - la copertura del riconoscitore (numero di voicing, casi dubbi);
  - le misure del suono;
  - i percorsi assoluti dei WAV;
  - le decisioni, riportate anche in `DECISIONS.md`;
  - una risposta finale di 15 righe al massimo.
