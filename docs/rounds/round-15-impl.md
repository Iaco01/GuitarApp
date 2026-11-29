# Round 15 — Implementatore: suono di chitarra vero, accordi riconosciuti nella tab, grafica della tab nuova

Leggi `CLAUDE.md`, `docs/reports/round-14-impl.md`, `docs/DECISIONS.md` (sezione "Round 14") e il codice in `src/tab.js`, `src/tablayout.js`, `src/tabplay.js`, `src/tabsynth.js`, `src/synthvoice.js`, `src/ui/tabview.js`, `src/chord.js`, `src/chords-db.js` e `src/diagram.js`.

Il feedback dell'utente sul round 14 ha tre punti, tutti prioritari:

1. "Non sembra il suono della chitarra: dev'essere suono di chitarra **elettrica o classica**, cerca bene."
2. "Rifai la grafica degli accordi per renderli **accordi veri** quando non sono corde singole (**riconoscili**)."
3. "In generale la grafica dello spartito deve essere **tua**, più capibile e carina."

Stato attuale visto dal coordinatore (iPhone 13, PDF reale): la tab è **testo monospazio grezzo** tipo UG. Le righe escono a destra sotto la colonna dei diagrammi, e gli accordi strimpellati sono pile di numeri ripetute.

## 1. Suono: chitarra classica ed elettrica credibili
Il Karplus-Strong semplice suona "elettronico". Va migliorato con le tecniche note di sintesi della chitarra, tutte implementabili in Web Audio senza dipendenze. Studia e applica:

- **Extended Karplus-Strong** (Jaffe & Smith):
  - filtro di posizione del pizzico (comb), con il pizzico a circa 1/5–1/8 della corda;
  - filtro di perdita dipendente dalla frequenza, così gli armonici alti si spengono prima;
  - allpass di dispersione, per una leggera inarmonicità;
  - accordatura frazionaria del ritardo con allpass, così l'intonazione è esatta;
  - eccitazione non a rumore bianco puro: impulso filtrato in base a dinamica e punto del pizzico.
- **Chitarra classica (nylon)**: sintesi "commuted" (Smith/Karjalainen). La risposta della **cassa** entra nell'eccitazione.
  - Costruisci una risposta di cassa sintetica come somma di modi smorzati: modo d'aria ~95–110 Hz, piano armonico ~190–230 Hz, poi ~400, ~550 e ~800 Hz, con decadimenti brevi, più un po' di rumore filtrato.
  - Aggiungi un riverbero di stanza corto (`ConvolverNode` con una risposta sintetica).
  - Timbro morbido: meno armonici alti, attacco più dolce.
- **Chitarra elettrica (pulita)**: corda EKS con meno perdita, sustain lungo.
  - Filtro del **pickup**: comb in base alla posizione, ponte o manico.
  - Saturazione morbida leggera (`WaveShaper`) e un filtro "cassa dell'amplificatore": passa-banda circa 80 Hz–5 kHz con una risonanza a 2–3 kHz.
  - Un poco di riverbero.
  - Facoltativa una variante "crunch", con più saturazione.
- **Esecuzione umana**:
  - dinamica variabile per nota (±15%) e micro-ritardi casuali di ±4 ms;
  - pennata **giù/su alternata** sugli accordi, secondo la posizione nel battito, con la direzione che cambia l'ordine delle corde;
  - smorzamento della corda quando suona la nota successiva sulla stessa corda;
  - nelle note tenute, un decadimento naturale invece del taglio.
- **Scelta del suono**: "Classica / Elettrica pulita / Elettrica crunch" nel pannello, salvata per brano. Per questo brano (indie rock) il predefinito è "Elettrica pulita". Aggiungi "Prova suono", che suona un accordo e un riff breve.
- **Verifica senza orecchie** (OfflineAudioContext, in Node se possibile):
  - intonazione entro ±5 cent per le 6 corde vuote e al 12° tasto;
  - T60 delle corde basse più lungo di quello delle corde alte;
  - armonici alti che decadono più in fretta dei bassi;
  - centroide spettrale classica < elettrica crunch;
  - nessun clip (picco < 0,99) e nessun clic all'attacco o allo stop.

  Riporta i numeri.
- **Campioni da ascoltare per l'utente**: salva in `test-artifacts/round-15/` dei WAV brevi (stesso accordo e stesso riff) con classica, elettrica pulita e crunch, prima e dopo. Usa un riff **inventato**, non quello della tab. Il coordinatore li manderà all'utente per un giudizio.

## 2. Accordi riconosciuti nella tab
- Una colonna con **3 o più note** suonate insieme è un **accordo**. Va riconosciuto:
  - dal nome scritto sopra, se c'è;
  - altrimenti dalle classi di altezza (accordatura + capo + tasti), con un riconoscitore di accordi in `src/chord.js` o in un modulo nuovo puro: radice e qualità tra le comuni (maggiore, minore, 7, m7, maj7, sus2, sus4, 6, add9, dim, aug, 5), con la nota più bassa per gli slash chord.
- Le colonne di accordo consecutive con la **stessa voce** sono "colpi" dello stesso accordo.
- Due note insieme sono un bicordo: restano numeri, affiancati in verticale con eleganza.
- La vista non mostra più le pile di numeri ripetute:
  - per ogni accordo, il **nome** in un'etichetta grande sopra il rigo e la **voce** (diagramma piccolo) alla prima comparsa nel rigo;
  - per ogni colpo, un **segno di pennata** sul rigo, una freccia ↓/↑ o una barra di ritmo, alla posizione temporale giusta;
  - un tocco su un colpo mostra le note esatte, cioè la pila di tasti, in un fumetto.
- Nella **colonna laterale** ci sono anche gli accordi riconosciuti senza nome scritto (con un segno "riconosciuto"), con le dita.
- Test: riconoscitore su voci note in varie posizioni (aperte, barré di forma E e A, power chord, slash), su tab inventate.

## 3. Grafica della tab nuova, tua, chiara e bella
Disegna la tab in **SVG**, non in testo monospazio, con un aspetto proprio dell'app (stessi colori, temi chiaro e scuro, font dell'app).
- **Rigo**: 6 corde orizzontali, più spesse in basso, con l'etichetta della corda a sinistra (E A D G B e, oppure secondo l'accordatura). Le **battute** sono separate da stanghette e numerate in piccolo.
- **Note**: il numero del tasto dentro una **pillola** sulla corda, leggibile (≥ 13 px a 360 px), con il colore della sezione o della parte. Le corde vuote mostrano "0".
- **Tecniche** disegnate, non lettere:
  - slide: linea obliqua fra le due pillole;
  - hammer-on / pull-off: arco con una "h"/"p" piccola;
  - bend: freccia curva verso l'alto con "½"/"1";
  - vibrato: linea ondulata;
  - nota stoppata: ×.
- **Ritmo**: sotto il rigo, una griglia leggera dei battiti (tacche sui 4 battiti della battuta), con la posizione delle note quantizzata a 1/8 o 1/16 a partire dagli spazi della tab.
- **Impaginazione**: le battute vanno a capo in base alla larghezza disponibile, tenendo conto della colonna laterale. A 320/360 px sono 1–2 battute per rigo, su tablet di più. **Nessuna riga oltre il bordo.** Le battute lunghe si comprimono in orizzontale fino a un minimo leggibile, poi vanno a capo.
- **Sezioni e parti**:
  - intestazione a scheda per sezione, con il nome e "×2" se l'arrangiamento la ripete;
  - la parte attiva è evidenziata e le altre sono più tenui, oppure nascoste secondo il selettore.
- **Play**: il cursore è una banda verticale morbida che scorre. Le pillole e i colpi che suonano si illuminano, la battuta corrente ha uno sfondo, e il foglio scorre con anticipo.
- Prestazioni: l'SVG dell'intero brano si crea una volta sola, e in play cambiano solo le classi e le posizioni. Niente animazioni che costano più di 4 ms per frame a CPU ×4.
- Controlla gli screenshot a 320, 360, SE, 13, 13 orizzontale e tablet, chiaro e scuro, con il PDF reale. Guardali con occhio critico: sono la priorità visiva dell'utente.

## Consegna
- Commit piccoli, `npm test` verde, niente push.
- **Copyright**: nessun contenuto della tab reale nei file committati. Fixture e campioni audio inventati. Nei test sul reale solo conteggi.
- e2e `test/e2e/round15.cjs`:
  - nessun elemento oltre il bordo a tutte le larghezze;
  - accordi riconosciuti, sul reale come conteggi per nome;
  - colpi alla posizione giusta;
  - cursore e illuminazione in play;
  - scelta del suono;
  - synth a 100% e 50%.
- Rilancia `round14.cjs`.
- `docs/reports/round-15-impl.md` con:
  - i numeri della verifica del suono e i percorsi dei WAV;
  - gli screenshot descritti;
  - le decisioni, riportate anche in `docs/DECISIONS.md`;
  - una risposta finale di 15 righe al massimo.
