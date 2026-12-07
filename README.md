# MATERIA 4.7 — Riempi tutta la tela

Aprire `public/index.html` localmente oppure distribuire il contenuto dello ZIP come sito statico su Vercel. Il file vercel.json è nella radice; Framework Other, Output Directory public; nessuna dipendenza o variabile d'ambiente.

## Uso
Nella sezione Generazione selezionare **Riempi tutta la tela**, scegliere l'intensità del fondo (10–100%, default 55%) e premere Genera. Seed, modalità e palette sono a scelta. Il fondo viene depositato fisicamente e fissato; la composizione cerca una copertura geometrica più ampia. Il controllo è disattivato all'avvio, viene registrato nella ricetta e ripristinato all'importazione. Il pulsante Tela vuota resta tale.

Il fondo usa i ruoli cromatici già assegnati (ground e primaryB, con fallback) e non un colore aggiunto al PNG. Le controforme possono scoprire il fondo fissato. I corridoi di Affioramento sono valutati al netto della massa di fondo; se la composizione non lascia un intervallo utile la regia scarta i gesti. A differenza della modalità normale il pianificatore può aumentare le dimensioni delle campiture e cerca spazio negativo geometrico zero.

## Verifiche
Sei modalità, sei seed, tre palette, 128×108 px: deposito su tutti i pixel, replay identico, modalità spenta identica alla 4.6. Chromium: interruttore, Genera, replay, disattivazione, nessun errore JS, avvio automatico escluso per il test. Affioramento seed 7822 a 490×410: replay identico; nessun corridoio utile (quattro gesti scartati). Non testati deploy remoto, HQ, tutte le combinazioni estetiche.
