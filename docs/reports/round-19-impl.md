# Round 19 — report dell'implementatore (capo, nomi esatti, carte, ▶, suono)

`npm test` 423/423 verdi. e2e: `round19.cjs` (nuovo, 360 e SE), `round18.cjs`, `round17.cjs`, `round17-user.cjs` e i `round17-tester-*` senza FAIL (round17, round17-user e il tester `trial` sono stati aggiornati: sotto il capo i nomi sono ora quelli che suonano, e i test confrontano le forme). Screenshot in `test-artifacts/round-19/` (non versionati), guardati: manico con capo 9, 6 carte per riga, carta con capo 9.

## 1. Capo: una sola convenzione
- **Causa vera.** Nel modello i `frets` erano già relativi al capo, ma il manico era numerato da 1 al capotasto: con capo 9 l'utente toccava il «10» e veniva salvato 10, con le corde vuote relative. Il nome era giusto per il modello (`A7/E` per `0 2 0 1...`), sbagliato per quello che l'utente intendeva. Ora il manico è in **tasti veri**, il capo è una barra sul tasto N, un tocco al tasto T salva `T − N`.
- **Migrazione** dei dati assoluti (regola in `DECISIONS.md`, test in `test/sheet.test.js`): capo ≥ 4, tutte le dita sopra il capo e (una corda vuota oppure primo dito dall'8° tasto). Sotto il capo 4 non si converte. Limite noto: un barré assoluto con capo 4–7 sotto l'8° tasto resta com'era.
- **Nome**: grande = l'accordo che suona; piccolo = «forma di C/E». Senza capo un solo nome. Il suono usa le stesse note.

| forma relativa | capo 0 | capo 2 | capo 5 | capo 9 | capo 12 |
|---|---|---|---|---|---|
| `0 3 2 0 1 0` | C/E | D/F# | F/A | **A/C#** (forma di C/E) | C/E |
| `0 0 2 0 1 0` | Am7/E | Bm7/F# | Dm7/A | **F#m7/C#** (forma di Am7/E) | Am7/E |
| `0 0 3 2 1 0` | Fmaj7/E | Gmaj7/F# | Bbmaj7/A | **Dmaj7/C#** (forma di Fmaj7/E) | Fmaj7/E |
| `0 2 0 0 1 0` | Cmaj9/E (era «?») | — | — | Amaj9/C# | Cmaj9/E |

(La tabella dello spec scriveva «suona A/C#» per il capo 9: è il nome grande, come ora.) Test: unità (`chordLabel` per tutte le righe, capi 0/2/5/9/12) ed e2e N1–N5, M1–M2 (scheda vecchia convertita), B1–B5 (barra del capo sul 9° tasto, righe 1..24, tocco al 10° = 1, tocco sopra il capo ignorato, capo 9→7 con le dita nella stessa forma).
- Il diagramma con capo 9 non mostra «10»: forma al 1° tasto dal capo (N3). Un accordo che parte più su mostra il numero del tasto contato dal capo; il capotasto è nel colore d'accento e una riga sotto la barra degli strumenti lo dice. Le **tab** non cambiano: i loro tasti erano già relativi al capo e identifyChord lì dà le stesse risposte (tutti i test delle tab invariati).

## 2. Riconoscitore
- ~60 qualità (triadi, sus, 5, 6, m6, 6/9, m6/9, 7, maj7, m7, m(maj7), dim7, m7b5, 7sus4/7sus2, 9, maj9, m9, add9, madd9, add11, 11, m11, 13, maj13, m13, 7b9, 7#9, 7b5, 7#5, 7b13, 7#11, maj7#11, combinazioni alterate), con quinta facoltativa; slash con il basso; bicordi («E5», «C–E» + intervallo); per il resto un nome approssimato (`approx`). Mai «?» con ≥ 2 note distinte (test su 4000 combinazioni casuali).
- **157 voicing scritti a mano** in `test/chordrec-voicings.test.js` (aperti, barré E/A, jazz, power chord, slash, bicordi, alterati) + **tutte le 398 forme di `getChordShapes`** sulle 12 radici e 18 qualità tornano col nome del dizionario.
- **Casi dubbi** (documentati in `DECISIONS.md`): `x32210` → Am/C (non C6 senza quinta); `1x0231` → Dm/F; `A7sus2` e non Em7/A; `1x2200` → Fmaj7b5. Il dizionario chiama «Am/G» e «Em/D» due forme che sono Am7/G ed Em7/D: il riconoscitore dà il nome esatto.

## 3. Grandezza delle carte
−/+ nella barra degli strumenti: 2–6 per riga (default 2), salvato nella scheda; sul tablet una e due colonne in più. Misurato a 360 e SE per 2..6: nome ≥ 12 px, area ▶ e ⋯ ≥ 44 px, nessuno scorrimento laterale (C2–C7). Sotto 100 px i numeri delle dita spariscono, sotto 80 px anche «forma di». Non fatto: il pizzico con due dita.

## 4. ▶ su ogni carta
Pillola 34 px (area 44 px) a sinistra del ⋯, impilati a carte strette; suona l'accordo una volta (P1), il tocco sulla carta suona ancora (P2). Nessun «suona tutte».
**Bug trovato per strada**: il suggerimento «Suono in caricamento…» spostava le carte al primo tocco (il tocco finiva sul bersaglio sbagliato, il ⋯ non si apriva): ora è una nota fluttuante.

## 5. Suono (tempo limitato)
Harness `test/e2e/round19-sound.mjs before|after` (motore vero, stesso accordo e stesso riff inventati del round 16 + una sessione di scheda con 4 accordi dati uno dopo l'altro).
Cambiato e tenuto: rilascio 0,18 → 0,30 s; le note suonano 0,15 s oltre la durata scritta; il cambio di accordo dissolve il vecchio in 0,4 s (era un taglio di 0,09 s); riverbero 0,16 su 1 s (classica/acustica), 0,22 su 1,1 s (elettrica); ±2 ms e ±5 % di forza a ogni pennata.

| misura | prima | dopo |
|---|---|---|
| sovrapposizione media riff (note ancora udibili a ogni attacco) | 2,00 | 2,15 |
| coda dell'accordo vecchio nei 20 ms prima del nuovo (classica / elettrica) | −2,9 / −2,8 dB | −1,1 / −0,9 dB |
| energia nel taglio (seconda differenza massima) | 0,0003 / 0,0004 | 0,0003 / 0,0004 (non cresce) |
| picco accordo/riff | 0,65–0,76 | 0,65–0,76 |

Il miglioramento è reale ma piccolo e misurato sul motore, non all'orecchio: **da ascoltare**. Non fatti: risonanza per simpatia, dissolvenza corda-su-corda (il rilascio di 70 ms c'è già), rumore di dita, filtro «corpo» comune; il riverbero e la variazione umana non hanno una misura.

WAV (prima = motore del round 18, dopo = motore di questo round), in `/home/user/guitarapp/test-artifacts/round-19/`:
- `before-chord-classic.wav`, `after-chord-classic.wav`, `before-chord-clean.wav`, `after-chord-clean.wav`
- `before-riff-classic.wav`, `after-riff-classic.wav`, `before-riff-clean.wav`, `after-riff-clean.wav`
- `before-changes-classic.wav`, `after-changes-classic.wav`, `before-changes-clean.wav`, `after-changes-clean.wav` (C → Am → F → G battuti uno dopo l'altro, come nella scheda: qui si sente il legato)

## Decisioni
In `docs/DECISIONS.md`, sezione «Round 19».

## Da guardare sul telefono vero
Manico alto (capo 9 = 24 righe: scorrimento e barra), pulsanti ▶/⋯ a 6 carte per riga col dito, e soprattutto il suono: i WAV prima/dopo.
