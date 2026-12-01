# Pubblicare (e aggiornare) il sito **senza mai aprire un terminale**

Ricetta solo click. Serve un account GitHub (gratuito) e il tuo account Netlify.
Tempo: ~8 minuti la prima volta, poi 30 secondi per ogni modifica.

Ho preparato il sito perché funzioni così: in `netlify.toml` la build ora esegue da sola
`node build-riepilogo.mjs && node build-seo.mjs && node build-regioni.mjs`, quindi **a ogni
pubblicazione le pagine per Google, i riepiloghi e le 20 pagine regionali vengono rigenerati con
le notizie di quel momento**. L'ho provato su una copia pulita (1° dicembre, ore 21:36): genera `public/index.html`
(42 link crawlable + il paragrafo con i 20 link alle regioni), `sitemap.xml` con **101 url**,
`feed.xml` con 50 voci, la pagina `/riepilogo/<data-di-oggi>/` con le notizie vere della giornata,
senza toccare i file sorgente.

---

## 1 · Prendi i file

Scarica dal workspace **`mondo-live-netlify.zip`** ed estraila (tasto destro → *Estrai tutto…*)
in una cartella che vedi comoda, per esempio `Desktop\mondo-livè.

Dentro devi contare **62 file**, due dei quali nascosti (`.gitignore` e la cartella `.github`:
vedi il punto 4.2), con le cartelle `public`, `netlify`, `shared`, `riepiloghi`. Un numero che
balla più di così non va bene: da web GitHub carica **al massimo 100 file per volta**.

Cosa sta fuori e cosa sta dentro, e perché:
- **fuori**: le pagine regionali datate (`/regione/veneto/2026-11-30/`) e i loro indici — sono
  55 + 20 file, le genera la CI al momento della pubblicazione. Il *contenuto* però è committato,
  in `public/regioni/archivio.json`: è quello che non va perso fra una build e l'altra.
- **dentro**: le pagine dei riepiloghi (`public/riepilogo/2026-12-01/` e simili, massimo 7) e lo
  stato `public/riepilogo/giorni.json`. Un file al giorno, non 75: conviene tenerle anche nel
  repository, così se un giorno la build di GitHub non girasse il sito resta comunque coerente.

> Avvertenza: `.gitignorè è un file "nascosto" (inizia col punto) e in Windows spesso non si vede.
> Se dopo il caricamento manca, **non è un problema**: serve solo a tenere pulito il repository, il
> sito funziona identico. Per caricarlo comunque: Esplora risorse → Visualizza → Elementi nascosti,
> poi trascina anche quel file.

## 2 · Crea il "contenitore" su GitHub

1. apri <https://github.com/new>
2. *Repository name*: `mondo-live`
3. **non spuntare nulla** (né "Add a README", né ".gitignore", né licenza) → il repo deve nascere vuoto
4. **Create repository**

## 2b · Mostra i file nascosti (altrimenti perdi la cartella che pubblica)

Dentro la cartella estratta c'è una cartella che inizia con un punto: `.github`, ed è **lei** che
dice a GitHub di pubblicare. In Windows di default non si vede, e se non la vedi non la trascini.

1. Esplora risorse → **Visualizza** → **Mostra** → **Elementi nascosti** (Windows 11);
   su Windows 10: Visualizza → spunta **Elementi nascosti**
2. ora dentro la cartella estratta devi vedere `.github` **e** `.gitignore`

Se te ne dimentichi il sito si aggiorna lo stesso, ma **senza le pagine regionali datate**
(`/regione/veneto/2026-11-30/`): è sempre quel file a lanciarne la generazione.

## 3 · Trascina i file (il "push" senza terminale)

1. nella pagina del repo appena creato clicca il link **"uploading an existing file"**
   (è nella riga "…or push an existing repository from the command line")
2. apri il **Esplora risorse** con la cartella `mondo-livè estratta, **seleziona tutto**
   (Ctrl+A) e trascina il mucchietto nel riquadro arancione di GitHub
   - **non trascinare la cartella `mondo-live` dal di fuori**: GitHub la ricreerebbe come
     sottocartella e ti ritroveresti `mondo-live/index.html`, cioè un sito vuoto. Entra nella
     cartella, `Ctrl+A`, e trascina **quello che c'è dentro**
3. aspetta la barra verde "Your file was successfully uploaded", poi scorri in basso e premi
   **Commit changes** (il messaggio proposto va bene)
4. **controlla l'albero**: dalla home del repo devi vedere `netlify/functions/api.mjs`,
   `shared/news-core.mjs`, `public/index.html`, `riepiloghi/2026-11-26.json`,
   `build-regioni.mjs`, `shared/archivio-regioni.mjs`, `public/riepilogo/giorni.json` e la
   cartella `public/regione/` (20 sottocartelle, una per regione). Se `shared/` non c'è la deploy
   fallirebbe: trascina quel file da solo e ripeti.

   Confronto misurato **adesso** (API di GitHub, 1° dicembre ore 21:40): il tuo repo ha **33 file**,
   la zip ne porta **62** → **30 file nuovi**. Nessuno dei 33 è vecchio, quindi **non devi
   cancellare nulla**: il caricamento aggiunge e basta.

   Un solo file va cancellato, ed è una distrazione di novembre: nel repo c'è anche
   **`mondo-live-netlify.zip`** (819 KB, la zip di lavoro che è finita fra i file del sito).
   Non rompe niente, ma pesa: aprilo su GitHub → cestino 🗑 → **Commit changes**.

## 4 · Di' a GitHub di pubblicare sul TUO sito (non su un sito nuovo)

⚠️ **Non usare "Import from Git" su Netlify**: creerebbe un **secondo** progetto con un altro
indirizzo, e tu `mondo-live.netlify.app` ce l'hai già. Uso è il file
`.github/workflows/deploy.yml` che è dentro la cartella: è GitHub che carica i file sul sito
esistente, usando il suo ID.

1. sul repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
   - nome `NETLIFY_AUTH_TOKEN`, valore = un token di Netlify (User settings → Applications →
     New access token). **Incollalo lì, non in chat**: lo vede solo GitHub. Puoi mettergli
     una scadenza a 30/90 giorni, così non resta valido per sempre.
   - nome `NETLIFY_SITE_ID`, valore `531ef587-0dc8-48b0-ba94-cbba7c786dfb`
2. **controlla quel file: è il passo che decide le pagine datate.** Apri su GitHub
   `.github/workflows/deploy.yml` e cerca la riga che comincia con `run: node`.

   - se leggi `node build-riepilogo.mjs && node build-seo.mjs && node build-regioni.mjs` → ok;
   - se l'ultima parte manca (**è la situazione del tuo repo adesso**, verificata poco fa): premi la
     matita ✏️, aggiungi ` && node build-regioni.mjs` in coda a quella riga, **Commit changes**.
     Due secondi; senza quello le pagine `/regione/<regione>/<data>/` non verranno generate **mai**,
     mentre home, notizie e le 20 pagine regionali live funzionerebbero comunque.

   Se `.github` non è arrivato proprio: **Add file → Create new file**, nome esatto
   `.github/workflows/deploy.yml` (GitHub crea da solo le due cartelle), incolla il contenuto del
   file `deploy.yml` che trovi nel workspace, **Commit file**.
3. repo → **Actions** → a sinistra "pubblica su Netlify" → **Run workflow** → **Run workflow**.
   In ~1 minuto devi vedere i pallini verdi su tutti i passi: l'ultimo stampa la risposta di
   `/api/health`, un JSON `{"ok":true,...}`. Se il passo `rigenera le pagine per Google` è giallo
   con "non-zero exit code" la pubblicazione avviene lo stesso (è `continue-on-error`, voluto: i feed
   a volte rispondono lenta) ma mancano le parti prerenderizzate: apri il log e guarda quale dei tre
   generatori ha sbagliato.

Da quel momento **ogni commit su `main` ripubblica da solo** (e la build rigenera anche le pagine
per Google con le notizie di quell'istante).

## 5 · Prova

| apri questo | devi vedere |
|---|---|
| `https://mondo-live.netlify.app/api/health` | `{"ok":true,"mode":"netlify"}` |
| `https://mondo-live.netlify.app/regioni/` | l'hub delle 20 regioni, con l'elenco in chiaro |
| `https://mondo-live.netlify.app/regione/veneto/` | `<title>Notizie di oggi dal Veneto — …</title>` |
| `https://mondo-live.netlify.app/regione/veneto/archivio/` | i giorni registrati, uno per riga |
| `https://mondo-live.netlify.app/regione/veneto/<data-di-oggi>/` | la pagina del giorno: **se è 404 il punto 4.2 non è stato fatto** |
| `https://…/riepilogo/` | l'archivio dei riepiloghi: una riga per ogni giorno pubblicato |
| `https://…/riepilogo/<data-di-oggi>/` | la rassegna di oggi: i titoli delle testate, divisi per temi e sezioni |
| `https://…/sitemap.xml` | elenco di url con `<lastmod>` |
| la home | notizie in italiano per prime, countdown che scende, il menu **🗺️ Regione** con le 20 edizioni locali e il pulsante **🗒 Riepilogo del giorno** |

### ✅ Verificato davvero (27 novembre, ore 01:50 italiane)

La prima pubblicazione automatica è avvenuta **da GitHub**, senza che nessuno di noi due toccasse Netlify:

| controllo | risultato |
|---|---|
| run | `45918963648` → **success**, 67 secondi |
| passi | 7 su 7 verdi (rigenerazione pagine + CLI + deploy + verifica risposta) |
| `sitemap.xml` | `<lastmod>` passata da `2026-11-26T23:08:05Z` a **`2026-11-27T00:50:14Z`** ← la firma di GitHub |
| home | 83.662 byte, HTTP 200 |
| riepilogo | `/riepilogo/2026-11-26/` HTTP 200 |
| backend | `/api/health` → `{"ok":true,"mode":"netlify"}` |

Se un giorno vuoi il dubbio "avrà pubblicato GitHub o no?", apri `https://github.com/…/actions`
e guarda l'ultima run: se è verde e più recente della modifica, ha pubblicato lui.

### ⚠️ Il token: questo NON va cancellato

Il `NETLIFY_AUTH_TOKEN` che hai messo nei segreti di GitHub **deve restare attivo** su Netlify.
Se lo revochi (o scade), la pubblicazione si ferma: si vede subito perché la run diventa rossa sul
passo "pubblica sul sito mondo-live". Gli altri token, quelli usa-e-getta dati in chat, vanno invece
cancellati come sempre.

---

## 6 · Da qui in avanti: aggiornare = modificare un file su GitHub (e basta)

- **cambi una frase del riepilogo** (o ne scrivi uno nuovo): apri il file `riepiloghi/2026-11-26.json`
  su GitHub → matita ✏️ → modifica → **Commit changes**. Netlify se ne accorge e ripubblica da solo.
- **il riepilogo di oggi non lo devi fare tu**: a ogni pubblicazione il sito genera
  `/riepilogo/<data>/` con i titoli veri raccolti nella giornata. Nessuna pagina viene
  sovrascritta: quella di ieri resta com'è stata scritta.
- **vuoi il riepilogo COMMENTATO (scritto da te)**: crea un file nuovo con la data di oggi (icona
  **+** nella cartella `riepiloghi` → nome `2026-12-01.json`) e incollaci il modello in fondo a
  `build-riepilogo.mjs`. Le chiavi sono `data`, `titolo`, `sommario`, `temi[]` (ogni tema ha
  `titolo`, `testo`, `fonte[]` con `nome`/`titolo`/`link`), `numeri[]`, `domani[]`. **Per quel
  giorno il tuo file batte la rassegna automatica**: la pagina firmata sostituisce quella
  generata, che non viene cancellata né aggiunta due volte.
- **nulla da fare per le notizie**: si aggiornano ogni 20 minuti da sole, anche se non pubblichi niente.
- per vedere lo stato della pubblicazione: <https://app.netlify.com/projects/mondo-live/deploys>

## I limiti di questo metodo (per non prenderti in giro)

| cosa | come la risolvi |
|---|---|
| trascinando non puoi **cancellare** file o cartelle | cancellali su GitHub: apri il file → cestino 🗑 → Commit |
| max 25 MB a file, e non puoi rinominare cartelle | non è un problema qui (il sito pesa 418 KB) |
| un commit per volta, no modifiche multiple in blocco | per rifare tutto il sito da capo torna in chat: li preparo io e carichi di nuovo la cartella |
| se la build fallisce, il sito resta alla versione precedente (non si rompe) | è voluto: la deploy mostra "Failed" ma `mondo-live.netlify.app` continua a funzionare |
| la rassegna automatica **non commenta**: elenca i titoli delle testate, non dice cosa ne pensa il sito | è il patto: `shared/rassegna.mjs` non scrive nessun titolo di suo. Se vuoi il commento, scrivi il JSON del giorno (punto 6) |
| la finestra è di 7 giorni, e i feed RSS raccontano solo le ultime ~48 ore | i giorni più vecchi restano nell'archivio solo se il sito era già online; non si possono recuperare a posteriori |
