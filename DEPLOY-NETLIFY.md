# Mettere MONDO LIVE su Netlify

## STATO ATTUALE: online ✓

| cosa | valore |
|---|---|
| sito | **https://mondo-live.netlify.app** |
| id sito | `531ef587-0dc8-48b0-ba94-cbba7c786dfb` · account/team `rafrosy69` |
| dashboard | https://app.netlify.com/projects/mondo-live |
| funzioni live | `api` (route `/api/*`) e `refresh` (schedule `*/20 * * * *`) · runtime `nodejs22.x` · region `cmh` = us-east-2 |
| deploy | `6b089af9a4c295727300dc12` (SEO + verifica Search Console) in 5,6 s · prima: `6b0882165ea34d645a150663` |
| SEO live | HTML statico con 40 titoli+link, canonical, og:/twitter:, JSON-LD, `sitemap.xml`, `feed.xml`, `googlee12fb1779d22f381.html` → tutto HTTP 200 |
| verifica | suite browser **56/56 in entrambe le modalità** (+ 22/22 «solo italiano», 23/23 traduttore, **23/23 pagine regionali**, **35/35 archivio per giorno**), `check-deploy.sh` **64 controlli superati / 2 saltati**, `/api/health` `{"ok":true,"mode":"netlify"}` (0,28 s), `/api/news` ~150 notizie · 9 sezioni · feed 28/28 · metà già in italiano · `/api/regioni` 120 notizie da 20 regioni (feed 20/20) · 20 pagine `/regione/<regione>/` + hub `/regioni/` servite con HTTP 200 |

Ripubblicare dopo una modifica (serve un token valido: quello usato per il primo deploy va revocato):

```bash
cd /home/user
./sync.sh && ./check-deploy.sh
NETLIFY_AUTH_TOKEN='<token>' netlify deploy --prod \
  --site 531ef587-0dc8-48b0-ba94-cbba7c786dfb \
  --dir public --functions netlify/functions \
  --skip-functions-cache --message "cosa è cambiato"
```

Con questo comando **non** viene eseguita una build: per gli header di cache e sicurezza conta
`public/_headers`, non le sezioni `[[headers]]` di `netlify.toml` (motivo per cui sono state spostate lì).

Netlify non esegue Python, quindi il backend (`news_server.py`) è stato tradotto in
JavaScript dentro `netlify/functions/`. Il sito (`public/index.html`) è lo stesso file:
riconosce da solo se sta parlando con le funzioni Netlify o con il server Python locale.

```
public/index.html             il sito (identico a ../index.html: usa ./sync.sh)
netlify/functions/api.mjs     /api/news · /api/article · /api/img · /api/weather · /api/health
netlify/functions/refresh.mjs cron ogni 20 minuti: rigenera lo snapshot
shared/news-core.mjs          raccolta feed + estrazione testi + cache (nessuna dipendenza)
netlify.toml                  publish=public + funzioni + NODE_VERSION
public/_headers               header di cache e sicurezza (valgono anche senza build)
check-deploy.sh               30 controlli prima del push/deploy
```

Nessun `npm install`: le funzioni usano solo `fetch` e regex, quindi la build è istantanea.

**`NODE_VERSION` va in `[build.environment]`, non in `[functions]`:** da Netlify CLI v26 in poi
ogni chiave dentro `[functions]` è interpretata come *pattern per singola funzione* e deve essere
un oggetto. Mettere `node_version = "22"` lì dentro fa fallire la risoluzione della config con
`Configuration property functions.node_version must be an object` (errore riprodotto con
`netlify-cli/26.2.0`). Verifica locale rapida: `netlify api listSites` → se risponde (anche con
`Unauthorized`) la config è valida; se risponde `Invalid syntax` il file è rotto.

**Perché `shared/` sta fuori da `netlify/functions/`:** il bundler di Netlify
(`zip-it-and-ship-it`, verificato in locale con la v14.7.1) considera *ogni* `.mjs` dentro la cartella
delle funzioni una funzione da pubblicare. Il modulo condiviso sarebbe diventato una funzione
fantasma `/_lib`. Spostandolo, il bundler lo inlinea comunque nei bundle di `api` e `refresh`
(e i due bundle, eseguiti fuori dal repo, rispondono correttamente).

---

## VIA CONSIGLIATA · GitHub → Netlify (5 minuti, e gli aggiornamenti restano automatici)

GitHub non ospita il backend, ma è il modo migliore per *consegnarlo* a Netlify:
Netlify si collega al repository e fa una nuova deploy a ogni `git push`.

1. su GitHub crea un repository **vuoto** (niente README, niente .gitignore), ad esempio `mondo-live`;
   take note del nome utente. Poi, dalla cartella del progetto:
   ```bash
   cd <cartella-del-progetto>
   ./sync.sh && ./check-deploy.sh      # copia pubblica + 25 controlli (deve dire PRONTO)
   git remote add origin https://github.com/TUO-UTENTE/mondo-live.git
   git push -u origin main
   ```
   Se parti da una cartella **senza** git, prima:
   ```bash
   git init -b main
   git add index.html public netlify shared netlify.toml package.json sync.sh \
           news_server.py README.md DEPLOY-NETLIFY.md Dockerfile .gitignore check-deploy.sh
   git commit -m "MONDO LIVE: notizie reali con refresh ogni 20 minuti"
   ```
   (l'elenco è già quello giusto: `shared/` e `check-deploy.sh` inclusi)

2. su <https://app.netlify.com/start> → **Import an existing project** → GitHub → `mondo-live`
3. Netlify legge `netlify.toml` da solo. Controlla questi tre campi e premi **Deploy**:
   - Base directory: la radice
   - Build command: `node build-riepilogo.mjs && node build-seo.mjs && node build-regioni.mjs || true` ( arriva già da `netlify.toml`)
   - **importante:** il workflow `.github/workflows/deploy.yml` pubblica con `netlify deploy --dir public`
     **senza `--build`**, quindi la build command di `netlify.toml` non viene eseguita: a rigenerare le
     pagine ci pensa il passo `rigenera le pagine per Google` del workflow, che ora include anche
     `node build-regioni.mjs`. Se un giorno le pagine datate (/regione/veneto/2026-11-30/) sparissero,
     guarda lì: significa che quel passo è andato in errore (è `continue-on-error: true`, non blocca la
     pubblicazione) oppure che il deploy è stato fatto trascinando la cartella senza rigenerare.
   - Publish directory: `public`
4. in ~40 secondi hai `https://nome-sito.netlify.app` — apri e verifica.

Dopo la prima deploy **non devi più toccare nulla**: la funzione `refresh` ripulisce i feed
ogni 20 minuti, e la home resta servita dalla cache (risposta in pochi millisecondi).

## VIA SENZA TERMINALE · trascina la cartella su GitHub (vedi CARICA-SENZA-TERMINALE.md)

Non serve GitHub né il terminale sul tuo PC: basta un **personal access token** di Netlify
(*User settings → Applications → New access token*, i nuovi token iniziano con `nfp_`).
Con quello la CLI lavora senza `netlify login`:

```bash
NETLIFY_AUTH_TOKEN=<il-tuo-token> netlify deploy --build --prod --site-name mondo-live
# oppure, senza build (evita che la CLI provi a cambiare versione di Node in locale):
netlify functions:build -s netlify/functions -f .netlify/functions   # bundling ufficiale
NETLIFY_AUTH_TOKEN=<token> netlify deploy --prod --dir public --functions netlify/functions
```

Il token dà accesso all'account: **revocalo** appena il sito è online (stella pagina → *Delete*).
Non va mai scritto in un file del progetto: vive solo nella variabile d'ambiente del comando.

## VIA VELOCE · solo Netlify CLI (se non vuoi GitHub)

```bash
npm i -g netlify-cli
cd <cartella-del-progetto>
netlify login
netlify deploy --build --prod        # legge netlify.toml e carica anche le funzioni
```
`netlify deploy` senza `--build` **non** include le funzioni: serve `--build` (o la GitHub deploy).

## Dopo la deploy: controlli rapidi

| Cosa | Come |
|---|---|
| API viva | apri `https://TWO-SITO/api/health` → `{"ok":true,"mode":"netlify"}` |
| Notizie | `https://TWO-SITO/api/news` → JSON con `items`, `counts`, `img_proxy:false` |
| Cron attivo | Dashboard → **Site configuration → Build & deploy → Functions** oppure `netlify functions:list` |
| Log errori | `netlify function:log` da terminale, o Dashboard → Function logs |

## Dominio

Va benissimo il sottodominio gratuito `https://nome-sito.netlify.app`.
Se più avanti vuoi un tuo dominio: **Domain settings → Add custom domain**, poi in `netlify.toml`
non serve nulla e i DNS del tuo registrar vanno puntati a Netlify (il pannello te li mostra:
CNAME `name.tua-dominio.netlify.app`, oppure i loro DNS server).

## Limiti onesti di questa architettura

- **Timeout funzioni**: le funzioni sincrone hanno un limite breve (ordine dei 10 secondi).
  Per questo `/api/news` risponde dallo snapshot in cache e l'arricchimento di immagini e
  occhielli prosegue in background (`waitUntil`); con la cache fredda la prima visita può
  richiedere 1-3 secondi e mostrare qualche card senza miniatura.
- **Cache per-container**: Netlify può congelare o riavviare i container, quindi la cache non
  è garantita tra una visita e l'altra (il cron la tiene calda finché il container vive).
  È il motivo per cui NON ho usato un database: per un aggregatore basta.
- **Gli host dei feed possono bloccare gli IP dei datacenter**: se una testata inizia a
  rispondere 403, la sezione resta vuota ma il sito non si rompe (gli altri feed continuano,
  e senza notizie appare l'avviso "Demo offline").
- **Testo integrale**: viene estratto dalla pagina della testata al momento del click. Le
  note brevi sono complete, gli articoli con paywall o con markup insolito possono risultare
  troncati: per quello il pulsante forte è sempre **"Leggi su ansa.it ↗"**.
- **Diritti**: testi e immagini restano delle testate. Uno snapshot con stralcio + link
  all'originale è l'uso normale di un reader; la republicazione integrale è un'altra cosa, e
  per un sito pubblico è il caso di limitarsi all'occhiello + link.
- Il cron di Netlify ha una precisione di minuti, non di secondi.

## Per tornare in locale

```bash
python3 news_server.py     # http://localhost:8000  (stesso sito, stessa interfaccia API)
```
