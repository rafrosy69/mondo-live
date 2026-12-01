# MONDO LIVE

Agregatore di notizie reali (ANSA, Repubblica, BBC, Euronews, Greenme, Carbon Brief, Inside Climate News) con
lettore dell'articolo integrale, sezioni per argomento e aggiornamento ogni 20 minuti.

Due file, nessuna dipendenza esterna (solo libreria standard Python 3.9+):

| File | Ruolo |
|---|---|
| `index.html` | il sito (HTML + CSS + JS, un solo file) |
| `news_server.py` | server web + API in modalità locale: scarica i feed, estrae i testi degli articoli, fa da proxy per le immagini, legge il meteo |
| `public/index.html` | la copia pubblicata online (aggiornala con `./sync.sh`) |
| `netlify/functions/` | il backend in JS per Netlify: `api.mjs` (tutte le `/api/*`) e `refresh.mjs` (cron ogni 20 min) |
| `shared/news-core.mjs` | logica condivisa (feed + estrazione + cache). **Non va nella cartella delle funzioni**: Netlify tratta ogni `.mjs` lì dentro come una funzione |
| `riepiloghi/AAAA-MM-GG.json` | il **riepilogo del giorno** scritto dalla redazione: diventa `public/riepilogo/<data>/` con dati strutturati, ed è l'unico contenuto originale del sito |
| `build-riepilogo.mjs` / `build-seo.mjs` / `build-regioni.mjs` | generatori lanciati da `sync.sh`: pagine dei riepiloghi, HTML prerenderizzato per i crawler, `sitemap.xml`, `feed.xml`, e le 20 pagine `/regione/<regione>/` + hub `/regioni/` + archivio per giorno `/regione/<regione>/<data>/` |
| `shared/archivio-regioni.mjs` | la memoria delle pagine regionali: unione senza sovrascrittura, finestra di 7 giorni, e le pagine del giorno e dell'indice rese come HTML statico |
| `check-deploy.sh` | 46 controlli prima di pubblicare: file, config, sintassi, funzioni che partono davvero |

## Esecuzione locale

```bash
python3 news_server.py          # poi apri http://localhost:8000
```

## Variabili d'ambiente (utili per il deploy)

| Variabile | Default | Significato |
|---|---|---|
| `PORT` | `8000` | porta di ascolto (i PaaS la iniettano da soli) |
| `HOST` | `0.0.0.0` | interfaccia di ascolto |
| `REFRESH_MIN` | `20` | minuti tra un aggiornamento dei feed e l'altro (anche lato server, senza visitatori) |
| `GZIP` | `1` | compressione della home page (`0` per disattivarla) |
| `RATE_ARTICLE` | `45` | richieste/min per IP a `/api/article` |
| `RATE_IMG` | `600` | richieste/min per IP a `/api/img` |

## API

- `GET /api/news[?fresh=1]` — notizie divise per sezione (`?fresh=1` salta la cache)
- `GET /api/regioni[?fresh=1]` — le 20 edizioni regionali (6 notizie per regione, `{regione, source, items[]}`)
- `GET /api/article?url=<link>&title=<titolo>` — occhiello, paragrafi e immagine dell'articolo
- `GET /api/img?url=<link immagine>` — proxy delle immagini (necessario dove l'hotlinking è bloccato)
- `GET /api/weather` — meteo reale di Salerno (Open-Meteo)
- `GET /api/health` —Controllo di vitalità

## Dove metterlo online

Il progetto **non è un sito statico**: `/api/news` e `/api/article` eseguono codice al momento
della richiesta. Due modi equivalenti, stessa interfaccia API:

| Dove | Come | Note |
|---|---|---|
| **Netlify** (consigliato per pubblicare) | cartelle `public/` + `netlify/functions/`, già pronte: `netlify.toml` incluso | backend tradotto in JS (`netlify/functions/` + `shared/news-core.mjs`), nessuna dipendenza npm, cron `*/20 * * * *` che rigenera lo snapshot. Istruzioni in `DEPLOY-NETLIFY.md` |
| **PythonAnywhere / Render / Railway / VPS** | `python3 news_server.py` (c'è anche il `Dockerfile`) | codice identico a quello che hai provato qui |

- **titoli in inglese tradotti** in automatico nel browser del lettore (MyMemory, senza chiavi
  API nel codice): i ~60 item su ~150 che arrivano da BBC/Euronews escono in italiano, il
  titolo originale resta nel `title` della card e il link punta sempre alla testata. Interruttore
  `#tlBtn` in testata, cache in `localStorage`, e pausa di 6 ore se il servizio gratuito finisce la
  quota (a quel punto i titoli restano in inglese: nessuna traduzione inventata).
- **prima le italiane** (`itFirst` in `index.html`): appena apri il sito nastro, hero e griglia
  partono dalle notizie in italiano e solo dopo elencano le straniere, restando in ordine
  cronologico dentro i due gruppi. Vale anche a filtro spento, quindi la homepage non è mai
  un muro di titoli in inglese.
- **solo italiano** (pulsante `#itBtn`, acceso per default): il nastro ULTIM'ORA, le sezioni e i
  riepiloghi mostrano soltanto le notizie delle testate italiane (ANSA, Repubblica, Greenme,
  Euronews IT). Le altre restano nel payload e ricompaiono premendo il pulsante; la scelta è
  salvata in `localStorage` (`ml:soloIt`). Se una sezione non ha nulla in italiano il sito lo dice
  e offre «mostrale» invece di restare muto; se il nastro resterebbe vuoto ripiega sulle straniere.
  I filtri sono nel client (`passLang` / `onlyLang` in `index.html`).
- **20 regioni** (`#regioneSel`, `GET /api/regioni`): una vista per ogni regione italiana con la
  sua edizione locale — ANSA per 19 di esse, *Il Friuli* per il Friuli-Venezia Giulia (ANSA non
  pubblica un feed regionale lì). La vecchia sezione "Campania" non esiste più: è una delle 20.
  Lo snapshot regionale è separato da quello delle sezioni (`buildRegioni` nel core,
  `build_regioni` nel server) così la home non deve aspettare 20 feed in più; le card si aprono
  nel lettore come tutte le altre, e `check-deploy.sh` verifica la rotta a ogni pubblicazione.

Il sito capisce da solo in quale dei due modi sta girando (le immagini vengono caricate
direttamente dalle testate su Netlify, tramite `/api/img` in locale).

Prima di ogni push:

```bash
./sync.sh            # copia index.html in public/
./check-deploy.sh    # 25 controlli; esce 1 se qualcosa non va
```
