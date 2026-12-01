/*
  shared/archivio-regioni.mjs — la memoria delle pagine regionali, giorno per giorno.

  Perchè esiste: /regione/veneto/ è la fotografia *odierna*, e alla pubblicazione successiva
  viene sovrascritta. Chi cerca «notizie Veneto 29 novembre» non ha nessuna pagina. Qui sta la
  logica che trasforma ogni pubblicazione in una pagina nuova e immutabile:

      public/regione/<slug>/2026-11-29/index.html      ← le notizie di QUEL giorno
      public/regione/<slug>/archivio/index.html         ← l'elenco dei giorni disponibili

  Uno snapshot RSS copre ~48 ore: la storia non si può ricostruire a ritroso, si può solo
  *registrare* a ogni pubblicazione. Per questo lo stato vive in un solo file —
  public/regioni/archivio.json — che viene unito (mai sovrascritto) con quello pubblicato,
  così una nuova zip preparata da zero non cancella gli archivi dei mesi scorsi.

  Nessuna scrittura qui dentro: sono funzioni pure, verificabili a parte (node
  --input-type=module -e "import('./shared/archivio-regioni.mjs')").
*/

export const LEAD_MAX = 170;        // occhiello in archivio: utile, non una copia dell'articolo
export const MAX_PER_GIORNO = 18;   // oltre, la pagina del giorno diventa una lista della spesa
export const VERSIONE = 1;

/* ---- utilità di tempo: tutto in ora italiana, perché è un giornale locale ---- */

/* data "AAAA-MM-GG" di un timestamp unix, fuso di Roma (en-CA è l'unico locale ISO-ish) */
export function giornoDi(ts) {
  return new Date((ts | 0) * 1000).toLocaleDateString("en-CA", { timeZone: "Europe/Rome" });
}
const ESCAPE = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ESCAPE[c]);
export const attr = s => esc(s).replace(/\n/g, " ");

/* "2026-11-29" → "29 novembre 2026" (mezzogiorno UTC: mai fuori giorno per il fuso) */
export function giornoBello(giorno) {
  const t = Date.parse(String(giorno) + "T12:00:00Z") / 1000;
  return new Date(t * 1000).toLocaleDateString("it-IT", {
    timeZone: "Europe/Rome", day: "numeric", month: "long", year: "numeric"
  });
}
export function oraDi(ts) {
  return new Date((ts | 0) * 1000).toLocaleTimeString("it-IT", {
    timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit"
  });
}
export const qNotizie = n => `${n} ${n === 1 ? "notizia" : "notizie"}`;
export const iso = ts => new Date((ts | 0) * 1000).toISOString().replace(/\.\d+Z$/, "Z");
/* Un giornale locale parla in ora locale: «le 00:01 di oggi» in UTC risulta 23:01 di ieri, e
   Google leggerebbe la notizia pubblicata il giorno sbagliato. Quindi gli orari della pagina
   del giorno escono con l'offset di Roma, non a Z. */
const PARTI = { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false };
export function isoRoma(ts) {
  const d = new Date((ts | 0) * 1000);
  let parte;
  try { parte = new Intl.DateTimeFormat("sv-SE", PARTI).formatToParts(d) }
  catch { return iso(ts) }
  const g = k => (parte.find(x => x.type === k) || {}).value;
  const fuso = new Date(Date.UTC(+g("year"), +g("month") - 1, +g("day"), +g("hour") % 24, +g("minute"), +g("second")));
  const scarto = Math.round((fuso - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const off = (scarto >= 0 ? "+" : "-") + String(Math.floor(Math.abs(scarto) / 60)).padStart(2, "0") + ":" + String(Math.abs(scarto) % 60).padStart(2, "0");
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour") % 24 < 10 ? "0" : ""}${+g("hour") % 24}:${g("minute")}:${g("second")}${off}`;
}
/* l'offset in vigore in quel giorno (ora solare 01:00, legale 02:00) */
export function offsetDi(giorno) {
  const t = Date.parse(String(giorno) + "T12:00:00Z") / 1000;
  const m = /([+-]\d{2}:\d{2})$/.exec(isoRoma(t));
  return m ? m[1] : "+01:00";
}
export const isGiorno = g => /^\d{4}-\d{2}-\d{2}$/.test(String(g));

/* l'ora dell'ultima notizia registrata: finche' non arriva niente di nuovo la pagina del
   giorno resta byte per byte identica (e un archivio che si riscrive ogni volta e' un archivio
   che mente su se stesso) */
export function generato_di(items) {
  return (items || []).reduce((m, x) => Math.max(m, Math.floor(x.s || 0)), 0);
}

/* l'indirizzo dell'editore, tolto il querystring: è la chiave con cui si capisce che
   due feed diversi raccontano lo stesso articolo */
export function linkNormo(u) {
  try { const x = new URL(u); return (x.origin + x.pathname).replace(/\/+$/, "") } catch { return String(u || "") }
}

/* ---- l'archivio: { regione: { nome, fonte, giorni: { "AAAA-MM-GG": [item] } } } ---- */

export function vuoto(giorni) {
  return { versione: VERSIONE, giorni: Math.max(1, giorni | 0), aggiornato: 0, regioni: {} };
}

/* un nodo feed → una riga di archivio, nel formato più corto che regge la pagina */
export function compatta(it, quando) {
  return {
    u: linkNormo(it.link),
    t: String(it.title || "").replace(/\s+/g, " ").trim().slice(0, 220),
    l: String(it.lead || "").replace(/\s+/g, " ").trim().slice(0, LEAD_MAX),
    s: Math.floor(it.ts || quando || 0)
  };
}

/* unione giorno per giorno: ciò che c'è già non viene mai riscritto, e lo stesso articolo
   visto da due pubblicazioni diverse non viene contato due volte */
export function unisciGiorni(dst, src, maxPerGiorno = MAX_PER_GIORNO) {
  for (const [g, arr] of Object.entries(src || {})) {
    if (!isGiorno(g) || !Array.isArray(arr)) continue;
    const lista = dst[g] || (dst[g] = []);
    const visti = new Set(lista.map(x => x.u));
    for (const x of arr) {
      if (!x || !x.u || !x.t) continue;
      if (visti.has(x.u)) continue;
      visti.add(x.u);
      lista.push({ u: x.u, t: String(x.t).slice(0, 220), l: String(x.l || "").slice(0, LEAD_MAX), s: Math.floor(x.s || 0) });
    }
    // il più recente in cima; e un tetto, perché la pagina del giorno resti una pagina
    lista.sort((a, b) => b.s - a.s);
    if (lista.length > maxPerGiorno) lista.length = maxPerGiorno;
  }
  return dst;
}

/* unisce due archivi interi (quello pubblicato e quello locale), senza perdere nessuno */
export function unisciArchivi(a, b, giorni) {
  const out = { versione: VERSIONE, giorni: giorni || (a && a.giorni) || (b && b.giorni) || 7, aggiornato: 0, regioni: {} };
  for (const src of [a, b]) {
    if (!src || !src.regioni) continue;
    out.aggiornato = Math.max(out.aggiornato, Math.floor(src.aggiornato || 0));
    for (const [slug, rg] of Object.entries(src.regioni)) {
      if (!slug || !rg || !rg.giorni) continue;
      const dst = out.regioni[slug] || (out.regioni[slug] = { nome: rg.nome || "", fonte: rg.fonte || "", giorni: {} });
      if (rg.nome) dst.nome = rg.nome;
      if (rg.fonte) dst.fonte = rg.fonte;
      unisciGiorni(dst.giorni, rg.giorni);
    }
  }
  return out;
}

/* la finestra: si tiene oggi e i (giorni-1) precedenti; le date ISO si confrontano da stringhe */
export function potaFinestra(arch, oggiGiorno, giorni) {
  const limite = giornoDi((Date.parse(oggiGiorno + "T12:00:00Z") / 1000) - (giorni - 1) * 86400);
  const rimossi = [];
  for (const [slug, rg] of Object.entries(arch.regioni)) {
    for (const g of Object.keys(rg.giorni)) {
      if (g < limite) { delete rg.giorni[g]; rimossi.push(slug + "/" + g) }
    }
    if (!Object.keys(rg.giorni).length) delete arch.regioni[slug];
  }
  arch.giorni = giorni;
  return { arch, limite, rimossi };
}

export function giorniDi(arch, slug) {
  const rg = arch.regioni && arch.regioni[slug];
  return rg ? Object.keys(rg.giorni).filter(isGiorno).sort().reverse() : [];   // dal più recente
}
export function notizieDi(arch, slug, giorno) {
  const rg = arch.regioni && arch.regioni[slug];
  return (rg && rg.giorni[giorno]) || [];
}

/* ------------------------------- le pagine ------------------------------- */

const CARTA = `
*{box-sizing:border-box}
body{margin:0;background:#070b16;color:#e8eefc;font:15px/1.5 ui-sans-serif,system-ui,"Segoe UI",Roboto,sans-serif}
a{color:#00d8ff;text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:860px;margin:0 auto;padding:22px 18px 40px}
.coda{display:flex;flex-wrap:wrap;gap:10px;align-items:baseline;font-size:13px;color:#8fa3b8;
  border-bottom:1px solid rgba(255,255,255,.1);padding-bottom:10px;margin-bottom:18px}
.coda b{color:#e8eefc;font-size:14px;letter-spacing:.14em}
h1{font-size:25px;letter-spacing:-.01em;margin:0 0 6px}
.sott{font-size:13.5px;color:#93a4bd;margin:0 0 16px}
nav.g{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 18px;font-size:13.5px}
nav.g a,nav.g span{border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:4px 11px}
nav.g span{color:#64748b}
ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}
li{border-left:2px solid rgba(0,216,255,.35);padding-left:12px}
li h2{font-size:16.5px;margin:0 0 2px;font-weight:600;line-height:1.35}
li .met{font-size:12px;color:#7b8ca6;letter-spacing:.02em}
li p{margin:3px 0 0;font-size:13.5px;color:#aab8c9}
footer{margin-top:26px;border-top:1px solid rgba(255,255,255,.1);padding-top:14px;font-size:12.5px;color:#7b8ca6}
@media(min-width:760px){h1{font-size:29px}li h2{font-size:18px}}`;

function testa({ titolo, descrizione, url, ld, generato }) {
  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titolo)}</title>
<meta name="description" content="${attr(descrizione)}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${attr(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="MONDO LIVE">
<meta property="og:locale" content="it_IT">
<meta property="og:title" content="${attr(titolo)}">
<meta property="og:description" content="${attr(descrizione)}">
<meta property="og:url" content="${attr(url)}">
<meta property="og:image" content="${attr(ld.ogImage)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${attr(titolo)}">
<meta name="twitter:description" content="${attr(descrizione)}">
${ld.feed ? `<link rel="alternate" type="application/rss+xml" title="MONDO LIVE" href="${attr(ld.feed)}">` : ""}
<script type="application/ld+json">${JSON.stringify(ld.jsonLd)}</script>
<style>${CARTA.replace(/\n/g, "")}</style>
</head>
<body>
<main class="wrap">`;
}

const CODA = `
<footer>
  Le testate restano le uniche titolari dei contenuti: qui trovi solo il titolo, l'occhiello,
  l'ora e il rimando all'originale. Pagina generata al momento della pubblicazione e da allora
  non più toccata: è un registro, non una diretta.
</footer>
</main>
</body>
</html>`;

function barra(slug, regione) {
  const casa = `/regione/${slug}/`;
  return `<div class="coda"><b><a href="/" style="color:#e8eefc">MONDO LIVE</a></b>
  <span>·</span><a href="${casa}">${esc(regione)}: oggi, in diretta</a>
  <span>·</span><a href="${casa}archivio/">tutti i giorni registrati</a>
  <span>·</span><a href="/regioni/">le altre regioni</a></div>`;
}

/* la pagina di un singolo giorno: statica, leggera (nessun JavaScript), immutabile */
export function paginaGiorno({ site, slug, regione, fonte, giorno, items, prec, succ, generato, preposizione }) {
  const da = preposizione ? preposizione(regione) : `della ${regione}`;
  const bella = giornoBello(giorno);
  const url = `${site}/regione/${slug}/${giorno}/`;
  const titolo = `Notizie ${da} del ${bella} · MONDO LIVE`;
  const descrizione = `${qNotizie(items.length)} ${da} pubblicate il ${bella}, con orario, occhiello e link ` +
    `all'articolo originale (${fonte}). Archivio di MONDO LIVE.`;
  const nav = `<nav class="g">` +
    (prec ? `<a href="/regione/${slug}/${prec}/" rel="prev">← ${giornoBello(prec)}</a>` : "") +
    `<span>${bella} · ${qNotizie(items.length)}</span>` +
    (succ ? `<a href="/regione/${slug}/${succ}/" rel="next">${giornoBello(succ)} →</a>` : "") +
    `</nav>`;
  const ld = [{
    "@context": "https://schema.org", "@type": "CollectionPage",
    name: titolo, inLanguage: "it", url, description: descrizione,
    dateCreated: `${giorno}T00:00:00${offsetDi(giorno)}`,
    // non l'orologio della build: la pagina di un giorno cambia solo se quel giorno si allunga,
    // cosi' rigenerare due volte non riscrive un archivio (e la copia su disco resta byte a byte quella)
    dateModified: iso(generato_di(items) || generato),
    temporalCoverage: `${giorno}T00:00:00${offsetDi(giorno)}/${giorno}T23:59:59${offsetDi(giorno)}`,
    spatialCoverage: { "@type": "Place", name: regione },
    isPartOf: { "@type": "WebSite", name: "MONDO LIVE", url: site + "/" },
    mainEntity: {
      "@type": "ItemList", name: titolo, numberOfItems: items.length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: items.map((x, i) => Object.assign(
        { "@type": "ListItem", position: i + 1, name: x.t, url: x.u },
        x.s ? { dateCreated: isoRoma(x.s) } : {}))
    }
  }, {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "MONDO LIVE", item: site + "/" },
      { "@type": "ListItem", position: 2, name: "Notizie per regione", item: site + "/regioni/" },
      { "@type": "ListItem", position: 3, name: regione, item: `${site}/regione/${slug}/` },
      { "@type": "ListItem", position: 4, name: `Archivio ${bella}`, item: url }
    ]
  }];
  const corpo = `<h1>${esc(regione)}, ${bella}</h1>
<p class="sott">${qNotizie(items.length)} ${esc(da)}, edizione ${esc(fonte)}: sono le notizie uscite
   quel giorno e registrate da MONDO LIVE. Clicca sul titolo per aprire l'articolo sul sito della testata.</p>
${nav}
<ul>
${items.map(x => `  <li><h2><a href="${attr(x.u)}" rel="noopener nofollow" target="_blank">${esc(x.t)}</a></h2>
    <div class="met">${oraDi(x.s)} · ${esc(fonte)}</div>${x.l ? `\n    <p>${esc(x.l)}</p>` : ""}
  </li>`).join("\n")}
</ul>`;
  return testa({
    titolo, descrizione, url, generato,
    ld: { jsonLd: ld, ogImage: site + "/og.jpg", feed: site + "/feed.xml" }
  }) + barra(slug, regione) + corpo + CODA;
}

/* l'indice dei giorni di una regione: è ciò che tiene insieme le pagine datate */
export function paginaArchivio({ site, slug, regione, fonte, giorni, conteggi, generato, preposizione }) {
  const da = preposizione ? preposizione(regione) : `della ${regione}`;
  const url = `${site}/regione/${slug}/archivio/`;
  const titolo = `Archivio: ${qNotizie(giorni.length)} ${da} giorno per giorno · MONDO LIVE`;
  const totale = giorni.reduce((s, g) => s + (conteggi[g] || 0), 0);
  const descrizione = `Le notizie ${da} raccolte da MONDO LIVE, giorno per giorno: ` +
    `${qNotizie(totale)} in ${giorni.length} ${giorni.length === 1 ? "giorno" : "giorni"} (edizione ${fonte}).`;
  const ld = [{
    "@context": "https://schema.org", "@type": "CollectionPage",
    name: titolo, inLanguage: "it", url, description: descrizione,
    dateModified: iso(generato),
    spatialCoverage: { "@type": "Place", name: regione },
    isPartOf: { "@type": "WebSite", name: "MONDO LIVE", url: site + "/" },
    mainEntity: {
      "@type": "ItemList", name: titolo, numberOfItems: giorni.length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: giorni.map((g, i) => ({
        "@type": "ListItem", position: i + 1, name: g, url: `${site}/regione/${slug}/${g}/`
      }))
    }
  }, {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "MONDO LIVE", item: site + "/" },
      { "@type": "ListItem", position: 2, name: "Notizie per regione", item: site + "/regioni/" },
      { "@type": "ListItem", position: 3, name: regione, item: `${site}/regione/${slug}/` },
      { "@type": "ListItem", position: 4, name: "Archivio", item: url }
    ]
  }];
  const corpo = `<h1>Archivio ${esc(regione)}</h1>
<p class="sott">Le notizie ${esc(da)} registrate giorno per giorno da MONDO LIVE, fonte ${esc(fonte)}.
   Non è un arretrato completo: un feed RSS racconta ~48 ore, quindi esistono solo i giorni in cui
   il sito è stato pubblicato. ${giorni.length} ${giorni.length === 1 ? "giorno" : "giorni"}, ${qNotizie(totale)} in tutto.</p>
<ul>
${giorni.map(g => `  <li><h2><a href="/regione/${slug}/${g}/">${giornoBello(g)}</a></h2>
    <div class="met">${qNotizie(conteggi[g] || 0)} · ${esc(fonte)}</div>
  </li>`).join("\n")}
</ul>`;
  return testa({ titolo, descrizione, url, generato, ld: { jsonLd: ld, ogImage: site + "/og.jpg", feed: site + "/feed.xml" } }) +
    barra(slug, regione) + corpo + CODA;
}
