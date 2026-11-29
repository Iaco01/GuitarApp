# Round 15 — Report dell'implementatore

Suono di chitarra vero, accordi riconosciuti nella tab, grafica della tab nuova. Decisioni in `docs/DECISIONS.md` («Round 15»).

## Cosa c'è
- `src/guitarsynth.js` (puro): timbri Classica / Elettrica pulita / Elettrica crunch (vedi decisioni). `src/synthvoice.js`: motore Web Audio con bus (amp, cabinet, riverbero a convoluzione). `src/tabsynth.js`: piano delle note umanizzato (`human: true`), `buildDemoPlan` per «Prova suono». `src/player.js`: `setSynthInstrument`.
- `src/chordrec.js` (puro): riconoscitore di accordi e analisi delle battute (colpi, direzioni, bicordi).
- `src/tablayout.js` + `src/tabdraw.js` (puri) + `src/ui/tabview.js` + CSS: rigo SVG con pillole, colpi, tecniche disegnate, griglia ritmica, riflusso, cursore morbido, accendi-note, bolla sul colpo, schede sezione con «×N», parti non attive tenui.
- Test: `test/guitarsynth.test.js`, `test/chordrec.test.js`, `test/tablayout.test.js` (riscritto), un test sul PDF reale (solo conteggi) in `test/tab-real.test.js`. `npm test`: 354 verdi. e2e: `test/e2e/round15.cjs` (tutte le larghezze 320/360/SE/13/13L/tablet, chiaro e scuro, PDF sintetico, senza nomi, reale), `round14.cjs` adattato e verde (SE), `round15-sound.mjs`, `round15-demos.mjs`, `round15-shots.cjs`.

## Verifica del suono (numeri)
Test `guitarsynth.test.js` (campioni, Node, 44,1 e 48 kHz):
- **Intonazione:** 6 corde vuote e 12° tasto, 3 timbri: massimo 1,6 cent (classica; ±5 richiesti), elettriche ≤ 0,5 cent. Nell'app (buffer reali, round14 N5) 0,4-0,7 cent.
- **T60 fondamentale** (corde vuote E2→e4): classica 2,9→1,6 s, pulita 6,4→3,1 s, crunch 6,2→2,9 s; sempre decrescente dal basso all'acuto.
- **Armonici alti:** la 9ª armonica di A2 cala più della fondamentale di almeno 3 dB in tutti i timbri (pulita: 10,3 contro 8,0 dB prima della taratura, poi lossPole 0,28).
- **Centroide spettrale** (accordo, motore vero in Chromium, OfflineAudioContext): classica 480 Hz < pulita 1421 Hz < crunch 1669 Hz; riff 496 < 1445 < 1543.
- **Picco (motore vero):** accordo 0,72 / 0,67 / 0,43, riff 0,69 / 0,70 / 0,42: nessun clip (< 0,99). RMS equalizzato: -17,8 / -17,8 / -17,6 dB.
- **Clic:** attacco da silenzio (nei primi 0,3 ms ≤ 25 % del picco, test); allo stop nessun picco di differenza maggiore della musica prima; fine buffer con dissolvenza; nel render vero il salto massimo fra campioni è 0,05-0,19 e l'ultimo campione è 0.
- Misure di tempo del render: 2-35 ms per nota (prima nota di ogni altezza), poi in cache.

## WAV da ascoltare (inventati; `test-artifacts/round-15/`, non versionati)
Stesso accordo (Am, pennata giù/su, poi G) e stesso riff (pentatonica di La minore con hammer, slide, vibrato). Prima = round 14; «-app» = renderizzati dal motore vero dell'app (Chromium); gli altri = mirror in Node.
- `chord-0-before-round14.wav`, `riff-0-before-round14.wav`
- `chord-1-classic-app.wav`, `chord-2-clean-app.wav`, `chord-3-crunch-app.wav` (e `riff-…-app.wav`)
- `chord-1-classic.wav`, `chord-2-clean.wav`, `chord-3-crunch.wav` (e `riff-…`)

## Accordi riconosciuti
- Test su voci note (aperte, barré di forma E e A in alto sul manico, power chord, sus, add9, 6, dim, aug, 7 e slash) e su tab inventate. PDF reale (solo conteggi): 5 nomi (F#m7, A, D, E, C#m), 60 colpi disegnati, tutti i nomi scritti con etichetta a 320-tablet. PDF inventato senza nomi: Am e G riconosciuti, etichette tratteggiate/corsive, colonna laterale con il segno «riconosciuto» e le dita; direzioni ↓↓↑↑↓↑ alle posizioni giuste.

## Screenshot (guardati con la Read; `test-artifacts/round-15/r15-{synthetic,unnamed,real}-{320,360,SE,13,13L,tablet}-{light,dark}.png`)
- Rigo SVG pulito: lettere delle corde, battute numerate, corde più spesse in basso, stanghette, tacche e numeri dei battiti con gambi/travi sotto. Chip del nome (colorato, tratteggiato se riconosciuto) con diagramma piccolo alla prima comparsa nel rigo; nessuna riga oltre il bordo a nessuna larghezza (A1 verde ovunque).
- A 320/360 una battuta per rigo (le lunghe sono tagliate in due pezzi), su tablet 2-3 per rigo. I colpi sono capsule con freccia; sono ancora un po' fitti nelle battute da 8+ colpi su schermo stretto.
- Non verificato visivamente: le tecniche disegnate (arco h/p, bend, vibrato) sono coperte da test sul markup ma i fixture sintetici ne hanno poche; da guardare su una tab con soli (la tab reale ha solo accordi).
- Scuro e chiaro: stessi colori dell'app, pillole in tinta della parte.

## Limiti / da sapere
- Non si può ascoltare in questo ambiente: l'accettazione del suono è all'orecchio dell'utente.
- Il cursore interpola fra colonne: dove la spaziatura grafica è più larga del tempo (colonne ravvicinate) la banda scorre un po' più veloce o lenta rispetto al tempo vero, ma si trova sempre sul colpo che suona.
- Le battute con colpi molto ravvicinati a 320 px sono tagliate in due righe.
