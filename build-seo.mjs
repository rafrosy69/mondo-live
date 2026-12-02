#!/usr/bin/env node
/*
  build-seo.mjs — rende la pagina leggibile a crawler e a chi ha JavaScript spento.

  Il sito è una SPA: senza questo passaggio, nell'HTML servito non c'è nemmeno una
  notizia (verificato: 0 link alle fonti nei 53 KB serviti) e sitemap.xml non esiste.
  Questo script:
    1. prende uno snapshot delle notizie (URL, file JSON, o costruite in-process
       con shared/news-core.mjs: nessun server necessario);
    2. scrive in <head>  canonical · robots · Open Graph · Twitter card · JSON-LD · stile SSR;
    3. scrive nel corpo  l'elenco reale delle notizie con link diretti all'articolo
       sul sito dell'editore (l'app lo rimuove appena idrata: niente contenuti duplicati);
    4. genera sitemap.xml con la <lastmod> dello snapshot.

  Uso (dalla radice del progetto):
    node build-seo.mjs                                     # costruisce le notizie da solo
    node build-seo.mjs --snap https://mondo-live.netlify.app/api/news
    node build-seo.mjs --snap snapshot.json --site https://mondo-live.netlify.app --out public

  I blocchi generati sono delimitati da marker: rimuovendoli il file torna identico
  all'index.html sorgente (è così che ./check-deploy.sh verifica che non sia vecchio).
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

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const SITE = arg("site", process.env.SITE_URL || "https://mondo-live.netlify.app").replace(/\/+$/, "");
const SRC = arg("in", "index.html");
const OUT = arg("out", "public");
const SNAP = arg("snap", process.env.SNAP_URL || "");
const MAX_LINKS = Number(arg("links", 40));
const NO_SITEMAP = argv.includes("--no-sitemap");

const SEO_B = "<!--SEO:BEGIN-->", SEO_E = "<!--SEO:END-->";
const SSR_B = "<!--SSR:BEGIN-->", SSR_E = "<!--SSR:END-->";

const esc = s => String(s == null ? "" : s)
  .replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const attr = s => esc(s).replace(/\n/g, " ");
const abs = u => { try { return new URL(u, SITE + "/").href; } catch { return null; } };
const iso = ts => new Date((ts | 0) * 1000).toISOString().replace(/\.\d+Z$/, "Z");
const itTime = ts => new Date((ts | 0) * 1000).toLocaleString("it-IT", {
  timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", day: "numeric", month: "long"
});

const LABELS = {
  mondo: "Mondo", italia: "Italia", politica: "Politica", economia: "Economia",
  tecnologia: "Tecnologia", sport: "Sport", cultura: "Cultura", scienza: "Scienza",
  clima: "Clima e ambiente"
};

async function snapshot() {
  if (SNAP && /^https?:/i.test(SNAP)) {
    const r = await fetch(SNAP, { headers: { "user-agent": "mondo-live-build-seo" } });
    if (!r.ok) throw new Error(`snapshot HTTP ${r.status} da ${SNAP}`);
    return r.json();
  }
  if (SNAP) return JSON.parse(fs.readFileSync(SNAP, "utf8"));
  const core = await modulo("news-core");                      // nessuna dipendenza npm
  const snap = await core.buildNews({ enrich: false });
  await core.enrichSnapshot(snap, snap.items, 12000);
  return snap;
}

/* le dimensioni le leggiamo dal file vero: se cambiate og.jpg, i tag non restano falsi */
function ogSize() {
  let b; try { b = fs.readFileSync(path.join(OUT, "og.jpg")); } catch { return ""; }
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xFF) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC)
      return `<meta property="og:image:width" content="${b.readUInt16BE(i + 7)}">\n<meta property="og:image:height" content="${b.readUInt16BE(i + 5)}">\n`;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return "";
}

function headBlock(snap) {
  const items = (snap.items || []).slice(0, MAX_LINKS);
  const sources = [...new Set((snap.items || []).map(i => i.source).filter(Boolean))].slice(0, 8);
  const desc = `${items.length ? snap.items.length : 0} notizie verificate da ${snap.feeds_total || sources.length} fonti ` +
    `(ANSA, BBC, Euronews, Carbon Brief…), divise in ${Object.keys(snap.counts || {}).length} sezioni, ` +
    `con il testo dell'articolo e l'aggiornamento automatico ogni 20 minuti.`;
  const ld = [
    {
      "@context": "https://schema.org", "@type": "WebSite",
      name: "MONDO LIVE", alternateName: "Mondo Live — notizie dal mondo",
      url: SITE + "/", inLanguage: "it", description: desc,
      publisher: { "@type": "Organization", name: "MONDO LIVE", url: SITE + "/" }
    },
    {
      "@context": "https://schema.org", "@type": "ItemList",
      name: "Le notizie di ora — MONDO LIVE",
      numberOfItems: (snap.items || []).length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: items.map((it, i) => ({
        "@type": "ListItem", position: i + 1,
        url: abs(it.link) || SITE + "/", name: it.title,
        dateCreated: it.ts ? iso(it.ts) : undefined
      }))
    }
  ];
  for (const o of ld) for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];

  return `
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${SITE}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="MONDO LIVE">
<meta property="og:locale" content="it_IT">
<meta property="og:title" content="MONDO LIVE — notizie vere dal mondo, aggiornate ogni 20 minuti">
<meta property="og:description" content="${attr(desc)}">
<meta property="og:url" content="${SITE}/">
<meta property="og:image" content="${SITE}/og.jpg">
${ogSize(snap)}<meta property="og:updated_time" content="${iso(snap.generated)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="MONDO LIVE — notizie vere dal mondo">
<meta name="twitter:description" content="${attr(desc)}">
<meta name="twitter:image" content="${SITE}/og.jpg">
<link rel="alternate" type="application/rss+xml" title="MONDO LIVE — le notizie delle ultime ore" href="${SITE}/feed.xml">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>
.ssr{max-width:1180px;margin:0 auto;padding:10px 20px 4px}
.ssr-box{background:#0b1020;border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:14px 16px}
.ssr h2{font-size:15px;letter-spacing:.02em;margin-bottom:6px;color:#e2e8f0}
.ssr p{font-size:13px;color:#94a3b8;margin-bottom:10px}
.ssr ul{list-style:none;display:grid;gap:7px}
.ssr li{display:flex;gap:10px;align-items:baseline;font-size:14px;line-height:1.35}
.ssr a{color:#e8f6ff;text-decoration:none;border-bottom:1px solid rgba(0,229,255,.25)}
.ssr a:hover{color:#00e5ff}
.ssr span{color:#64748b;font-size:12px;white-space:nowrap}
</style>`;
}

function bodyBlock(snap) {
  const items = (snap.items || []).slice(0, MAX_LINKS);
  if (!items.length) return "";
  const righe = items.map(it => {
    const url = abs(it.link); if (!url) return "";
    const when = it.ts ? `${it.mins != null ? it.mins + " min fa" : itTime(it.ts)}` : "";
    const meta = [it.source, LABELS[it.cat] || it.cat, when].filter(Boolean).join(" · ");
    return `      <li><a href="${attr(url)}" rel="noopener nofollow" target="_blank">${esc(it.title)}</a><span>${esc(meta)}</span></li>`;
  }).filter(Boolean).join("\n");
  const sezioni = Object.entries(snap.counts || {})
    .map(([k, v]) => `${LABELS[k] || k} ${v}`).join(" · ");
  return `
  <section class="ssr-box">
    <h2>MONDO LIVE · ${items.length ? (snap.items || []).length : 0} notizie da ${(snap.feeds_total || 22)} fonti, aggiornate ogni 20 minuti</h2>
    <p>Elenco in chiaro delle notizie in prima pagina, con il link all'articolo sul sito dell'editore
       (ANSA, BBC, Euronews, Carbon Brief, Reuters, …). Ultimo aggiornamento: ${itTime(snap.generated)} (ora italiana) · ${esc(sezioni)}</p>
    <ul>
${righe}
    </ul>
    ${linkRiepilogo()}
    <p>Le testate restano le uniche titolari dei contenuti: qui trovi solo il titolo, la fonte e il rimando all'originale.</p>
  </section>`;
}

function feed(snap) {
  const items = (snap.items || []).slice(0, 50);
  const cell = items.map(it => {
    const url = abs(it.link); if (!url) return "";
    return `    <item>
      <title>${esc(it.title)}</title>
      <link>${attr(url)}</link>
      <guid isPermaLink="false">mondo-live-${esc(it.id || it.link)}</guid>
      ${it.lead ? `<description>${esc(it.lead.slice(0, 480))}</description>` : ""}
      ${it.ts ? `<pubDate>${new Date(it.ts * 1000).toUTCString()}</pubDate>` : ""}
      <source url="${attr(url)}">${esc(it.source || "fonte")}</source>
    </item>`;
  }).filter(Boolean).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>MONDO LIVE — notizie dal mondo</title>
    <link>${SITE}/</link>
    <description>Titoli e prime righe dalle principali testate, aggiornati ogni 20 minuti. Ogni voce rimanda all'articolo originale.</description>
    <language>it</language>
    <lastBuildDate>${new Date((snap.generated | 0) * 1000).toUTCString()}</lastBuildDate>
    <ttl>20</ttl>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
${cell}
  </channel>
</rss>
`;
}

function linkRiepilogo() {
  const ed = leggiEdizioni();
  if (!ed.length) return "";
  const ultima = ed.slice().sort((a, b) => String(b.data).localeCompare(String(a.data)))[0];
  const bella = (() => {
    try {
      return new Date(ultima.data + "T12:00:00Z").toLocaleDateString("it-IT",
        { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    } catch { return ultima.data; }
  })();
  // due edizioni diverse dicono due cose diverse: chi l'ha scritte lo si dice in entrambi i casi
  const testo = ultima.auto
    ? `Rassegna del ${esc(bella)}: ${ultima.notizie || 0} titoli delle testate di oggi, raccolti dal sito`
    : `Riepilogo del ${esc(bella)}: cosa \u00e8 successo oggi, scritto dalla redazione`;
  return `<p><a href="/riepilogo/${esc(ultima.data)}/">${testo} \u2192</a> <span>(archivio: <a href="/riepilogo/">tutte le edizioni</a>)</span></p>`;
}

function inject(html, begin, end, inner) {
  const b = html.indexOf(begin), e = html.indexOf(end);
  if (b < 0 || e < 0 || e < b) throw new Error(`marker ${begin} / ${end} non trovati in ${SRC}: aggiorna il sorgente`);
  return html.slice(0, b + begin.length) + "\n" + inner.trim() + "\n  " + html.slice(e);
}

function leggiEdizioni() {
  try { return JSON.parse(fs.readFileSync(path.join(OUT, "riepilogo", "edizioni.json"), "utf8")); }
  catch { return []; }
}

function sitemap(snap) {
  const lm = iso(snap.generated);
  const ed = leggiEdizioni().map(e => `  <url>
    <loc>${e.url}</loc>
    <lastmod>${String(e.modificato || "").slice(0, 10) || lm.slice(0, 10)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`);
  const hub = ed.length ? `  <url>
    <loc>${SITE}/riepilogo/</loc>
    <lastmod>${lm.slice(0, 10)}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.8</priority>
  </url>` : "";
  const extra = (hub ? "\n" + hub : "") + (ed.length ? "\n" + ed.join("\n") : "");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE}/</loc>
    <lastmod>${lm}</lastmod>
    <changefreq>hourly</changefreq>
    <priority>1.0</priority>
  </url>${extra}
</urlset>
`;
}

const snap = await snapshot();
if (!snap || !Array.isArray(snap.items)) throw new Error("snapshot non valido: manca items[]");

const raw = fs.readFileSync(SRC, "utf8");
let out = inject(raw, SEO_B, SEO_E, headBlock(snap));
out = inject(out, SSR_B, SSR_E, bodyBlock(snap));

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "index.html"), out);
if (!NO_SITEMAP) {
  fs.writeFileSync(path.join(OUT, "sitemap.xml"), sitemap(snap));
  fs.writeFileSync(path.join(OUT, "feed.xml"), feed(snap));
}

const links = (out.match(/SSR:BEGIN[\s\S]*?SSR:END/) || [""])[0].split('href="').length - 1;
console.log(`build-seo: public/index.html ${(out.length / 1024).toFixed(1)} KB (${links} link reali nel blocco crawlable)`);
if (!NO_SITEMAP) console.log(`build-seo: public/sitemap.xml + public/feed.xml (${(snap.items || []).slice(0,50).length} voci RSS) · lastmod ${iso(snap.generated)}`);
console.log(`build-seo: ${(snap.items || []).length} notizie · ${snap.feeds_ok || "?"}/${snap.feeds_total || "?"} feed · generato ${itTime(snap.generated)}`);

/* Il workflow su GitHub ha ancora la riga con DUE generatori (deploy.yml non è stato aggiornato),
   quindi le pagine regionali le inneschiamo di qui: è l'unico modo di averle senza toccare file
   nascosti da web. `--senza-regioni` le salta (le chiama già ./sync.sh, e le chiamerà la
   deploy.yml corretta: due volte sarebbe solo tempo sprecato). */
if (!process.argv.includes("--senza-regioni")) {
  const qui = path.join(path.dirname(fileURLToPath(import.meta.url)), "build-regioni.mjs");
  if (fs.existsSync(qui)) {
    const args = [qui, "--out", OUT, "--site", SITE];
    // lo snapshot di /api/news NON è quello regionale: si passa solo se è un URL da riscrivere,
    // perché build-regioni si aspetta regioni[], non items[] (un file locale andrebbe riletto
    // dalla fonte giusta, e allora è meglio che se lo vada a prendere da sé)
    if (SNAP && /^https?:/i.test(SNAP) && /api\/news/.test(SNAP)) args.push("--snap", SNAP.replace(/api\/news/, "api/regioni"));
    try {
      const { execFileSync } = await import("node:child_process");
      execFileSync(process.execPath, args, { stdio: "inherit" });
    } catch (e) { console.log("build-seo: pagine regionali non generate (" + String(e.message).split("\n")[0] + ")"); }
  }
}
