# Round 17 — Tester: schede accordi

Leggi `CLAUDE.md`, lo spec `docs/superpowers/specs/2026-12-01-chord-sheets-design.md` (soprattutto gli **anti-obiettivi** e i **principi di usabilità**), il piano `docs/rounds/round-17-impl.md`, il report `docs/reports/round-17-impl.md` e `docs/DECISIONS.md` (sezione "Round 17").

Regole:
- non toccare `src/`, `scripts/` né i test esistenti;
- i tuoi file vanno in `test/e2e/round17-tester-*` e `test/regression/` (con `todo`);
- screenshot in `test-artifacts/round-17-test/`, e vanno guardati con occhio critico;
- nessun contenuto dei file in `test/fixtures/local/`;
- niente push.

Per l'utente la priorità è che sia **semplice e immediato**. Prova come un chitarrista che apre l'app per la prima volta, **senza leggere il codice prima**.

## A. Prova da utente "a freddo" (prima di tutto)
Usa SE, 13 e un profilo Android (Pixel 7) con `hasTouch`, con gesti touch veri: `touchscreen.tap` e trascinamenti con eventi touch o pointer, non `click()` sui selettori.
1. Dalla libreria crea una scheda "Strofa" con Am, F, C e G pronti.
2. Disegna da zero un **Dsus4** e un **barré di Si minore al 2° tasto** (forma A minore).
3. Metti il capo a 3: i nomi "suona …" sono giusti?
4. Riordina le carte: G al primo posto.
5. Elimina un accordo, poi Annulla.
6. Esci con Indietro del browser a metà di una modifica sul manico, poi rientra.

Per ognuno dei compiti annota:
- i tocchi;
- il tempo (700 ms per tocco);
- dove hai esitato;
- testi poco chiari;
- bersagli piccoli;
- risposte mancanti, cioè un tocco che non fa niente di visibile o udibile.

Confronta con gli anti-obiettivi: un accordo pronto con più di 3 tocchi, uno semplice disegnato in più di 30 s.

## B. Manico: gesti e casi limite
- **Trascinamento per il barré e scorrimento verticale.** Prova diagonali di 20–40°, trascinamenti brevi (8–15 px), un trascinamento che parte da un dito esistente, un barré su sole 2 corde e un barré che scavalca dita già messe. Cerca dita o barré creati per errore mentre scorri.
- Una nota per corda; il ciclo del dito 1→4 e poi via; ○/× sulle corde con un dito.
- Tasti alti (12–15) con capo 12: il diagramma mostra il tasto di partenza giusto, il suono non si rompe e il nome resta sensato.
- Accordi strani: tutte le corde mute, una nota sola, un cluster non riconoscibile. Il nome deve essere "?", deve essere modificabile a mano e niente deve rompersi.
- Annulla ripetuto fino all'inizio; reload a metà; doppio tocco veloce.

## C. Scheda
- Griglia a 320, 360, SE, 13, 13 orizzontale e tablet, in chiaro e scuro: niente tagli. Nota: il selettore del suono sembra troncato ("Elettrica puli…") a 360.
- Riordino con pressione lunga anche quando la pagina scorre (molte carte); il tocco sulla carta suona e non avvia il trascinamento.
- Ricerca degli accordi pronti: maiuscole e minuscole, "Bb" e "A#", "Am7", "sus", nomi inesistenti (messaggio chiaro).
- Backup ed export/import con 2 schede; eliminazione della scheda dalla libreria.
- Suono: ogni tocco su una carta programma le note giuste (intercetta `engine.play`), anche con il capo.

## D. Regressione
`npm test` e gli e2e dei round 14–17. Le canzoni ad accordi e le tab non devono cambiare.

## Report: `docs/reports/round-17-test.md`
Formato dei round precedenti, bug numerati con gravità. Metti una sezione **"Usabilità"** in cima, con la tabella dei compiti di A e le esitazioni, e una sezione "Cosa deve controllare l'utente sul telefono" di 5 righe al massimo. Risposta finale di 15 righe al massimo.
