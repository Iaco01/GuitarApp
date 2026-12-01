# Pennate e brani propri — design

## Intento
L'utente vuole due cose:
- **pennate credibili**: le corde di un accordo partono "insieme", non come un arpeggio;
- **costruire un brano suo** partendo dagli accordi di una scheda, decidendo ritmo e pennate battuta per battuta, e sentirlo suonare a tempo.

Requisito trasversale, ripetuto due volte dall'utente: **l'interfaccia deve essere sempre facile da usare e capibile**.

## Decisioni dell'utente
- La direzione ↓↑ disegnata nella tab va bene così.
- Da migliorare, tutti insieme:
  - il ritmo della pennata synth;
  - lo sfasamento fra le corde, che deve essere "insieme";
  - la mancanza di ritmi nei brani ad accordi;
  - il disegno delle pennate.
- **Ritmo di una battuta**: ritmi pronti + griglia per ritoccarli + possibilità di partire da zero.
- **Struttura**: sezioni ripetibili. Si può anche fare una sola fila di battute e ripeterla.
- **Dove**: nuovo brano in libreria, creato usando uno schema di accordi, cioè una scheda. **La homepage divide le due sezioni**: Brani e Schede accordi.
- **Tempi**: 4/4, 3/4, 6/8.

## Obiettivi
1. **Pennate "insieme"**, nel motore a campioni e quindi in tab e brani:
   - sfasamento totale da 12 a 25 ms secondo la velocità;
   - ↓ dal basso all'alto, ↑ dalle corde acute alle basse, più leggera e con meno corde basse;
   - accento sui tempi forti;
   - × = colpo stoppato percussivo, breve, con le corde smorzate.
2. **Homepage divisa**: sezione "Brani" (canzoni, tab, brani propri) e sezione "Schede accordi", ognuna con il suo pulsante "+". Si può comprimere ciascuna sezione.
3. **Brano proprio** (`kind: 'own'`):
   - **creazione**: "Crea brano" dalla scheda, oppure "+ Nuovo brano" in libreria scegliendo una scheda o "accordi pronti";
   - **impostazioni**: titolo, BPM, tempo (4/4, 3/4, 6/8), capo, suono;
   - **tavolozza degli accordi**: copia della scheda, con la possibilità di aggiungere accordi pronti o disegnati;
   - **sezioni con battute**: ogni battuta ha 1 accordo, oppure 2 divisi a metà, e un ritmo;
   - **ordine**: lista delle sezioni con ×N. La modalità semplice è una sola sezione con ×N;
   - **ritmo**:
     - preset per tempo musicale;
     - griglia di 8 caselle in 4/4, 6 in 3/4 e 6 in 6/8 (3 + 3), oppure in sedicesimi (16 / 12 / 12) a scelta;
     - ogni casella vale ↓, ↑, pausa o ×;
     - "parti da zero" = griglia vuota;
     - un ritmo creato si salva con un nome e si riusa nel brano.
   - **play**:
     - la synth suona le pennate dell'accordo della battuta;
     - battuta e casella correnti accese;
     - metronomo facoltativo, velocità del round 13, loop di sezione;
     - scorrimento automatico.

## Principi di UI (requisito)
- Ogni schermata ha **un'azione principale evidente** e al massimo 3 controlli visibili per riga. Le opzioni secondarie stanno in un foglio "Altro".
- **Modificare una battuta = toccarla.** Si apre un foglio dal basso con due righe:
  - "Accordo": chip grandi della tavolozza;
  - "Ritmo": preset con un'anteprima ↓↑ e la griglia.

  Le modifiche si vedono e si sentono subito; "Fatto" chiude.
- **Gesti rapidi**:
  - "Copia nella battuta dopo" (un tocco);
  - "Applica questo ritmo a tutta la sezione";
  - pressione lunga sulla battuta: duplica, elimina, sposta.
- **Anteprima sonora** a ogni scelta (preset, casella cambiata, accordo).
- **Salvataggio automatico** e Annulla, come nelle schede. Nessuna finestra di conferma.
- **Primo avvio guidato**:
  - un brano nuovo parte già con una sezione "Strofa" di 4 battute;
  - gli accordi sono i primi 4 della scheda;
  - il ritmo è il preset più comune del tempo scelto.

  L'utente può premere Play subito.
- Testi in italiano semplice: "Ritmo", "Accordo", "Ripeti ×2", niente gergo tecnico.
- Bersagli ≥ 44 px, nessuno scorrimento orizzontale della pagina a 320–430 px.

## Non obiettivi
Testo cantato e parole sotto le battute; melodie e note singole (ci sono già le tab); esportazione in file audio; import da Ultimate Guitar (vedi `docs/idee-future.md`).

## Approcci considerati
- **Scelto**: brano nuovo in libreria + sezioni + ritmi pronti/griglia, come deciso dall'utente.
- Scartati: tutto dentro la scheda (la scheda diventerebbe troppo lunga); solo una griglia libera senza preset (meno immediato per chi non conosce i ritmi).

## Lasciato all'implementatore
- L'elenco esatto dei preset (8–10 per il 4/4, 4–5 per il 3/4 e il 6/8), con nomi italiani chiari.
- Il modello dati esatto con migrazione.
- La grafica della griglia e delle frecce, nello stile dell'app (vedi la tab SVG del round 15).
