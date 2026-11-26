# MONDO LIVE — guida passo passo alla pubblicazione su Netlify

Da zero a sito online in ~10 minuti. Ogni passo ha un **"come so che è ok"**: se il controllo
fallisce, fermati e incollami l'output, te lo leggo io.

> **non vuoi usare il terminale?** c'è `CARICA-SENZA-TERMINALE.md`: si trascina la cartella su
> GitHub dal browser e Netlify si collega al repo. Da lì in poi ogni modifica la fai cliccando la
> matita ✏️ su GitHub, senza comandi e senza token.

> scorciatoia: invece di digitare i comandi a mano, nella cartella del progetto lancia
> `./primi-passi.sh verifica` (controlli) e `./primi-passi.sh github TUO_UTENTE` (prepara git).

---

## Sei su Windows? Parti da qui

I file `.sh` non girano in PowerShell: apri **Git Bash** (lo installi insieme a Git, è il
"Git Bash" nel menu Start). Tutto il resto è identico.

```bash
# in Git Bash il disco C: diventa /c/
cd /c/Users/TUO_UTENTE_WINDOWS/Desktop/mondo-live
ls                      # devi vedere: index.html  netlify  netlify.toml  public  shared  *.sh
./primi-passi.sh github TUO_UTENTE_GITHUB
git push -u origin main
```

Se `git` non è installato: <https://git-scm.com/download/win> → next, next, next
(nell'installazione scegli "Git from the command line and also from 3rd-party software" e
"Checkout as-is" per gli end-of-line, sono i default).

| cosa | dove |
|---|---|
| scompettare la zip | tasto destro → "Estrai tutto…" in `Desktop\mondo-live` |
| terminale da usare | **Git Bash**, non PowerShell, non il Prompt dei comandi |
| path del progetto | `/c/Users/…/Desktop/mondo-live` |
| Node.js | **non ti serve** per pubblicare (Netlify lo ha lui); serve solo per `check-deploy.sh` completo |
| Python | non ti serve affatto (serve solo per `news_server.py` in locale) |
| token GitHub | Git for Windows apre il browser per il login: basta quello |

Se proprio vuoi usare PowerShell, i comandi utili sono solo `git ...` (niente `./`):

```powershell
cd C:\Users\TUO_UTENTE_WINDOWS\Desktop\mondo-live
Copy-Item index.html public\index.html -Force
git init -b main; git add -A
git commit -m "MONDO LIVE: notizie reali con refresh ogni 20 minuti"
git remote add origin https://github.com/TUO_UTENTE/mondo-live.git
git push -u origin main
```

---

## PASSO 0 · recupera i file

Scarica `mondo-live-netlify.zip` dal workspace e **scompattala** in una cartella a piacere,
ad esempio `~/Desktop/mondo-live`. Dentro devi vedere 19 file, tra cui:

```
index.html   netlify.toml   sync.sh   check-deploy.sh   primi-passi.sh
public/index.html
netlify/functions/api.mjs   netlify/functions/refresh.mjs
shared/news-core.mjs
```

**come so che è ok** → `ls` nella cartella mostra `shared/` e `netlify/`. Se `shared/` non c'è,
la zip è vecchia: riprendila dal workspace (≈68 KB).

---

## PASSO 1 · verifica dell'ambiente

```bash
cd ~/Desktop/mondo-live
./primi-passi.sh verifica
```

Serve `git` (per il push) e `node` ≥ 18 (solo se usi la Netlify CLI; con GitHub non ti serve affatto).

**come so che è ok** → l'ultima riga dice `PRONTO: 25 controlli superati`.

---

## PASSO 2 · crea il repository GitHub (30 secondi, solo click)

1. apri <https://github.com/new>
2. **Repository name**: `mondo-live`
3. **NON** spuntare "Add a README file", né ".gitignore", né "license": il repo deve nascere **vuoto**
4. Visibility: **Public** (anche Private funziona)
5. **Create repository**

**come so che è ok** → GitHub ti mostra una pagina con "…or push an existing repository from the command line".

> Non hai un account GitHub? Salta dal PASSO 2 al **RAMO B** in fondo (Netlify CLI, niente GitHub).

---

## PASSO 3 · carica il codice

```bash
./primi-passi.sh github TUO_UTENTE        # mette a posto git, commit e remote, e ti spiega il resto
git push -u origin main
```

Se il push chiede una password: GitHub non accetta più le password account, vuole un
**personal access token** (<https://github.com/settings/tokens>, scope `repo`) oppure il
"Login with browser" dei Git recenti.

**come so che è ok** → output tipo

```
To https://github.com/tuo-utente/mondo-live.git
 * [new branch]      main -> main
```

A questo punto **dimmi "fatto push"**: apro `https://github.com/TUO_UTENTE/mondo-live` e ti
confermo che i 17 file e `shared/news-core.mjs` sono davvero lì.

---

## PASSO 4 · collega Netlify (solo click)

1. apri <https://app.netlify.com/start> (registrati gratis, "Sign up with GitHub" è il più comodo)
2. **Import an existing project from Git** → **GitHub** → scegli `tuo-utente/mondo-live`
   (se non lo vedi: "Configure Netlify on GitHub" → Install → solo su quel repo)
3. imposta i tre campi:

   | campo | valore |
   |---|---|
   | Base directory | *(lascia la radice, vuoto)* |
   | Build command | *(cancella tutto: deve restare vuoto)* |
   | Publish directory | `public` |

4. **Deploy site**

**come so che è ok** → in ~40 secondi "Published" (non "Building..." per sempre, non "Failed").

---

## PASSO 5 · prova che il backend gira

Apri questi due indirizzi (sostituisci l'URL del tuo sito, lo vedi nella dashboard):

```
https://NOME-SITO.netlify.app/api/health   →  {"ok":true,"mode":"netlify"}
https://NOME-SITO.netlify.app/api/news     →  JSON con "items", "counts", "img_proxy":false
```

Poi apri `https://NOME-SITO.netlify.app` e verifica che:
- le card abbiano titoli **reali** e date recenti, non "Demo offline";
- il conto alla rovescia in alto scende (20:00 → 19:59…);
- cliccando una card si apre il lettore con il **testo dell'articolo**, non la home del giornale;
- il meteo di Salerno ha i numeri (viene dal browser, non dal backend).

**come so che è ok** → mandami l'URL e lo controllo da qui: `index 200`, `/api/health` `ok:true`,
numero di notizie e feed raggiungibili.

---

## PASSO 6 · da qui in avanti non devi più fare nulla

- le notizie si aggiornano **da sole ogni 20 minuti** (funzione cron `refresh`)
- per modificare il sito: edit → `./sync.sh` → `git commit` → `git push` = Netlify ripubblica
- per una modifica urgente senza push: Dashboard → **Deploys → Trigger deploy → Deploy site**

---

## RAMO B · senza GitHub (Netlify CLI)

```bash
npm install -g netlify-cli
netlify login
netlify deploy --build --prod      # --build è obbligatorio, vedi sotto
```

`netlify deploy` **senza** `--build` carica solo i file statici: niente funzioni, niente `/api/*`,
il sito resta a "Demo offline". Se una volta installata la CLI vuoi che lanci io il deploy,
dimmi: posso eseguirlo dalla sandbox, ma il `netlify login` resta tuo (ti dà un codice da
incollare nel browser, non serve scrivermi password o token).

⚠️ **Non usare il "drag & drop" della cartella nella dashboard**: carica solo l'HTML e perde le funzioni.

---

## Se qualcosa non va

| sintomo | causa quasi certa | rimedio |
|---|---|---|
| `remote: Repository not found` al push | repo non creato, o nome utente/refuso | rifai `./primi-passi.sh github utente` (corregge il remote), ricrea il repo vuoto |
| `rejected ... non-fast-forward` | il repo era nato con un README | su GitHub → Settings → *Drop branches* su main, oppure `git pull --rebase` e riprova |
| `Support for password authentication was removed` | stai usando la password GitHub | token con scope `repo` o login browser |
| deploy "Failed", `Cannot find module '../../shared/news-core.mjs'` | `shared/` non era nel repo | `git add shared && git commit && git push` |
| il sito dice "Demo offline" | `/api/*` non esiste: funzioni non caricate | controlla che `netlify.toml` sia **nella radice** del repo e che Build command sia vuoto |
| `/api/health` → 404 | deploy fatto senza funzioni / senza `--build` | ripubblica dalla dashboard o `netlify deploy --build --prod` |
| `/api/news` vuoto alla prima visita, pieno dopo | cache fredda + rete del datacenter | apri i **Function logs** nella dashboard: se vedi errori di timeout sui feed, attendi 20 min (il cron riprova) |
| home lentissima solo da VPN/azienda | IP di datacenter bloccati da alcuni editori | normale: prova da rete mobile |
| immagini assenti in poche card | hotlink bloccato dal giornale | già coperto: la card riprova via `/api/img` e se nulla funziona nasconde l'immagine |

Per gli errori "esoterici": Dashboard → **Deploys → log della deploy** e **Logs → Function logs**;
incollami il testo e ti dico riga per riga.
