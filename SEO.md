# MONDO LIVE · visibilità nelle ricerche

Nota scritta il 26/11/2026, con i numeri misurati sul sito reale
(`https://mondo-live.netlify.app`) — non teoria.

---

## 1 · Il problema vero (misurato, non intuito)

Prima di questa sessione, nell'HTML che Netlify serve a chi non esegue JavaScript c'era:

```
53.762 byte totali · di cui 25.742 di <script>
link verso articoli delle testate: 0
sitemap.xml: HTTP 404
canonical / og: / twitter: / JSON-LD: assenti
```

Cioè: per un crawler il sito era **una pagina vuota con del codice dentro**. Google esegue il JS
(con ritardo, ore o giorni dopo la scansione), Bing e gran parte degli altri no — e comunque
il rendering differito allunga i tempi di indicizzazione.

Dopo `./sync.sh` (che ora invoca `build-seo.mjs`):

```
83.388 byte · 40 titoli reali nel corpo della pagina, ognuno con il link all'articolo del giornale
canonical https://mondo-live.netlify.app/ · meta robots · theme-color
og: + twitter:card + og.jpg 1424×752 (riletti dal file, non dichiarati a caso)
JSON-LD: WebSite + ItemList (40 ListItem con url/headline/dateCreated)
sitemap.xml con <lastmod> reale  ·  feed.xml RSS 2.0 con 50 voci, <ttl>20</ttl>
robots.txt: Disallow /api/ + Sitemap: …/sitemap.xml
```

Il blocco prerenderizzato **viene rimosso dall'app appena idrata** (`renderAll()` →
`$("ssr").remove()`): l'utente non vede mai contenuto duplicato, il crawler senza JS sì.
Verificato con jsdom: `#ssr` presente nel file, assente nel DOM dopo l'idratazione,
36 card renderizzate dall'app, 0 errori JS. Suite completa: **40/40** sia in modalità
locale sia contro il pubblico prerenderizzato.

---

## 2 · Cosa onestamente NON otterrai

Le query informative sui fatti del giorno sono una gara che un aggregatore non vince:

| tipo di query | chi la vince | te |
|---|---|---|
| "notizie oggi", "ultime notizie", "news Italia" | ANSA, Repubblica, Corriere, Sky TG24, corriere.it + carosello Google News | nessuna possibilità concreta |
| "notizie Campania oggi" | ANSA Campania, Napoli Today, Il Mattino | nessuna |
| "ANSA Araghchi Kuwait" (la notizia specifica) | la testata che l'ha scritta, che è l'originale | nessuna: Google mostra la fonte |
| "aggregatore notizie leggero senza cookie", "come faccio a leggere tutto in una pagina" | nicchia, poca concorrenza | **realistica** |
| "riepilogo notizie 26 novembre", "sintesi giornata clima" | quasi vuota → contenuto datato e originale | **realistica, vedi §4** |
| la tua pagina come meta ("MONDO LIVE notizie") | branding | arriva subito, ma fruttano poco |

I motivi non sono tecnici:
- **Google News / Top Stories** privilegiano testate con originale-reporting, autorevolezza,
  indirizzo redazionale, indipendenza. Un aggregatore che rimanda ad altri è, per policy,
  "content aggregators… should add original value".
- Le policy anti-**scaled content abuse** e anti-**site reputation abuse** (in vigore dal 2024)
  colpiscono proprio le pagine fatte di sola raccolta di titoli altrui senza valore aggiunto.
- I segnali che contano davvero per la classifica — **link in ingresso**, autorevolezza del dominio,
  anzianità, interazioni — non si comprano con i meta tag.

Aspettativa sensata per un dominio nuovo, senza backlink: **indicizzazione sì, traffico di ricerca
piccolo (decine di visite/settimana se il tema intercetta una nicchia)**. Il tecnico fatto qui sopra
serve a *non essere invisibili*, non a diventare primi.

---

## 3 · Un rischio concreto da valutare (diritti, non SEO)

Il reader interno mostra il **testo estratto dalla pagina del giornale** (misurato oggi:
2 paragrafi, 900 caratteri per un articolo ANSA). Stai ridistribuendo contenuto altrui,
anche se con link e fonte: per la stampa italiana è un terreno conteso (ANSA tutela i propri
articoli via SIAE/Legge 63/2018 sul "diritto connesso" degli editori).

Tre scelte, dalla più prudente:

1. **solo titolo + prime righe + link** (≈300 caratteri): pattern tipico degli aggregatori
   legittimi, nessuna pretesa di sostituire l'originale;
2. come sopra, ma con pagina "metodologia" che spiega fonte, rimando e richiesta di rimozione
   (serve anche per i criteri di Google News: trasparenza editoriale);
3.testo integrale ripubblicato: **non consigliato**.

Se scegli la 1 o la 2 te la implemento (è mezza riga in `shared/news-core.mjs` + una pagina).
Comunque vada, `/api/*` è già `Disallow` in robots.txt: i testi estratti non finiscono in indice.

---

## 4 · La mossa che può davvero portare traffico

Pubblica **contenuto tuo, datato e indicizzabile**, non solo titoli altrui. La più economica
per questo sito:

```
/riepilogo/2026-11-26/     → una pagina statica generata a ogni deploy:
                              le 10 sezioni con 3-4 righe di sintesi scritta da te,
                              orario, fonti citate, link in uscita
```

- è **originale** (il commento/riepilogo lo scrivi tu, o lo genera un modello con le tue note);
- è **datata** → intercetta "riepilogo notizie 26 novembre" e vive per sempre negli archivi;
- crea **pagine vere** (1 al giorno = 30 URL/mese = superfici su cui posizionarsi), mentre ora
  hai un solo URL in sitemap;
- non richiede database: `build-seo.mjs` sa già scrivere file in `public/`, basta un template.

Seconda mossa a costo zero: una pagina `/metodologia/` (come sono scelte le fonti, perché 20
minuti, chi sono, come si chiede una correzione) — è esattamente ciò che Google News chiede in
termini di "editorial transparency", e ti dà una pagina da linkare.

---

## 5 · Cose da fare tu (5 minuti, non automatizzabili da qui)

1. **Google Search Console** → <https://search.google.com/search-console> → *Aggiungi proprietà*
   → **Prefisso URL** → `https://mondo-live.netlify.app/` → ti dà un `<meta name="google-site-verification" content="…">`:
   mandami il contenuto e lo metto in `index.html` (è già previsto il punto d'inserimento).
   In alternativa: verifica tramite DNS se un giorno prenderai un dominio tuo.
2. **Sitemap**: in GSC → *Sitemaps* → `sitemap.xml` → Invia. Poi *Controllo URL* →
   "Richiedi indicizzazione" per la home (accelera la prima scansione).
3. **Bing Webmaster Tools** → <https://www.bing.com/webmasters> → *Importa da Search Console*
   (Bing pesa ancora su ChatGPT/Copilot/edge: per un sito piccolo è il motore che ti dà più visite facili).
4. **Feed**: metti il link `feed.xml` (già nel `<head>`) fra i tuoi canali: chi si iscrive a un
   RSS porta visite ricorrenti e, cosa più utile, **link in ingresso**.
5. **Link in ingresso** (il segnale che sposta la classifica): manda il sito a 2-3 comunità
   pertinenti — un thread su Hacker News/Itreddit/Forum Ubuntu, una segnalazione a "le migliori
   app web italiane", una riga nella tua newsletter/blog. Dieci link pertinenti valgono più di
   qualsiasi meta tag.

---

## 5c · Il riepilogo del giorno (la parte che può davvero posizionarti)

Dal 27 novembre il sito ha anche **contenuto tuo**, non solo titoli altrui: `/riepilogo/AAAA-MM-GG/`.

- ogni edizione ha **canonical proprio**, `og:article:published_time`, JSON-LD `NewsArticle`
  (con `isBasedOnUrl` verso le testate citate) e `BreadcrumbList`
- la sitemap contiene home + **una `<url>` per edizione**, con `<lastmod>` vera
- ogni affermazione del riepilogo linka l'articolo di origine: se il nostro riassunto contraddice
  l'originale, vince l'originale (è scritto nella pagina)
- l'elenco crawlable in home include i link alle edizioni, quindi Google le scopre anche
  senza eseguire JavaScript

**Che valore ha per la ricerca:** è l'unica pagina del sito che può intercettare ricerche informative
in italiano del tipo "cosa è successo oggi / riepilogo 27 novembre". I titoli delle testate, da soli,
non possono: sono copie. Non aspettarti traffico in una settimana — ma è l'unica gamba su cui puoi
costruire qualcosa, ed è per questo che il rito della sera (chiedere il riepilogo) conta più di
qualsiasi altra modifica tecnica.

**Attenzione ai link alle testate.** ANSA pubblica nei feed url dove la data e' scritta con i trattini (`/AAAA-MM-GG`): funzionano per ~24 ore e poi diventano 404. La forma canonica usa le barre (`/AAAA/MM/GG/`): e' quella da mettere nei riepiloghi. `check-deploy.sh` (sezione `[3c]`) rifiuta la prima; gli id articolo BBC sono 13 caratteri e un id troncato a mano apre una 404, quindi controlla anche quelli. Per verificarli davvero uno per uno: `CHECK_LINKS=1 ./check-deploy.sh`.

## 6 · Stato tecnico attuale (già a posto, per il tuo controllo)

| voce | stato |
|---|---|
| HTTPS + redirect `http → https` | ✓ 301 verificato |
| `Cache-Control: max-age=60` sulla home, `no-store` su `/api/*` | ✓ via `public/_headers`, verificato con `curl -I` |
| `/api/*` esclusa da robots | ✓ |
| `<html lang="it">`, title, description | ✓ (già presenti) |
| un solo `<h1>` | ✓ (non l'ho duplicato nel blocco SSR) |
| niente pagine fantasma indicizzate | ✓ il reader è un modale client-side, non un URL |
| `sitemap.xml` / `feed.xml` | ✓ generati con `lastmod`/`pubDate` reali |
| og.jpg | ✓ 1424×752, 68 KB |

## 5b · Un limite da conoscere: l'elenco crawlable è una *foto*

Il blocco prerenderizzato viene scritto da `build-seo.mjs` **al momento del deploy**: è la
fotografia delle notizie di quell'istante. Il cron `refresh` aggiorna le API e quindi ciò che
vede un visitatore, ma **non può riscrivere l'HTML statico** (le funzioni non hanno accesso ai
file pubblicati). Risultato: dopo qualche giorno la pagina "in chiaro per i crawler" mostra
titoli vecchi, mentre l'app mostra quelli nuovi.

Due rimedi, scegli tu:

- **pigiù (consigliato per come pubblichiamo ora):** ogni settimana `./sync.sh` e redeploy.
  Sono 2 comandi, e ogni deploy aggiorna anche `sitemap.xml`/`feed.xml` con date vere.
- **automatico, ma serve una deploy da Git:** in `netlify.toml` metti
  `command = "node build-seo.mjs || true"` (invece di lasciarlo vuoto): così ogni build — cioè
  ogni `git push`, e anche il pulsante *Trigger deploy* — rigenera il blocco con le notizie del
  momento. Con questa strada però la deploy fallisce se i feed sono lenti: il `|| true` fa
  pubblicare comunque la copia committata in `public/index.html`.

In entrambi i casi il visitatore non nota nulla di diverso: il blocco serve solo a chi non
esegue JavaScript, e l'app lo rimuove comunque all'idratazione.

---

**Da qui in poi serve un'altra deploy** (il token precedente l'hai revocato, giustamente):
queste modifiche sono nel workspace, non ancora sul sito.
