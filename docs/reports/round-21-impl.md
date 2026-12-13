# Round 21 — Report dell'implementatore: parti nelle schede accordi

## Fatto (un commit per compito)
1. **Modello puro** (`src/sheet.js`, `src/model.js`): `sheet.parts`, migrazione a una parte senza nome, `addPart`, `renamePart`, `removePart`, `movePart`, `duplicatePart`, `moveChordToPart`, `copyChordToPart`, `partOfChord`, `sheetParts`, `setPartCollapsed`, `addChord(song, chord, { partId, index })` (e `addChordWithId`). Test a proprietà: 200 operazioni casuali con seme fisso, nessun accordo orfano o doppio, lista piatta sempre uguale alle parti in fila.
2. **«Crea brano»** (`src/own.js`): una sezione per parte con accordi. Test: Strofa (Am F C G) + Ritornello (C G) → 2 sezioni da 4 battute (C G C G), ordine ×1 ciascuna, tavolozza di 6 accordi copiati.
3. **Bug del capo** (priorità alta, commit a parte): vedi sotto.
4. **UI** (`src/ui/sheetview.js`, `src/ui/fretboard.js`, `src/styles.css`): intestazioni richiudibili, riga di salto sticky, «+ Parte» con nomi suggeriti, rinomina con testo selezionato, menu ⋯ della parte, trascinamento fra parti, «Sposta in… / Copia in…», «+ Accordo in <parte>», Annulla per ogni operazione, stato chiuso salvato. Test di libreria: le parti sopravvivono a esportazione e importazione, una vecchia esportazione si migra.
5. **e2e** `test/e2e/round21.cjs` (SE, 360, iPhone 13, gesti touch via CDP) e `test/e2e/round21-mute.cjs`.

## Bug «con il capo non riesco a mutare una corda»
- **Non riprodotto.** `round21-mute.cjs`: SE, 360 e SE orizzontale, capo 0/1/3/9/12, capo messo prima della scheda o dentro l'editor, manico scorso a mano, tema chiaro e scuro (su SE); × poi ○ su tutte le 6 corde con tocchi veri sulle coordinate della riga; più un tocco con deriva del dito (7 px). Tutto passa, anche prima della correzione; la riga è alta 58 px (≥ 44) e in vista.
- Ipotesi del coordinatore verificate: la zona spenta e la barra hanno `pointer-events: none`, il `pointerdown` della tavola non riceve i tocchi della riga (è sticky sopra la tavola).
- **Correzioni di prudenza** (la causa più plausibile sul telefono vero è un dito che si sposta e avvia lo scorrimento, che annulla il tocco): `touch-action: none` sulla riga ○/×; `showCapo` ripete lo `scrollTop` dopo il layout. La riga resta sticky in cima e il manico scorre fino a mettere la barra del capo subito sotto.
- **Da provare sul telefono vero**, con capo 3, 9 e 12: se il difetto resta, dire su quale telefono e se il tocco «non fa niente» o muta un'altra corda.

## Misure
- **Prova da utente** (Strofa con Am F C G, poi «+ Parte» → Ritornello, poi C G; SE, 360 e 13): **20 tocchi** partendo dalla scheda vuota già aperta (21 con «+ Nuova scheda»). Ogni accordo pronto costa 3 tocchi (apri, nome, forma). Per scendere sotto servirebbe che il foglio degli accordi restasse aperto dopo ogni scelta: non fatto per non cambiare il comportamento del round 17.
- Nessuno scorrimento orizzontale della pagina (controllato nell'e2e), bersagli ≥ 44 px (salto 44, titolo 44, ▾ 44, ⋯ 44, nomi suggeriti 48).
- `npm test` verde ad ogni commit.

## Screenshot guardati (test-artifacts/round-21/, ignorata da git)
- `old-sheet-*`: una vecchia scheda come prima, più il pulsante tratteggiato «+ Parte» sotto le carte (unica differenza).
- `parts-*`, `two-parts-SE`: riga di salto in cima («Strofa · Ritornello», quella in vista piena), titoli grandi con ▾ e ⋯, carta tratteggiata «+ Accordo» in fondo a ogni parte, barra in basso «+ Accordo / in Ritornello».
- `dragged-*`: F trascinata dalla Strofa al Ritornello, toast «Spostato in Ritornello» con Annulla.
- `collapsed-*`: parte chiusa con «4 accordi» a destra del titolo, dopo il ricaricamento.
- `panel-addpart-SE`, `partmenu-SE`, `chordmenu-SE`: i fogli.
- `own-*`: la schermata del brano creato.
- Difetto visto e corretto con gli screenshot: l'etichetta della barra andava a capo lettera per lettera («Accord / o in / Ritornel / lo»): ora due righe, la seconda si accorcia con «…».

## Bug trovati per strada
- L'accordo aggiunto dalla barra finiva nella parte sbagliata: lo scorrimento che seguiva cambiava la «parte in vista». Ora un tocco vale 1,8 s.
- Rinomina: il `select()` ritardato cancellava i primi caratteri se si scriveva subito (visto solo su SE nell'e2e, perché veloce): ora seleziona solo se il testo è invariato.

## Da provare sul telefono
1. Scheda vecchia: si apre come prima. 2. Crea Strofa e Ritornello, aggiungi accordi dalla barra e controlla il «in …». 3. Trascina un accordo da una parte all'altra con la pressione lunga, anche su una parte chiusa. 4. Richiudi, ricarica. 5. «Crea brano». 6. Il bug del capo (sopra).

## Non fatto / dubbi
- «+ Parte» sta sotto le carte, non in un menu della scheda (la scheda non ha un menu).
- Il salto non riapre una parte chiusa.
- Il trascinamento di un'intera parte non c'è: si usa «Sposta su / giù» nel ⋯.
