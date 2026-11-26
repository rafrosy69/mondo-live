#!/usr/bin/env bash
# primi-passi.sh — ti accompagna dalla cartella scaricata al sito online.
#   ./primi-passi.sh verifica             controlla tutto, non modifica niente
#   ./primi-passi.sh github TUO_UTENTE    prepara git + remote (il push lo fai tu)
#   ./primi-passi.sh netlify              strada senza GitHub, via Netlify CLI
set -uo pipefail
cd "$(dirname "$0")"

ok(){ printf '  \033[32m✓\033[0m %s\n' "$1"; }
no(){ printf '  \033[31m✗\033[0m %s\n' "$1"; }
info(){ printf '\n\033[1m── %s\033[0m\n' "$1"; }

REQUISITI="netlify.toml index.html public/index.html netlify/functions/api.mjs netlify/functions/refresh.mjs shared/news-core.mjs sync.sh check-deploy.sh README.md"

pp_verifica(){
  info "1 · strumenti sul tuo computer"
  for t in git node npm; do
    if command -v "$t" >/dev/null 2>&1; then
      ok "$t · $("$t" --version 2>/dev/null | head -1)"
    elif [ "$t" = git ]; then
      no "git mancante: è obbligatorio per il push. Installa Git for Windows (git-scm.com) e rilancia"
      return 1
    else
      printf '  \033[33m–\033[0m %s non installato: per pubblicare su Netlify NON serve (lo usa Netlify in build), serve solo per i controlli locali\n' "$t"
    fi
  done
  if command -v node >/dev/null 2>&1; then
    node -e 'process.exit(+process.versions.node.split(".")[0]>=18?0:1)' \
      && ok "node >= 18: va bene (Netlify userà il 22)" \
      || no "node < 18: manca fetch nativo, aggiorna Node prima di pubblicare"
  fi

  info "2 · i file necessari (hai scompattato tutta la zip?)"
  local missing=0
  for f in $REQUISITI; do
    if [ -f "$f" ]; then ok "$f ($(wc -c < "$f" | tr -d ' ') byte)"; else no "$f MANCANTE"; missing=$((missing+1)); fi
  done
  if [ "$missing" != 0 ]; then
    printf '  rimedi: scompatta di nuovo la zip nella stessa cartella, oppure copiaci i file mancanti\n'
    return 1
  fi

  info "3 · sincronizzazione della copia pubblicata + 25 controlli pre-deploy"
  [ -x sync.sh ] || chmod +x sync.sh check-deploy.sh 2>/dev/null
  ./sync.sh
  if [ -x check-deploy.sh ]; then ./check-deploy.sh; return $?; fi
  no "check-deploy.sh non eseguibile: prova con  bash check-deploy.sh"
  return 1
}

pp_github(){
  local utente="${1:-}"
  local repo="${2:-mondo-live}"
  if [ -z "$utente" ]; then echo "uso: ./primi-passi.sh github NOME-UTENTE-GITHUB [nome-repo]"; return 1; fi
  case "$utente" in
    *[!A-Za-z0-9-]*) no "nome utente GitHub non valido: '$utente'"; return 1;;
  esac
  pp_verifica || { printf '\n  sistema prima i controlli falliti, poi riprova\n'; return 1; }

  info "4 · git"
  if [ -d .git ]; then ok "repository git già presente"; else git init -b main >/dev/null && ok "creato repository (ramo main)"; fi
  git add -A
  if git diff --cached --quiet; then ok "niente di nuovo da committare"; else
    git -c user.email="${DEPLOY_EMAIL:-deploy@local}" -c user.name="${DEPLOY_NAME:-MONDO LIVE}" \
        commit -q -m "MONDO LIVE: notizie reali con refresh ogni 20 minuti" && ok "commit creato"
  fi
  local url="https://github.com/$utente/$repo.git"
  if git remote get-url origin >/dev/null 2>&1; then git remote set-url origin "$url"; else git remote add origin "$url"; fi
  ok "remote origin = $url"

  info "5 · questo lo devi fare tu (2 minuti)"
  cat <<EOF
  A) apri https://github.com/new  e imposta solo:
       Repository name: $repo
       Lascia SENZA spunta "Add a README file" e "Add .gitignore": il repo deve nascere vuoto,
       altrimenti il push viene rifiutato.
       Visibility: Public (anche Private va bene, Netlify lo collega comunque).
     Premi "Create repository" e non toccare altro.

  B) torna qui e lancia esattamente:

       git push -u origin main

     Se chiede le credenziali: con Git recente si apre il browser, scegli "Login with browser".
     Se ti chiede una password e basta, GitHub non accetta più le password: crea un token su
     https://github.com/settings/tokens (spunta lo scope "repo") e usa il token come password.

  C) finito il push, scrivimi qui "fatto": apro https://github.com/$utente/$repo
     e ti confermo che tutti i file sono arrivati, incluso shared/news-core.mjs.
EOF
}

pp_netlify(){
  info "strada senza GitHub (Netlify CLI)"
  pp_verifica || { printf '\n  sistema prima i controlli falliti, poi riprova\n'; return 1; }
  local bin
  bin=$(command -v -p netlify 2>/dev/null || true)
  if [ -n "$bin" ] && [ -x "$bin" ]; then
    ok "netlify CLI $("$bin" --version 2>/dev/null | head -1)  ·  $bin"
  else
    no "netlify CLI non installata: lancia tu questo comando"
    printf '       npm install -g netlify-cli\n'
    printf '   (su Mac/Linux, se dà errore di permessi: sudo npm install -g netlify-cli)\n'
    printf '   poi:  netlify login   e infine rilancia  ./primi-passi.sh netlify\n'
    return 1
  fi
  info "deploy"
  cat <<EOF
  1) netlify login              si apre il browser: entra (o registrati) su Netlify
  2) netlify deploy --build --prod
     Il flag --build è OBBLIGATORIO: senza, Netlify carica solo i file statici,
     le funzioni non esistono e il sito resta in "Demo offline".
     Al primo giro ti chiede nome del sito e team: accetta i proposti.
  3) alla fine stampa l'URL tipo https://nome-xx.netlify.app : scrivimelo
     e lo verifico da qui con /api/health e /api/news.
EOF
}

case "${1:-verifica}" in
  verifica) pp_verifica;;
  github) shift; pp_github "$@";;
  netlify) shift; pp_netlify "$@";;
  *) echo "comandi: verifica | github NOME-UTENTE [repo] | netlify";;
esac
