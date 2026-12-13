# Round 21 — Implementatore: schede interne nelle schede accordi

Leggi `CLAUDE.md`, lo spec `docs/superpowers/specs/2026-12-01-chord-sheets-design.md` (principi di usabilità) e `docs/superpowers/specs/2026-12-01-strums-and-own-songs-design.md`, `docs/DECISIONS.md` (sezioni "Round 17"–"Round 20") e il codice di `src/sheet.js`, `src/own.js`, `src/ui/sheetview.js`, `src/model.js` e `src/libio.js`.

## Richiesta dell'utente
"All'interno di ogni scheda di accordi voglio avere più schede interne di accordi (tipo per strofa e ritornello)."

Decisioni dell'utente:
- **vista**: tutte le schede interne una sotto l'altra, ognuna con il suo titolo, richiudibile, con in cima dei pulsanti per saltare a una di esse;
- **"Crea brano"**: le schede interne diventano le **sezioni** del brano.

Requisito costante: **UI semplice e capibile**.

## Design (decisioni del coordinatore, correggibili)
- **Nome in UI**: "parte" ("+ Parte", "Rinomina parte"). Suggerimenti di nome con un tocco: Intro, Strofa, Pre-ritornello, Ritornello, Bridge, Finale, oppure nome libero.
- **Modello**: `song.sheet.parts = [{ id, name, chordIds: string[], collapsed?: boolean }]`. Gli accordi restano in `song.sheet.chords`, ciascuno appartiene a **una** parte.
  - Lo stesso accordo in due parti è una **copia** ("Copia in…").
  - Il capo resta **unico per tutta la scheda**: una sola chitarra.
- **Migrazione**: una scheda esistente riceve una sola parte, senza nome, con tutti i suoi accordi. **Con una sola parte senza nome la scheda appare esattamente come oggi**: niente intestazioni, niente pulsanti di salto.
- **Vista con 2 o più parti**:
  - **intestazione della parte**: nome grande (toccalo per rinominarlo, con il testo tutto selezionato), ▾/▸ per richiudere, ⋯ con Rinomina, Duplica, Sposta su, Sposta giù, Elimina (con "Annulla", senza conferma);
  - **carte**: sotto ogni intestazione, nella griglia con la grandezza scelta del round 19; la carta tratteggiata "+ Accordo" in fondo a ogni parte aggiunge l'accordo **in quella parte**;
  - **pulsanti di salto** in cima, a scorrimento orizzontale dentro la loro riga: "Strofa · Ritornello · Bridge"; un tocco porta alla parte, e quella visibile è evidenziata;
  - **"+ Parte"** dopo l'ultima parte e nel menu della scheda.
- **Spostare accordi tra parti**:
  - trascinamento della carta, con la pressione lunga del round 17, anche **dentro un'altra parte**;
  - in alternativa, nel menu ⋯ della carta: "Sposta in…" e "Copia in…" con l'elenco delle parti.
- **Barra in basso**: "+ Accordo" aggiunge nella parte **visibile in quel momento**, o nell'ultima toccata. L'etichetta lo dice: "+ Accordo in Strofa".
- **"Crea brano"** (`createOwnSong` in `own.js`):
  - ogni parte con almeno un accordo diventa una **sezione** con lo stesso nome (senza nome: "Strofa");
  - una battuta per accordo, nell'ordine; le parti con 1–3 accordi ripetono gli accordi fino ad arrivare a 4 battute;
  - il ritmo è il preset più comune del tempo;
  - l'ordine è quello delle parti, ×1;
  - la tavolozza è l'unione degli accordi, copiati.
- **Backup ed export/import** conservano le parti. Le vecchie esportazioni senza parti si importano con la migrazione.

## Compiti (test prima, un commit per compito)
1. **Modello puro** in `sheet.js` + `model.js`.
   - Funzioni: `addPart(song, name) -> { song, partId }`, `renamePart`, `removePart` (gli accordi della parte vengono rimossi insieme), `movePart(song, from, to)`, `duplicatePart`, `moveChordToPart(song, chordId, partId, index?)`, `copyChordToPart`, `partOfChord(song, chordId)`, `addChord(song, chord, { partId, index })`.
   - Migrazione con test: una vecchia scheda ha 1 parte senza nome con tutti gli accordi nell'ordine; nessun accordo resta orfano o duplicato dopo una sequenza casuale di 200 operazioni (test a proprietà con seme fisso).
2. **`own.js`**: `createOwnSong` dalla scheda con le parti, come sopra.
   - Test: scheda con Strofa (Am, F, C, G) e Ritornello (C, G) → 2 sezioni con nomi giusti, 4 battute ciascuna (C G C G), ordine [Strofa ×1, Ritornello ×1], tavolozza di 6 accordi copiati.
3. **UI** in `sheetview.js`:
   - intestazioni, salto, "+ Parte" con i nomi suggeriti;
   - trascinamento fra parti;
   - "Sposta in… / Copia in…";
   - "+ Accordo in <parte>";
   - richiudere una parte, con lo stato salvato;
   - Annulla per ogni operazione;
   - nessuno scorrimento orizzontale della pagina, bersagli ≥ 44 px, temi chiaro e scuro.
4. **e2e** `test/e2e/round21.cjs` (servito via HTTP), su SE, 360 e 13, con gesti touch:
   - una vecchia scheda si apre come prima, senza intestazioni;
   - crea "Ritornello", aggiungi due accordi pronti con "+ Accordo in Ritornello";
   - trascina un accordo dalla Strofa al Ritornello;
   - "Copia in…";
   - il salto porta alla parte giusta;
   - richiudi e ricarica;
   - elimina una parte e poi Annulla;
   - "Crea brano" → 2 sezioni con quei nomi e quegli accordi;
   - export/import.

   **Prova da utente** contando i tocchi per creare Strofa e Ritornello con 4 + 2 accordi pronti: obiettivo ≤ 20 tocchi.
5. **Report** `docs/reports/round-21-impl.md`, con le misure, gli screenshot descritti e cosa provare sul telefono. Decisioni in `docs/DECISIONS.md` (sezione "Round 21").

Regole: zero dipendenze, convenzioni dei moduli, `npm test` verde a ogni commit, commit per percorso con le righe di attribuzione abituali, niente push, nessun processo lasciato acceso.

## Aggiunta dell'utente (durante il round): con il capo non si riesce a mutare una corda
"Quando disegno e metto il capo, non riesco a selezionare per mutare una corda." Nell'editor del manico, con il capo ≥ 1, la riga ○/× non risponde ai tocchi.

Ipotesi del coordinatore, da verificare con un e2e prima di correggere:
- dal round 19 la riga ○/× è disegnata sopra la barra del capo, cioè dentro la zona spenta;
- quella zona o la tavola del manico (`board`, il cui `pointerdown` esce subito nelle righe ≤ capo) le stanno sopra e intercettano il tocco;
- in alternativa la riga resta in cima mentre il manico scorre fino al capo.

Da fare (priorità alta, prima della UI delle parti):
- **e2e che riproduce il bug**: SE e 360 con `hasTouch`, capo 0, 1, 3, 9 e 12. Tocca × su ciascuna delle 6 corde, poi ○ di nuovo; l'accordo salvato cambia ogni volta e il nome si aggiorna.
- **Correzione**: la riga ○/× sta **subito sopra la barra del capo**, sempre toccabile (≥ 44 px), sopra la zona spenta; il manico la porta in vista all'apertura e al cambio del capo. Nessun tocco sulla zona spenta deve "rubare" il tocco alla riga.
- Verifica anche nel tema scuro e in orizzontale.
