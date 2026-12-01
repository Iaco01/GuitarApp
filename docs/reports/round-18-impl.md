# Round 18 — report dell'implementatore (rifiniture delle schede accordi)

Tutti gli otto punti sono fatti. Test unitari in `test/round18-search.test.js` (il `todo` del tester è ora un test normale, spostato da `test/regression/`), e2e in `test/e2e/round18.cjs` (SE, 360 e 320 px, tocchi veri). `npm test` 414/414 verdi. Screenshot in `test-artifacts/round-18/` (non versionati), guardati: ricerca "zzz" e "F", manico con secondo barré e avviso, scheda.

1. **Titolo**: al focus/tocco il testo è tutto selezionato; Invio o tocco fuori conferma, Esc annulla. (Facoltativi non fatti: matita, scheda nuova già in modifica.) Test T1/T1b/T1c.
2. **Manico fermo**: causa trovata, oltre all'altezza variabile: la classe `.fb-name.empty` ereditava il margine di 24 px del blocco generico `.empty`. Ora la classe è `unnamed`, la testata `.fb-top` ha altezza fissa, la riga "suona …" / "Usa il nome automatico" ha altezza fissa (44 px) ed è sempre presente. Misura: 0 px di spostamento su 10 stati (tocchi, "?", undo, modifica del nome, nome automatico). Resta uno spostamento una tantum quando si cambia il capo (la fascia passa da 8 a 30 px): non è disegno, lasciato così. T2.
3. **Secondo barré**: `setBarre` sostituisce il precedente e le sue note fuori dal nuovo (o più alte) restano dita singole; avviso "Barré spostato · Annulla" per 4 s nel manico (l'Annulla riporta il primo barré). Unit + T3/T3b/T3c. Nota: se il nuovo barré non può esistere (nessuna corda al suo tasto) il gesto viene ignorato, come prima.
4. **Suono**: etichette corte (campo `short` in `SOUND_LIST`: Classica, Acustica, Elettrica, Crunch), usate solo nella scheda; il resto dell'app tiene le etichette lunghe. T4 (misura che il testo entra).
5. **Ricerca**: messaggio a tutta larghezza con 3 chip di accordi vicini (`nearbyChords`); "sus" → Dsus4, Asus4, Esus4, Csus4, Gsus4, Dsus2…; A#, D#, G#, Gb aggiunti alle radici (chip e forme); "AM" = "Am". Unit + T5a–d.
6. **Barré nel diagramma** (`src/diagram.js`, condiviso con canzoni e tab): la barra va da corda a corda, senza sporgere; i pallini sotto la barra non vengono più disegnati e il numero 1 sta al centro della barra. Una barra di una sola corda resta un pallino. Test unitario e T6; i test dei diagrammi esistenti restano verdi.
7. **Corde**: sul manico "Mi La Re Sol Si Mi", uguali alle etichette di accessibilità. L'impostazione per la notazione inglese non esiste nell'app, quindi solo italiana. T7.
8. **Trascinamento**: velocità proporzionale al quadrato della profondità nella fascia di 110 px dal bordo, massimo 600 px/s. Misurato: 566 px/s al bordo, 124 px/s a 60 px dal bordo. T8.

Extra: a 320 px "Fatto" andava a capo (icone nei pulsanti): sotto i 340 px le icone sono nascoste e i pulsanti non vanno a capo.

## Regressione
`npm test` verde; e2e `round18`, `round17`, `round17-user` e `round17-tester-{trial,gestures,gestures2,diag,board,sheet,more,lib,lib2}` senza FAIL. Nessun server o browser lasciato in esecuzione. Nessun file di `test/fixtures/local/` toccato.

## Da guardare sul telefono vero
Selezione del titolo con la tastiera di sistema (iOS può comportarsi diversamente da Chromium), velocità dello scorrimento col dito, leggibilità del numero al centro della barra.
