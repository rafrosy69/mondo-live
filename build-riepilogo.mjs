#!/usr/bin/env node
/*
  build-riepilogo.mjs — trasforma riepiloghi/*.json in pagine vere, indicizzabili.

  Perché esistono: il sito ha UN solo URL e i titoli sono delle testate. Un riepilogo
  giornaliero scritto da noi è invece contenuto originale e datato: è l'unico pezzo
  che può posizionarsi su ricerche tipo «riepilogo notizie 26 novembre».

  Input :  riepiloghi/AAAA-MM-GG.json   (vedi il modello in fondo al file)
  Output:  public/riepilogo/index.html                 → archivio di tutte le edizioni
           public/riepilogo/AAAA-MM-GG/index.html     → l'edizione, con canonical, OG,
                                                         JSON-LD NewsArticle + BreadcrumbList
           public/riepilogo/edizioni.json             → elenco machine-readable (lo legge
                                                         build-seo.mjs per la sitemap)

  Uso:  node build-riepilogo.mjs [--out public] [--site https://mondo-live.netlify.app]
*/
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const SITE = arg("site", process.env.SITE_URL || "https://mondo-live.netlify.app").replace(/\/+$/, "");
const OUT = arg("out", "public");
const DIR_ED = "riepiloghi";

const esc = s => String(s == null ? "" : s)
  .replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const urlEncode = encodeURIComponent;
const iso = d => `${d}T21:00:00+01:00`;      // ora di chiusura giornata: coerente col sito
const pretty = d => { try { return new Date(d + "T12:00:00Z").toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); } catch { return d; } };

function load() {
  if (!fs.existsSync(DIR_ED)) return [];
  return fs.readdirSync(DIR_ED).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => {
    const j = JSON.parse(fs.readFileSync(path.join(DIR_ED, f), "utf8"));
    if (!j.data || !Array.isArray(j.temi)) throw new Error(`${f}: servono "data" e "temi"[]`);
    if (j.data !== f.slice(0, 10)) throw new Error(`${f}: "data"="${j.data}" non coincide col nome del file`);
    return j;
  }).sort((a, b) => b.data.localeCompare(a.data));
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
  return list.map(s => `<li><a href="${esc(s.link)}" target="_blank" rel="noopener"><b>${esc(s.nome || "fonte")}</b> ${esc((s.titolo || "").slice(0, 120))}</a></li>`).join("\n      ");
}

function edition(ed, all) {
  const url = `${SITE}/riepilogo/${ed.data}/`;
  const i = all.findIndex(x => x.data === ed.data);
  const next = all[i + 1];   // cronologicamente precedente (l'elenco è dal più recente)
  const prev = all[i - 1];
  const ld = [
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

  const temi = ed.temi.map((t, n) => `
    <h2>${esc(t.titolo)}<span>${String(n + 1).padStart(2, "0")}</span></h2>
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
  <p class="kicker">Riepilogo del giorno · ${esc(pretty(ed.data))}</p>
  <h1>${esc(ed.titolo)}</h1>
  <p class="lead">${esc(ed.sommario)}</p>${ed.intro && ed.intro.length ? `
  <div class="intro">
${ed.intro.map(p => `    <p>${esc(p)}</p>`).join("\n")}
  </div>` : ""}${temi}${numeri}${domani}${nav}
  <p class="note">${esc(ed.chiusura || "")}</p>`, head);
}

function archive(all) {
  const url = `${SITE}/riepilogo/`;
  const ld = {
    "@context": "https://schema.org", "@type": "CollectionPage", name: "Riepiloghi giornalieri · MONDO LIVE",
    url, inLanguage: "it", isPartOf: { "@type": "WebSite", name: "MONDO LIVE", url: SITE + "/" },
    mainEntity: {
      "@type": "ItemList", numberOfItems: all.length,
      itemListElement: all.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: e.titolo, url: `${SITE}/riepilogo/${e.data}/` }))
    }
  };
  const head = `${meta({ title: "Riepiloghi giornalieri delle notizie · MONDO LIVE", desc: "Le edizioni del riepilogo: dieci righe scritte da noi per capire la giornata, con il link a ogni articolo originale.", url })}
<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  const lista = all.map(e => `      <li><a href="/riepilogo/${e.data}/">
        <time>${esc(pretty(e.data))}</time>
        <h3>${esc(e.titolo)}</h3>
        <p>${esc((e.sommario || "").slice(0, 190))}…</p>
      </a></li>`).join("\n");
  return page(`  <div class="top">
    <a class="logo" href="/"><span class="mark">M</span> MONDO LIVE</a>
    <a class="back" href="/">← tutte le notizie di ora</a>
  </div>
  <p class="kicker">Archivio</p>
  <h1>I riepiloghi del giorno</h1>
  <p class="lead">Una pagina per giornata: cosa è successo, perché conta e cosa guardare domani. Scritte da noi a partire dalle notizie del giorno, con il link a ogni originale.</p>
  <ul class="ed-list">
${lista}
  </ul>`, head);
}

const all = load();
const dir = path.join(OUT, "riepilogo");
fs.rmSync(dir, { recursive: true, force: true });
if (!all.length) {
  console.log("build-riepilogo: nessun file in riepiloghi/ → salto la generazione (nessuna pagina pubblicata)");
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
fs.writeFileSync(path.join(dir, "index.html"), archive(all));
fs.writeFileSync(path.join(dir, "edizioni.json"), JSON.stringify(all.map(e => ({
  data: e.data, titolo: e.titolo, url: `${SITE}/riepilogo/${e.data}/`, modificato: e.modificato || iso(e.data)
})), null, 2) + "\n");

const linkCount = all.reduce((n, e) => n + e.temi.reduce((m, t) => m + (t.fonte || []).length, 0), 0);
console.log(`build-riepilogo: ${all.length} edizione/i · ${linkCount} link alle testate · archivio + ${all.length} pagine in ${dir}/`);
console.log(`build-riepilogo: ultima edizione ${all[0].data} · ${all[0].temi.length} temi`);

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
