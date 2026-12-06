# MATERIA 3.6 — Vercel

Pacchetto statico: il motore e l'interfaccia originali non sono stati modificati.

## Pubblicazione tramite GitHub
1. Estrai lo ZIP. Carica i file e la cartella `public` direttamente nella root del repository (non caricare solo lo ZIP).
2. In Vercel importa il repository. Root Directory: la cartella che contiene `vercel.json` e `public` (normalmente la root del repository).
3. Framework Preset: Other. Il file vercel.json imposta l'output in `public` e i comandi install/build come operazioni innocue, senza installazioni o compilazione.
4. Deploy. Se stai aggiornando un progetto esistente, controlla soprattutto Root Directory e rimuovi eventuali vecchie configurazioni incompatibili. Non occorrono variabili ambiente.

## CLI (alternativa)
Con Vercel CLI installata e autenticata, dalla root estratta esegui `vercel --prod`.

## Prova locale
Apri `public/index.html` direttamente nel browser oppure esegui `python -m http.server 8080 --directory public` dalla root e apri http://localhost:8080.

## Verifiche e limiti
Configurazione confrontata con la documentazione ufficiale Vercel; file HTML identico byte per byte all'archivio 3.6. I file applicativi sono nella directory pubblicata. Nessun deploy remoto effettuato; non sono disponibili i log del precedente errore. I test originali del motore sono conservati senza dichiararne una nuova esecuzione. L'app non richiede un backend. Le limitazioni del motore della 3.6 restano invariate.
