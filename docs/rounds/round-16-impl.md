# Round 16 — Implementatore: chitarra con campioni veri

Leggi `CLAUDE.md`, `docs/reports/round-15-impl.md`, `docs/DECISIONS.md` (sezione "Round 15"), `src/guitarsynth.js`, `src/tabsynth.js`, `src/synthvoice.js`, `src/tabplay.js`, `scripts/build.mjs`, `.github/workflows/pages.yml` e `assets/samples/ATTRIBUTION.md`.

Il feedback dell'utente dopo aver ascoltato i WAV del round 15 è che il suono è "ancora molto molto sintetico". Chiede una chitarra **il più possibile realistica**.

La sintesi fisica in Web Audio non arriva al realismo di una registrazione. Il coordinatore ha quindi aggiunto al repository **campioni registrati di chitarra vera** con licenza **CC BY 3.0**, da tonejs-instruments (vedi `assets/samples/ATTRIBUTION.md`). Sono MP3 mono a 112 kbit/s, una nota per file, nome = nota (per esempio `E2.mp3`, `Fs3.mp3`, `As4.mp3`; `s` = diesis):

| cartella | strumento | note | peso |
|---|---|---|---|
| `assets/samples/guitar-nylon/` | classica | 29 note, B1–A5, a passi irregolari | 1,5 MB |
| `assets/samples/guitar-electric/` | elettrica pulita | 17 note, Cs2–C6, circa ogni 3 semitoni | 1,0 MB |
| `assets/samples/guitar-steel/` | acustica corde in acciaio | 19 note, D2–D5, ogni 2 semitoni | 2,1 MB |

## 1. Campioni nell'app e nella pubblicazione
- La build (`scripts/build.mjs`) copia `assets/samples/` in `dist/samples/` e genera un piccolo indice JSON per strumento: note disponibili e MIDI. Il file unico `dist/index.html` resta senza campioni dentro.
- La pubblicazione (`.github/workflows/pages.yml`) copia anche `dist/samples/` in `_site/samples/`.
- **Caricamento pigro**: si scaricano solo i campioni dello strumento scelto, e solo quando serve (primo Play o "Prova suono"), in parallelo, con una barra di avanzamento piccola.
- Conservali nella **Cache Storage**, così funzionano anche offline dopo il primo uso. Mostra "Suono in caricamento…" e, se il caricamento fallisce, usa il synth attuale con un avviso.
- I test e gli e2e devono servire `dist/` da un piccolo server HTTP in Node, perché `fetch` da `file://` non funziona. Aggiungi uno script di aiuto `test/e2e/serve.mjs`.

## 2. Campionatore realistico
- Per ogni nota (corda + tasto + capo → MIDI) si usa il campione più vicino, con `playbackRate = 2^(Δ/12)` (Δ ≤ 1–2 semitoni). Usa lo stesso orologio e lo stesso scheduler del round 14–15: velocità, loop, seek e pausa invariati.
- **Fine della nota**: rilascio di 60–120 ms quando la corda suona una nuova nota oppure alla pausa o allo stop. Niente clic: usa rampe su un `GainNode` per voce.
- **Dinamica**: guadagno e un filtro passa-basso leggero in base alla forza (±15%), con piccoli spostamenti casuali di tempo (±4 ms). Pennate giù/su con le corde sfalsate di 8–15 ms, nell'ordine giusto.
- **Tecniche**:
  - slide: rampa di `playbackRate` della voce che suona fino alla nota d'arrivo;
  - hammer-on / pull-off: nuova voce più piano (circa 0,6) partendo dopo l'attacco (offset 10–20 ms), e la precedente si chiude;
  - bend e rilascio: rampa di `detune`;
  - vibrato: LFO su `detune` (±20 cent, 5–6 Hz);
  - nota stoppata ×: voce brevissima (≤ 80 ms) con passa-basso;
  - palm mute, se riconosciuto: decadimento breve.
- **Suoni**:
  - "Classica": nylon;
  - "Acustica": acciaio;
  - "Elettrica pulita": elettrica + un poco di riverbero;
  - "Elettrica crunch": i campioni elettrici passati nella catena amplificatore del round 15 (saturazione morbida + cassa).
  - Per questo brano il predefinito resta "Elettrica pulita". Il synth del round 15 resta solo come riserva.
- **Volume**: allinea il livello dei tre strumenti (RMS) e metti un limitatore dolce sul bus, senza clip.
- **Crediti**: in Impostazioni metti "Crediti" con il testo di `ATTRIBUTION.md`. È obbligatorio per la licenza.

## 3. Verifica e campioni per l'utente
- Unità: scelta del campione e `playbackRate` per tutte le note della chitarra (E2–E6) con capo 0 e 5. Una nota fuori dall'intervallo usa il campione estremo con un avviso nei log, mai un errore.
- e2e (server HTTP), a 100% e 50%:
  - note programmate dalla tab = note suonate;
  - nessuna voce rimasta accesa dopo Pausa;
  - loop;
  - caricamento offline dalla cache al secondo avvio, con la rete bloccata in Playwright.
- **WAV da ascoltare** in `test-artifacts/round-16/`: lo **stesso** accordo e lo stesso riff inventati del round 15, resi con il motore vero in Chromium (`OfflineAudioContext`) per Classica, Acustica, Elettrica pulita e Crunch, più un esempio con slide e hammer-on. Il coordinatore li manderà all'utente.

## Consegna
- Commit piccoli, `npm test` verde, niente push. Non toccare i campioni in `assets/samples/`.
- Copyright: niente della tab reale nei file committati; il riff dei WAV è inventato.
- Rilancia `round14.cjs` e `round15.cjs` adattati al server HTTP.
- `docs/reports/round-16-impl.md` con:
  - tempi di caricamento (rete simulata 4G e cache);
  - memoria;
  - i numeri delle verifiche;
  - i percorsi assoluti dei WAV;
  - le decisioni, riportate anche in `docs/DECISIONS.md`;
  - una risposta finale di 15 righe al massimo.
