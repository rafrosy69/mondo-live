# Pubblicare (e aggiornare) il sito **senza mai aprire un terminale**

Ricetta solo click. Serve un account GitHub (gratuito) e il tuo account Netlify.
Tempo: ~8 minuti la prima volta, poi 30 secondi per ogni modifica.

Ho preparato il sito perché funzioni così: in `netlify.toml` la build ora esegue da sola
`node build-riepilogo.mjs && node build-seo.mjs`, quindi **a ogni pubblicazione le pagine per
Google e i riepiloghi vengono rigenerati con le notizie di quel momento**. L'ho provato su una
copia pulita: genera `public/index.html` (42 link crawlable), `sitemap.xml` con 2 url, `feed.xml`
con 50 voci, senza toccare i file sorgente.

---

## 1 · Prendi i file

Scarica dal workspace **`mondo-live-netlify.zip`** ed estraila (tasto destro → *Estrai tutto…*)
in una cartella che vedi comoda, per esempio `Desktop\mondo-live`.

Dentro devi contare **33 file** (più la cartella `.github`, che è nascosta: vedi il punto 4.2),
con le cartelle `public`, `netlify`, `shared`, `riepiloghi`.

> Avvertenza: `.gitignore` è un file "nascosto" (inizia col punto) e in Windows spesso non si vede.
> Se dopo il caricamento manca, **non è un problema**: serve solo a tenere pulito il repository, il
> sito funziona identico. Per caricarlo comunque: Esplora risorse → Visualizza → Elementi nascosti,
> poi trascina anche quel file.

## 2 · Crea il "contenitore" su GitHub

1. apri <https://github.com/new>
2. *Repository name*: `mondo-live`
3. **non spuntare nulla** (né "Add a README", né ".gitignore", né licenza) → il repo deve nascere vuoto
4. **Create repository**

## 3 · Trascina i file (il "push" senza terminale)

1. nella pagina del repo appena creato clicca il link **"uploading an existing file"**
   (è nella riga "…or push an existing repository from the command line")
2. apri il **Esplora risorse** con la cartella `mondo-live` estratta, **seleziona tutto**
   (Ctrl+A) e trascina il mucchietto nel riquadro arancione di GitHub
   - puoi trascinare anche la cartella intera: GitHub ricrea le sottocartelle
3. aspetta la barra verde "Your file was successfully uploaded", poi scorri in basso e premi
   **Commit changes** (il messaggio proposto va bene)
4. **controlla l'albero**: dalla home del repo devi vedere `netlify/functions/api.mjs`,
   `shared/news-core.mjs`, `public/index.html`, `riepiloghi/2026-11-26.json`.
   Se `shared/` non c'è, la deploy fallirebbe: carica quel file trascinandolo da solo.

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
2. se `.github/workflows/deploy.yml` non è arrivato insieme al trascinamento (le cartelle che
   iniziano con un punto sono **nascoste** in Windows), crealo a mano:
   **Add file → Create new file**, nel campo del nome scrivi esattamente `.github/workflows/deploy.yml`
   (GitHub crea da solo le cartelle `.github` e `workflows`), incolla il contenuto del file
   `deploy.yml` che trovi nel workspace, **Commit file**.
3. repo → **Actions** → a sinistra "pubblica su Netlify" → **Run workflow** → **Run workflow**.
   In ~1 minuto devi vedere i pallini verdi su tutti i passi, e in fondo
   `home: HTTP 200` + `riepilogo: HTTP 200`.

Da quel momento **ogni commit su `main` ripubblica da solo** (e la build rigenera anche le pagine
per Google con le notizie di quell'istante).

## 5 · Prova

| apri questo | devi vedere |
|---|---|
| `https://…/api/health` | `{"ok":true,"mode":"netlify"}` |
| `https://…/riepilogo/` | l'archivio dei riepiloghi |
| `https://…/sitemap.xml` | elenco di url con `<lastmod>` |
| la home | notizie, countdown che scende, e il pulsante **🗒 Riepilogo del giorno** |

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
- **vuoi il riepilogo di oggi**: crea un file nuovo con la data di oggi (icona **+** nella cartella
  `riepiloghi` → nome `2026-11-27.json`) e incollaci il modello che trovi in fondo a
  `build-riepilogo.mjs`. Puoi scriverlo anche a orecchio: le chiavi sono `data`, `titolo`,
  `sommario`, `temi[]` (ogni tema ha `titolo`, `testo`, `fonte[]` con `nome`/`titolo`/`link`),
  `numeri[]`, `domani[]`.
- **nulla da fare per le notizie**: si aggiornano ogni 20 minuti da sole, anche se non pubblichi niente.
- per vedere lo stato della pubblicazione: <https://app.netlify.com/projects/mondo-live/deploys>

## I limiti di questo metodo (per non prenderti in giro)

| cosa | come la risolvi |
|---|---|
| trascinando non puoi **cancellare** file o cartelle | cancellali su GitHub: apri il file → cestino 🗑 → Commit |
| max 25 MB a file, e non puoi rinominare cartelle | non è un problema qui (il sito pesa 418 KB) |
| un commit per volta, no modifiche multiple in blocco | per rifare tutto il sito da capo torna in chat: li preparo io e carichi di nuovo la cartella |
| se la build fallisce, il sito resta alla versione precedente (non si rompe) | è voluto: la deploy mostra "Failed" ma `mondo-live.netlify.app` continua a funzionare |
