#!/usr/bin/env node
/*
  build-regioni.mjs — una pagina vera (indicizzabile) per ciascuna delle 20 regioni.

  Perchè esiste: la vista "Regione" dell'app vive dentro / e non ha un indirizzo proprio,
  quindi per Google "notizie Veneto oggi" resta una query che non possiamo vincere.
  Qui nascono file reali:

      public/regioni/index.html            → l'elenco delle 20 regioni (hub, link interni)
      public/regione/<slug>/index.html     → le notizie di oggi di quella regione

  Ogni pagina è il sito stesso (stesso file HTML, quindi chi ha JavaScript vede l'app
  live con l'aggiornamento ogni 20 minuti) più due blocchi marcati:
    · in <head>  title/description propri, canonical, Open Graph, JSON-LD CollectionPage
    · nel corpo  l'elenco in chiaro delle notizie, con il link all'articolo sul sito
      dell'editore — è quello che leggono i crawler e chi ha JavaScript spento.
  Appena l'app idrata il blocco sparisce (stesso meccanismo di build-seo.mjs): niente
  contenuti duplicati, e ./check-deploy.sh verifica che la pagina sia stata rigenerata
  togliendo i blocchi e confrontandola con index.html.

  Uso:
    node build-regioni.mjs                        # raccoglie i 20 feed regionali da solo
    node build-regioni.mjs --per 12
    node build-regioni.mjs --snap http://127.0.0.1:8000/api/regioni --out public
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
const {
  compatta, unisciGiorni, unisciArchivi, potaFinestra, giorniDi, notizieDi,
  paginaGiorno, paginaArchivio, giornoDi, isGiorno
} = await modulo("archivio-regioni");

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const SITE = arg("site", process.env.SITE_URL || "https://mondo-live.netlify.app").replace(/\/+$/, "");
const SRC = arg("in", "index.html");
const OUT = arg("out", "public");
const SNAP = arg("snap", process.env.SNAP_URL_REGIONI || "");
const PER = Number(arg("per", 12));                 // quante notizie mettere nella pagina
const NO_SITEMAP = argv.includes("--no-sitemap");
const GIORNI = Math.max(2, Number(arg("giorni", 7)) || 7);   // quanti giorni di archivio tenere
const MAX_G = Math.max(3, Number(arg("max-giorno", 18)) || 18);
const ARCH = arg("archivio", path.join(OUT, "regioni", "archivio.json"));
const SENZA_LIVE = argv.includes("--senza-archivio-pubblicato");
/* La copia committata di public/ NON deve linkare le pagine datate: quelle le genera la CI
   nella cartella pubblicata (140+ file: GitHub da web ne accetta 100 per volta). Se il link
   restasse nel file committato, una deploy senza rigenerazione punterebbe nel vuoto. */
const SENZA_LINK = argv.includes("--senza-archivio");

const SEO_B = "<!--SEO:BEGIN-->", SEO_E = "<!--SEO:END-->";
const SSR_B = "<!--SSR:BEGIN-->", SSR_E = "<!--SSR:END-->";
const MAP_B = "<!--REGIONI:BEGIN-->", MAP_E = "<!--REGIONI:END-->";
const HOME_B = "<!--REGIONI-LINK-->", HOME_E = "<!--/REGIONI-LINK-->";

const esc = s => String(s == null ? "" : s)
  .replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const attr = s => esc(s).replace(/\n/g, " ");
const iso = ts => new Date((ts | 0) * 1000).toISOString().replace(/\.\d+Z$/, "Z");
const itTime = ts => new Date((ts | 0) * 1000).toLocaleString("it-IT", {
  timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", day: "numeric", month: "long", year: "numeric"
});
const itGiorno = ts => new Date((ts | 0) * 1000).toLocaleDateString("it-IT", {
  timeZone: "Europe/Rome", day: "numeric", month: "long", year: "numeric"
});
const itOra = ts => new Date((ts | 0) * 1000).toLocaleTimeString("it-IT", {
  timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit"
});

/* la stessa regola del client (regSlug in index.html): se qui cambia, lì si rompe */
function regSlug(nome) {
  return String(nome || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
/* "dal Veneto", "dalla Campania", "dalle Marche": l'articolo giusto non si indovina con le
   regex, quindi la tabella ce l'ha scritta una persona. */
const PREP = {
  "Abruzzo": "dal Abruzzo", "Basilicata": "dalla Basilicata", "Calabria": "dalla Calabria",
  "Campania": "dalla Campania", "Emilia-Romagna": "dall'Emilia-Romagna",
  "Friuli-Venezia Giulia": "dal Friuli-Venezia Giulia", "Lazio": "dal Lazio",
  "Liguria": "dalla Liguria", "Lombardia": "dalla Lombardia", "Marche": "dalle Marche",
  "Molise": "dal Molise", "Piemonte": "dal Piemonte", "Puglia": "dalla Puglia",
  "Sardegna": "dalla Sardegna", "Sicilia": "dalla Sicilia", "Toscana": "dalla Toscana",
  "Trentino-Alto Adige": "dal Trentino-Alto Adige", "Umbria": "dall'Umbria",
  "Valle d'Aosta": "dalla Valle d'Aosta", "Veneto": "dal Veneto"
};
function preposizione(nome) { return PREP[String(nome).trim()] || ("della " + nome); }
const qNotizie = n => `${n} ${n === 1 ? "notizia" : "notizie"}`;

async function snapshot() {
  if (SNAP && /^https?:/i.test(SNAP)) {
    const r = await fetch(SNAP + (SNAP.includes("?") ? "&" : "?") + "fresh=1&per=" + PER, { headers: { "user-agent": "mondo-live-build-regioni" } });
    if (!r.ok) throw new Error(`snapshot HTTP ${r.status} da ${SNAP}`);
    return r.json();
  }
  if (SNAP) return JSON.parse(fs.readFileSync(SNAP, "utf8"));
  const core = await modulo("news-core");
  return core.buildRegioni({ per: PER });
}

const STILE = `
<style>
.ssr{max-width:1180px;margin:0 auto;padding:10px 20px 4px}
.ssr-box{background:#0b1020;border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:14px 16px}
.ssr h1{font-size:19px;letter-spacing:-.01em;margin-bottom:6px;color:#fff}
.ssr h2{font-size:15px;letter-spacing:.02em;margin-bottom:6px;color:#e2e8f0}
.ssr p{font-size:13px;color:#94a3b8;margin-bottom:10px}
.ssr ul{list-style:none;display:grid;gap:7px}
.ssr li{display:flex;gap:10px;align-items:baseline;font-size:14px;line-height:1.35}
.ssr a{color:#e8f6ff;text-decoration:none;border-bottom:1px solid rgba(0,229,255,.25)}
.ssr a:hover{color:#00e5ff}
.ssr span{color:#64748b;font-size:12px;white-space:nowrap}
.ssr li{flex-wrap:wrap}
.ssr li p{flex-basis:100%;margin:1px 0 0;font-size:13px;color:#aab8c9;line-height:1.4}
.ssr .nota{margin:10px 0 0;font-size:12.5px;color:#8fa3b8;border-left:2px solid #334155;padding-left:9px}
</style>`;

/* Se la testata ha spostato l'articolo, il link impresso nella pagina indicizzata porta
   altrove: meglio dirlo in una riga che farlo scoprire a chi clicca. */
function notaOrigine(items, r) {
  let casa = "";
  try { casa = new URL(r.url).hostname } catch {}
  const estranei = [...new Set(items.map(it => {
    try { return new URL(it.link).hostname } catch { return "" }
  }).filter(h => h && casa && !h.endsWith(casa)))];
  if (!estranei.length) return "";
  return "\n    <p class=\"nota\">Nota: alcuni link rimandano anche a <b>" + esc(estranei.join(", ")) +
    "</b>, perch&eacute; l'indirizzo &egrave; quello della feed al momento della build. " +
    "Se la testata ha spostato l'articolo puoi trovare una pagina diversa da quella prevista: " +
    "nell'app (il pulsante qui sopra, o ricaricando) gli indirizzi sono invece quelli aggiornati.</p>";
}

/* "questa lista ha anche una sede fissa": il link compare solo se la pagina datata e' stata
   scritta nella stessa run, cosi' non nascono mai indirizzi puntati nel vuoto. */
function rigaArchivio(slug, oggi) {
  if (SENZA_LINK) return "";
  const rg = arch.regioni[slug];
  if (!rg) return "";
  const giorni = giorniDi(arch, slug);
  const casa = `/regione/${slug}/`;
  const parti = [];
  if (rg.giorni[oggi]) parti.push(`la stessa edizione di oggi, con un indirizzo che non viene sovrascritto: <a href="${casa}${oggi}/">${oggi}</a>`);
  if (giorni.length) parti.push(`<a href="${casa}archivio/">archivio: ${giorni.length} ${giorni.length === 1 ? "giorno" : "giorni"} registrati (${giorni[giorni.length - 1]} → ${giorni[0]})</a>`);
  if (!parti.length) return "";
  return `\n    <p>${parti.join(" · ")}</p>`;
}

function lista(items) {
  const righe = items.map((it, i) => {
    let url = null; try { url = new URL(it.link).href } catch {}
    if (!url) return "";
    const quando = it.ts ? `${itTime(it.ts)}` : (it.mins != null ? it.mins + " min fa" : "");
    const occhiello = it.lead ? `\n        <p class="lead">${esc(String(it.lead).slice(0, 240))}</p>` : "";
    return `      <li><a href="${attr(url)}" rel="noopener nofollow" target="_blank">${esc(it.title)}</a><span>${esc([it.source, quando].filter(Boolean).join(" · "))}</span>${occhiello}</li>`;
  }).filter(Boolean).join("\n");
  return righe;
}

function headPagina({ titolo, descrizione, url, items, generato, regione }) {
  const ld = [{
    "@context": "https://schema.org", "@type": "CollectionPage",
    name: titolo, inLanguage: "it",
    url: SITE + url,
    dateModified: iso(generato),
    description: descrizione,
    isPartOf: { "@type": "WebSite", name: "MONDO LIVE", url: SITE + "/" },
    spatialCoverage: regione ? { "@type": "Place", name: regione } : undefined,
    mainEntity: {
      "@type": "ItemList", name: titolo,
      numberOfItems: items.length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: items.map((it, i) => ({
        "@type": "ListItem", position: i + 1, name: it.title,
        url: (() => { try { return new URL(it.link).href } catch { return SITE + url } })(),
        dateCreated: it.ts ? iso(it.ts) : undefined
      }))
    }
  }, {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "MONDO LIVE", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Notizie per regione", item: SITE + "/regioni/" },
      ...(regione ? [{ "@type": "ListItem", position: 3, name: regione, item: SITE + url }] : [])
    ]
  }];
  for (const o of ld) for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  if (ld[0].mainEntity) for (const el of ld[0].mainEntity.itemListElement) for (const k of Object.keys(el)) if (el[k] === undefined) delete el[k];

  return `
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${SITE}${url}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="MONDO LIVE">
<meta property="og:locale" content="it_IT">
<meta property="og:title" content="${attr(titolo)}">
<meta property="og:description" content="${attr(descrizione)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}/og.jpg">
<meta property="article:modified_time" content="${iso(generato)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${attr(titolo)}">
<meta name="twitter:description" content="${attr(descrizione)}">
<meta name="twitter:image" content="${SITE}/og.jpg">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${STILE}`;
}

/* applica i blocchi marcati e riscrive title/description del sorgente comune */
function pagina(sorgente, { titolo, descrizione }, headBlock, bodyBlock) {
  let out = sorgente;
  out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(titolo)}</title>`);
  out = out.replace(/<meta name="description" content="[^"]*">/,
                    `<meta name="description" content="${attr(descrizione)}">`);
  const metti = (html, b, e, inner) => {
    const i = html.indexOf(b), j = html.indexOf(e);
    if (i < 0 || j < 0 || j < i) throw new Error(`marcatore ${b} non trovato in ${SRC}`);
    return html.slice(0, i + b.length) + "\n" + inner.trim() + "\n  " + html.slice(j);
  };
  out = metti(out, SEO_B, SEO_E, headBlock);
  out = metti(out, SSR_B, SSR_E, bodyBlock);
  return out;
}

/* ================= --verifica: guardie, non fabbri =================
   Controlla cio' che c'e' su disco con le stesse assumzioni usate per scriverlo. Non genera
   niente e non tocca rete: serve a ./check-deploy.sh prima di pubblicare. */
if (argv.includes("--verifica")) {
  const pArch = ARCH;   // la verifica deve guardare LO STESSO file scritto qui sopra, non uno immaginato
  const male = [];
  let arch = null;
  try { arch = JSON.parse(fs.readFileSync(pArch, "utf8")) }
  catch (e) { male.push(`archivio ${pArch} illeggibile o mancante (${e.name})`) }
  let sitemap = "";
  try { sitemap = fs.readFileSync(path.join(OUT, "sitemap.xml"), "utf8") } catch {}
  let nPagine = 0, nNotizie = 0, suDisco = new Set(), inSitemap = new Set();
  if (arch) {
    if (arch.versione !== 1) male.push(`versione archivio ${arch.versione}, atteso 1`);
    if (!(Number(arch.giorni) >= 2 && Number(arch.giorni) <= 31)) male.push(`finestra assurda (${arch.giorni} giorni)`);
    const radice = path.join(OUT, "regione");
    for (const [slug, rg] of Object.entries(arch.regioni || {})) {
      const date = Object.keys(rg.giorni || {}).filter(isGiorno).sort();
      const suCartella = fs.existsSync(radice) && fs.existsSync(path.join(radice, slug))
        ? fs.readdirSync(path.join(radice, slug)).filter(d => isGiorno(d)).sort() : [];
      if (date.join() !== suCartella.join()) {
        const dif = new Set([...date, ...suCartella].filter(x => !date.includes(x) || !suCartella.includes(x)));
        male.push(`${slug}: archivio e cartelle non coincidenti (${[...dif].join(", ")})`);
      }
      const visti = new Set();
      for (const g of date) {
        const item = (rg.giorni || {})[g] || [];
        if (!item.length) { male.push(`${slug}/${g}: giorno vuoto in archivio`); continue }
        for (const x of item) {
          if (visti.has(x.u)) male.push(`${slug}: ${x.t.slice(0, 34)} comparso due volte`);
          visti.add(x.u);
          if (giornoDi(x.s) !== g) male.push(`${slug}/${g}: notizia del ${giornoDi(x.s)} dentro la pagina del ${g}`);
        }
        const f = path.join(radice, slug, g, "index.html");
        if (!fs.existsSync(f)) { male.push(`${slug}/${g}: pagina mancante`); continue }
        nPagine++; nNotizie += item.length;
        suDisco.add(`${slug}/${g}`);
        const h = fs.readFileSync(f, "utf8");
        if (!h.includes(`rel="canonical" href="${SITE}/regione/${slug}/${g}/"`)) male.push(`${slug}/${g}: canonical non punta a se stessa`);
        if (!h.includes(`<title>Notizie`)) male.push(`${slug}/${g}: titolo mancante`);
        if (h.includes('id="ssr"')) male.push(`${slug}/${g}: ha il blocco dell'app, non e' una pagina statica`);
        if (h.split("<script").length - 1 !== 1) male.push(`${slug}/${g}: ${h.split("<script").length - 1} script (atteso 1: il solo JSON-LD)`);
        const ld = (h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/) || [])[1];
        try {
          const d = JSON.parse(ld);
          const cp = d[0];
          if (cp["@type"] !== "CollectionPage") male.push(`${slug}/${g}: @type ${cp["@type"]}`);
          if (!String(cp.temporalCoverage || "").startsWith(g + "T")) male.push(`${slug}/${g}: temporalCoverage ${cp.temporalCoverage}`);
          const voci = (cp.mainEntity || {}).itemListElement || [];
          if (voci.length !== item.length) male.push(`${slug}/${g}: ${voci.length} voci in JSON-LD, ${item.length} in archivio`);
          // la data dell'elemento e' in ora italiana: deve cadere nel giorno della pagina
          for (const v of voci) {
            const t = Date.parse(v.dateCreated || "");
            if (!(Number.isFinite(t) && giornoDi(t / 1000) === g)) { male.push(`${slug}/${g}: dateCreated ${v.dateCreated} fuori giorno`); break }
          }
          const links = (h.match(/<a href="(https:\/\/[^"]+)" rel="noopener nofollow"/g) || []).length;
          if (links !== item.length) male.push(`${slug}/${g}: ${links} link all'editore, ${item.length} notizie`);
        } catch (e) { male.push(`${slug}/${g}: JSON-LD ${e.name}`) }
        if (sitemap) for (const m of sitemap.matchAll(/<loc>[^<]*\/regione\/([a-z0-9-]+)\/(\d{4}-\d{2}-\d{2})\/<\/loc>/g)) inSitemap.add(`${m[1]}/${m[2]}`);
      }
      // la pagina live deve puntare a un archivio che esiste
      const viva = path.join(radice, slug, "index.html");
      if (fs.existsSync(viva)) {
        const h = fs.readFileSync(viva, "utf8");
        if (h.includes(`/regione/${slug}/archivio/`) && !fs.existsSync(path.join(radice, slug, "archivio", "index.html")))
          male.push(`${slug}: la pagina live linka un archivio che non esiste`);
      }
    }
  }
  if (sitemap) {
    const orfane = [...inSitemap].filter(x => !suDisco.has(x));
    const dimenticate = [...suDisco].filter(x => !inSitemap.has(x));
    if (orfane.length) male.push(`sitemap promette url senza file: ${orfane.slice(0, 3).join(", ")}`);
    if (dimenticate.length) male.push(`pagine senza url in sitemap: ${dimenticate.slice(0, 3).join(", ")}`);
  } else {
    male.push(`${OUT}/sitemap.xml non trovato: le pagine datate non sono annunciate a Google`);
  }
  const riga = `verifica: ${nPagine} pagine datate · ${nNotizie} notizie · ${arch ? Object.keys(arch.regioni || {}).length : 0} regioni`;
  if (male.length) { console.error(`build-regioni: ${riga} · ${male.length} PROBLEMI`); for (const m of male.slice(0, 12)) console.error("  ✗ " + m); process.exit(1) }
  console.log(`build-regioni: ${riga} · tutto coerente`);
  process.exit(0);
}

const snap = await snapshot();
if (!snap || !Array.isArray(snap.regioni)) throw new Error("snapshot regionale non valido: manca regioni[]");
const generato = snap.generated || Date.now() / 1000;
const sorgente = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), SRC), "utf8");
const vive = snap.regioni.filter(r => (r.items || []).length);

/* ================= l'archivio giorno per giorno =================
   /regione/veneto/ viene sovrascritto a ogni pubblicazione: chi cerca «notizie Veneto
   29 novembre» non ha niente. Qui ogni pubblicazione lascia il segno su un url proprio.
   Lo stato sta in UN solo file (public/regioni/archivio.json) e viene unito con quello gia'
   pubblicato: cosi' una zip preparata da zero non cancella la storia dei mesi scorsi. */
const validi = new Set(snap.regioni.map(r => regSlug(r.regione)));
function leggi(p) {
  try { const d = JSON.parse(fs.readFileSync(p, "utf8")); return (d && d.versione === 1 && d.regioni) ? d : null }
  catch { return null }
}
async function scaricaPubblicato() {
  if (SENZA_LIVE) return null;
  try {
    const r = await fetch(SITE + "/regioni/archivio.json?build=" + Math.floor(generato), {
      headers: { "user-agent": "mondo-live-build-regioni" }, signal: AbortSignal.timeout(9000)
    });
    if (!r.ok) return null;
    const d = await r.json();
    return (d && d.versione === 1 && d.regioni) ? d : null;
  } catch { return null }
}
const [archLocale, archLive] = [leggi(ARCH), await scaricaPubblicato()];
const arch = unisciArchivi(archLive, archLocale, GIORNI);
const oggi = giornoDi(generato);
for (const r of snap.regioni) {
  const slug = regSlug(r.regione);
  const secchio = {};
  for (const it of (r.items || [])) {
    const g = giornoDi(it.ts || generato);
    (secchio[g] || (secchio[g] = [])).push(compatta(it, generato));
  }
  const dst = arch.regioni[slug] || (arch.regioni[slug] = { nome: r.regione, fonte: r.source, giorni: {} });
  if (r.regione) dst.nome = r.regione;
  if (r.source) dst.fonte = r.source;
  unisciGiorni(dst.giorni, secchio, MAX_G);
}
const { rimossi } = potaFinestra(arch, oggi, GIORNI);

// le pagine dei singoli giorni + l'indice dei giorni per regione
let pagineGiorno = 0, indiciArchivio = 0, fantasmiCancellati = 0;
for (const [slug, rg] of Object.entries(arch.regioni)) {
  if (!validi.has(slug)) { delete arch.regioni[slug]; continue }   // regione non piu' tra le fonti
  const giorni = giorniDi(arch, slug);
  const dir = path.join(OUT, "regione", slug);
  for (let i = 0; i < giorni.length; i++) {
    const items = notizieDi(arch, slug, giorni[i]);
    if (!items.length) continue;
    fs.mkdirSync(path.join(dir, giorni[i]), { recursive: true });
    fs.writeFileSync(path.join(dir, giorni[i], "index.html"), paginaGiorno({
      site: SITE, slug, regione: rg.nome, fonte: rg.fonte, giorno: giorni[i], items,
      prec: giorni[i + 1] || "", succ: giorni[i - 1] || "", generato, preposizione
    }));
    pagineGiorno++;
  }
  const conteggi = {};
  for (const g of giorni) conteggi[g] = notizieDi(arch, slug, g).length;
  fs.mkdirSync(path.join(dir, "archivio"), { recursive: true });
  fs.writeFileSync(path.join(dir, "archivio", "index.html"), paginaArchivio({
    site: SITE, slug, regione: rg.nome, fonte: rg.fonte, giorni, conteggi, generato, preposizione
  }));
  indiciArchivio++;
  // un giorno uscito dalla finestra non va lasciato in giro: sarebbe una pagina fantasma
  // che punta a un url senza piú sitemap e con un archivio che non lo nomina
  for (const n of (fs.existsSync(dir) ? fs.readdirSync(dir) : [])) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(n) && !giorni.includes(n)) {
      fs.rmSync(path.join(dir, n), { recursive: true, force: true });
      fantasmiCancellati++;
    }
  }
}
fs.mkdirSync(path.dirname(ARCH), { recursive: true });
arch.aggiornato = Math.floor(generato);
arch.oggi = oggi;
fs.writeFileSync(ARCH, JSON.stringify(arch) + "\n");

let scritti = 0;
for (const r of snap.regioni) {
  const slug = regSlug(r.regione);
  const url = `/regione/${slug}/`;
  const items = r.items || [];
  const da = preposizione(r.regione);
  const titolo = items.length
    ? `Notizie di oggi ${da} — ${itGiorno(generato)} · MONDO LIVE`
    : `Notizie ${da} · MONDO LIVE`;
  const descrizione = items.length
    ? `${qNotizie(items.length)} ${da}, fonte ${r.source}, raccolte il ${itGiorno(generato)} alle ${itOra(generato)}: titoli, occhiello, ora e link all'articolo originale sul sito della testata.`
    : `In questo momento l'edizione ${da} non ha notizie delle ultime 48 ore.`;
  const corpo = `
  <section class="ssr-box">
    <h1>Notizie di oggi ${da}</h1>
    <p>${qNotizie(items.length)} ${da}, fonte ${esc(r.source)} · fotografia delle ${itOra(generato)} del ${itGiorno(generato)} (ora italiana),
       aggiornata a ogni pubblicazione; sotto, la stessa data su ogni notizia.
       Con JavaScript attivo la pagina resta l'app: si aggiorna da sola ogni 20 minuti.</p>
    <ul>
${lista(items)}
    </ul>${notaOrigine(items, r)}${rigaArchivio(slug, oggi)}
    <p><a href="/regioni/">tutte le 20 regioni</a> · <a href="/">MONDO LIVE, le notizie dal mondo</a></p>
    <p>Le testate restano le uniche titolari dei contenuti: qui trovi solo il titolo, la fonte e il rimando all'originale.</p>
  </section>`;
  const dir = path.join(OUT, "regione", slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), pagina(sorgente, { titolo, descrizione },
    headPagina({ titolo, descrizione, url, items, generato, regione: r.regione }), corpo));
  scritti++;
}

// -------- l'hub: è da qui che Google scopre le venti pagine --------
const hubTitolo = "Notizie per regione: le 20 edizioni locali · MONDO LIVE";
const hubDesc = "Le notizie di oggi di ogni regione italiana, raccolte dalle edizioni locali (ANSA, Il Friuli): " +
  `${vive.length} regioni con ${snap.total || 0} notizie, ognuna con il link all'articolo originale.`;
const hubRighe = snap.regioni.map(r => {
  const n = (r.items || []).length;
  const quando = n && r.items[0].ts ? ` · ultima: ${itOra(r.items[0].ts)} del ${new Date(r.items[0].ts * 1000).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short" })}` : "";
  const gg = giorniDi(arch, regSlug(r.regione));
  const archeo = (gg.length && !SENZA_LINK) ? ` · <a href="/regione/${regSlug(r.regione)}/archivio/">archivio ${gg.length}${gg.length > 1 ? " gg" : " g"}</a>` : "";
  return `      <li><a href="/regione/${regSlug(r.regione)}/">${esc(r.regione)}</a><span>${qNotizie(n)} da ${esc(r.source)}${quando}${archeo}</span></li>`;
}).join("\n");
fs.mkdirSync(path.join(OUT, "regioni"), { recursive: true });
fs.writeFileSync(path.join(OUT, "regioni", "index.html"), pagina(sorgente, { titolo: hubTitolo, descrizione: hubDesc },
  headPagina({ titolo: hubTitolo, descrizione: hubDesc, url: "/regioni/", items: [], generato, regione: "" }), `
  <section class="ssr-box">
    <h1>Notizie per regione</h1>
    <p>Una pagina per ciascuna delle 20 regioni italiane, con le notizie di oggi dell'edizione locale.
       ${vive.length} regioni con notizie disponibili su ${snap.regioni.length} · aggiornate a ogni pubblicazione.
       ${SENZA_LINK ? "Ogni regione ha anche un archivio giorno per giorno, che compare quando il sito viene rigenerato."
       : `Ogni regione ha un archivio giorno per giorno (${pagineGiorno} pagine datate): la pagina qui sopra viene
          riscritta a ogni pubblicazione, quelli resterebbero senza traccia.`}</p>
    <ul>
${hubRighe}
    </ul>
    <p><a href="/">torna alle notizie dal mondo</a></p>
  </section>`));

// -------- sitemap: le nuove url, in un blocco marcato (idempotente) --------
if (!NO_SITEMAP) {
  const pMap = path.join(OUT, "sitemap.xml");
  let xml = fs.existsSync(pMap) ? fs.readFileSync(pMap, "utf8") : "";
  if (xml.includes("</urlset>")) {
    const lm = iso(generato).slice(0, 10);
    const voci = [
      ["/regioni/", "1.0", "hourly", lm],
      ...snap.regioni.map(r => [`/regione/${regSlug(r.regione)}/`, "0.9", "hourly", lm]),
      ...snap.regioni.filter(r => giorniDi(arch, regSlug(r.regione)).length)
         .map(r => [`/regione/${regSlug(r.regione)}/archivio/`, "0.7", "daily", lm]),
      // le pagine dei giorni passati non cambiano piu': lastmod = il giorno, changefreq = mai
      ...Object.entries(arch.regioni).flatMap(([slug, rg]) => Object.keys(rg.giorni).sort().reverse()
        .map(g => [`/regione/${slug}/${g}/`, g === oggi ? "0.8" : "0.6", g === oggi ? "hourly" : "yearly", g]))
    ];
    const url = voci.map(([u, prio, cf, mod]) => `  <url>
    <loc>${SITE}${u}</loc>
    <lastmod>${mod}</lastmod>
    <changefreq>${cf}</changefreq>
    <priority>${prio}</priority>
  </url>`).join("\n");
    const blocco = `${MAP_B}\n${url}\n  ${MAP_E}`;
    if (xml.includes(MAP_B) && xml.includes(MAP_E)) {
      xml = xml.slice(0, xml.indexOf(MAP_B)) + blocco + xml.slice(xml.indexOf(MAP_E) + MAP_E.length);
    } else {
      xml = xml.replace("</urlset>", "  " + blocco + "\n</urlset>");
    }
    fs.writeFileSync(pMap, xml);
  } else {
    console.log("build-regioni: public/sitemap.xml non trovato (lancia prima build-seo.mjs): le pagine restano senza sitemap");
  }

  // -------- un link crawlabile nella home: senza, le 20 pagine sono isole --------
  const pHome = path.join(OUT, "index.html");
  if (fs.existsSync(pHome)) {
    let home = fs.readFileSync(pHome, "utf8");
    const link = `<p>${HOME_B}<a href="/regioni/">Notizie per regione: le 20 edizioni locali, con le notizie di oggi →</a>${HOME_E}</p>`;
    if (home.includes(HOME_B)) {
      home = home.slice(0, home.indexOf(HOME_B)) + link.slice(link.indexOf(HOME_B), link.indexOf(HOME_E) + HOME_E.length) + home.slice(home.indexOf(HOME_E) + HOME_E.length);
      // se il paragrafo che conteneva il marker era rimasto vuoto, lo ricuciamo
      home = home.replace(/<p>\s*<p>/g, "<p>").replace(/<\/p>\s*<\/p>/g, "</p>");
    } else if (home.includes(SSR_E)) {
      home = home.replace(SSR_E, "  " + link + "\n  " + SSR_E);
    }
    fs.writeFileSync(pHome, home);
  }
}

// -------- /api/regioni in copertura statica --------------------------------------------
// Le pagine /regione/<slug>/ nascono qui, ma l'app in pagina chiede anche i dati freschi a
// /api/regioni, che è una Netlify Function in netlify/functions/. Se quella copia nel repo è
// vecchia (nessuna rotta "regioni") la funzione risponde 404 e la scheda regioni resta vuota.
// Qui non possiamo scrivere in quella cartella (chi pubblica da web appiattisce tutto in radice),
// però possiamo lasciare nella cartella pubblicata lo snapshot già costruito, con un _redirects
// che porta /api/regioni lì: la riscrittura statica è valutata prima della funzione, quindi
// funziona anche col codice vecchio, e sparisce da sola quando la funzione sarà aggiornata.
let copertura = "non scritta";
const MARCATORE = "# mondo-live: copertura statica di /api/regioni";
const pFunz = path.join("netlify", "functions", "api.mjs");
let funzioneViva = false;
try {
  const f = fs.readFileSync(pFunz, "utf8");
  // "regioni" da sola non basta: la parola compare nei commenti. La rotta c'è solo se il file
  // importa buildRegioni, che è la funzione che costruisce le 20 edizioni.
  funzioneViva = /\bbuildRegioni\b/.test(f);
} catch {}
const pDati = path.join(OUT, "api", "regioni.json");
const pRed = path.join(OUT, "_redirects");
let red = fs.existsSync(pRed) ? fs.readFileSync(pRed, "utf8") : "";
const vecchio = red.indexOf(MARCATORE);
if (vecchio >= 0) red = red.slice(0, vecchio).replace(/\s*$/, "\n");
if (funzioneViva) {
  // la funzione c'è: la copertura non serve, si toglie (e il json resta inerte, nessuno lo chiede)
  // si toglie la nostra riga, e se non restava altro si toglie il file: un _redirects vuoto
  // committato farebbe credere che ci siano regole di reindirizzamento
  if (red.trimEnd()) fs.writeFileSync(pRed, red.trimEnd() + "\n");
  else if (fs.existsSync(pRed)) fs.unlinkSync(pRed);
  copertura = "non necessaria (la funzione è aggiornata)";
} else {
  fs.mkdirSync(path.dirname(pDati), { recursive: true });
  fs.writeFileSync(pDati, JSON.stringify({ ...snap, generato_statico: new Date(generato).toISOString(), fonte: "snapshot della build" }));
  red = red.trimEnd() ? red.trimEnd() + "\n\n" : "";
  fs.writeFileSync(pRed, red + `${MARCATORE}\n/api/regioni  /api/regioni.json  200\n`);
  copertura = `${(fs.statSync(pDati).size / 1024).toFixed(0)} KB serviti da ${path.relative(".", pDati)}`;
}

const maxPer = Math.max(0, ...snap.regioni.map(r => (r.items || []).length));
const ggTotali = Object.values(arch.regioni).reduce((s, rg) => s + Object.keys(rg.giorni).length, 0);
console.log(`build-regioni: ${scritti} pagine + 1 hub in ${OUT}/regione/ · ${snap.total || 0} notizie ` +
  `da ${snap.feeds_ok || "?"}/${snap.feeds_total || "?"} edizioni · fino a ${maxPer} per regione · fotografia ${itTime(generato)}`);
console.log(`build-regioni: archivio ${ggTotali} giorni in ${Object.keys(arch.regioni).length} regioni ` +
  `(${pagineGiorno} pagine datate + ${indiciArchivio} indici, finestra ${GIORNI} gg, max ${MAX_G} notizie/giorno)` +
  `${rimossi.length ? ` · ${rimossi.length} giorni usciti dalla finestra` : ""}` +
  `${fantasmiCancellati ? ` · ${fantasmiCancellati} cartelle obsolete rimosse` : ""} · ` +
  `/api/regioni in pagina: ${copertura} · ` +
  `stato: ${archLive ? "unito con l'archivio pubblicato" : "solo locale (nessun archivio live recuperato)"}` +
  ` in ${path.relative(".", ARCH)} · ${SENZA_LINK ? "copia committata: SENZA link datati (li aggiunge la CI)" : "copia pubblicata: CON i link all'archivio"}`);
