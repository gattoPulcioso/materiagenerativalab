# Gesture Lab 0.8.1 — Interactive performance patch

Il renderer di stampa 0.8 è invariato. Nel browser: buffer di deposito riutilizzabile Float64, esclusione anticipata dei pixel sicuramente esterni all’impronta, elaborazione ordinata degli eventi del puntatore in blocchi con budget indicativo di 10 ms per frame, aggiornamento degli indicatori ogni 100 ms al massimo. Nessuna riduzione della risoluzione e nessun salto intenzionale dei campioni del gesto; il gesto termina quando la coda è svuotata. L’inerzia fisica resta regolabile tramite il controllo Inerzia. Per la massima reattività scegliere Studio (1000×720) e stampare col renderer a tasselli. Il budget non è un limite rigido: una singola impronta larga può superarlo. Se la CPU non tiene il passo, il deposito può ancora rimanere indietro rispetto al cursore. Non è stato misurato il ritardo end-to-end su hardware reale.

Test Chromium headless, gesto calligrafico 400 px: 0.8 307,7/258,7 ms; 0.8.1 246,9/170,6 ms; PNG identico, massa identica. Test del puntatore: gesto registrato, coda vuota e bilancio di massa coerente. Dati in `latency_tests.json`. I test precedenti del renderer sono riportati sotto, non rieseguiti per questa patch.

# Gesture Lab 0.8 — Tiled Print Engine (prototype)

## Disegnare e stampare
1. Estrai lo ZIP. Apri `index.html` in Chrome/Edge. Le funzioni e i preset della 0.7.2 sono mantenuti.
2. Disegna, anche con acqua pura, e lascia evolvere il pigmento. Il recorder salva le traiettorie in coordinate logiche, pressione, velocità, ricette, seed, ricariche, acqua, passi temporali, asciugatura e cambi di topografia. L'evoluzione automatica è sospesa mentre si disegna un gesto per preservare l'ordine degli eventi. Annulla ripristina anche il log; Pulisci inizia un nuovo progetto.
3. Premi **Esporta progetto per stampa**. Il JSON non è un PNG: è la ricetta per ricostruire il foglio. L'esportazione mette in pausa l'evoluzione. I pannelli di confronto diagnostico non sono esportabili come progetto; il progetto non è ancora reimportabile come documento modificabile nel browser.
4. Installa Node.js 20+ (nessun pacchetto npm richiesto). Su Windows trascina il JSON su `avvia-render.bat`, o dalla cartella del progetto usa PowerShell:

```powershell
node render-print.mjs "C:\percorso\gesture-project.json" "opera.png" --width 7000 --tile 256 --cache 12 --dpi 300
```

Per verificare senza disegnare: `node render-print.mjs example_project.json prova.png --width 1000 --tile 128 --cache 8 --dpi 300`.

La proporzione originale del foglio (1000:720) rimane invariata; l'altezza viene calcolata automaticamente. `--dpi` imposta i metadati fisici del PNG, non cambia i pixel. Con `--width 3500` l'output è 3500x2520; con `--width 7000` è 7000x5040. Limite software di 15000 pixel per lato, non un limite prestazionale verificato.

`--tile`: 32-512 pixel (default 256); `--cache`: 4-128 tasselli (default 24, suggerito 12); `--scratch`: cartella esistente per i file temporanei (default directory temporanea di sistema). Un tassello materiale 256² richiede 7 MiB per i 14 canali Float64, più cache di terreno e buffer; l'immagine completa non risiede in RAM. Con una superficie molto pigmentata, il disco può richiedere diversi GB. Il motore è CPU e può essere lento, soprattutto per lunghi periodi di evoluzione o alta risoluzione. La cache è LRU. La cartella temporanea viene eliminata al termine normale/errore gestito. Il PNG RGB 8 bit sRGB è scritto per fasce, con pHYs e compressione lossless.

## Modello
- Le equazioni di deposito, i 97 gruppi di setole, le riserve e la dinamica del gesto provengono dal motore 0.7.2. Due passaggi per impronta: richiesta totale di pigmento per gruppo su tutta l'impronta, poi deposito proporzionale; nessuna ricarica al confine di un tassello.
- Rilievo e fibre ricostruiti a coordinate globali, stesso seed; nessuna ripetizione della texture per tile.
- Stato materiale su disco: transmittance/addizione ottica, umidità, massa, pigmento mobile e 5 momenti. Per ogni passo temporale si carica il tassello più halo, si esegue il solver locale sullo snapshot, si conserva il solo centro, e si committano tutti i centri insieme. Flow Field usa halo di 8 pixel + pad del solver; Ghost usa halo dipendente dalla scala e raggio del kernel.
- Ghost Bleed e CPU Flow Field sono supportati. Le modalità GPU e CPU 0.5 vengono ricostruite usando CPU Flow Field: non sono identiche ai rispettivi solver della preview. L'evoluzione viene elaborata a passi singoli; i risultati ottici possono differire da quelli della preview a passi multipli. Flow Field non è ancora compensato fisicamente per la variazione della scala della griglia, perciò l'evoluzione relativa al foglio può risultare diversa a risoluzioni diverse. Il dettaglio microscopico è ricostruito alla nuova scala, non ingrandito.
- Il foglio rimane opaco con il fondo carta. Nessuna gestione ICC specifica per stampante o carta; sRGB. Non è un renderer CMYK.

## Test riproducibili
`example_project.json` è stato esportato realmente dal browser (due pennellate, acqua, due passi Flow Field e due Ghost Bleed). `test_results.json` contiene i risultati misurati. A 500x360, tasselli 64 e 128 hanno dato zero differenze pixel; il deposito e la massa sono stati conservati entro 1e-12 unità simulate. Il rendering 3500x2520 a 300 DPI è completato, con massimo scostamento temporale di circa 4e-11 unità simulate, picco RSS circa 336 MiB. Il test è su due gesti localizzati: non è un benchmark per opere estese o centinaia di secondi di simulazione. Percorso GPU non verificato. Formati A1/A2 non testati.

`physical-core.js` contiene le funzioni fisiche estratte a scopo di ispezione; `render-print.mjs` è il programma eseguibile autonomo, non necessita di importare quel file.
