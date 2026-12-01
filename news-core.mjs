// MONDO LIVE · libreria condivisa delle Netlify Functions
// Traduzione in JS di news_server.py: raccolgo i feed, estraggo i testi, metto in cache.
// Nessuna dipendenza esterna: solo fetch + regex (Netlify Functions non esegue Python).

export const FEEDS = [
  { url: "https://www.ansa.it/sito/notizie/mondo/mondo_rss.xml", cat: "mondo", source: "ANSA" },
  { url: "https://feeds.bbci.co.uk/news/world/rss.xml", cat: "mondo", source: "BBC" },
  { url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml", cat: "mondo", source: "BBC" },
  { url: "https://feeds.bbci.co.uk/news/world/asia/rss.xml", cat: "mondo", source: "BBC" },
  { url: "https://feeds.bbci.co.uk/news/world/africa/rss.xml", cat: "mondo", source: "BBC" },
  { url: "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml", cat: "mondo", source: "BBC" },
  { url: "https://www.ansa.it/sito/notizie/topnews/topnews_rss.xml", cat: "mondo", source: "ANSA" },
  { url: "https://www.repubblica.it/rss/esteri/rss2.0.xml", cat: "mondo", source: "Repubblica" },
  { url: "https://www.ansa.it/sito/notizie/cronaca/cronaca_rss.xml", cat: "italia", source: "ANSA" },
  { url: "https://www.ansa.it/sito/notizie/politica/politica_rss.xml", cat: "politica", source: "ANSA" },
  { url: "https://www.euronews.com/rss?channel=politics", cat: "politica", source: "Euronews" },
  { url: "https://www.repubblica.it/rss/politica/rss2.0.xml", cat: "politica", source: "Repubblica" },
  { url: "https://www.ansa.it/sito/notizie/economia/economia_rss.xml", cat: "economia", source: "ANSA" },
  { url: "https://feeds.bbci.co.uk/news/business/rss.xml", cat: "economia", source: "BBC" },
  { url: "https://www.repubblica.it/rss/economia/rss2.0.xml", cat: "economia", source: "Repubblica" },
  { url: "https://www.ansa.it/sito/notizie/tecnologia/tecnologia_rss.xml", cat: "tecnologia", source: "ANSA" },
  { url: "https://feeds.bbci.co.uk/news/technology/rss.xml", cat: "tecnologia", source: "BBC" },
  { url: "https://www.repubblica.it/rss/tecnologia/rss2.0.xml", cat: "tecnologia", source: "Repubblica" },
  { url: "https://www.ansa.it/sito/notizie/sport/sport_rss.xml", cat: "sport", source: "ANSA" },
  { url: "https://feeds.bbci.co.uk/sport/rss.xml", cat: "sport", source: "BBC" },
  { url: "https://www.ansa.it/sito/notizie/cultura/cultura_rss.xml", cat: "cultura", source: "ANSA" },
  { url: "https://www.repubblica.it/rss/spettacoli-e-cultura/rss2.0.xml", cat: "cultura", source: "Repubblica" },
  { url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", cat: "scienza", source: "BBC" },
  { url: "https://www.euronews.com/rss?channel=green", cat: "clima", source: "Euronews" },
  { url: "https://www.carbonbrief.org/feed/", cat: "clima", source: "Carbon Brief" },
  { url: "https://insideclimatenews.org/feed/", cat: "clima", source: "Inside Climate News" },
  { url: "https://www.repubblica.it/rss/ambiente/rss2.0.xml", cat: "clima", source: "Repubblica" },
  // Greenme pubblica anche "lifestyle": dentro "clima" vogliamo solo le sue sezioni ambientali
  { url: "https://www.greenme.it/feed/", cat: "clima", source: "Greenme", only: /(energia|ambiente|green-economy|mobilita|rifiuti|acqua|clima|natura|rinnovabili|efficienza-energetica)/i },
];

/* ------------------------------------------------------------------ regioni italiane
   Una fonte reale per ogni regione. Non finiscono nelle sezioni: servono alla vista
   "Regione" (/api/regioni), cosi' la home resta leggera e le 20 edizioni si possono
   caricare anche dopo, senza ritardare il primo rendering. */
export const REGIONI = [
  { regione: "Abruzzo", url: "https://www.ansa.it/abruzzo/notizie/abruzzo_rss.xml", source: "ANSA" },
  { regione: "Basilicata", url: "https://www.ansa.it/basilicata/notizie/basilicata_rss.xml", source: "ANSA" },
  { regione: "Calabria", url: "https://www.ansa.it/calabria/notizie/calabria_rss.xml", source: "ANSA" },
  { regione: "Campania", url: "https://www.ansa.it/campania/notizie/campania_rss.xml", source: "ANSA" },
  { regione: "Emilia-Romagna", url: "https://www.ansa.it/emiliaromagna/notizie/emiliaromagna_rss.xml", source: "ANSA" },
  { regione: "Friuli-Venezia Giulia", url: "https://www.ilfriuli.it/feed/", source: "Il Friuli" },
  { regione: "Lazio", url: "https://www.ansa.it/lazio/notizie/lazio_rss.xml", source: "ANSA" },
  { regione: "Liguria", url: "https://www.ansa.it/liguria/notizie/liguria_rss.xml", source: "ANSA" },
  { regione: "Lombardia", url: "https://www.ansa.it/lombardia/notizie/lombardia_rss.xml", source: "ANSA" },
  { regione: "Marche", url: "https://www.ansa.it/marche/notizie/marche_rss.xml", source: "ANSA" },
  { regione: "Molise", url: "https://www.ansa.it/molise/notizie/molise_rss.xml", source: "ANSA" },
  { regione: "Piemonte", url: "https://www.ansa.it/piemonte/notizie/piemonte_rss.xml", source: "ANSA" },
  { regione: "Puglia", url: "https://www.ansa.it/puglia/notizie/puglia_rss.xml", source: "ANSA" },
  { regione: "Sardegna", url: "https://www.ansa.it/sardegna/notizie/sardegna_rss.xml", source: "ANSA" },
  { regione: "Sicilia", url: "https://www.ansa.it/sicilia/notizie/sicilia_rss.xml", source: "ANSA" },
  { regione: "Toscana", url: "https://www.ansa.it/toscana/notizie/toscana_rss.xml", source: "ANSA" },
  { regione: "Trentino-Alto Adige", url: "https://www.ansa.it/trentino/notizie/trentino_rss.xml", source: "ANSA" },
  { regione: "Umbria", url: "https://www.ansa.it/umbria/notizie/umbria_rss.xml", source: "ANSA" },
  { regione: "Valle d'Aosta", url: "https://www.ansa.it/valledaosta/notizie/valledaosta_rss.xml", source: "ANSA" },
  { regione: "Veneto", url: "https://www.ansa.it/veneto/notizie/veneto_rss.xml", source: "ANSA" },
];

export const PER_REGIONE = 6;      // notizie per regione nella vista "Regione"

// fonti che gia' scrivono in italiano: niente traduzione al volo
export const LANG_IT = new Set(["ANSA", "Repubblica", "Il Fatto Quotidiano", "Greenme", "Greenme", "Euronews IT"]);

export const PER_FEED = 14;
export const PER_CAT = 22;
export const MAX_AGE = 48 * 3600;
export const NEWS_TTL = 20 * 60;      // identico al refresh del sito
export const ARTICLE_TTL = 45 * 60;
export const WEATHER_TTL = 10 * 60;

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// solo questi host possono essere raggiunti (niente SSRF verso il network interno)
export const ALLOW_HOSTS = ["ansa.it", "repubblica.it", "ilfattoquotidiano.it", "greenme.it", "ilfriuli.it", "bbci.co.uk", "bbc.co.uk", "euronews.com",
  "carbonbrief.org", "insideclimatenews.org", "open-meteo.com"];

export function allowedUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || /^127\.|^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
    return ALLOW_HOSTS.some((d) => host === d || host.endsWith("." + d));
  } catch { return false; }
}

/* ------------------------------------------------------------------ cache in memoria
   Un container warm serve la notizia in pochi millisecondi; alla prima chiamata
   dopo un freeze si ricostruisce da zero (con budget di tempo stretto). */
const store = new Map();
export function cacheGet(key, ttlSec) {
  const hit = store.get(key);
  if (hit && Date.now() / 1000 - hit.t < ttlSec) return hit.v;
  return null;
}
export function cachePut(key, v) {
  store.set(key, { t: Date.now() / 1000, v });
  if (store.size > 400) {                       // contenimento RAM del function
    const old = [...store.entries()].sort((a, b) => a[1].t - b[1].t).slice(0, 150);
    for (const [k] of old) store.delete(k);
  }
}

/* ------------------------------------------------------------------ rete */
export async function fetchText(url, timeoutMs = 7000) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, "Accept-Language": "it-IT,it;q=0.9,en;q=0.7" },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  if (res.url && !allowedUrl(res.url)) throw new Error("host non consentito nel redirect");
  return await res.text();
}

/* ------------------------------------------------------------------ entità HTML */
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–",
  hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", agrave: "à", eacute: "é",
 egrave: "è", igrave: "ì", ograve: "ò", ugrave: "ù", ccedil: "ç", euro: "€", deg: "°", middot: "·", bull: "•" };

export function unescape(s) {
  if (!s) return "";
  return String(s)
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();
}
export function stripTags(s) {
  return unescape(String(s || "").replace(/<[^>]*>/g, " "));
}

/* ------------------------------------------------------------------ parsing feed (regex, senza XML parser) */
function tag(block, name) {
  const m = block.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i"));
  if (!m) return "";
  return unescape(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "").replace(/<!\[CDATA\[|\]\]>/g, ""));
}

export function parseFeed(xml, cat, source) {
  const out = [];
  const blocks = xml.split(/<item[\s>]/i).slice(1);
  for (const raw of blocks) {
    const block = raw.split(/<\/item>/i)[0];
    const title = stripTags(tag(block, "title"));
    let link = tag(block, "link");
    if (!/^https?:/.test(link)) link = tag(block, "guid");
    if (!title || !/^https?:/.test(link)) continue;
    // Le pagine video/galleria non contengono un articolo: il lettore in pagina
    // resterebbe quasi vuoto (60-100 caratteri). Meglio non mostrarle come notizia.
    if (/\/(videos?|av|gallery|multimedia|podcasts?)\//i.test(link)) continue;
    const pd = tag(block, "pubDate");
    const t = pd ? Date.parse(pd) : NaN;
    let lead = stripTags(tag(block, "description")).replace(/^\s*\(ANSA\)\s*/i, "");
    if (lead.length > 320) lead = lead.slice(0, 317).trimEnd() + "…";
    out.push({
      cat, source, title: title.slice(0, 300), link: link.trim(), lead,
      ts: Number.isFinite(t) ? t / 1000 : null,
      lang: LANG_IT.has(source) ? "it" : "en",
    });
    if (out.length >= PER_FEED) break;
  }
  return out;
}

/* ------------------------------------------------------------------ estrazione articolo */
const JUNK = /(riproduzione riservata|©\s*copyright|leggi anche|tutte le notizie|iscriviti alla newsletter|abbonati|abbonamento|accedere senza limiti|cookie|publicit[àa]|foto ansa|ansa -|per maggiori informazioni sui servizi|domande pi[uù] frequenti|altre notizie|top stories|da non perdere|pi[uù] letti|most read|related content|follow us|share this|newsletter|veloci, dettagliate|nella tua casella mail|tutte le news|guarda anche|scarca l.?app|seguici su|editor.?s picks)/i;
const NAVY = /^(?:[A-ZÀ-Ù][\w&'. \-]+\|){2,}$|^(menu|home|cerca|seguici|share|commenti)$/i;
const END_MARKERS = ["Riproduzione riservata", "Altre notizie", "Top stories", "Leggi anche",
  "Da non perdere", "Più letti", "Most read", "Related content", "Follow us", "Share this article",
  "Iscriviti alla newsletter", "Per maggiori informazioni", "Read more", "Continua a leggere",
  "Tutte le news", "Guarda anche", "Nella tua casella mail", "Veloci, dettagliate", "In evidenza",
  "Ultima ora", "Mostra meno", "Clicca qui", "Le altre notizie", "Video correlati"];
const END_BODY = /<(?:div|section)[^>]*class=["'][^"']*(?:article-related|article-share|article-copyright|article-side|article-widget|related|comments|outbrain|promo|newsletter)[^"']*["']|Riproduzione riservata|<\/article>/i;
const BAD_IMG = /(precomposed|\/ico\/|logo|placeholder|sprite|\.svg$|facebook|twitter)/i;

function looksLikeJunk(t) {
  if (t.includes("-->") || t.includes("<!--")) return true;
  if (/\.s?html?\?|\/ricerca\/|search\.shtml|\.php\?/.test(t)) return true;
  if (t.startsWith("/") || /^(mailto:|tel:|https?:\/\/)/i.test(t)) return true;
  if (/\d{1,2}[:.]\d{2}\s*$/.test(t)) return true;
  if (/^(ADVERTISEMENT|ADVERTISIMENT|ADV)\b/i.test(t)) return true;
  if (/^(Mostra (meno|di più)|Print article|Share)\b/i.test(t)) return true;
  const words = t.split(/\s+/);
  if (words.length > 26 && (t.match(/\./g) || []).length < 2) return true;
  if (words.length > 12 && !/[.!?»"]\s*$/.test(t) && !t.includes(",")) return true;
  const caps = words.filter(w => /^[A-ZÀ-Ù]/.test(w)).length;
  if (words.length > 8 && caps / words.length > 0.75) return true;
  return false;
}

function paragraphs(seg) {
  const cleaned = seg
    .replace(/<(script|style|noscript|figure|figcaption|form|aside|nav|header|footer|ul)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<div[^>]*class=["'][^"']*(?:prompt-to-accept|paywall|subscribe|overlay|consent)[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, " ");
  const out = [];
  for (const chunk of cleaned.split(/<\/p>|<br\s*\/?>\s*(?:<br\s*\/?>)?/i)) {
    let t = stripTags(chunk)
      .replace(/^[•\-.()\d\s]+/, "")
      .replace(/^\(Vedi:[^)]*\)\s*/i, "")
      .replace(/^(ADVERTISEMENT|ADVERTISIMENT)\s+/i, "")
      .replace(/^(?:print article|share|facebook|twitter|linkedin|whatsapp|mostra (?:meno|di più)|in evidenza)\s*[•|-]*\s+/i, "")
      .replace(/\s*\(?ANSA\)?\s*$/i, "")
      .trim();
    if (t.length < 55 || JUNK.test(t) || NAVY.test(t) || looksLikeJunk(t) || (t.match(/\|/g) || []).length > 3) continue;
    out.push(t);
    if (out.join("").length > 11000 || out.length > 26) break;
  }
  const seen = new Set();
  return out.filter(p => { const k = p.slice(0, 70).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

function meta(h, ...names) {
  for (const n of names) {
    const pats = [
      new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${n}["'][^>]*?content\\s*=\\s*"([^"]*)"`, "i"),
      new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${n}["'][^>]*?content\\s*=\\s*'([^']*)'`, "i"),
      new RegExp(`<meta[^>]+content\\s*=\\s*"([^"]*)"[^>]*?(?:property|name)\\s*=\\s*["']${n}["']`, "i"),
    ];
    for (const p of pats) { const m = h.match(p); if (m) return unescape(m[1]); }
  }
  return "";
}

function bodySlice(h, start) {
  let end = h.length;
  const m = h.slice(start).match(END_BODY);
  if (m) end = start + m.index;
  const seg = h.slice(start, end);
  const low = seg.toLowerCase();
  for (const mark of END_MARKERS) {
    const i = low.indexOf(mark.toLowerCase());
    if (i > 120) end = Math.min(end, start + i);
  }
  return h.slice(start, Math.min(end, start + 110000));
}

export function extractArticle(html, url, hintTitle = "") {
  let body = "";
  let m = html.match(/<[^>]*itemprop=["']articleBody["'][^>]*>/i);
  if (m) body = bodySlice(html, m.index + m[0].length);
  else {
    m = html.match(/<(?:article|div)[^>]*class=["'][^"']*(?:post-single-text|entry-content|article-content|article__body|story-body|article-body)[^"']*["'][^>]*>/i);
    if (m) body = bodySlice(html, m.index + m[0].length);
    else { const a = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i); body = a ? a[1] : html; }
  }
  let paras = body ? paragraphs(body) : [];
  if (paras.length < 2) {
    const b = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    paras = paragraphs(b ? b[1] : html);
  }
  let lead = meta(html, "og:description", "description").replace(/^\s*(video|podcast|live)\s*[.:|-]\s*/i, "").replace(/\s*\(?ANSA\)?\s*$/i, "").trim();
  if (!lead || lead.length < 60) lead = paras[0] || "";
  if (lead && paras.length > 1 && lead.slice(0, 70).toLowerCase() === (paras[0] || "").slice(0, 70).toLowerCase()) paras = paras.slice(1);

  let img = meta(html, "og:image", "twitter:image");
  if (BAD_IMG.test(img)) img = "";
  if (!img) {
    for (const cand of (body.match(/<img[^>]+src=["']([^"']+)/gi) || []).slice(0, 8)) {
      const u = cand.replace(/.*src=["']/i, "").replace(/["'].*$/, "");
      if (u && !BAD_IMG.test(u) && !u.startsWith("data:")) { img = u; break; }
    }
  }
  if (img && img.startsWith("/")) img = new URL(img, url).href;

  const time = (html.match(/<time[^>]*datetime=["']([^"']+)/i) || [])[1] || "";
  let pageTitle = meta(html, "og:title") || stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  pageTitle = pageTitle.replace(/\s+[-|–—]\s+[^-|–—]{2,30}\s*$/i, "").trim();
  const title = (hintTitle || pageTitle).replace(/^\s*(video|podcast|live|aggiornato)\s*[.:|-]\s*/i, "").trim();

  return {
    url, title: title.slice(0, 300), lead: lead.slice(0, 700), paragraphs: paras, img,
    published: time, site: new URL(url).hostname.replace(/^www\./, ""),
    chars: paras.join(" ").length + lead.length,
  };
}

/* ------------------------------------------------------------------ snapshot notizie */
async function fetchOneFeed(f) {
  const xml = await fetchText(f.url, 6500);
  const items = parseFeed(xml, f.cat, f.source);
  return f.only ? items.filter(i => f.only.test(i.link)) : items;
}

export async function buildNews({ enrich = false, budgetMs = 6000 } = {}) {
  const t0 = Date.now();
  const settled = await Promise.allSettled(FEEDS.map(fetchOneFeed));
  const now = Date.now() / 1000;
  const byCat = new Map();
  const errors = [];

  settled.forEach((r, i) => {
    const f = FEEDS[i];
    if (r.status === "rejected") { errors.push({ feed: f.url, cat: f.cat, error: String(r.reason).slice(0, 150) }); return; }
    for (const it of r.value) {
      if (it.ts && now - it.ts > MAX_AGE) continue;
      if (!byCat.has(it.cat)) byCat.set(it.cat, []);
      byCat.get(it.cat).push(it);
    }
  });

  const seenL = new Set(), seenT = new Set();
  const items = [];
  const counts = {};
  for (const cat of [...new Set(FEEDS.map(f => f.cat))]) {   // ogni sezione una sola volta
    if (!byCat.has(cat)) continue;
    const bucket = byCat.get(cat).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    byCat.delete(cat);
    const kept = [];
    for (const it of bucket) {
      const k = it.link.split("?")[0].replace(/\/$/, "");
      const tk = it.title.toLowerCase().replace(/[^a-z0-9àèéìòù]/g, "").slice(0, 80);
      if (seenL.has(k) || (tk && seenT.has(tk))) continue;
      seenL.add(k); seenT.add(tk);
      it.id = hashId(k);
      it.img = "";
      it.mins = it.age_min = Math.max(0, Math.floor((now - (it.ts || now)) / 60));
      kept.push(it);
      if (kept.length >= PER_CAT) break;
    }
    counts[cat] = kept.length;
    items.push(...kept);
  }

  const snap = {
    generated: now,
    interval_min: NEWS_TTL / 60,
    items,
    counts,
    sources: [...new Set(items.map(i => i.source))].sort(),
    feeds_ok: FEEDS.length - errors.length,
    feeds_total: FEEDS.length,
    errors,
    img_proxy: false,
  };

  if (enrich) await enrichSnapshot(snap, items, Math.max(1200, budgetMs - (Date.now() - t0)));
  return snap;
}

/**_snapshot delle 20 edizioni regionali: { regione, source, items[] } in ordine di regione. */
export async function buildRegioni({ per = PER_REGIONE } = {}) {
  const settled = await Promise.allSettled(
    REGIONI.map(r => fetchText(r.url, 6500).then(xml => parseFeed(xml, "regione", r.source))));
  const now = Date.now() / 1000;
  const regioni = [], errors = [];
  REGIONI.forEach((r, i) => {
    const res = settled[i];
    if (res.status === "rejected") {
      errors.push({ feed: r.url, regione: r.regione, error: String(res.reason).slice(0, 150) });
      regioni.push({ regione: r.regione, source: r.source, items: [] });
      return;
    }
    const seen = new Set(), kept = [];
    for (const it of res.value) {
      if (it.ts && now - it.ts > MAX_AGE) continue;
      const k = it.link.split("?")[0].replace(/\/$/, "");
      if (seen.has(k)) continue;
      seen.add(k);
      it.cat = "regione";
      it.regione = r.regione;
      it.lang = "it";                       // tutte le edizioni regionali scrivono in italiano
      it.id = hashId("r" + k);
      it.img = "";                           // niente enrich qui: 120 fetch in piu' per due thumbnail
      it.mins = it.age_min = Math.max(0, Math.floor((now - (it.ts || now)) / 60));
      kept.push(it);
      if (kept.length >= per) break;
    }
    kept.sort((a, b) => a.mins - b.mins);
    regioni.push({ regione: r.regione, source: r.source, items: kept });
  });
  return {
    generated: now,
    interval_min: NEWS_TTL / 60,
    per,
    total: regioni.reduce((s, r) => s + r.items.length, 0),
    regioni,
    vuote: regioni.filter(r => !r.items.length).map(r => r.regione),
    feeds_ok: REGIONI.length - errors.length,
    feeds_total: REGIONI.length,
    errors,
    img_proxy: false,
  };
}

function hashId(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h) % 1e9;
}

/** Riempisce occhiello + immagine (e preriscalda la cache dell'articolo) per le card in vista. */
export async function enrichSnapshot(snap, items, budgetMs = 5000) {
  const urgent = [];
  const perCat = new Map();
  for (const it of items) {
    const n = perCat.get(it.cat) || 0;
    if (n < 3) { urgent.push(it); perCat.set(it.cat, n + 1); }
  }
  const stop = Date.now() + budgetMs;
  let i = 0;
  const worker = async () => {
    while (i < urgent.length && Date.now() < stop) {
      const it = urgent[i++];
      try {
        const art = await getArticle(it.link, it.title);
        if (!it.lead && art.lead) it.lead = art.lead.slice(0, 320);
        if (art.img) it.img = art.img;
        it.chars = art.chars;
      } catch { /* la card resta senza immagine: non è un errore bloccante */ }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return snap;
}

/* ------------------------------------------------------------------ articolo + meteo */
export async function getArticle(url, hintTitle = "") {
  const key = "art:" + url;
  const hit = cacheGet(key, ARTICLE_TTL);
  if (hit) return hit;
  const art = extractArticle(await fetchText(url, 8000), url, hintTitle);
  if (art.paragraphs.length || art.lead) cachePut(key, art);
  return art;
}

const WMO = { 0: "Sereno", 1: "Prevalentemente sereno", 2: "Poco nuvoloso", 3: "Coperto", 45: "Nebbia", 48: "Nebbia gelata", 51: "Pioviggine debole", 53: "Pioviggine", 55: "Pioviggine intensa", 61: "Pioggia debole", 63: "Pioggia", 65: "Pioggia forte", 71: "Neve debole", 73: "Neve", 75: "Neve forte", 80: "Rovesci", 81: "Rovesci forti", 82: "Rovesci violenti", 95: "Temporale", 96: "Temporale con grandine", 99: "Temporale forte" };

export async function getWeather() {
  const hit = cacheGet("weather", WEATHER_TTL);
  if (hit) return hit;
  const q = "https://api.open-meteo.com/v1/forecast?latitude=40.6824&longitude=14.768" +
    "&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,precipitation" +
    "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code" +
    "&timezone=Europe%2FRome&forecast_days=4";
  let out;
  try {
    const d = JSON.parse(await fetchText(q, 6000));
    const c = d.current, day = d.daily || {};
    out = {
      temp: Math.round(c.temperature_2m), desc: WMO[c.weather_code] || "Variabile",
      hum: c.relative_humidity_2m, wind: Math.round(c.wind_speed_10m), rain: c.precipitation,
      code: c.weather_code,
      days: (day.time || []).map((t, i) => ({
        tmax: Math.round(day.temperature_2m_max[i]), tmin: Math.round(day.temperature_2m_min[i]),
        rain: (day.precipitation_probability_max || [])[i] || 0, desc: WMO[day.weather_code[i]] || "", date: t,
      })),
      updated: Date.now() / 1000,
    };
  } catch (e) { out = { error: String(e).slice(0, 120) }; }
  cachePut("weather", out);
  return out;
}

/* ------------------------------------------------------------------ risposte HTTP */
export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
