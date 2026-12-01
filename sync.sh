#!/usr/bin/env bash
# sync.sh — aggiorna public/ (la cartella che Netlify pubblica): HTML + blocco SEO prerenderizzato.
# Da lanciare DOPO ogni modifica a index.html e PRIMA di un deploy/push.
#   SNAP_URL=http://127.0.0.1:8000/api/news ./sync.sh   → usa uno snapshot già pronto (veloce)
set -u
cd "$(dirname "$0")"
cp index.html public/index.html

if command -v node >/dev/null 2>&1; then
  # stesso snapshot della build SEO: senza --snap il generatore si andrebbe a riprendere
  # i feed da solo (due minuti e due volte gli stessi identici download)
  RAS=""
  [ -n "${SNAP_URL:-}" ] && RAS="--snap $SNAP_URL"
  node build-riepilogo.mjs $RAS || echo "sync.sh: riepiloghi non generati (controlla riepiloghi/*.json)"
fi
if command -v node >/dev/null 2>&1; then
  if [ -n "${SNAP_URL:-}" ]; then
    node build-seo.mjs --snap "$SNAP_URL" || echo "sync.sh: prerender non riuscito, pubblico la copia senza blocco SEO"
  else
    node build-seo.mjs || echo "sync.sh: prerender non riuscito (feed irraggiungibili?), pubblico la copia senza blocco SEO"
  fi
else
  echo "sync.sh: Node non trovato: pubblico senza prerender SEO (i crawler non vedranno i titoli)"
fi
if command -v node >/dev/null 2>&1; then
  # le pagine indicizzabili per regione (public/regione/<slug>/ + public/regioni/):
  # usano il snapshot regionale e il sitemap appena scritto, quindi vengono per ultime
  REG=""
  [ -n "${SNAP_URL:-}" ] && REG="--snap ${SNAP_URL/api\/news/api\/regioni}"
  # --senza-archivio: le pagine datate le genera la CI, quindi la copia committata non le linka
  node build-regioni.mjs --out public --senza-archivio $REG \
    || echo "sync.sh: pagine regionali non rigenerate (feed regionali lenti?) — il sito funziona, mancano solo le 20 pagine per Google"
fi

echo "public/index.html aggiornato ($(wc -c < public/index.html | tr -d ' ') byte)"
