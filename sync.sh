#!/usr/bin/env bash
# sync.sh — aggiorna public/ (la cartella che Netlify pubblica): HTML + blocco SEO prerenderizzato.
# Da lanciare DOPO ogni modifica a index.html e PRIMA di un deploy/push.
#   SNAP_URL=http://127.0.0.1:8000/api/news ./sync.sh   → usa uno snapshot già pronto (veloce)
set -u
cd "$(dirname "$0")"
cp index.html public/index.html

if command -v node >/dev/null 2>&1; then
  node build-riepilogo.mjs || echo "sync.sh: riepiloghi non generati (controlla riepiloghi/*.json)"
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
echo "public/index.html aggiornato ($(wc -c < public/index.html | tr -d ' ') byte)"
