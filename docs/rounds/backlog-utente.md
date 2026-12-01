# Note dell'utente da fare (raccolte prima del prossimo round)

L'utente detta le note una per volta e dirà lui quando partire. Ogni nota è riportata con le sue parole e con l'interpretazione del coordinatore.

1. **Capo sul manico** — "quando metto il capo non viene visualizzato correttamente sulla chitarra ma rimane sempre in cima".
   Interpretazione: nell'editor del manico (schede accordi), con capo N la barra del capo dovrebbe stare **al tasto N del manico vero**, con i tasti sopra il capo spenti e le dita disegnate ai tasti reali (capo + tasto). Oggi invece il capo resta in cima, al posto del capotasto, e i numeri dei tasti ripartono da 1. Da verificare anche nei diagrammi delle carte e nelle tab.

2. **Nome dell'accordo giusto, sempre** — "dovresti dare l'accordo giusto, ovvero come si chiama… se spostato diventa un altro accordo… devi conoscerli tutti, quello col punto interrogativo non va bene… preciso, è molto importante".
   Screenshot dell'utente (capo 9, tema scuro), analizzato dal coordinatore:
   - **È un bug di calcolo con il capo, non solo di dizionario.** Con il capo 9 il diagramma mostra "10" come primo tasto, quindi le dita sono salvate in **tasti assoluti** (10–12). Il nome invece è calcolato come se le corde vuote fossero senza capo: corde vuote al capotasto e dita ai tasti assoluti. Esempi dalle carte:
     - forma relativa `0 3 2 0 1 0` (C/E) → l'app dice "A7/E · suona F#7/C#";
     - `0 0 2 0 1 0` (Am7/E) → "A7/E";
     - `0 0 3 2 1 0` (Fmaj7/E) → "Dadd9/E".

     Va riallineato tutto (editor, modello, diagramma, suono, nome) su un'unica convenzione, la stessa della nota 1 sul capo, con test ai capo 0, 2, 5, 9 e 12.
   - **Riconoscitore completo**: nessun "?" per 2 o più note. Va coperto almeno:
     - triadi, sus2/sus4, 5, 6, 6/9;
     - 7, maj7, m7, m(maj7), dim7, m7b5, 7sus4;
     - 9, maj9, m9, add9, madd9, 11, add11, m11, 13, maj13, m13;
     - alterazioni b5, #5, b9, #9, #11, b13;
     - slash e rivolti, accordi senza terza o senza quinta;
     - bicordi: intervallo o "5".

     Il nome scelto è il più semplice e comune, con un punteggio tipo quello dei software di accordi. Esempio: `0 2 0 0 1 0` (nello screenshot "?") → Cmaj9/E (o equivalente). Test con un elenco ampio di voicing noti.
   - **Presentazione**: con il capo, il **nome principale** deve essere l'accordo che suona davvero, cioè il nome reale; la forma va come informazione secondaria ("forma di C"). Oggi "suona …" in piccolo "non è chiaro".
3. **Grandezza dei diagrammi nella scheda** — "possibilità di ridurre o aumentare le dimensioni dei singoli accordi, così ne vedo tanti insieme". Controllo − / + (e, se facile, pizzico con due dita) per la dimensione delle carte. 2, 3, 4, 5 o 6 per riga sul telefono, salvato per scheda.
4. **Pulsante per suonare l'accordo vicino al diagramma** — "darsi vicino… magari farlo suonare" (frase non chiara: interpretata come un pulsante ▶ visibile su ogni carta, oltre al tocco sulla carta). **Futuro**: suonarli tutti di fila. L'utente vuole prima **un round per controllare le pennate**: non anticiparlo.
5. **Suono più naturale e legato** — "rimane molto finto, non si lega tra di loro… sembrano a sé stanti". Priorità bassa: "se non riesci lascia perdere, non buttarci troppo tempo".
   Idee del coordinatore:
   - le note delle altre corde continuano a risuonare finché non vengono smorzate (oggi forse si chiudono troppo presto);
   - risonanza per simpatia delle corde vuote;
   - un riverbero di stanza e un corpo comune sul bus, così le note si fondono;
   - code di rilascio più lunghe e naturali;
   - legato fra note della stessa corda con dissolvenza incrociata breve;
   - leggero rumore di dita e corde fra un accordo e l'altro;
   - micro-variazioni di tempo e dinamica.

   Cercare anche motori o approcci esistenti, sempre senza dipendenze npm.
