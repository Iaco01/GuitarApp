# Round 20 — implementatore

Fatto, un commit per compito: (1) pennate «insieme», (2) libreria divisa, (3) modello `own`, (4) schermata del brano, (5) foglio battuta/ritmo, (6) «Crea brano», prova da utente, report. `npm test`: 445 verdi. e2e round 14, 16, 17, 18, 19 e 20 verdi.

## Misure
- **Sfasamento**: 25 ms a 40 BPM → 12 ms da 200 BPM (prima 55–60 ms per 6 corde). In una battuta «Pop» a 92 BPM: 6 pennate (3 ↓ da 5 corde, 3 ↑ da 4), sfasamento massimo 20,8 ms. BPM 30, 40, 220, 300 e velocità 50 %: sempre ≤ 25 ms e nessuna nota oltre l'inizio della pennata successiva (test unitari).
- **Loop** a 300 BPM per 3 giri: 0 pennate doppie, 0 perse (e2e O5).
- **Tocchi** (SE, iPhone 13, Pixel 7, uguali): 1) scheda → «Crea brano» → «Suona»: **2**; 2) «Ritornello» ×2 di 4 battute con ritmo Folk: **7**; 3) ritmo da zero (4 colpi) salvato col nome: **9**; 4) 3/4 e Annulla: **4**. Tempi di copione 0,2–0,9 s (non sono tempi umani). Dal catalogo: «+ Nuovo brano» → scheda → «Suona» = 3 tocchi.
- Bersagli: tutti i pulsanti della schermata ≥ 44 px; caselle del ritmo ≥ 40 px; nessuno scorrimento orizzontale a 320, 360, SE, tablet, chiaro e scuro.

## Screenshot (test-artifacts/round-20/, ignorati da git)
`lib-320.png` (libreria divisa), `own-360-stopped/playing.png`, `own-SE-dark.png`, `own-tablet.png`, `sheet-360.png`/`-grid`/`-16`/`-68`, `sheet-tablet.png`, `trial-*.png`. Giudicati da chitarrista; cambiati: riepilogo «92 BPM · 4/4 · Senza capo» (il ♩ era illeggibile), «Ripeti ×N» e «↻ Loop» con testo, Play con icona, foglio battuta compattato (chip 58 px, «Dividi a metà» nella riga del titolo, «Fatto» fisso in basso), griglia a 4 per riga, toast in alto.

## WAV (prima/dopo, G con ↓ ↓↑ ↑↓↑, classica ed elettrica pulita)
- /home/user/guitarapp/test-artifacts/round-20/before-G-classic.wav
- /home/user/guitarapp/test-artifacts/round-20/after-G-classic.wav
- /home/user/guitarapp/test-artifacts/round-20/before-G-clean.wav
- /home/user/guitarapp/test-artifacts/round-20/after-G-clean.wav
Rigenerabili con `node test/e2e/round20-sound.mjs`.

## Da provare sul telefono
Pennate di una scheda e di una tab (devono suonare «insieme»); creare un brano, Suona, cambiare ritmo toccando una battuta; ×2 e Loop; 6/8 e sedicesimi; cuffie e latenza della riproduzione a tempo; che i fogli non coprano il tasto «Fatto» con la tastiera aperta (nome del ritmo).

## Decisioni
In `docs/DECISIONS.md`, «Round 20». Le principali: ciclo di tocco pausa → ↓ → ↑ → × (trovato dalla prova da utente), griglia a 4 per riga, BPM = pulsazione (♩. in 6/8), toast in alto, ordine con ↑ ↓.
