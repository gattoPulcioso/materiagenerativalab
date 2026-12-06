# MATERIA 3.6 — Dynamic Palette

Aprire `index.html` in Chrome/Edge. App autonoma, senza dipendenze o server. Per Vercel pubblicare la cartella contenente `index.html` come sito statico (Other, nessun build). Deploy non effettuato.

## Tavolozza dinamica
Nel pannello a destra, i primi sei selettori sono per la prossima generazione (supporto + cinque colori di base). La sezione **Colori dell'opera corrente** mostra invece tutti i pigmenti e le miscele effettivamente disponibili sul dipinto aperto.

- **Aggiungi pigmento**: scegliere nome, colore, mobilità, diffusione, fissazione e sedimentazione. La nuova voce è selezionata per il pennello e per Versa colore. Le masse già depositate non sono ricolorate.
- **Contagocce**: cliccare sulla tela; il colore RGB visibile riempie il campo del nuovo pigmento. Premere Aggiungi pigmento per renderlo disponibile. Non identifica la composizione fisica del colore originale.
- **Crea miscela**: scegliere A, B e quota B. La nuova voce contiene le proporzioni dei pigmenti originali, anche quando si combinano miscele esistenti. Il campione è una stima ottica.
- **Crea e carica**: crea la miscela, seleziona lo strumento Pennello Gesture Lab e ricarica la riserva. Disegnare con il mouse. È possibile versare la stessa miscela selezionando Versa colore.
- **Esporta/Importa palette**: salva e importa le voci e le proprietà, comprese le proporzioni delle miscele. L'importazione aggiunge le voci mancanti, riconosce i duplicati e rimappa i riferimenti ai componenti; non altera il supporto dell'opera corrente.
- I colori aggiunti sono mantenuti nelle nuove opere, a meno che si scelga un altro preset. Le campiture automatiche mantengono la grammatica a cinque colori base; tutti i pigmenti sono selezionabili per i segni gestuali e gli interventi manuali.

## Motore
Le matrici mobile, semilegato e fissato vengono espanse preservando l'indice e i valori di ogni pigmento precedente. Il bridge Gesture Lab utilizza il numero corrente di pigmenti. Il deposito di una miscela è suddiviso nei componenti originali in base alle loro frazioni di massa; ciascun pigmento conserva i suoi coefficienti di trasporto e fissazione. La voce miscela non costituisce un nuovo pigmento fisico. Il colore visibile è calcolato con il modello ottico RGB logaritmico preesistente, non con una simulazione spettrale.

Le ricette versione 4 registrano gli eventi `pigmentAdd` e la riserva del pennello mediante gli eventi precedenti. I vecchi progetti 1–3 sono accettati; verificato un progetto 3.5. Le palette sono file separati `materia-palette` versione 1.

## Limiti
Massimo 16 voci complessive (incluse miscele), 20 milioni di celle-pigmento e limiti di risoluzione preesistenti (1,2 MP per l'interazione, 4 MP per HQ). L'espansione richiede riallocazione di matrici: possono aumentare uso RAM e latenza. Non misurato su hardware reale. Le proprietà fisiche sono scelte artistiche, non dati sperimentali di pigmenti reali. Il contagocce cattura l'aspetto ottico e non le proporzioni dei pigmenti. HQ resta simulazione globale e composizione per tasselli; non è un solver a tasselli. Ghost Bleed/Flow Field specifici dei preset e strumenti reattivi Mixing/Smudge/Scraper mantengono i limiti della 3.5. Il deploy Vercel non è stato eseguito.

## Verifiche
Chromium headless: generazione con risoluzione ridotta 220x300, aggiunta di un sesto pigmento senza variazione dei pixel o delle masse preesistenti, creazione di miscela e carica del pennello, disegno mouse e versamento con componenti distinti, evoluzione e replay pixel-identico, contagocce, import/export con deduplicazione e rimappatura dei riferimenti, nuova tela con palette estesa, riapertura di ricetta 3.5, HQ 1x pixel-identico. Nessun errore JS osservato. Non rivalidate generazione alla risoluzione predefinita e stampa a scale maggiori. Vedi `test-results.json`. `example-recipe.json` e `example.png` sono un test funzionale, non una nuova composizione artistica calibrata.
