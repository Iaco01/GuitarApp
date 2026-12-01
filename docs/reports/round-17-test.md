# Round 17: report del tester (schede accordi)

Prova a freddo con tocchi veri (`touchscreen.tap`, eventi touch CDP) su iPhone SE, iPhone 13 e Pixel 7 con `hasTouch`; risultati identici sui tre profili. Chromium emulato: **sul telefono vero non c'è alcuna prova** (suono reale, dita grosse, tastiera di sistema).

## Usabilità

| # | Compito | Tocchi | Tempo (700 ms/tocco) | Esito |
|---|---|---|---|---|
| 1 | Scheda «Strofa» con Am, F, C, G | 16 (12 per gli accordi, 4 per il titolo) | ~15 s | ok; ogni accordo pronto = 3 tocchi (limite dello spec) |
| 2a | Dsus4 da zero (xx0233) | 8 | ~6 s | ok, nome «Dsus4» dal vivo |
| 2b | Barré di Bm al 2° tasto (x24432) | 7 (1 trascinamento) | ~6 s | ok, nome «Bm», barré disegnato giusto |
| 3 | Capo 3 | 3 | ~2 s | nomi «suona» giusti: Am→Cm, F→Ab, C→Eb, G→Bb, Dsus4→Fsus4, Bm→Dm |
| 4 | G al primo posto (menu ◀ Sposta) | 6 (2 per ogni scambio) | ~5 s | ok; con pressione lunga + trascinamento 1 gesto |
| 5 | Elimina e Annulla | 3 | ~2 s | ok (avviso con Annulla) |
| 6 | Indietro del browser a metà modifica | 1 | n/a | chiude il manico, la modifica c'è, nessun errore; reload idem |

Anti-obiettivi: accordo pronto in 3 tocchi (ok, al limite), accordo semplice in < 30 s (ok, 6 s), nessuna conferma inutile, nessun «Salva». Bersagli: tutti ≥ 44 px (celle del manico 44×53, ○/× 53×58, chip 44 px).

**Esitazioni e testi poco chiari**
1. **Titolo**: toccando «Nuova scheda» il cursore va dove si tocca, il testo non è selezionato: digitando «Strofa» ho ottenuto «Nuova schStrofaeda». Sul telefono bisogna cancellare a mano 12 lettere o fare selezione lunga (3 tocchi, contati). Il titolo non sembra nemmeno modificabile (nessuna matita). (bug 1)
2. **Tocco su un chip («Am»)**: non aggiunge, riempie la ricerca e mostra due forme (aperta e barré al 5°) con la stessa etichetta «Am»; il barré si riconosce solo dal «5». Si esita un attimo su quale scegliere.
3. **Manico che salta**: mentre si disegna, la riga del nome (con «Nome non riconosciuto: tocca per scriverlo» o «suona …») appare e scompare e sposta il manico di 20–30 px (nut a y 179, 199, 168, 199). Un secondo tocco rapido finisce su un'altra casella. (bug 2)
4. Lettere delle corde E A D G B e (inglesi) mentre le etichette per lo schermo-lettore dicono Mi La Re Sol Si Mi: incoerente per un italiano (nota, bug 8).
5. Tre percorsi per lo stesso scopo nella scheda vuota («Scegli», «Disegna», «+ Accordo»): chiaro, ma ridondante.
6. Due «Annulla» insieme sullo schermo dopo Elimina (avviso e barra): ok ma ambiguo su cosa annulla il secondo.
7. Barra Annulla/+ Accordo in orizzontale (844×390): resta una sola riga di carte visibile.

## Bug

1. **Media**: il titolo della scheda non si seleziona al tocco, rinominare costa cancellare il testo («Nuova scheda» resta in mezzo). Suggerimento: `select()` al focus e icona matita.
2. **Media**: il blocco del nome cambia altezza durante il disegno e sposta il manico di 20–30 px (provato su SE: 179 → 199 → 168 px). Riservare l'altezza fissa per due righe.
3. **Media (decisione di prodotto)**: un secondo barré cancella in silenzio le note del primo (barré al 2° su A–D, poi barré al 3° su B–e: restano solo le corde del secondo e le note del primo spariscono). Nessun avviso, solo Annulla.
4. **Bassa**: il campo del suono a 360 px è troncato («Elettrica puli»; largo 128 px). A 320 va a capo ed è intero, da SE in su è intero.
5. **Bassa**: il messaggio «Non conosco questo accordo. Prova un altro nome o disegnalo sul manico.» (ricerca «zzz», «sus») è in una colonna stretta di circa un terzo della larghezza, 7 righe. Anche «sus» da solo dà «non conosco» (nessuna scorciatoia verso Dsus4/Asus4).
6. **Bassa**: «A#» e «AM» mostrano le forme pronte ma nessun chip di variante, mentre «Bb» ne mostra 12. Test `todo` in `test/regression/round17-tester-search.test.js`.
7. **Bassa, grafica**: il barré di F (e Am al 5°) nelle carte e nelle forme pronte sporge dai bordi del diagramma (a sinistra oltre la corda Mi basso, a destra oltre la cantino).
8. **Bassa**: lettere delle corde in inglese contro nomi italiani nelle etichette di accessibilità.
9. **Info**: trascinando una carta in fondo allo schermo la pagina scorre molto in fretta (1058 px in 1,5 s); la carta è finita al posto 10 di 12, difficile da dosare.

## Manico: gesti

Matrice con tocchi CDP veri (swipe di 30 e 150 px, destra e sinistra, 0–90° dalla verticale, SE): **0–45° scorre sempre, nessun dito o barré per errore** (0 casi su 20 combinazioni); da **50° in su** il gesto è un barré e non scorre (in corrispondenza del progetto: «orizzontale = barré»). Quindi il rischio di barré involontari c'è solo per chi scorre con traiettorie quasi orizzontali. Swipe più corti di 10 px (8 px) diventano un tocco: un tremore del dito di 8 px aggiunge una nota (da progetto, ma con un pollice sudato può capitare).
- Trascinamento che parte da un dito: disegna il barré (dito sostituito); barré su 2 corde: ok; barré che scavalca dita: ok (le note diventano il barré).
- Una nota per corda ok; ciclo 1→2→3→4→via ok (il doppio tocco veloce lascia la nota con il dito 2, atteso); ○/× su corda con dito: la mette muta, di nuovo ○ (cancella la nota), poi ×.
- Capo 12 con tasti 12–15: diagramma e suono giusti (Em al capo 12 → 164,8…659,3 Hz, «suona Em»), nome sensato (Em7 per 0,2,2,12,15,0).
- Tutte mute → «?», una nota sola → «?», cluster → «?»; il nome è modificabile (campo «Nome»). Niente si rompe.
- Annulla fino all'inizio (12 passi): ok, l'accordo vuoto sparisce dalla scheda. Reload a metà: la scheda ha tutto.
- «Ascolta» su manico vuoto suona le sei corde vuote e mostra solo «Suono in caricamento…» (nessun segnale che non c'è nulla di disegnato).

## Scheda
- Griglia a 320, 360, SE, 13, 13 orizzontale e tablet, in chiaro e scuro: nessun tracimamento orizzontale, nessun testo tagliato oltre al caso del suono a 360 (bug 4). Screenshot in `test-artifacts/round-17-test/c-grid-*.png`.
- Riordino: pressione lunga + trascinamento ok (Am dal posto 0 al 3), swipe di scorrimento sulle carte non riordina e non suona, tocco su una carta suona una volta.
- Suono: ogni carta programma le note giuste, con capo 0 e 3, sulle 12 carte (frequenze controllate sulle corde vuote più i semitoni).
- Export con 2 schede: file con `kind: sheet` per entrambe; import: «2 nuovi, 0 già presenti», 12 e 1 accordi riaperti giusti. Eliminazione dalla libreria: conferma nativa («Eliminare «Nuova scheda» dalla libreria?»), senza annulla (come le altre canzoni).

## Regressione
`npm test` 408/408 verdi. E2E 14–17: vedi sotto.

E2E round14 ALL PASS, round15 nessun FAIL, round16 ALL PASS, round17 ALL PASSED, round17-user nessun FAIL. Canzoni ad accordi e tab invariate (nessun file di `src/` toccato).

## Verdetto
**Pronta per la prova sul telefono, con riserve**: il flusso principale è davvero rapido (3 tocchi per un accordo pronto, 6 s per un Dsus4, nessuna perdita di lavoro). Nessun bug alto. Da correggere prima della prova: titolo non selezionato (1) e manico che salta (2); poi la decisione sul secondo barré (3).

## Cosa deve controllare l'utente sul telefono
1. Rinominare la scheda: quanto fastidioso è cancellare «Nuova scheda»?
2. Disegnare un accordo con il pollice: il manico salta quando compare il nome? Scorrendo, vengono dita/barré per errore?
3. Barré di F e Am al 5°: la sbarra sporge dal diagramma (grafica) e sulla carta si legge bene?
4. Suono vero: i nomi con capo e il suono sono giusti, il primo tocco non è troppo lento a partire?
5. A 360 px il selettore «Elettrica puli…» è troncato; la ricerca «sus»/«A#» è chiara?

## File
`test/e2e/round17-tester-{lib,trial,gestures,gestures2,diag,board,sheet,more,lib2}.cjs`, `test/regression/round17-tester-search.test.js`; screenshot in `test-artifacts/round-17-test/` (non versionati).
