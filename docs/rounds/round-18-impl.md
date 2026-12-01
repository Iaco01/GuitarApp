# Round 18 — Implementatore: rifiniture delle schede accordi (dal test del round 17)

Leggi `CLAUDE.md`, `docs/reports/round-17-test.md` (bug 1–9 e sezione "Usabilità"), lo spec `docs/superpowers/specs/2026-12-01-chord-sheets-design.md`, `src/sheet.js`, `src/ui/sheetview.js` e `src/ui/fretboard.js`. Il round è breve e mirato: correggi, aggiungi per ogni punto un test (unità o e2e) e guarda gli screenshot.

1. **Titolo** (bug 1, media): al tocco sul titolo il testo è **tutto selezionato**, così si scrive subito il nuovo nome. Invio o tocco fuori conferma; Esc annulla. Facoltativo: la scheda nuova si apre già con il titolo in modifica.
2. **Il manico non deve saltare** (bug 2, media): la riga del nome e del "suona …" ha **altezza fissa**, sempre presente anche se vuota. Nessuno spostamento del layout durante il disegno (misuralo: 0 px).
3. **Secondo barré** (bug 3, media), deciso dal coordinatore:
   - un nuovo barré **sostituisce** il precedente;
   - le note del vecchio barré che restano sopra il nuovo barré diventano dita singole;
   - compare l'avviso "Barré spostato · Annulla" per 4 s;
   - niente cancellazioni silenziose.
4. **Selettore del suono** (bug 4): a 320–360 px non deve essere troncato. Usa etichette corte ("Classica", "Acustica", "Elettrica", "Crunch") o un'icona più nome breve.
5. **Ricerca** (bug 5–6):
   - il messaggio "Non conosco questo accordo" occupa tutta la larghezza e propone 3 accordi vicini;
   - "sus" mostra i sus2 e sus4 più comuni;
   - "A#", "Bb", "AM", "am" funzionano con le varianti, cioè le chip delle posizioni;
   - il `todo` del tester in `test/regression/round17-tester-search.test.js` diventa un test normale in `test/`.
6. **Diagramma del barré** (bug 7): la barra non esce dai bordi del diagramma (anche in `src/diagram.js`, verificando che i diagrammi delle canzoni e delle tab non cambino in peggio).
7. **Nomi delle corde** (bug 8): sul manico e nelle etichette di accessibilità usa la stessa notazione. Sul manico: "Mi La Re Sol Si Mi" (UI in italiano), con l'impostazione per la notazione inglese se esiste già, altrimenti italiana.
8. **Trascinamento al bordo** (bug 9): lo scorrimento automatico durante il trascinamento di una carta va reso proporzionale alla distanza dal bordo, con una velocità massima di circa 600 px/s.

Consegna:
- commit piccoli, `npm test` verde, niente push;
- rilancia `round17.cjs`, `round17-user.cjs` e gli e2e del tester `round17-tester-*`;
- `docs/reports/round-18-impl.md`, con una risposta finale di 15 righe al massimo.
