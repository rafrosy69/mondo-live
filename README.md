# MONDO LIVE

Agregatore di notizie reali (ANSA, BBC, Euronews, Carbon Brief, Inside Climate News) con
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
| `build-riepilogo.mjs` / `build-seo.mjs` | generatori lanciati da `sync.sh`: pagine dei riepiloghi, HTML prerenderizzato per i crawler, `sitemap.xml`, `feed.xml` |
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

Il sito capisce da solo in quale dei due modi sta girando (le immagini vengono caricate
direttamente dalle testate su Netlify, tramite `/api/img` in locale).

Prima di ogni push:

```bash
./sync.sh            # copia index.html in public/
./check-deploy.sh    # 25 controlli; esce 1 se qualcosa non va
```
