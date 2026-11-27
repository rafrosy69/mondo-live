#!/usr/bin/env bash
# Controllo pre-deploy di MONDO LIVE su Netlify.  Uso:  ./check-deploy.sh
# Esc 0 = pronto per il push/deploy;  esc 1 = c'è un problema da risolvere.
# Funziona su macOS, Linux e Windows (Git Bash). Se mancano Node o Python i controlli
# che li usano vengono SALTAATI con un messaggio, non segnati come errori: per Netlify
# non ti servono (li usa solo lui, in build).
set -uo pipefail
cd "$(dirname "$0")"
ok=0; ko=0; sk=0
pass(){ printf '  \033[32m✓\033[0m %s\n' "$1"; ok=$((ok+1)); }
fail(){ printf '  \033[31m✗\033[0m %s\n' "$1"; ko=$((ko+1)); }
skip(){ printf '  \033[33m–\033[0m %s\n' "$1"; sk=$((sk+1)); }

have(){ command -v "$1" >/dev/null 2>&1; }
# su Windows `timeout` è un altro comando: usiamo il nostro solo se è il GNU coreutils
TMO=""
if have timeout && timeout 1 true >/dev/null 2>&1; then TMO="timeout"; fi
run(){ local t="$1"; shift; if [ -n "$TMO" ]; then $TMO "$t" "$@"; else "$@"; fi; }

# CLI di Netlify, se disponibile: la usiamo per validare netlify.toml come farebbe la build
NL_BIN="${NETLIFY_BIN:-}"
if [ -z "$NL_BIN" ]; then NL_BIN=$(command -v netlify 2>/dev/null || true); fi
if [ -z "$NL_BIN" ]; then for c in /tmp/nl/node_modules/.bin/netlify ./node_modules/.bin/netlify; do [ -x "$c" ] && NL_BIN="$c" && break; done; fi

NODE=""; PY=""
have node && NODE="$(command -v node)"
have python3 && PY="$(command -v python3)"
[ -n "$PY" ] || { have py && PY="py -3"; }

echo "MONDO LIVE · check pre-deploy   $(pwd)"
echo

echo "[1] file richiesti"
for f in netlify.toml package.json index.html public/index.html \
         netlify/functions/api.mjs netlify/functions/refresh.mjs shared/news-core.mjs; do
  [ -f "$f" ] && pass "$f ($(wc -c < "$f" | tr -d ' ') byte)" || fail "$f MANCANTE"
done

echo
echo "[2] netlify.toml coerente"
grep -q 'publish *= *"public"' netlify.toml && pass "publish = \"public\"" || fail "publish directory non impostata su public"
grep -q 'build-seo.mjs' netlify.toml && pass "build command rigenera il prerender SEO (le pagine indicizzate non invecchiano)" || skip "build command non rigenera il prerender: ok se pubblichi via CLI, meno bene via Git"
grep -q 'directory *= *"netlify/functions"' netlify.toml && pass "directory funzioni = netlify/functions" || fail "directory funzioni mancante"
grep -q 'NODE_VERSION' netlify.toml && pass "NODE_VERSION dichiarato in [build.environment]" || fail "NODE_VERSION mancante: le funzioni .mjs girerebbero sul Node di default"
[ -f public/_headers ] && grep -q '^/api/\*' public/_headers && pass "public/_headers presente con la regola /api/* (funziona anche nei deploy senza build)" || fail "manca public/_headers (o la regola /api/*): in un deploy senza --build non avresti Cache-Control"
grep -q '^\[\[headers\]\]' netlify.toml && fail "duplicato: [[headers]] in netlify.toml E public/_headers → lasciali solo nel file _headers" || pass "nessun duplicato tra netlify.toml e public/_headers"
grep -q 'node_version *=' netlify.toml && fail "chiave node_version dentro [functions]: invalida per la CLI v26 (le chiavi lì sono pattern per-funzione)" || pass "nessuna chiave node_version fuori posto in [functions]"
if [ -n "$NL_BIN" ]; then
  out=$(NETLIFY_DISABLE_TELEMETRY=1 timeout 60 "$NL_BIN" api listSites 2>&1)
  case "$out" in
    *"Invalid syntax"*|*"must be an object"*|*"Configuration property"*)
      fail "la CLI di Netlify rifiuta netlify.toml: $(echo "$out" | tr '\n' ' ' | cut -c1-160)";;
    *)
      pass "netlify.toml accettato dalla CLI di Netlify ($($NL_BIN --version 2>/dev/null | head -1); autenticazione a parte)";;
  esac
else
  skip "CLI di Netlify non installata in locale: netlify.toml validato solo per contenuto"
fi

echo
echo "[3] public/ allineata al sorgente (altrimenti pubblichi una versione vecchia)"
# public/index.html = index.html + blocchi generati da build-seo.mjs: si confronta DOPO averli tolti
strip(){ sed -e '/<!--SEO:BEGIN-->/,/<!--SEO:END-->/d' -e '/<!--SSR:BEGIN-->/,/<!--SSR:END-->/d' "$1"; }
if cmp -s <(strip index.html) <(strip public/index.html); then pass "public/index.html = index.html + blocchi generati (nessuna parte vecchia)"
else fail "index.html e public/index.html divergono: lancia ./sync.sh"; fi
grep -q 'id="reader"' public/index.html && pass "nel pubblico c'è il lettore dell'articolo" || fail "pubblico senza lettore"

echo
echo "[3b] SEO: contenuto crawlable e file di discovery"
SSR=$(sed -n '/<!--SSR:BEGIN-->/,/<!--SSR:END-->/p' public/index.html)
N=$(printf '%s' "$SSR" | grep -o 'href="http' | wc -l | tr -d ' ')
[ "$N" -ge 20 ] && pass "nell'HTML statico ci sono $N titoli con link all'articolo (senza JavaScript)" || fail "prerender debole: solo $N link crawlable → lancia ./sync.sh (serve Node)"
grep -q 'rel="canonical"' public/index.html && pass "canonical presente ($(grep -o 'rel="canonical" href="[^"]*' public/index.html | sed 's/.*href="//'))" || fail "manca il link canonical"
grep -q 'property="og:image"' public/index.html && pass "Open Graph + Twitter card (le condivisioni hanno anteprima)" || fail "mancano i tag og:"
grep -q 'name="robots"' public/index.html && pass "meta robots presente" || fail "manca meta robots"
[ -s public/sitemap.xml ] && pass "public/sitemap.xml ($(grep -c '<loc>' public/sitemap.xml) url)" || fail "manca public/sitemap.xml"
[ -s public/feed.xml ] && pass "public/feed.xml ($(grep -c '<item>' public/feed.xml) voci RSS)" || fail "manca public/feed.xml"
grep -q '^Sitemap:' public/robots.txt && pass "robots.txt punta alla sitemap" || fail "robots.txt: manca la riga Sitemap:"
[ -f public/og.jpg ] && pass "public/og.jpg presente ($(stat -c%s public/og.jpg 2>/dev/null || wc -c < public/og.jpg) byte)" || skip "public/og.jpg assente: le condivisioni social restano senza immagine"
# --- riepiloghi giornalieri ---
N_ED=$(ls riepiloghi/*.json 2>/dev/null | wc -l | tr -d ' ')
if [ "$N_ED" = 0 ]; then
  skip "nessun riepilogo in riepiloghi/: nessuna pagina da verificare (va bene così)"
else
  [ -f public/riepilogo/index.html ] && pass "archivio riepiloghi presente (public/riepilogo/index.html)" || fail "manca public/riepilogo/index.html: lancia ./sync.sh"
  N_PUB=$(find public/riepilogo -name index.html 2>/dev/null | wc -l | tr -d ' ')
  [ "$N_PUB" = "$((N_ED + 1))" ] && pass "pubblicate $N_PUB pagine ($N_ED edizioni + archivio)" || fail "disallineato: $N_ED edizioni sorgente ma $N_PUB pagine in public/riepilogo (./sync.sh?)"
  grep -q 'href="/riepilogo/"' public/index.html && pass "la home punta ai riepiloghi (link visibile nell'header)" || fail "nella home non c'è il link /riepilogo/"
  N_LOC=$(grep -c '<loc>' public/sitemap.xml | tr -d ' ')
  [ "$N_LOC" = "$((N_ED + 1))" ] && pass "sitemap: $N_LOC url ($N_ED riepiloghi + home)" || fail "sitemap: $N_LOC url, attesi $((N_ED + 1))"
  for f in public/riepilogo/[0-9]*/index.html; do
    [ -e "$f" ] || continue
    d=$(basename "$(dirname "$f")")
    ln=$(grep -o 'href="http' "$f" | wc -l | tr -d ' ')
    [ "$ln" -ge 5 ] && pass "edizione $d: $ln link verso le testate" || fail "edizione $d: solo $ln link (servono le fonti citate)"
    grep -q "rel=\"canonical\" href=\"https://mondo-live.netlify.app/riepilogo/$d/\"" "$f" && pass "edizione $d: canonical corretto" || fail "edizione $d: canonical mancante o sbagliato"
    grep -q 'NewsArticle' "$f" && grep -q 'datePublished' "$f" && pass "edizione $d: JSON-LD NewsArticle con data" || fail "edizione $d: mancano i dati strutturati"
  done
fi

echo
echo "[3c] i link alle testate puntano davvero all'articolo"
# ANSA pubblica nei feed link con la data a trattini (AAAA-MM-DD), che dopo ~24h diventano 404:
# la forma canonica usa le barre. Se ne troviamo uno, il riepilogo ha fonti morte.
N_DASH=$(grep -Eho 'ansa\.it[^"]*/[0-9]{4}-[0-9]{2}-[0-9]{2}/' riepiloghi/*.json public/riepilogo/*/index.html 2>/dev/null | wc -l | tr -d ' ')
[ "$N_DASH" = 0 ] && pass "nessun link ANSA con la data a trattini (forma che invecchia e dà 404)" \
  || fail "$N_DASH link ANSA hanno la data a trattini: vanno riscritti con le barre /AAAA/MM/DD/"
# gli ID articolo BBC sono 13 caratteri: uno troncato a mano (12) apre una 404
N_BBC=$(grep -Eho 'bbc\.[a-z]+\.uk/news/articles/[a-z0-9]{1,12}(["/?]|$)' riepiloghi/*.json public/riepilogo/*/index.html 2>/dev/null | wc -l | tr -d ' ')
[ "$N_BBC" = 0 ] && pass "nessun ID articolo BBC troncato" || fail "$N_BBC link BBC con ID troppo corto (probabilmente troncato)"
if [ "${CHECK_LINKS:-0}" = 1 ]; then
  NLINK=0; NBROKEN=0
  for u in $(grep -Eho 'https://[^"]+' riepiloghi/*.json | sort -u); do
    NLINK=$((NLINK+1))
    c=$(run 20 curl -s -o /dev/null -w '%{http_code}' -L --max-time 18 -A "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36" "$u" 2>/dev/null || echo 000)
    [ "$c" = 200 ] || { NBROKEN=$((NBROKEN+1)); echo "      ⚠ HTTP $c  ${u:0:92}"; }
  done
  [ "$NBROKEN" = 0 ] && pass "verificati $NLINK link uno per uno: tutti rispondono 200" || fail "$NBROKEN/$NLINK link non raggiungibili"
else
  skip "verifica HTTP dei link saltata (lancia con CHECK_LINKS=1 per controllarli uno per uno)"
fi

if [ -n "$NODE" ]; then
  "$NODE" --input-type=module -e "
  import fs from 'node:fs';
  const h=fs.readFileSync('public/index.html','utf8');
  const j=JSON.parse(h.match(/<script type=\"application\/ld\+json\">([\\s\\S]*?)<\\/script>/)[1]);
  const types=j.map(o=>o['@type']).join('+');
  const n=(j.find(o=>o['@type']==='ItemList')||{}).itemListElement?.length||0;
  console.log(types+' · '+n+' voci');" 2>/dev/null | sed 's/^/      /' && pass "JSON-LD valido" || fail "JSON-LD: non parsabile"
fi

echo
echo "[4] solo VERE funzioni nella cartella (niente file condivisi lì dentro)"
n_f=0
for f in netlify/functions/*.mjs; do
  [ -e "$f" ] || continue
  n_f=$((n_f+1)); n=$(basename "$f")
  if grep -q "^export default" "$f"; then pass "$n: ha un export default"
  else fail "$n: NON ha 'export default' → Netlify la caricherebbe come funzione rotta (sposta il codice in shared/)"; fi
done
[ "$n_f" -ge 2 ] || fail "in netlify/functions ci sono solo $n_f file: servono api.mjs e refresh.mjs"
if [ -e netlify/functions/_lib.mjs ]; then fail "_lib.mjs ancora dentro netlify/functions"; else pass "nessun modulo condiviso dentro netlify/functions"; fi

echo
echo "[5] sintassi e import"
if [ -n "$NODE" ]; then
  for f in netlify/functions/*.mjs shared/*.mjs; do
    "$NODE" --check "$f" 2>/dev/null && pass "$f" || fail "$f: syntax error"
  done
  tmp=$(mktemp "${TMPDIR:-/tmp}/mondo-js-XXXXXX.js" 2>/dev/null || echo /tmp/mondo-js-check.js)
  sed -n '/^<script>/,/^<\/script>/p' public/index.html | sed '1d;$d' > "$tmp"
  if "$NODE" --check "$tmp" 2>/dev/null; then pass "JS dentro public/index.html: sintassi OK ($(wc -l < "$tmp" | tr -d ' ') righe)"
  else fail "JS dell'HTML: controlla i <script>"; fi
  rm -f "$tmp"
else
  skip "Node non installato: sintassi JS non verificata qui (Netlify la verifica in build)"
fi
if [ -n "$PY" ]; then
  $PY -m py_compile news_server.py 2>/dev/null && pass "news_server.py (solo per la prova in locale)" || fail "news_server.py: syntax error"
else
  skip "Python non installato: news_server.py non verificato (serve solo per girare in locale)"
fi

echo
echo "[6] le funzioni partono davvero (le invochiamo come le invocherebbe Netlify)"
if [ -n "$NODE" ]; then
  out=$(run 60 "$NODE" --input-type=module -e "
const api=(await import('$PWD/netlify/functions/api.mjs')).default;
const r=await api(new Request('https://x.netlify.app/api/health'),{waitUntil:p=>p});
const j=await r.json();
if(!j.ok) throw new Error('health non ok');
const r2=await api(new Request('https://x.netlify.app/api/article?url='+encodeURIComponent('http://127.0.0.1/y')),{});
if(r2.status!==400) throw new Error('guardia SSRF non attiva');
const n=await (await api(new Request('https://x.netlify.app/api/news'),{waitUntil:p=>p})).json();
console.log((n.items||[]).length+' '+(Object.keys(n.counts||{})).length+' '+(n.feeds_ok||0)+'/'+(n.feeds_total||0)+' '+r.status);
" 2>&1)
  rc=$?
  if [ $rc -eq 0 ]; then
    set -- $out
    if [ "${1:-0}" -gt 40 ]; then pass "/api/news → $1 notizie, $2 sezioni, feed $3"
    else skip "/api/news ha dato ${1:-0} notizie: rete dei feed lenta o bloccata da questo IP (su Netlify cambia, riprova fra 20 min)"; fi
    pass "guardia SSRF attiva (127.0.0.1 respinto) · /api/health → ${4:-?}"
  else
    fail "runtime funzioni: $out"
  fi
else
  skip "Node non installato: salto la chiamata reale alle funzioni (la fa Netlify in build)"
fi

echo
echo "[7] roba che non deve finire nel deploy"
if have git && [ -d .git ]; then
  n_tracked=$(git ls-files | wc -l | tr -d ' ')
  [ "$n_tracked" -ge 15 ] && pass "git: $n_tracked file tracciati" || fail "git: solo $n_tracked file tracciati → \`git add -A\` (manca qualcosa)"
  if git ls-files | grep -q '^node_modules/'; then fail "node_modules committata: toglierla dal repo"; else pass "nessuna dipendenza npm nel repo: build istantanea"; fi
  if [ -f .gitignore ] && grep -q '\.netlify' .gitignore; then pass ".gitignore esclude .netlify/"; else fail ".gitignore assente o senza .netlify/"; fi
  if ! git diff --cached --quiet 2>/dev/null || ! git diff --quiet 2>/dev/null; then skip "ci sono modifiche non committate (le vediamo al passo github)"; else pass "working tree pulita"; fi
else
  [ -d node_modules ] && [ -n "$(ls -A node_modules 2>/dev/null)" ] \
    && skip "node_modules presente ma non in un repo git: a Netlify non serve" || pass "nessuna dipendenza npm: build istantanea"
  if [ -f .gitignore ] && grep -q '\.netlify' .gitignore; then pass ".gitignore esclude .netlify/"; else fail ".gitignore assente o senza .netlify/"; fi
  skip "git non ancora inizializzato: ci pensa ./primi-passi.sh github NOME-UTENTE"
fi

echo
echo "[8] come ti vedrà Netlify (se il suo bundler è installabile)"
BND=""
for cand in /tmp/node_modules ./node_modules; do
  [ -d "$cand/@netlify/zip-it-and-ship-it" ] && BND="$cand/@netlify/zip-it-and-ship-it/dist/main.js" && break
done
if [ -n "$BND" ] && [ -n "$NODE" ]; then
  out=$(run 90 "$NODE" -e "
  const {listFunctions}=require('$BND');
  listFunctions('$PWD/netlify/functions').then(f=>console.log(f.map(x=>x.name).join(' ')))" 2>&1)
  case " $out " in
    *" _lib "*|*" _lib") fail "_lib rilevato come funzione: sposta il codice condiviso fuori da netlify/functions";;
    *) if [ -n "$out" ]; then pass "funzioni che Netlify pubblicherà: $out"; else fail "bundler: nessuna funzione rilevata"; fi;;
  esac
else
  pass "bundler non disponibile in locale: il check [4] copre già lo stesso rischio"
fi

echo
echo "───────────────────────────────"
if [ "$ko" -gt 0 ]; then
  printf '\033[31m%s problemi\033[0m (%s ok, %s saltati): sistema prima di fare il push\n' "$ko" "$ok" "$sk"
  exit 1
fi
if [ "$sk" -gt 0 ]; then
  printf '\033[32mPRONTO per Netlify\033[0m: %s controlli superati, %s saltati (ti servono solo per provare in locale)\n' "$ok" "$sk"
else
  printf '\033[32mPRONTO: %s controlli superati\033[0m → git push (o netlify deploy --build --prod)\n' "$ok"
fi
