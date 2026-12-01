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
36 card renderizzate dall'app, 0 errori JS. Suite completa: **45/45** sia in modalità
locale sia contro il pubblico prerenderizzato.

---

## 2 · Cosa onestamente NON otterrai

Le query informative sui fatti del giorno sono una gara che un aggregatore non vince:

| tipo di query | chi la vince | te |
|---|---|---|
| "notizie oggi", "ultime notizie", "news Italia" | ANSA, Repubblica, Corriere, Sky TG24, corriere.it + carosello Google News | nessuna possibilità concreta |
| "notizie Campania oggi", "notizie Veneto oggi" | ANSA Campania, Napoli Today, Il Mattino | **20 pagine con url proprio**, una per regione: `/regione/campania/` (vedi §5d) |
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
/riepilogo/                → l'archivio di tutte le edizioni (hub: è da qui che Google le scopre)
/riepilogo/2026-11-26/     → una pagina statica generata a ogni deploy:
                              le sezioni con 3-4 righe di sintesi scritta da te,
                              orario, fonti citate, link in uscita
/riepilogo/2026-12-01/     → la RASSEGNA AUTOMATICA del giorno: i titoli veri raccolti oggi,
                              raggruppati in temi quando più testate raccontano la stessa
                              vicenda, poi per sezione. Nessun titolo riscritto né tradotto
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
- la sitemap contiene home + l'archivio + **una `<url>` per edizione**, con `<lastmod>` vera
  (misurato il 1° dicembre: 101 url, di cui 4 dei riepiloghi e 96 delle regioni)
- dal 1° dicembre le edizioni non sono più solo quelle che scrivi tu: `build-riepilogo.mjs`
  compone **una rassegna per ogni giorno pubblicato**, e la pagina lo dichiara ad alta voce
  («Rassegna automatica», JSON-LD `CollectionPage` + `ItemList` invece di `NewsArticle`:
  spacciare 135 titoli altrui per nostro articolo sarebbe la cosa sbagliata da segnalare a
  Google). Le edizioni firmate restano e **battono** la rassegna per quel giorno
- ogni affermazione del riepilogo linka l'articolo di origine: se il nostro riassunto contraddice
  l'originale, vince l'originale (è scritto nella pagina)
- l'elenco crawlable in home include i link alle edizioni, quindi Google le scopre anche
  senza eseguire JavaScript

**Che valore ha per la ricerca:** è l'unica pagina del sito che può intercettare ricerche informative
in italiano del tipo "cosa è successo oggi / riepilogo 27 novembre". I titoli delle testate, da soli,
non possono: sono copie. Non aspettarti traffico in una settimana — ma è l'unica gamba su cui puoi
costruire qualcosa, ed è per questo che il rito della sera (chiedere il riepilogo) conta più di
qualsiasi altra modifica tecnica.

**Come si tiene lo stato (e perché una zip nuova non cancella i giorni scorsi).** Lo snapshot del
giorno viene unito a `public/riepilogo/giorni.json`, che prima di essere scritto viene confrontato
con **quello già pubblicato** sul sito: così una build che parte da una cartella vuota riprende la
storia da dove era, non riparte da zero. È lo stesso schema delle regioni, con una differenza
voluta: qui le pagine dei giorni **sono committate** (1 file al giorno, massimo 7), perché se un
giorno la build di GitHub non girasse l'archivio non resta appeso a url inesistenti.

Tre cose che questo sistema **non** può fare, e che è meglio sapere:
- una giornata esiste solo se il sito l'ha pubblicata: i feed RSS raccontano ~48 ore, quindi il
  15 novembre non lo si potrà recuperare mai;
- la pagina pubblica al massimo 48 titoli per restare leggibile, ma i numeri in fondo (e il
  sommario) contano **tutta** la giornata e la pagina lo scrive: «133 notizie raccolte oggi …
  qui ne pubblichiamo 48»;
- i temi nascono solo quando **due o più testate** raccontano la stessa vicenda: nei feed del 1°
  dicembre sono 1 su 133 titoli, perché ANSA e le testate estere inseguono fatti diversi. Il
  corpo della pagina sono le sezioni, non i temi — chi si aspetta «le 5 storie del giorno»
  legga le edizioni firmate.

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
| pagine indicizzate, una per regione | ✓ 20 in `public/regione/<slug>/` + hub `/regioni/`, linkate dalla home |
| pagine **per giorno**, `/regione/veneto/2026-11-30/` | ✓ registro immutabile, finestra di 7 giorni (§5e) |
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
  `command = "node build-riepilogo.mjs && node build-seo.mjs && node build-regioni.mjs || true"`
  (è già quella in `netlify.toml`, da quando le pagine le generiamo): così ogni build — cioè
  ogni `git push`, e anche il pulsante *Trigger deploy* — rigenera il blocco con le notizie del
  momento. Con questa strada però la deploy fallisce se i feed sono lenti: il `|| true` fa
  pubblicare comunque la copia committata in `public/index.html`.

In entrambi i casi il visitatore non nota nulla di diverso: il blocco serve solo a chi non
esegue JavaScript, e l'app lo rimuove comunque all'idratazione. **Vale anche per le 20 pagine
regionali**: sono una fotografia scattata alla build, non un archivio che si aggiorna da solo.

## 5d · Le pagine «notizie di oggi» per regione (`build-regioni.mjs`)

Le query tipo *notizie Veneto oggi* hanno una forma che Google intercetta volentieri: un url
per argomento + giornata. `build-regioni.mjs` (lanciato da `./sync.sh`, dopo `build-seo.mjs`)
scrive **una pagina per ogni regione italiana**:

| | |
|---|---|
| indirizzi | `/regione/veneto/`, `/regione/campania/`, … 20 in tutto + l'hub `/regioni/` |
| contenuto in chiaro | titolo + occhiello + ora + link all'articolo per **12 notizie**, tutte leggibili senza JavaScript |
| fonti | ANSA per 19 regioni (le sue edizioni locali), *Il Friuli* per il Friuli-Venezia Giulia, che su ANSA non esiste |
| metadati | `<title>` e description per regione, canonical proprio, `og:`/`twitter:`, JSON-LD `CollectionPage` (con `spatialCoverage`) + `BreadcrumbList` |
| scoperta | hub `/regioni/` che le linka tutte, paragrafo linkato nella home dentro il blocco crawlable, 21 url in più in `sitemap.xml` (`changefreq: hourly`) |
| con JavaScript attivo | la pagina **è** l'app: si apre già filtrata su quella regione e continua ad aggiornarsi ogni 20 minuti |

Cosa **non** sono, per non farti illudere:

- non sono archivi storici: ognuna mostra le ~48 ore più recenti, e il testo indicizzato è la
  foto della build (`aggiornata a ogni pubblicazione`, dice la pagina stessa) — l'archivio vero,
  giorno per giorno, è la §5e;
- le card regionali non hanno immagine: significava 120 fetch extra per 20 miniature;
- il Trentino-Alto Adige è l'edizione ANSA di Trento, quindi copre anche Bolzano ma non ha
  una pagina in tedesco;
- il nome dello slug deriva dal nome della regione (`valledaosta` → `valle-daosta`), non da una
  tabella SEO costruita a mano.

## 5e · E il giorno dopo? L'indirizzo datato

`/regione/veneto/` viene **riscritto** a ogni pubblicazione: è la fotografia delle ultime 48 ore,
quindi «notizie Veneto del 29 novembre» non ha nessuna pagina. Il generatore risolve così: ogni
pubblicazione lascia anche una pagina **immutabile**, con la data nell'URL.

```
/regione/veneto/2026-11-30/     ← le notizie ANSA Veneto pubblicate quel giorno
/regione/veneto/archivio/        ← l'indice dei giorni registrati (finestra di 7 giorni)
/regioni/archivio.json           ← lo stato: le 20 regioni con i loro giorni, ~76 KB
```

Come funziona, in tre righe: lo snapshot del giorno viene **unito** (mai sovrascritto) a
`public/regioni/archivio.json`, che prima di scrivere viene confrontato con **quello già pubblicato
sul sito** — così una zip preparata da zero non cancella la storia dei mesi scorsi; le pagine dei
giorni finiti fuori finestra vengono cancellate, per non lasciare url orfane.

Cosa bisogna sapere, prima di contarci:

- **il passato non si recupera**: un feed RSS racconta ~48 ore. L'archivio cresce solo dei giorni in
  cui il sito è stato pubblicato; con una pubblicazione settimanale si registrano ~2 giorni su 7;
- le pagine datate **non stanno nel repository** (le genera la CI dentro `public/`):
  20 regioni × 7 giorni = 140+ file, e GitHub da web se ne lascia caricare 100 per volta. Per lo
  stesso motivo la copia committata non le linka — i link li aggiunge la CI, che è l'unica che può
  garantire che quelle pagine esistano (`--senza-archivio`, invocato da `sync.sh`);
- le pagine del giorno sono **statiche e leggere** (~10 KB, un solo `<script>`: il JSON-LD): nessuna
  idratazione, perché un archivio non deve aggiornarsi; e `dateModified` segue l'ultima notizia del
  giorno, non l'orologio della build, quindi rigenerare due volte non riscrive nulla (è verificato);
- gli orari sono in fuso di Roma di proposito (`isoRoma`/`offsetDi` in `shared/archivio-regioni.mjs`):
  una notizia delle 00:01 appartiene al suo giorno, non a quello prima come direbbe UTC.

Come controllarla da te, senza strumenti: `./check-deploy.sh` (sezioni **[2b]** e **[2c]**: le 20 pagine
esistono, sono allineate a `index.html`, ognuna ha il suo canonical, almeno 3 link all'articolo e
il JSON-LD si legge) e, a sito pubblicato, `curl -s https://il-tuo-dominio/regione/veneto/ | grep -o
"<title>[^<]*"` — se leggi il titolo del Veneto, il crawler legge il titolo del Veneto.
Inoltre, sempre dal terminale: `curl -s https://…/regione/veneto/ | sed -n '/SSR:BEGIN/,/SSR:END/p'`
ti mostra l'elenco che Google incontra senza JavaScript.

---

**Da qui in poi serve un'altra deploy** (il token precedente l'hai revocato, giustamente):
queste modifiche sono nel workspace, non ancora sul sito.
