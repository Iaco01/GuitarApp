# Round 16 — Report dell'implementatore

Chitarra con campioni veri (tonejs-instruments, CC BY 3.0) sullo scheduler esistente. Decisioni in `docs/DECISIONS.md` («Round 16»). `npm test`: 380 verdi (prima 354).

## Cosa c'è
- `src/samples.js` (puro): nomi file → MIDI, campione più vicino con `playbackRate = 2^(Δ/12)`, tabella dei 4 suoni (Classica = nylon, Acustica = acciaio, Elettrica pulita = elettrica + riverbero, Elettrica crunch = elettrica + ampli del round 15), rilasci, dinamica.
- `src/sampleload.js`: indice + mp3 in parallelo (6), Cache Storage `guitarapp-samples-v1`, decodifica; `fetch` e `caches` passati come parametri (test in Node con finti).
- `src/samplevoice.js`: motore con la stessa interfaccia del synth (`play/silence/setVolume/setInstrument/prewarm/destroy` + `ready()`, `stats()`); voci con `GainNode` e rilascio a rampa, passa-basso per la dinamica, slide su `playbackRate`, bend su `detune`, vibrato LFO ±20 cent a 5,5 Hz, hammer-on/pull-off 15 ms dentro il campione e più piano, stoppate ≤ 80 ms scure, corda ripresa smorzata in 70 ms. Il synth del round 15 è la riserva (caricamento fallito o ancora in corso).
- `player.js`: aspetta `engine.ready()` prima del conto alla rovescia; `synthStats()`. `tabview.js`: 4 suoni, stato «Suono in caricamento… n/N» con barra e avviso, «Crediti», `Prova suono` sui campioni. `library.js`: «Crediti». `credits.js` = testo di `ATTRIBUTION.md` (test di uguaglianza).
- `scripts/build.mjs` copia `assets/samples/` in `dist/samples/` e scrive un `index.json` per strumento; `pages.yml` copia `dist/samples` in `_site/samples`. `dist/index.html` resta senza campioni (746 KB).
- `test/e2e/serve.mjs` (server HTTP per `dist/`, con latenza/banda opzionali), `round16.cjs`, `round16-sound.mjs`; `round14.cjs` e `round15.cjs` adattati.
- Corretto un bug del round 15 trovato girando round14: `relayout`, `relayoutTimer`, `resizeObs`, `onResize` usati ma mai definiti (A−/A+ e cambio diagrammi davano errore, `destroy()` falliva). Ora definiti, con ridisegno al cambio di larghezza.

## Numeri
- **Unità** (`samples.test.js`, `samplevoice.test.js`, `sampleload.test.js`): per ogni suono tutte le note E2–E6 con capo 0 e 5 (2 × 49 altezze): campione più vicino, `playbackRate` esatta, |Δ| ≤ 1 semitono dentro l'estensione registrata, campione estremo e `clamped` fuori (nylon B1–A♯5 = MIDI 35–82, elettrica 37–84, acciaio 38–74), un solo avviso per altezza, nessun errore. Rilasci, slide/bend/vibrato/hammer/stoppata/dinamica con un finto AudioContext; cache e offline con finti `fetch`/`caches`; due motori condividono un download. Pennate umanizzate: corde a 8–16 ms, giù dal basso e su dall'alto.
- **e2e** (`round16.cjs`, 23 PASS, Chromium, HTTP): prima del Play 0 richieste ai campioni; primo Play = 17 mp3 + indice della sola serie elettrica; acciaio = 19 + indice. Note programmate = note suonate: **144/144 a 100 % e 144/144 a 50 %** (motore e sorgenti audio), 0 voci rimaste dopo la fine, dopo Pausa (≥ 5 voci prima, 0 dopo 700 ms), dopo Stop; nulla parte in pausa; loop: 129 note in 3 giri da 41 (nessuna di altre sezioni). **Offline**: secondo avvio con `/samples/**` abortito → `fromCache: true`, modo campioni, 15 note suonate, 0 richieste. **Senza campioni e senza cache**: stato `failed`, avviso «suona la chitarra sintetica», 20 note al synth, nessun errore di pagina. Crediti: testo e licenza nella scheda, pulsante anche in Libreria. `round14.cjs SE` e `round15.cjs SE` verdi (nel round14 l'intonazione dei buffer in app = registrazione × rate, entro 10 cent).
- **Tempi di caricamento** (serie elettrica, 1,0 MB, 17 file, profilo pulito, throttling CDP): localhost 65–100 ms; **4G (9 Mbit/s, 170 ms): 1,64 s** (Play → conto alla rovescia 1,75 s); **4G lento (1,6 Mbit/s, 150 ms): 5,7 s**; **dalla cache: 37 ms**. Nylon (1,35 MB) e acciaio (1,97 MB) sono proporzionali alla dimensione (≈ 2,2 s e ≈ 3,2 s a 9 Mbit/s: stimati, non misurati). Il Play aspetta il caricamento (max 25 s), poi parte.
- **Memoria**: decodificati a 44,1 kHz mono float: elettrica 12,3 MB, nylon 16,7 MB, acciaio 24,6 MB (tutti e tre insieme 53,6 MB); heap JS ≈ 10 MB. Le serie sono condivise tra motori (una sola copia). Sul disco: 4,3 MB di mp3 nella Cache Storage se si provano tutti i suoni.
- **Livello** (motore vero, OfflineAudioContext, RMS dei primi 4 s): accordo −17,4 / −16,7 / −17,2 / −17,7 dB e riff −18,7 / −19,3 / −18,8 / −18,4 dB (classica / acciaio / pulita / crunch); picco accordo 0,65 / 0,73 / 0,76 / 0,34, riff 0,59 / 0,53 / 0,66 / 0,33: nessun clip (< 0,99). Salto massimo fra campioni 0,07–0,15 (attacco del plettro), ultimo campione 0. Centroide spettrale accordo: 1675 / 1212 / 1219 / 1384 Hz.

## WAV da ascoltare (motore vero in Chromium; accordo e riff inventati, gli stessi del round 15; cartella `test-artifacts/round-16/`, non versionata)
Percorsi assoluti in `/home/user/guitarapp/test-artifacts/round-16/`:
- `chord-1-classic.wav`, `chord-2-steel.wav`, `chord-3-clean.wav`, `chord-4-crunch.wav` (Am pennata giù/su, poi G)
- `riff-1-classic.wav`, `riff-2-steel.wav`, `riff-3-clean.wav`, `riff-4-crunch.wav` (pentatonica di La minore con hammer, slide, vibrato)
- `techniques-1-classic.wav`, `techniques-2-steel.wav`, `techniques-3-clean.wav`, `techniques-4-crunch.wav` (esempio inventato con slide dentro e fuori, hammer-on, pull-off, bend, vibrato e note stoppate)
Per il confronto, i WAV sintetici del round 15 sono in `test-artifacts/round-15/`.

## Limiti / da sapere
- Non si può ascoltare in questo ambiente: l'accettazione è all'orecchio. Un solo livello di forza registrato per nota: il piano/forte è guadagno e filtro.
- Oltre l'estensione dei campioni (acciaio sopra D5: tasti alti delle corde acute) la nota è ripitchata fino a più di un'ottava: suona più sottile, con avviso nei log.
- Il palm mute è supportato dal motore (`note.palm`) ma il parser della tab non lo riconosce: nessuna nota lo usa.
- I vecchi controlli di `round14.cjs` V1/V3 erano rimasti sul DOM del round 14 (fallivano già al commit del round 15): ora controllano solo che nulla esca dallo schermo.
- Il servizio dei campioni su Pages non è provato qui (nessuna rete verso Pages); la workflow copia `dist/samples` e i percorsi sono relativi alla pagina.
