#!/usr/bin/env node
/*
  build-riepilogo.mjs — una pagina per giornata: il riepilogo di ciò che è successo oggi.

  Due fonti, stesso indirizzo:
   1. le EDIZIONI SCRITTE A MANO in riepiloghi/AAAA-MM-GG.json  → hanno il commento, valgono
      più di qualsiasi calcolo e per quel giorno hanno la precedenza;
   2. la RASSEGNA AUTOMATICA, composta dai titoli veri del giorno (fotografia dei feed allo
      stesso momento della build SEO) → è quello che mancava: senza, «Riepilogo del giorno»
      restava fermo all'unica edizione scritta a mano e non riassungeva niente.

  Un tema non è un'invenzione: è un gruppo di notizie di testate DIVERSE che condividono le
  parole distintive del titolo. Nessun titolo viene riscritto o tradotto — il titolo del tema è
  quello di chi l'ha pubblicata per primo, e sotto ci sono le versioni delle altre.

  Perché esistono: il sito ha UN solo URL e i titoli sono delle testate. Un riepilogo giornaliero
  è contenuto originale e datato: è l'unico pezzo che può posizionarsi su ricerche tipo
  «riepilogo notizie 26 novembre». E «ogni giorno una pagina» significa anche che la pagina di
  ieri non viene sovrascritta: /riepilogo/2026-11-30/ resta quella di quel giorno.

  Input :  riepiloghi/AAAA-MM-GG.json   (vedi il modello in fondo al file)
           la fotografia dei feed (--snap, o costruita in-process con shared/news-core.mjs)
  Output:  public/riepilogo/index.html                 → archivio di tutte le edizioni
           public/riepilogo/AAAA-MM-GG/index.html     → il giorno: a mano (NewsArticle) o
                                                         rassegna (CollectionPage), con canonical,
                                                         OG, JSON-LD e prev/next fra i giorni
           public/riepilogo/giorni.json                → LO STATO della rassegna: un solo file,
           public/riepilogo/edizioni.json                 unito a quello già pubblicato (mai
                                                         sovrascritto), letto da build-seo.mjs

  Uso:  node build-riepilogo.mjs [--out public] [--site https://…] [--snap URL|file]
                                     [--giorni 7] [--max-giorno 48] [--temi 8] [--per-sezione 4]
                                     [--senza-rassegna] [--senza-archivio-pubblicato] [--verifica]
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
/* ── shim «percorsi piatti» (1° dicembre 2026) ─────────────────────────────────────
   Il repository, adesso, ha i moduli condivisi IN RADICE e non in `shared/`: il caricamento da
   web di GitHub appiattisce i percorsi dei file trascinati uno per uno, e le cartelle non sono
   partite. Questo risolutore cerca prima la radice e poi `shared/`, così la build di GitHub
   funziona col repo com'è. NON è una stranezza estetica: è il pezzo che toglie il guasto, e si
   cancella quando `shared/` sarà di nuovo a posto (check-deploy.sh [7] te lo ricorda).
   ─────────────────────────────────────────────────────────────────────────────── */
const RADICE = path.dirname(fileURLToPath(import.meta.url));
async function modulo(nome) {
  for (const p of [path.join(RADICE, `${nome}.mjs`), path.join(RADICE, "shared", `${nome}.mjs`)]) {
    if (fs.existsSync(p)) return import(pathToFileURL(p).href);
  }
  throw new Error(`manca ${nome}.mjs: né in radice né in shared/`);
}
const { giornoDi, generato_di, isoRoma, isGiorno } = await modulo("archivio-regioni");
const {
  raggruppa, comprimere, unisciGiornate, potaGiorni, giorniDiRassegna, numeriGiorno,
  componi, vuoto, FINESTRA, MAX_PER_GIORNO, MAX_TEMI, VERSIONE, etichetta, linkBuono
} = await modulo("rassegna");

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const SITE = arg("site", process.env.SITE_URL || "https://mondo-live.netlify.app").replace(/\/+$/, "");
const OUT = arg("out", "public");
const DIR_ED = "riepiloghi";

/* la parte automatica: quanti giorni tenere, quante notizie per giorno, quanti temi in cima */
const SNAP = arg("snap", process.env.SNAP_URL || "");
const GIORNI = Math.max(2, Number(arg("giorni", FINESTRA)) || FINESTRA);
const MAX_G = Math.max(6, Number(arg("max-giorno", MAX_PER_GIORNO)) || MAX_PER_GIORNO);
const N_TEMI = Math.max(1, Number(arg("temi", MAX_TEMI)) || MAX_TEMI);
const PER_SEZ = Math.max(1, Number(arg("per-sezione", 4)) || 4);
const ARCH = arg("stato", path.join(OUT, "riepilogo", "giorni.json"));
const SENZA_LIVE = argv.includes("--senza-archivio-pubblicato");
const SENZA_RASSEGNA = argv.includes("--senza-rassegna");   // niente rete, niente stato: solo le edizioni a mano
/* La copia COMMITTATA di public/ non deve linkare le pagine dei giorni: quelle le genera la CI
   (una per giorno, e il conto crescerebbe all'infinito nel caricamento da web di GitHub). Stessa
   regola gia' usata per le regioni con --senza-archivio: cosi' lo zip che carichi a mano non ha
   nessun indirizzo puntato nel vuoto. Lo stato, invece, si aggiorna e si committa: serve alla CI
   per non ripartire da zero se il sito pubblicato non risponde. */
const SENZA_AUTO = argv.includes("--solo-firme");

const esc = s => String(s == null ? "" : s)
  .replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlEncode = encodeURIComponent;
const OFFSET = g => { const m = /([+-]\d{2}:\d{2})$/.exec(isoRoma(Date.parse(g + "T12:00:00Z") / 1000)); return m ? m[1] : "+01:00" };
const iso = d => `${d}T21:00:00+01:00`;      // ora di chiusura giornata: coerente col sito
const pretty = d => { try { return new Date(d + "T12:00:00Z").toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); } catch { return d; } };

function load() {
  // `riepiloghi/` è la casa giusta; si accetta anche la copia in radice (shim dei percorsi)
  const giorni = new Map();
  for (const dir of [DIR_ED, "."]) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))) {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      if (!j.data || !Array.isArray(j.temi)) throw new Error(`${f}: servono "data" e "temi"[]`);
      if (j.data !== f.slice(0, 10)) throw new Error(`${f}: "data"="${j.data}" non coincide col nome del file`);
      if (!giorni.has(j.data)) giorni.set(j.data, j);     // la copia in riepiloghi/ vince
    }
  }
  return [...giorni.values()].sort((a, b) => b.data.localeCompare(a.data));
}

const CSS = `
:root{--bg:#05070d;--card:#0f1424;--border:rgba(255,255,255,.09);--text:#eef2f9;--muted:#94a3b8;--muted2:#64748b;--cyan:#00e5ff;--violet:#8b5cf6}
*{margin:0;padding:0;box-sizing:border-box}
body{background:var(--bg);color:var(--text);font:16px/1.62 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:0 20px 70px;background-image:radial-gradient(900px 420px at 12% -8%,rgba(0,229,255,.11),transparent 60%),radial-gradient(760px 420px at 92% 2%,rgba(139,92,246,.12),transparent 60%)}
.wrap{max-width:760px;margin:0 auto}
.top{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:22px 0 6px;flex-wrap:wrap}
.logo{display:inline-flex;align-items:center;gap:9px;text-decoration:none;color:var(--text);font-weight:800;letter-spacing:.02em}
.mark{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,var(--cyan),var(--violet));display:grid;place-items:center;color:#04070f;font-weight:900;font-size:14px}
.back{color:var(--muted);text-decoration:none;font-size:14px;border:1px solid var(--border);padding:7px 12px;border-radius:999px}
.back:hover{color:var(--cyan);border-color:rgba(0,229,255,.5)}
.kicker{color:var(--cyan);font-size:12.5px;letter-spacing:.16em;text-transform:uppercase;margin:16px 0 8px}
h1{font-size:clamp(26px,4.4vw,38px);line-height:1.16;letter-spacing:-.02em;margin-bottom:12px}
h2{font-size:20px;line-height:1.3;margin:34px 0 8px;letter-spacing:-.01em}
h2 span{color:var(--muted2);font-weight:600;font-size:13px;margin-left:8px}
.lead{font-size:18px;color:#cbd5e1;border-left:2px solid var(--cyan);padding-left:14px;margin:6px 0 4px}
p{margin:10px 0;color:#dbe3f0}
.intro p{color:var(--muted);font-size:15.5px}
.srcs{list-style:none;display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.srcs a{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;text-decoration:none;color:#a9e9f7;background:var(--card);border:1px solid var(--border);padding:7px 11px;border-radius:10px;line-height:1.35;max-width:100%}
.srcs a:hover{border-color:rgba(0,229,255,.55);color:#fff}
.srcs b{color:var(--cyan);font-weight:700}
.numeri{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:6px 16px;margin:26px 0}
.numeri dt{color:var(--cyan);font-weight:800;font-size:19px;letter-spacing:-.01em;margin-top:12px}
.numeri dd{color:var(--muted);font-size:14.5px;margin:2px 0 10px}
ol.domani{padding-left:22px}ol.domani li{margin:7px 0;color:#dbe3f0}
.note{margin-top:34px;padding-top:16px;border-top:1px solid var(--border);color:var(--muted2);font-size:13.5px}
.nav-ed{display:flex;justify-content:space-between;gap:12px;margin:34px 0 0;padding-top:16px;border-top:1px solid var(--border);font-size:14px}
.nav-ed a{color:var(--muted);text-decoration:none}.nav-ed a:hover{color:var(--cyan)}
.ed-list{list-style:none;margin-top:10px}
.ed-list a{display:block;text-decoration:none;color:inherit;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px 16px;margin:10px 0}
.ed-list a:hover{border-color:rgba(0,229,255,.5)}
.ed-list time{color:var(--cyan);font-size:12.5px;letter-spacing:.1em;text-transform:uppercase}
.ed-list h3{font-size:18px;margin:5px 0 4px;line-height:1.3}
.ed-list p{color:var(--muted);font-size:14px;margin:0}
footer{max-width:760px;margin:44px auto 0;color:var(--muted2);font-size:13px;border-top:1px solid var(--border);padding-top:14px}
footer a{color:var(--muted)}
.srcs i.ora{color:var(--muted2);font-style:normal;font-variant-numeric:tabular-nums;margin-right:2px}
.badge{display:inline-block;font-size:11.5px;letter-spacing:.09em;text-transform:uppercase;color:#a9e9f7;background:rgba(0,229,255,.09);border:1px solid rgba(0,229,255,.3);border-radius:999px;padding:2px 8px;margin-left:8px;vertical-align:2px}
.ed-list a b{color:var(--muted);font-weight:500}
`;

function meta({ title, desc, url, type = "website", img = true, published, modified }) {
  const d = desc || "Riepiloghi giornalieri delle notizie più importanti, con il link all'articolo originale.";
  return `<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(d.slice(0, 300))}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${url}">
<meta name="theme-color" content="#05070d">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="MONDO LIVE">
<meta property="og:locale" content="it_IT">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(d.slice(0, 200))}">
<meta property="og:url" content="${url}">${img ? `
<meta property="og:image" content="${SITE}/og.jpg">` : ""}${published ? `
<meta property="article:published_time" content="${published}">` : ""}${modified ? `
<meta property="article:modified_time" content="${modified}">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(d.slice(0, 180))}">`;
}

const page = (inner, head) => `<!DOCTYPE html>
<html lang="it">
<head>
${head}
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
${inner}
</div>
<footer>MONDO LIVE · notizie vere dal mondo, aggiornate ogni 20 minuti — <a href="${SITE}/">torna alle notizie</a> · <a href="${SITE}/feed.xml">feed RSS</a></footer>
</body>
</html>
`;

function sources(list = []) {
  return list.map(s => `<li><a href="${esc(s.link)}" target="_blank" rel="noopener"><b>${esc(s.nome || "fonte")}</b>` +
    `${s.ora ? ` <i class="ora">${esc(String(s.ora).slice(0, 5))}</i>` : ""} ${esc((s.titolo || "").slice(0, 120))}</a></li>`).join("\n      ");
}

function edition(ed, all) {
  const url = `${SITE}/riepilogo/${ed.data}/`;
  const i = all.findIndex(x => x.data === ed.data);
  const next = all[i + 1];   // cronologicamente precedente (l'elenco è dal più recente)
  const prev = all[i - 1];
  const ld = ed.auto ? [
    {
      "@context": "https://schema.org", "@type": "CollectionPage",
      name: ed.titolo, description: ed.sommario, inLanguage: "it", url,
      dateCreated: `${ed.data}T00:00:00${OFFSET(ed.data)}`,
      dateModified: ed.modificato || iso(ed.data),
      temporalCoverage: `${ed.data}T00:00:00${OFFSET(ed.data)}/${ed.data}T23:59:59${OFFSET(ed.data)}`,
      isPartOf: { "@type": "WebSite", name: "MONDO LIVE", url: SITE + "/" },
      mainEntity: {
        "@type": "ItemList", name: ed.titolo,
        numberOfItems: (ed.temi || []).reduce((n, t) => n + (t.fonte || []).length, 0),
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: (ed.temi || []).flatMap((t, i) => (t.fonte || []).map(f => ({
          "@type": "ListItem", position: i + 1, name: f.titolo || t.titolo, url: f.link
        })))
      }
    },
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Notizie di oggi", item: SITE + "/" },
        { "@type": "ListItem", position: 2, name: "Riepiloghi", item: SITE + "/riepilogo/" },
        { "@type": "ListItem", position: 3, name: pretty(ed.data), item: url }
      ]
    }
  ] : [
    {
      "@context": "https://schema.org", "@type": "NewsArticle",
      headline: ed.titolo, description: ed.sommario,
      datePublished: iso(ed.data), dateModified: ed.modificato || iso(ed.data),
      inLanguage: "it", isAccessibleForFree: true,
      author: { "@type": "Organization", name: ed.firma || "MONDO LIVE" },
      publisher: { "@type": "Organization", name: "MONDO LIVE", url: SITE + "/" },
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      url,
      isBasedOnUrl: ed.temi.flatMap(t => (t.fonte || []).map(f => f.link)).slice(0, 12)
    },
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Notizie di oggi", item: SITE + "/" },
        { "@type": "ListItem", position: 2, name: "Riepiloghi", item: SITE + "/riepilogo/" },
        { "@type": "ListItem", position: 3, name: pretty(ed.data), item: url }
      ]
    }
  ];
  const head = `${meta({ title: ed.titolo + " · Riepilogo MONDO LIVE", desc: ed.sommario, url, type: "article", published: iso(ed.data), modified: ed.modificato || iso(ed.data) })}
<link rel="alternate" type="application/json+ld" href="${SITE}/riepilogo/edizioni.json">
<script type="application/ld+json">${JSON.stringify(ld)}</script>`;

  const temi = (ed.temi || []).map((t, n) => `
    <h2>${esc(t.titolo)}<span>${t.sezione ? esc(t.sezione) : String(n + 1).padStart(2, "0")}</span></h2>
    <p>${esc(t.testo)}</p>${t.fonte && t.fonte.length ? `
    <ul class="srcs">
      ${sources(t.fonte)}
    </ul>` : ""}`).join("\n");

  const numeri = ed.numeri && ed.numeri.length ? `
    <h2>I numeri del giorno</h2>
    <dl class="numeri">
${ed.numeri.map(n => `      <dt>${esc(n.valore)}</dt>
      <dd>${esc(n.etichetta)}</dd>`).join("\n")}
    </dl>` : "";

  const domani = ed.domani && ed.domani.length ? `
    <h2>Cosa guardare domani</h2>
    <ol class="domani">
${ed.domani.map(d => `      <li>${esc(d)}</li>`).join("\n")}
    </ol>` : "";

  const nav = `<div class="nav-ed">
${next ? `<a href="/riepilogo/${next.data}/">← Edizione del ${pretty(next.data)}</a>` : "<span></span>"}
${prev ? `<a href="/riepilogo/${prev.data}/">Edizione del ${pretty(prev.data)} →</a>` : ""}
  </div>`;

  return page(`  <div class="top">
    <a class="logo" href="/"><span class="mark">M</span> MONDO LIVE</a>
    <a class="back" href="/">← tutte le notizie di ora</a>
  </div>
  <p class="kicker">${ed.auto ? "Rassegna automatica" : "Riepilogo del giorno"} · ${esc(pretty(ed.data))}</p>
  <h1>${esc(ed.titolo)}</h1>
  <p class="lead">${esc(ed.sommario)}</p>${ed.intro && ed.intro.length ? `
  <div class="intro">
${ed.intro.map(p => `    <p>${esc(p)}</p>`).join("\n")}
  </div>` : ""}${temi}${numeri}${domani}${nav}
  <p class="note">${esc(ed.chiusura || "")}</p>`, head);
}

function archive(all, aut = {}) {
  const url = `${SITE}/riepilogo/`;
  const oggi = aut.oggi || "";
  const nAuto = all.filter(e => e.auto).length;
  const nFirme = all.length - nAuto;
  const ld = {
    "@context": "https://schema.org", "@type": "CollectionPage", name: "Riepiloghi giornalieri · MONDO LIVE",
    url, inLanguage: "it", isPartOf: { "@type": "WebSite", name: "MONDO LIVE", url: SITE + "/" },
    mainEntity: {
      "@type": "ItemList", numberOfItems: all.length,
      itemListElement: all.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.titolo, url: `${SITE}/riepilogo/${e.data}/` }))
    }
  };
  const head = `${meta({ title: "Riepiloghi giornalieri delle notizie · MONDO LIVE", desc: `${all.length} pagine, una per giornata: ${all[0] ? `l'ultima è del ${pretty(all[0].data)}` : ""}. Le rassegne le compone il sito dai titoli delle testate, le edizioni firmate hanno il commento. Con il link a ogni articolo originale.`, url })}
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebSite","name":"MONDO LIVE · riepiloghi","url":SITE + "/riepilogo/","inLanguage":"it"})}</script>
<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  const lista = all.map(e => {
    const q = e.auto && e.numeri && e.numeri[0] ? e.numeri[0].valore : "";
    return `      <li><a href="/riepilogo/${e.data}/">
        <time>${esc(pretty(e.data))}${e.data === oggi ? " · oggi" : ""}</time>
        <h3>${esc(e.titolo)}${e.auto ? `<span class="badge">rassegna</span>` : `<span class="badge">firma</span>`}</h3>
        <p>${esc((e.sommario || "").slice(0, 190))}…${q ? ` <b>· ${esc(q)} notizie</b>` : ""}</p>
      </a></li>`;
  }).join("\n");
  return page(`  <div class="top">
    <a class="logo" href="/"><span class="mark">M</span> MONDO LIVE</a>
    <a class="back" href="/">← tutte le notizie di ora</a>
  </div>
  <p class="kicker">Archivio</p>
  <h1>I riepiloghi del giorno</h1>
  <p class="lead">Una pagina per giornata, che non viene sovrascritta: è il registro di ciò che le testate hanno pubblicato quel giorno, con il link a ogni originale. ${nAuto ? `Le <b>rassegne</b> le compone il sito a ogni pubblicazione (${nAuto} edizioni); le <b>edizioni firmate</b> sono quelle scritte da noi con il commento (${nFirme}).` : `Sono le edizioni scritte da noi, con il commento e il link a ogni originale.`}</p>
  <ul class="ed-list">
${lista}
  </ul>`, head);
}

/* ================= la rassegna automatica della giornata ================= */

async function snapshot() {
  if (SNAP && /^https?:/i.test(SNAP)) {
    const r = await fetch(SNAP + (SNAP.includes("?") ? "&" : "?") + "fresh=1", { headers: { "user-agent": "mondo-live-build-riepilogo" } });
    if (!r.ok) throw new Error(`snapshot HTTP ${r.status} da ${SNAP}`);
    return r.json();
  }
  if (SNAP) return JSON.parse(fs.readFileSync(SNAP, "utf8"));
  // niente --snap: la fotografia piu' vicina che possiamo avere e' quella gia' pubblicata
  // (aggiornata ogni 20 minuti). Se il sito non risponde, costruiamola qui, come build-seo.
  // Prima la fotografia costruita QUI, con le liste di feed di questa versione del codice:
  // è la stessa che usa build-seo.mjs, e le due pagine devono raccontare lo stesso giorno.
  // Misurato il 1° dicembre: chiedendo prima all'API pubblicata il riepilogo vedeva 135 notizie
  // da 5 testate (il codice vecchio online) mentre la home ne prerenderizzava 161 da 28 feed.
  // Il sito si contraddiceva da solo nei numeri. L'API publicada resta il ripiego: se i feed
  // non rispondono (sandbox senza rete, rate limit) è meglio lo snapshot di 20 minuti fa che
  // niente, ma non deve più vincere lui.
  try {
    const core = await modulo("news-core");
    const n = await core.buildNews({ enrich: false });
    if (n && Array.isArray(n.items) && n.items.length) return n
  } catch { /* i feed non hanno risposto: si prova con il sito */ }
  if (!SENZA_LIVE) {
    try {
      const r = await fetch(SITE + "/api/news?fresh=1", { headers: { "user-agent": "mondo-live-build-riepilogo" }, signal: AbortSignal.timeout(9000) });
      if (r.ok) { const j = await r.json(); if (Array.isArray(j.items)) return j }
    } catch {}
  }
  return { items: [], generated: Date.now() / 1000 };
}

function leggi(p) {
  try { const d = JSON.parse(fs.readFileSync(p, "utf8")); return (d && d.versione === VERSIONE && d.giornate) ? d : null }
  catch { return null }
}
async function scaricaStato() {
  if (SENZA_LIVE) return null;
  try {
    const r = await fetch(SITE + "/riepilogo/giorni.json?build=" + Math.floor(Date.now() / 1000), {
      headers: { "user-agent": "mondo-live-build-riepilogo" }, signal: AbortSignal.timeout(9000)
    });
    if (!r.ok) return null;
    const d = await r.json();
    return (d && d.versione === VERSIONE && d.giornate) ? d : null;
  } catch { return null }
}

/* la giornata di oggi (e quelle gia' registrate) in edizioni vere */
async function rassegna() {
  const statoLocale = leggi(ARCH);
  const [snap, statoLive] = await Promise.all([snapshot().catch(e => { console.log(`build-riepilogo: fotografia non raggiungibile (${String(e.message).slice(0, 70)})`); return null }), scaricaStato()]);
  const arch = vuoto(GIORNI);
  for (const st of [statoLive, statoLocale]) if (st) unisciGiornate(arch.giornate, st.giornate, MAX_G);
  const generato = snap && snap.generated ? snap.generated : Date.now() / 1000;
  const oggi = giornoDi(generato);
  const secchio = {};              // le giornate della fotografia, prima dell'unione con lo stato
  if (snap && Array.isArray(snap.items)) {
    for (const it of snap.items) {
      const g = giornoDi(it.ts || generato);
      if (!isGiorno(g) || g > oggi) continue;          // niente notizie "dal futuro": capita con gli orari malformati
      (secchio[g] ||= []).push(comprimere(it, generato));
    }
    unisciGiornate(arch.giornate, secchio, MAX_G);
  }
  const { rimossi } = potaGiorni(arch, oggi, GIORNI);
  // La giornata COMPLETA, prima del tetto: serve solo a dire in pagina quante notizie erano, di
  // quante le pubblichiamo. Si costruisce adesso perché più avanti arch.giornate è già potata.
  const intere = {};
  for (const g of new Set([...Object.keys(arch.giornate || {}), ...Object.keys(secchio)])) {
    const visti = new Set(); const arr = [];
    for (const x of [...((arch.giornate || {})[g] || []), ...(secchio[g] || [])]) {
      if (x && x.u && x.t && !visti.has(x.u)) { visti.add(x.u); arr.push(x) }
    }
    if (arr.length) intere[g] = arr;
  }
  const ed = [];
  for (const g of giorniDiRassegna(arch)) {
    const items = arch.giornate[g] || [];
    if (items.length < 3) continue;                    // tre titoli non sono una giornata: meglio niente che una pagina vuota
    ed.push(componi({ items, totale: intere[g], giorno: g, ora: Math.floor(generato), maxTemi: N_TEMI, perSezione: PER_SEZ }));
  }
  return { ed, arch, oggi, rimossi,items: snap && Array.isArray(snap.items) ? snap.items.length : 0, generato };
}

/* ================= le pagine ================= */

const manu = load();
const aut = SENZA_RASSEGNA
  ? { ed: [], arch: leggi(ARCH) || vuoto(GIORNI), oggi: giornoDi(Date.now() / 1000), rimossi: [], items: 0, generato: Date.now() / 1000 }
  : await rassegna();
const date = new Map(manu.map(e => [e.data, 1]));
const autoEd = SENZA_AUTO ? [] : aut.ed.filter(e => !date.has(e.data));
const all = [...manu, ...autoEd].sort((a, b) => b.data.localeCompare(a.data));
const dir = path.join(OUT, "riepilogo");
fs.mkdirSync(dir, { recursive: true });
// si cancella solo ciò che generiamo noi: le pagine dei giorni (a mano o automatiche), non lo stato
for (const n of fs.readdirSync(dir)) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(n)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
}
if (!all.length) {
  // niente da pubblicare: lo stato però resta, e' la memoria dei giorni registrati
  fs.writeFileSync(ARCH, JSON.stringify(Object.assign(aut.arch, { aggiornato: Math.floor(aut.generato), oggi: aut.oggi })) + "\n");
  console.log("build-riepilogo: nessuna edizione firmata e nessuna giornata registrabile → nessuna pagina pubblicata (stato aggiornato)");
  process.exit(0);
}

/* Guardia anti-404. ANSA pubblica nei feed url con la data scritta a trattini
   (AAAA-MM-GG): funzionano ~24 ore, poi diventano 404 perche' la forma canonica del
   sito usa le barre (AAAA/MM/GG). Se un riepilogo viene scritto a mano con il link
   copiato dal feed, qui lo normalizziamo: meglio un link riscritto che una fonte morta.
   check-deploy.sh [3c] ripete lo stesso controllo in fase di verifica. */
let fixedLinks = 0, shortIds = 0;
for (const ed of all) for (const t of (ed.temi || [])) for (const f of (t.fonte || [])) {
  if (!f || typeof f.link !== "string") continue;
  if (f.link.includes("ansa.it")) {
    const n = f.link.replace(/\/(\d{4})-(\d{2})-(\d{2})\//, (_, y, m, d) => `/${y}/${m}/${d}/`);
    if (n !== f.link) { f.link = n; fixedLinks++; }
  }
  // gli id articolo della BBC sono 13 caratteri: se sono 12 qualcuno li ha troncati a mano
  const id = (f.link.match(/\/articles\/([a-z0-9]+)(?:[?#]|$)/) || [])[1];
  if (id && /bbc\.(co\.uk|com)\//.test(f.link) && id.length < 13) shortIds++;
}
if (fixedLinks) console.log(`build-riepilogo: normalizzati ${fixedLinks} link ANSA (data riscritta con le barre)`);
if (shortIds) console.log(`build-riepilogo: ATTENZIONE ${shortIds} link BBC con id piu' corto di 13 caratteri, probabile troncamento`);

for (const ed of all) {
  const sub = path.join(dir, ed.data);
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, "index.html"), edition(ed, all));
}
fs.writeFileSync(path.join(dir, "index.html"), archive(all, aut));
fs.writeFileSync(path.join(dir, "edizioni.json"), JSON.stringify(all.map(e => ({
  data: e.data, titolo: e.titolo, url: `${SITE}/riepilogo/${e.data}/`,
  modificato: e.modificato || iso(e.data), auto: !!e.auto,
  notizie: e.auto ? (e.numeri && e.numeri[0] ? Number(e.numeri[0].valore) || 0 : 0) : 0
})), null, 2) + "\n");

/* lo stato della rassegna: UN file, unito a quello gia' pubblicato. Se la CI non potesse
   scaricare il pubblicato (primo deploy, rete kaput) riparte da questo, non da zero. */
aut.arch.aggiornato = Math.floor(aut.generato);
aut.arch.oggi = aut.oggi;
fs.mkdirSync(path.dirname(ARCH), { recursive: true });
fs.writeFileSync(ARCH, JSON.stringify(aut.arch) + "\n");

const linkCount = all.reduce((n, e) => n + (e.temi || []).reduce((m, t) => m + (t.fonte || []).length, 0), 0);
const nAuto = all.filter(e => e.auto).length;
console.log(`build-riepilogo: ${all.length} edizioni in ${dir}/ (${manu.length} firmate + ${nAuto} rassegne) · ${linkCount} link alle testate`);
if (SENZA_AUTO) console.log(`build-riepilogo: copia committata SENZA le pagine dei giorni automatiche (le aggiunge la CI) · ${aut.ed.length} rassegne pronte, stato scritto`);
console.log(`build-riepilogo: giornata di oggi ${aut.oggi} · ${aut.items} notizie nella fotografia · finestra ${GIORNI} gg ` +
  `(${Object.keys(aut.arch.giornate).length} giorni in archivio${aut.rimossi.length ? `, ${aut.rimossi.length} fuori finestra rimossi` : ""})`);
if (!manu.length && nAuto) console.log("build-riepilogo: nessuna edizione firmata in riepiloghi/: ci sono solo le rassegne automatiche (va bene: il commento scritto da noi e' un'opzione)");

/*
  MODELLO di riepiloghi/AAAA-MM-GG.json
  {
    "data": "2026-11-26",                  // deve coincidere col nome del file
    "titolo": "…",                         // usato in <title>, h1, og:title
    "sommario": "…",                       // meta description + lead visibile (max ~300 caratteri)
    "firma": "Redazione MONDO LIVE",
    "intro": ["paragrafo", "paragrafo"],
    "temi": [ { "titolo": "…", "testo": "…", "fonte": [ { "nome":"ANSA", "titolo":"…", "link":"https://…" } ] } ],
    "numeri": [ { "valore": "6,6 miliardi", "etichetta": "…" } ],
    "domani": [ "…", "…" ],
    "chiusura": "nota su come è fatto questo riepilogo",
    "modificato": "2026-11-26T23:30:00+01:00"   // opzionale, per dateModified
  }
*/
