# MATERIA 3.9 — Paint Body

## Nuova fisica dei depositi strutturati
Il pannello Materia / Opacità è disponibile in Structured Fields e Tectonic Abstraction. I cinque parametri si applicano alla prossima generazione, non retroattivamente. Il preset Verde materico — impasto opaco è il nuovo preset iniziale.

- Velatura ↔ Materia: frazione di deposito destinata alla componente pastosa (fissata subito); il resto continua a usare il trasporto Deep Fusion. Fondo e velature intenzionali rimangono liquidi. A zero si conserva il modello di deposito della 3.8.
- Potere coprente: coefficiente ottico aggiuntivo della sola massa pastosa, indipendente dalla concentrazione e dalla geometria.
- Compattezza: uniforma il contatto, aumenta il deposito pastoso e riduce l'acqua. Non è un controllo sulla viscosità di un fluido tridimensionale.
- Rilievo / luce radente: intensità della risposta luminosa al gradiente della mappa di spessore; 0 elimina questa risposta. Non modifica la massa.
- Traccia secca / microtexture: modula la densità di deposito e la topografia simulata mediante campi coerenti.

Il solver conserva le mappe di pigmento originali; la nuova mappa bodyMass è un sottoinsieme del pigmento fissato, non ulteriore massa. bodyHeight e sealedHeight rappresentano lo spessore in unità interne; la sottrazione riduce il rilievo dello strato attivo e la fissazione lo archivia. Il modello non simula impasto viscoso in movimento né la propagazione tridimensionale della luce; il rilievo archiviato contribuisce ancora alla topografia apparente. Il nuovo deposito non è applicato ai pennelli Gesture Lab, ai versamenti manuali o alle quattro modalità liquide. Il modello RGB e la simulazione CPU restano approssimati.

Le ricette strutturate nuove usano version/modelVersion 7. Le ricette 6 e precedenti restano leggibili. La geometria iniziale non cambia al variare dei cinque nuovi controlli; la copertura effettiva può variare con la massa. La stima geometrica dello spazio negativo non include il nuovo coefficiente di compattezza.

## Test 3.9
Chromium, HTML caricato in memoria: generazione 480×400, confronto Materia 0/88 a seed e geometria uguali, replay pixel-identico per entrambi, test di singolo deposito a 180×150, protezione del rilievo archiviato e sottrazione dell'attivo, pigmento zero senza rilievo, confronto hash della ricetta 3.8 a 240×200 con la versione originale. Nessun errore JS osservato. Report test-results.json. Non rivalidati HQ, deploy remoto, alta risoluzione e hardware reale. I test precedenti riportati sotto sono storici.

## Documentazione 3.8 (storica)
# MATERIA 3.8 — Motore compositivo

## Grammatica
Le due nuove modalità usano cinque fasi: fondo, campiture principali, forme medie/blocchi/ponti, velature e sottrazioni, ancoraggi e accenti. Le forme sono poligoni procedurali con distanza dal bordo deformata da rumore coerente, deposizione variabile e tessitura anisotropa. Il pigmento e l'acqua entrano nella griglia Deep Fusion. Le famiglie field, block, bridge e trace hanno geometrie, concentrazioni, quantità d'acqua e fissazione diverse. I trace strutturali sono depositi di forma allungata, non pennellate Gesture Lab; i segni opzionali e quelli manuali continuano a usare il motore delle setole. Non sono utilizzate immagini di opere come texture.

## Controlli
Livelli (1–5): numero di passaggi stratigrafici, inclusa la superficie attiva. Blocchi, Ponti, Controforme, Velature, Ancoraggi: quantità delle famiglie. Sovrapposizione: distanza delle masse dai nuclei; Frammentazione: irregolarità delle impronte e numero di ulteriori sottrazioni; Sottrazione: frazione di pigmento asportata, 0 disattiva la rimozione; Tensione geometrica: forma e nitidezza dei depositi; Asimmetria: deviazioni dei centri e orientamenti; Densità velature: massa del fondo e delle velature; Striature verticali: variazione direzionale della densità di deposito, non un modello di scorrimento gravitazionale aggiuntivo. Pendenza e Gravity Drift restano i controlli fisici del flusso. I sei ruoli aggiunti si possono assegnare ai pigmenti e alle miscele della tavolozza.

Lo spazio negativo è ricercato su 11 disposizioni e, quando abilitato, ulteriori 12 scale. La stima tiene conto dei tagli approssimati e dei livelli, ma non dell'evoluzione, del pennello gestuale, della concentrazione effettiva o della percezione ottica. Le velature del fondo contribuiscono alla misura della superficie dipinta; il vuoto visivo può essere molto diverso. Anche il valore misurato dipende dalla soglia di massa. L'obiettivo può non essere raggiungibile. Le dimensioni delle campiture e la concentrazione iniziale mantengono i significati della 3.7. I controlli delle nuove famiglie sono specifici delle modalità strutturate.

## Stratigrafia
`sealLayer` asciuga la superficie attiva, archivia la massa per pigmento, compone otticamente il suo colore con gli strati precedentemente fissati e azzera il materiale attivo. Gli strati archiviati sono protetti; il solvente non li riattiva. Il livello corrente rimane mobile secondo il solver Deep Fusion. Gli strati archiviati non sono modificabili singolarmente: la loro massa è aggregata e il colore composto. `subtract` rimuove massa dai tre stati del solo livello attivo, con maschera irregolare e parziale rimozione di acqua. Non deposita bianco. La massa asportata è contabilizzata per pigmento e inclusa nell'errore di conservazione: depositata = residua + rimossa. Non sono ancora implementate una maschera di riserva permanente, una spatola che trasporta fisicamente il materiale rimosso o una pila liberamente modificabile di tutti gli strati. L'evoluzione tra le fasi è presente ma ai confini di fissazione si forza l'asciugatura; la fluidità tra livelli protetti è quindi deliberatamente ridotta.

## Test effettivi
Chromium headless: generazione 540×452 con seed 4179 e 7822, Tectonic a 540×452, avvio di default a 980×820, preset Verde denso a 720×602. Replay nuova ricetta: confronto pixel per pixel; quattro strati protetti, rimozione positiva, errore di massa netto inferiore a 0,00002 unità nel test 540×452; aggiunta di un pigmento senza alterare la massa archiviata; concentrazione senza alterazioni geometriche; blocchi e ponti azzerabili; profondità 1 senza fissazioni; hash pixel del campione 3.7 uguale a quello del codice 3.7; comando UI Riapri ricetta corrente verificato; HQ 480×400, risultato identico con tile 128 e 256. Test di avvio in memoria, non deploy Vercel. Test precedenti non ripetuti integralmente.

## Limiti
Le nuove forme hanno ancora una componente geometrica evidente e la composizione resta euristica e in parte centrata: non costituisce una riproduzione delle opere di Afro. Il modello ottico RGB è approssimato; CPU, limiti RAM e HQ a griglia completa restano quelli della 3.7. L'archivio aggiunge memoria (massa per pigmento + tre componenti cromatiche per cella). I test HQ sono a dimensioni ridotte, non stampa fine art. Il deploy remoto, i dispositivi mobili e la tavoletta reale non sono stati verificati. La nuova grammatica non implementa tutte le precedenti operazioni proposte (vedi stratigrafia).
