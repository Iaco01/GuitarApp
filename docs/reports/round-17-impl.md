# Round 17 — rapporto dell'implementatore: schede accordi

## Cosa c'è
- `src/sheet.js` (puro): modello, `toggleDot`/`toggleOpen`/`setBarre`/`clearBarre`, nomi (`chordNames`, `chordLabel`), accordi pronti (`presetChords`, `chordSuggestions`), `strumPlan`, operazioni sulla scheda. `model.js` accetta `kind: 'sheet'`.
- Libreria: «+ Nuova scheda accordi», righe «▦ Scheda accordi · N accordi · capo N°», backup/import (`libio.js`, `storage.js`).
- `ui/sheetview.js` (scheda), `ui/fretboard.js` (manico), `ui/sheetaudio.js` (suono), rotta `#/sheet/<id>`.
- Test: `test/sheet.test.js`, `test/sheet-library.test.js` (`npm test` verde, 408), e2e `test/e2e/round17.cjs` (scheda + manico, SE e 360) e `test/e2e/round17-user.cjs` (prova da utente + altri layout).
- Commit: il compito 3 e il 4 sono in un solo commit (la scheda importa il manico, la build non regge uno senza l'altro).

## Prova da utente (SE e iPhone 13, 700 ms per tocco simulati)
| Compito | Tocchi | Tempo simulato |
|---|---|---|
| 1. nuova scheda + Am, F, C, G pronti | 13 (1 + 4×3) | ~10 s |
| 2. Em7 da zero (+ Accordo, Disegna, un dito su La al 2°) | 4 | ~3 s |
| 3. capo 2 e suonare i 4 accordi | 6 | ~4,6 s |
| 4. spostare Am in fondo (pressione lunga + trascinamento) | 1 gesto | ~2 s |
| 5. uscire e rientrare | 2 | ~1,5 s |
Un accordo pronto = 3 tocchi (limite dello spec). Un C da zero = 3 dita + 1 × = 4 tocchi (~1 s con pause di 250 ms nel test). Entro i limiti degli anti-obiettivi.

## Screenshot guardati (`test-artifacts/round-17/`, non versionati)
- Scheda a 2 colonne con diagrammi grandi, nome grande, «suona Bm» in blu: si legge subito. A 320 il selettore del suono va a capo (accettato). Tablet: 5 carte per riga.
- Foglio «+ Accordo»: i 12 accordi comuni sono bottoni, non serve scrivere. Ho tolto 4 accordi dalla lista iniziale e ridotto i bottoni per stare in 2 righe e mezza.
- Manico: pallini con numero, barra del barré, barra «Capo 3° tasto» blu, ○/× e lettere delle corde sticky in alto. Tema scuro leggibile.
- Corretto dopo gli screenshot: diagrammi tagliati sopra (spazio vuoto), pulsanti della libreria su tre righe, numeri delle dita tutti «1», aiuto su 3 righe, **manico in orizzontale quasi invisibile** (ora controlli a sinistra e manico a destra).
- Bug trovati dai test e corretti: click di un tocco ridiretto alle ○/× (vedi DECISIONS), trascinamento che si fermava dopo un solo scambio.

## Da controllare sul telefono (non verificabile qui)
1. Il suono: campioni caricati al primo tocco, nessun ritardo fastidioso, volume ragionevole, la pennata di 12 ms suona naturale.
2. Il barré con il dito vero: la soglia di 10 px e la distinzione barré/scorrimento su Firefox Android e Safari iOS (qui solo Chromium con tocco reale via CDP).
3. La pressione lunga (400 ms) per riordinare: non deve scattare mentre si scorre; la vibrazione breve.
4. Il tasto Indietro di Android dal manico: deve chiudere il manico e restare sulla scheda.
5. Le caselle del manico a 360 px (50 × 44) sono comode? Se serve si alza `--row`.
6. Accordi pronti: le posizioni alternative e i nomi (es. «Am» barré al 5°).

## Limiti
- Accordatura solo standard (campo `tuning` nel modello). Un solo barré per accordo. Nessuna pagina di crediti nuova (usa i campioni del round 16).
