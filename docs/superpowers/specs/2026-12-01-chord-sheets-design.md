# Schede accordi — design

## Intento
L'utente vuole costruirsi da solo gli accordi su un manico di chitarra e tenerli sotto mano mentre suona, senza canzone e senza tempo:
- capo;
- dita;
- barré su più corde;
- corde a vuoto e mute.

Raccoglie 3–4 accordi in una **scheda**, nell'ordine che vuole, e li vede tutti affiancati. Può partire da accordi pronti oppure crearli da zero.

Richiesta esplicita sull'interfaccia: **deve essere semplice e immediata**. L'usabilità è il criterio principale di successo.

## Obiettivi
- Nella libreria: "+ Nuova scheda accordi". Una scheda è un progetto a sé, come una canzone, con titolo e capo predefinito.
- Gli accordi della scheda stanno in una **griglia di diagrammi affiancati**, adattiva come la colonna laterale (round 13).
  - Su ogni carta: il nome e, con il capo, anche come suona ("G · suona Bb").
  - Tocco su una carta = l'accordo suona con i campioni del round 16.
  - Riordino delle carte.
  - Menu per carta: Modifica / Duplica / Elimina.
- **+ Accordo** apre due strade:
  - **Pronti**: ricerca per nome, con le posizioni dal dizionario `chords-db` (forme aperte e barré, con le dita);
  - **Disegna sul manico**.
- **Editor del manico**:
  - verticale come i diagrammi, 6 corde, tasti fino al 15°, con scorrimento;
  - tocco su una casella = dito; toccandola di nuovo il numero del dito cambia, poi il dito si toglie;
  - trascinamento lungo un tasto = barré;
  - sopra il capotasto un tocco alterna ○ (vuota), × (muta) e niente;
  - capo da 0 a 12, disegnato sul manico;
  - nome proposto dal riconoscitore (`chordrec`) e modificabile;
  - "Ascolta" e salvataggio.
- Le schede entrano nel backup ed export/import della libreria.

## Non obiettivi
- Tempo, metronomo, sequenza suonata in automatico, sincronizzazione.
- Accordature diverse da quella standard: per ora no, ma il modello porta il campo `tuning`.

## Anti-obiettivi (falliscono anche se "funzionano")
- Servono più di ~3 tocchi per mettere un accordo pronto in una scheda, o più di ~30 s per disegnarne uno semplice.
- Finestre di conferma inutili, pulsanti "Salva" che si dimenticano, lavoro perso uscendo.
- Bersagli piccoli sul manico. A 360 px una casella deve essere grande almeno ~40 px, se serve facendo scorrere il manico.
- Il nome dell'accordo che si capisce solo con il capo in testa.

## Principi di usabilità (decisi dal coordinatore, correggibili dall'utente)
- **Salvataggio automatico** della scheda e dell'accordo in modifica. "Fatto" chiude e basta. **Annulla** per l'ultima azione, sia nell'editor sia nella scheda, al posto delle conferme.
- **Risposta immediata**:
  - ogni dito messo suona la corda;
  - il nome si aggiorna dal vivo;
  - il diagramma in miniatura si aggiorna mentre disegni.
- **Pollice**: comandi principali in basso. La barra in basso dell'editor ha capo − / +, Annulla, Ascolta e Fatto.
- **Stati vuoti guidati**:
  - scheda nuova: "Aggiungi il primo accordo", con due pulsanti grandi, "Scegli" e "Disegna";
  - manico vuoto: un suggerimento di una riga.
- **Partire da un accordo pronto per modificarlo** ("Modifica sul manico" dai pronti): spesso è più veloce che disegnare da zero.
- **Riordino** con pressione lunga e trascinamento. Come alternativa accessibile, frecce ◀ ▶ nel menu della carta.
- Testi brevi in italiano, nessun termine tecnico non necessario.

## Vincoli
- Zero dipendenze, moduli puri in Node, convenzioni della build, UI in italiano.
- Mobile prima di tutto: 320/360/SE/13, orizzontale e tablet. Temi chiaro e scuro. Firefox Android.
- Riusa:
  - `diagram.js` (diagrammi con le dita);
  - `chords-db.js` (forme pronte e `defaultFingers`);
  - `chordrec.js` (riconoscimento);
  - il motore a campioni del round 16 (suono);
  - lo storage e il backup della libreria.

## Approcci considerati
- **A (scelto dall'utente)**: ogni scheda è un progetto a sé, con dentro i suoi accordi; per riusare un accordo lo si copia. Semplice e veloce.
- B: raccolta personale di accordi più schede che la usano. Riusa meglio, ma aggiunge un passaggio e un concetto in più. Scartato.
- Per disegnare: c'è un solo modo sensato, il tocco diretto sul manico, che è come l'utente l'ha descritto. Il modulo con numeri per corda è scartato perché non è immediato.

## Lasciato all'implementatore
- Dettagli grafici entro lo stile dell'app.
- Il modello dati esatto, con migrazione e `kind: 'sheet'`. `'chords'` indica già le canzoni ad accordi.
- Come si mostra la posizione (numero del tasto di partenza) nel diagramma.
- I gesti precisi del trascinamento per il barré, purché non si confondano con lo scorrimento del manico.
