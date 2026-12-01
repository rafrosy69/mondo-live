#!/usr/bin/env python3
"""
MONDO LIVE — server dei contenuti
Serve il sito e mette a disposizione un'API che:
  1. /api/news      aggrega veri feed RSS (ANSA, BBC, Euronews, Carbon Brief...) divisi per sezione
  2. /api/article   scarca la pagina dell'articolo e ne estrae testo integrale, occhiello e immagine
  3. /api/weather   meteo reale di Salerno (Open-Meteo)
  4. /api/img       proxa le immagini degli articoli (necessario nella preview in iframe)
I risultati sono messi in cache in memoria: la news ha lo stesso ciclo del refresh del sito (20 min).
"""
import gzip
import io
import html as htmlmod
import ipaddress
import json
import os
import re
import socket
import ssl
import threading
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8000"))
HOST = os.environ.get("HOST", "0.0.0.0")
ROOT = os.path.dirname(os.path.abspath(__file__))
REFRESH_MIN = int(os.environ.get("REFRESH_MIN", "20"))      # aggiornamento automatico feed
GZIP = os.environ.get("GZIP", "1") != "0"
RATE_ARTICLE = int(os.environ.get("RATE_ARTICLE", "45"))    # richieste/min per IP (proxy anti-abuso)
RATE_IMG = int(os.environ.get("RATE_IMG", "600"))
NEWS_TTL = REFRESH_MIN * 60  # coincide con il conto alla rovescia del sito
ARTICLE_TTL = 45 * 60
WEATHER_TTL = 10 * 60
IMG_TTL = 12 * 60 * 60
UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")
ALLOW_HOSTS = {
    "ansa.it", "repubblica.it", "ilfattoquotidiano.it", "greenme.it", "ilfriuli.it", "bbci.co.uk", "bbc.co.uk", "euronews.com",
    "carbonbrief.org", "insideclimatenews.org", "open-meteo.com",
}
LANG_IT = {"ANSA", "Repubblica", "Il Fatto Quotidiano", "Greenme", "Greenme", "Euronews IT"}   # gia' in italiano, non serve tradurli
MAX_BODY_CHARS = 11000

# ------------------------------------------------------------------- feed
FEEDS = [
    # (url, sezione, fonte)
    ("https://www.ansa.it/sito/notizie/mondo/mondo_rss.xml", "mondo", "ANSA"),
    ("https://feeds.bbci.co.uk/news/world/rss.xml", "mondo", "BBC"),
    ("https://feeds.bbci.co.uk/news/world/europe/rss.xml", "mondo", "BBC"),
    ("https://feeds.bbci.co.uk/news/world/asia/rss.xml", "mondo", "BBC"),
    ("https://feeds.bbci.co.uk/news/world/africa/rss.xml", "mondo", "BBC"),
    ("https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml", "mondo", "BBC"),
    ("https://www.ansa.it/sito/notizie/topnews/topnews_rss.xml", "mondo", "ANSA"),
    ("https://www.repubblica.it/rss/esteri/rss2.0.xml", "mondo", "Repubblica"),
    ("https://www.ansa.it/sito/notizie/cronaca/cronaca_rss.xml", "italia", "ANSA"),
    ("https://www.ansa.it/sito/notizie/politica/politica_rss.xml", "politica", "ANSA"),
    ("https://www.euronews.com/rss?channel=politics", "politica", "Euronews"),
    ("https://www.repubblica.it/rss/politica/rss2.0.xml", "politica", "Repubblica"),
    ("https://www.ansa.it/sito/notizie/economia/economia_rss.xml", "economia", "ANSA"),
    ("https://feeds.bbci.co.uk/news/business/rss.xml", "economia", "BBC"),
    ("https://www.repubblica.it/rss/economia/rss2.0.xml", "economia", "Repubblica"),
    ("https://www.ansa.it/sito/notizie/tecnologia/tecnologia_rss.xml", "tecnologia", "ANSA"),
    ("https://feeds.bbci.co.uk/news/technology/rss.xml", "tecnologia", "BBC"),
    ("https://www.repubblica.it/rss/tecnologia/rss2.0.xml", "tecnologia", "Repubblica"),
    ("https://www.ansa.it/sito/notizie/sport/sport_rss.xml", "sport", "ANSA"),
    ("https://feeds.bbci.co.uk/sport/rss.xml", "sport", "BBC"),
    ("https://www.ansa.it/sito/notizie/cultura/cultura_rss.xml", "cultura", "ANSA"),
    ("https://www.repubblica.it/rss/spettacoli-e-cultura/rss2.0.xml", "cultura", "Repubblica"),
    ("https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", "scienza", "BBC"),
    ("https://www.euronews.com/rss?channel=green", "clima", "Euronews"),
    ("https://www.carbonbrief.org/feed/", "clima", "Carbon Brief"),
    ("https://insideclimatenews.org/feed/", "clima", "Inside Climate News"),
    ("https://www.repubblica.it/rss/ambiente/rss2.0.xml", "clima", "Repubblica"),
    ("https://www.greenme.it/feed/", "clima", "Greenme"),
]
# alcuni feed mischiano gli argomenti: questo filtro evita che una testata generalista
# riempia la sezione "clima" con pezzi di cronaca o lifestyle
FEED_ONLY = {"https://www.greenme.it/feed/": re.compile(r"(energia|ambiente|green-economy|mobilita|rifiuti|acqua|clima|natura|rinnovabili|efficienza-energetica)", re.I)}

PER_FEED = 14          # item massimi per feed
PER_CAT = 22           # item massimi per sezione
MAX_AGE = 48 * 3600    # tiene solo le notizie delle ultime 48 ore

# --------------------------------------------------------------------- regioni italiane
# Un'edizione regionale reale per ciascuna delle 20 regioni. Non finiscono nelle sezioni:
# servono alla vista "Regione" (/api/regioni), cosi' la home resta leggera.
REGIONI = [
    ("Abruzzo", "https://www.ansa.it/abruzzo/notizie/abruzzo_rss.xml", "ANSA"),
    ("Basilicata", "https://www.ansa.it/basilicata/notizie/basilicata_rss.xml", "ANSA"),
    ("Calabria", "https://www.ansa.it/calabria/notizie/calabria_rss.xml", "ANSA"),
    ("Campania", "https://www.ansa.it/campania/notizie/campania_rss.xml", "ANSA"),
    ("Emilia-Romagna", "https://www.ansa.it/emiliaromagna/notizie/emiliaromagna_rss.xml", "ANSA"),
    ("Friuli-Venezia Giulia", "https://www.ilfriuli.it/feed/", "Il Friuli"),
    ("Lazio", "https://www.ansa.it/lazio/notizie/lazio_rss.xml", "ANSA"),
    ("Liguria", "https://www.ansa.it/liguria/notizie/liguria_rss.xml", "ANSA"),
    ("Lombardia", "https://www.ansa.it/lombardia/notizie/lombardia_rss.xml", "ANSA"),
    ("Marche", "https://www.ansa.it/marche/notizie/marche_rss.xml", "ANSA"),
    ("Molise", "https://www.ansa.it/molise/notizie/molise_rss.xml", "ANSA"),
    ("Piemonte", "https://www.ansa.it/piemonte/notizie/piemonte_rss.xml", "ANSA"),
    ("Puglia", "https://www.ansa.it/puglia/notizie/puglia_rss.xml", "ANSA"),
    ("Sardegna", "https://www.ansa.it/sardegna/notizie/sardegna_rss.xml", "ANSA"),
    ("Sicilia", "https://www.ansa.it/sicilia/notizie/sicilia_rss.xml", "ANSA"),
    ("Toscana", "https://www.ansa.it/toscana/notizie/toscana_rss.xml", "ANSA"),
    ("Trentino-Alto Adige", "https://www.ansa.it/trentino/notizie/trentino_rss.xml", "ANSA"),
    ("Umbria", "https://www.ansa.it/umbria/notizie/umbria_rss.xml", "ANSA"),
    ("Valle d'Aosta", "https://www.ansa.it/valledaosta/notizie/valledaosta_rss.xml", "ANSA"),
    ("Veneto", "https://www.ansa.it/veneto/notizie/veneto_rss.xml", "ANSA"),
]
PER_REGIONE = 6          # notizie per regione nella vista "Regione"

# ------------------------------------------------------------------- limiti per IP
_rlimit = {}
_rl_lock = threading.Lock()


def rate_ok(ip, limit):
    """Finestra mobile di 60 secondi: True se la richiesta è consentita."""
    now = time.time()
    with _rl_lock:
        bucket = [t for t in _rlimit.get(ip, []) if now - t < 60]
        if len(bucket) >= limit:
            _rlimit[ip] = bucket
            return False
        bucket.append(now)
        _rlimit[ip] = bucket
        if len(_rlimit) > 5000:                     # pulizia periodica
            for k in [k for k, v in _rlimit.items() if not v or now - v[-1] > 120][:2000]:
                _rlimit.pop(k, None)
    return True


# ------------------------------------------------------------------- cache
_cache = {}
_lock = threading.Lock()
_art_sem = threading.BoundedSemaphore(8)
_img_sem = threading.BoundedSemaphore(8)


def cache_get(key, ttl):
    with _lock:
        hit = _cache.get(key)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    return None


def cache_put(key, val):
    with _lock:
        _cache[key] = (time.time(), val)
        if len(_cache) > 900:                     # contenimento memoria
            for k in sorted(_cache, key=lambda k: _cache[k][0])[:300]:
                _cache.pop(k, None)


# ------------------------------------------------------------------- rete
def _safe_host(host):
    """Consente solo host pubblici consentiti (niente localhost / IP privati)."""
    host = (host or "").lower().split(":")[0]
    if not any(host == d or host.endswith("." + d) for d in ALLOW_HOSTS):
        return False
    try:
        for info in socket.getaddrinfo(host, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
    except Exception:
        return False
    return True


def http_get(url, timeout=9, max_bytes=2_500_000):
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "it-IT,it;q=0.9,en;q=0.7",
        "Accept-Encoding": "gzip",
    })
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
        final = r.geturl()
        if not _safe_host(urllib.parse.urlparse(final).hostname):
            raise ValueError("host non consentito dopo redirect")
        raw = r.read(max_bytes)
    if raw[:2] == b"\x1f\x8b":
        try:
            raw = gzip.GzipFile(fileobj=io.BytesIO(raw)).read()
        except OSError:
            pass
    enc = "utf-8"
    m = re.search(rb'charset=["\']?([\w-]+)', raw[:2000], re.I)
    if m:
        try:
            enc = m.group(1).decode()
        except Exception:
            pass
    return raw.decode(enc, "replace")


# ------------------------------------------------------------------- parsing feed
def _txt(el):
    return re.sub(r"\s+", " ", (el.text or "").strip()) if el is not None else ""


def _strip_tags(s):
    s = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", s, flags=re.S | re.I)
    s = htmlmod.unescape(re.sub(r"<[^>]+>", " ", s))
    return re.sub(r"\s+", " ", s).strip()


def parse_feed(xml_text, cat, source):
    out = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        # recupero: rimuove caratteri illegali e riprova
        try:
            root = ET.fromstring(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", xml_text))
        except Exception:
            return out
    for item in root.iter():
        tag = item.tag.split("}")[-1]
        if tag != "item":
            continue
        d = {}
        for ch in item:
            k = ch.tag.split("}")[-1]
            if k == "encoded":
                d.setdefault("description", _txt(ch))
            elif k not in d or not d[k]:
                d[k] = _txt(ch)
        title = _strip_tags(d.get("title", ""))
        link = (d.get("link") or d.get("guid") or "").strip()
        if not title or not link.startswith("http"):
            continue
        # niente pagine video/galleria: non hanno un articolo da mostrare nel lettore
        if re.search(r"/(videos?|av|gallery|multimedia|podcasts?)/", link, re.I):
            continue
        ts = None
        if d.get("pubDate"):
            try:
                ts = parsedate_to_datetime(d["pubDate"]).timestamp()
            except Exception:
                ts = None
        lead = _strip_tags(d.get("description", ""))
        lead = re.sub(r"^\s*\(ANSA\)\s*", "", lead)
        if len(lead) > 320:
            lead = lead[:317].rstrip() + "…"
        out.append({
            "cat": cat, "source": source, "title": title, "link": link,
            "lead": lead, "ts": ts, "lang": "it" if source in LANG_IT else "en",
        })
        if len(out) >= PER_FEED:
            break
    return out


def build_news(force=False):
    key = "news"
    if not force:
        hit = cache_get(key, NEWS_TTL)
        if hit:
            return hit
    results, errors = [], []

    def work(job):
        url, cat, src = job
        try:
            items = parse_feed(http_get(url, timeout=8), cat, src)
            only = FEED_ONLY.get(url)
            if only:
                items = [i for i in items if only.search(i["link"])]
            return ("ok", url, cat, src, items)
        except Exception as exc:
            return ("ko", url, cat, src, "%s: %s" % (type(exc).__name__, exc))

    threads = []
    bag = {}

    def runner(job):
        r = work(job)
        with _lock:
            bag[job[0]] = r

    for job in FEEDS:
        t = threading.Thread(target=runner, args=(job,), daemon=True)
        t.start()
        threads.append(t)
    for t in threads:
        t.join(timeout=11)

    now = time.time()
    by_cat = {}
    for url, r in bag.items():
        if r[0] == "ko":
            errors.append({"feed": url, "cat": r[2], "error": r[4][:150]})
            continue
        for it in r[4]:
            if it["ts"] and now - it["ts"] > MAX_AGE:
                continue
            by_cat.setdefault(it["cat"], []).append(it)

    seen_links, seen_titles, items = set(), set(), []
    for cat in list(dict.fromkeys(c for _, c, _ in FEEDS)):   # ogni sezione una sola volta
        bucket = by_cat.pop(cat, [])
        bucket.sort(key=lambda x: -(x["ts"] or 0))
        kept = []
        for it in bucket:
            k = it["link"].split("?")[0].rstrip("/")
            tk = re.sub(r"[^a-z0-9àèéìòù]", "", it["title"].lower())[:80]
            if k in seen_links or (tk and tk in seen_titles):
                continue                                  # stesso articolo ripreso da più feed
            seen_links.add(k)
            seen_titles.add(tk)
            it["id"] = abs(hash(k)) % 10**9
            it["img"] = ""
            it["age_min"] = int(max(0, (now - (it["ts"] or now)) / 60))
            it["mins"] = it["age_min"]
            kept.append(it)
            if len(kept) >= PER_CAT:
                break
        by_cat[cat] = kept
        items.extend(kept)

    payload = {
        "generated": now,
        "interval_min": NEWS_TTL // 60,
        "items": items,
        "counts": {c: len(v) for c, v in by_cat.items() if v},
        "sources": sorted({it["source"] for it in items}),
        "feeds_ok": len(FEEDS) - len(errors),
        "feeds_total": len(FEEDS),
        "errors": errors,
        "img_proxy": True,      # in locale le immagini passano da /api/img
    }
    cache_put(key, payload)
    # occhiello+immagine per le prime card di ogni sezione (subito), il resto in background
    first = [it for c, v in by_cat.items() for it in v[:3]]
    enrich(payload, urgent=first, deadline=7.0)
    return payload


def build_regioni(force=False, per=PER_REGIONE):
    """Le 20 edizioni regionali, una dopo l'altra in parallelo. Snapshot a se': la home
    non deve pagare 20 feed in piu' per mostrarsi, e la vista Regione si scorda in cache.

    La cache e' separata per lunghezza dell'elenco: `per=12` (le pagine statiche) non deve
    sovrascrivere lo snapshot da 6 che vede l'app, e viceversa."""
    key = "regioni" if per == PER_REGIONE else "regioni:%d" % per
    if not force:
        hit = cache_get(key, NEWS_TTL)
        if hit:
            return hit

    bag = {}

    def work(reg, url, src):
        try:
            return ("ok", parse_feed(http_get(url, timeout=9), "regione", src))
        except Exception as exc:
            return ("ko", "%s: %s" % (type(exc).__name__, exc))

    def runner(job):
        r = work(*job)
        with _lock:
            bag[job[0]] = r

    threads = []
    for job in REGIONI:
        t = threading.Thread(target=runner, args=(job,), daemon=True)
        t.start()
        threads.append(t)
    for t in threads:
        t.join(timeout=12)

    now = time.time()
    regioni, errors = [], []
    for reg, url, src in REGIONI:
        res = bag.get(reg)
        if res is None:
            errors.append({"feed": url, "regione": reg, "error": "timeout del feed"})
            regioni.append({"regione": reg, "source": src, "items": []})
            continue
        if res[0] == "ko":
            errors.append({"feed": url, "regione": reg, "error": res[1][:150]})
            regioni.append({"regione": reg, "source": src, "items": []})
            continue
        seen, kept = set(), []
        for it in res[1]:
            if it["ts"] and now - it["ts"] > MAX_AGE:
                continue
            k = it["link"].split("?")[0].rstrip("/")
            if k in seen:
                continue                                  # lo stesso articolo pubblicato due volte
            seen.add(k)
            it["cat"] = "regione"
            it["regione"] = reg
            it["lang"] = "it"                              # le edizioni regionali sono gia' italiane
            it["id"] = abs(hash("r" + k)) % 10**9
            it["img"] = ""                                 # niente enrich: 120 fetch per due miniature
            it["age_min"] = int(max(0, (now - (it["ts"] or now)) / 60))
            it["mins"] = it["age_min"]
            kept.append(it)
            if len(kept) >= per:
                break
        kept.sort(key=lambda x: x["mins"])
        regioni.append({"regione": reg, "source": src, "items": kept})

    payload = {
        "generated": now,
        "interval_min": NEWS_TTL // 60,
        "per": per,
        "total": sum(len(x["items"]) for x in regioni),
        "regioni": regioni,
        "vuote": [x["regione"] for x in regioni if not x["items"]],
        "feeds_ok": len(REGIONI) - len(errors),
        "feeds_total": len(REGIONI),
        "errors": errors,
        "img_proxy": True,
    }
    cache_put(key, payload)
    return payload


def _enrich_one(item):
    """Arricchisce una card con occhiello e immagine reali (e preriscalda la cache dell'articolo)."""
    try:
        art = get_article(item["link"])
    except Exception:
        return False
    if art.get("lead") and not item.get("lead"):
        item["lead"] = art["lead"][:320]
    if art.get("img"):
        item["img"] = art["img"]
    item["chars"] = art.get("chars", 0)
    return True


def enrich(payload, urgent=None, deadline=0.0):
    """Arricchisce prima le card urgenti (bloccante, con tetto di tempo), il resto in background."""
    from concurrent.futures import ThreadPoolExecutor

    urgent = urgent or []
    urgent_ids = {id(x) for x in urgent}
    rest = [it for it in payload["items"] if id(it) not in urgent_ids]

    def run(jobs):
        if not jobs:
            return
        with ThreadPoolExecutor(max_workers=10) as ex:
            for f in [ex.submit(_enrich_one, j) for j in jobs]:
                try:
                    f.result(timeout=12)
                except Exception:
                    pass

    if deadline:
        t = threading.Thread(target=run, args=(urgent,), daemon=True)
        t.start()
        t.join(timeout=deadline)          # se sfora, la home esce comunque e le immagini arrivano dopo
    else:
        run(urgent)
    if rest:
        threading.Thread(target=run, args=(rest,), daemon=True).start()


# ------------------------------------------------------------------- parsing articolo
JUNK = re.compile(r"(riproduzione riservata|©\s*copyright|leggi anche|tutte le notizie|"
                  r"iscriviti alla newsletter|abbonati|abbonamento|accedere senza limiti|"
                  r"cookie|publicit[àa]|foto ansa|ansa -|vai alla sezione|leggi le altre|"
                  r"per continuare a leggere|registrati|accedi all|clicca qui|"
                  r"per maggiori informazioni sui servizi|domande più frequenti|"
                  r"altre notizie|top stories|da non perdere|più letti|most read|"
                  r"related content|follow us|share this|newsletter|"
                  r"veloci, dettagliate|nella tua casella mail|tutte le news|guarda anche|"
                  r"scarca l.app|seguici su|editor.s picks)", re.I)
# testo che segnala la fine del corpo articolo e l'inizio dei widget
END_MARKERS = ("Riproduzione riservata", "Altre notizie", "Top stories", "Leggi anche",
               "Da non perdere", "Più letti", "Most read", "Related content", "Follow us",
               "Share this article", "Iscriviti alla newsletter", "Per maggiori informazioni",
               "editor's picks", "Read more", "Continua a leggere", "Tutte le news",
               "Guarda anche", "Nella tua casella mail", "Veloci, dettagliate",
               "Clicca qui per", "Segui ANSA", "In evidenza", "Ultima ora", "Mostra meno",
               "Clicca qui", "Iscriviti", "Le altre notizie", "Video correlati")
# righe di navigazione: molte barre separate, tutto maiuscolo, o elenchi di sezioni
NAVY = re.compile(r"^(?:[A-ZÀ-Ù][\w&'’\.\- ]+\|){2,}|(?:menu|home|cerca|seguici|share|commenti)$", re.I)


def _looks_like_junk(t):
    """Riconosce menù, widget di titoli e banner pubblicitari catturati per errore."""
    if "-->" in t or "<!--" in t:
        return True
    if re.search(r"\.s?html?\?|/ricerca/|search\.shtml|\.php\?", t):      # frammenti di URL/menù
        return True
    if t.startswith("/") or re.match(r"^(mailto:|tel:|https?://)", t, re.I):
        return True
    if re.search(r"\d{1,2}[:.]\d{2}\s*$", t):                 # "titolo 10:40" = widget orari
        return True
    if re.match(r"^(ADVERTISEMENT|ADVERTISIMENT|ADV)\b", t, re.I):
        return True
    if re.match(r"^(Mostra (meno|di più)|Print article|Share)\b", t, re.I):
        return True
    words = t.split()
    if len(words) > 26 and t.count(".") < 2:                   # menù: tante parole, niente frasi
        return True
    if len(words) > 12 and not re.search(r"[.!?»\"]\s*$", t) and t.count(",") < 1:
        return True
    caps = sum(1 for w in words if w[:1].isupper())
    if len(words) > 8 and caps / len(words) > 0.75:             # elenco di sezioni/titoli in maiuscolo
        return True
    return False


def _paras(seg):
    seg = re.sub(r"<(script|style|noscript|figure|figcaption|form|aside|nav|header|footer|ul)[^>]*>.*?</\1>",
                 " ", seg, flags=re.S | re.I)
    seg = re.sub(r"<div[^>]*class=[\"'][^\"']*(?:prompt-to-accept|paywall|subscribe|overlay|consent)[^\"']*[\"'][^>]*>.*?</div>",
                 " ", seg, flags=re.S | re.I)
    out = []
    for chunk in re.split(r"</p>|<br\s*/?>\s*(?:<br\s*/?>)?", seg):
        t = _strip_tags(chunk)
        t = re.sub(r"^\s*[•\-\d\.\)]*\s*", "", t)
        t = re.sub(r"^\(Vedi:.*?\)\s*", "", t)
        t = re.sub(r"^(ADVERTISEMENT|ADVERTISIMENT)\s+", "", t, flags=re.I)
        t = re.sub(r"^(?:print article|share|facebook|twitter|linkedin|whatsapp|mostra (?:meno|di più)|"
                   r"in evidenza|aggiornato alle [\d:.]+)\s*[•|–-]?\s+", "", t, flags=re.I)
        t = re.sub(r"\s*\(?ANSA\)?\s*$", "", t).strip()
        if len(t) < 55 or JUNK.search(t) or NAVY.search(t.strip()) or _looks_like_junk(t):
            continue
        out.append(t)
        if sum(len(p) for p in out) > MAX_BODY_CHARS or len(out) > 26:
            break
    res, seen = [], set()
    for p in out:
        k = p[:70].lower()
        if k in seen:
            continue
        seen.add(k)
        res.append(p)
    return res


def _meta(h, *names):
    """Legge <meta property|name="x" content="..."> gestendo apici sia " che '."""
    for n in names:
        for pat in (
            r'<meta[^>]+(?:property|name)\s*=\s*["\']%s["\'][^>]*?\bcontent\s*=\s*"([^"]*)"' % n,
            r"<meta[^>]+(?:property|name)\s*=\s*[\"']%s[\"'][^>]*?\bcontent\s*=\s*'([^']*)'" % n,
            r'<meta[^>]+content\s*=\s*"([^"]*)"[^>]*?(?:property|name)\s*=\s*["\']%s["\']' % n,
            r"<meta[^>]+content\s*=\s*'([^']*)'[^>]*?(?:property|name)\s*=\s*[\"']%s[\"']" % n,
        ):
            m = re.search(pat, h, re.I | re.S)
            if m:
                return htmlmod.unescape(m.group(1)).strip()
    return ""


END_BODY = re.compile(
    r'''<(?:div|section)[^>]*class=["'][^"']*'''
    r'''(?:article-related|article-share|article-copyright|article-side|article-widget|'''
    r'''related|comments|outbrain|promo|newsletter)[^"']*["']'''
    r'''|Riproduzione riservata|<!--\s*spazio per news correlate|</article>''',
    re.I)


def _body_slice(h, start):
    """Dal punto di inizio del corpo, taglia dove cominciano widget, social o i titoli correlati."""
    end = len(h)
    m = END_BODY.search(h, start)
    if m:
        end = min(end, m.start())
    low = h[start:end].lower()
    for mark in END_MARKERS:
        i = low.find(mark.lower())
        if i > 120:                      # ignora i marcatori che aprono il pezzo
            end = min(end, start + i)
    return h[start:min(end, start + 110000)]


BAD_IMG = re.compile(r"(precomposed|/ico/|logo|placeholder|sprite|\.svg$|facebook|twitter)", re.I)


def extract_article(h, url, hint_title=""):
    body = ""
    m = re.search(r'<[^>]*itemprop=["\']articleBody["\'][^>]*>', h, re.I)
    if m:
        body = _body_slice(h, m.end())
    else:
        m = re.search(r'<(?:article|div)[^>]*class=["\'][^"\']*(?:post-single-text|entry-content|'
                      r'article-content|article__body|story-body|article-body)[^"\']*["\'][^>]*>', h, re.I)
        if m:
            body = _body_slice(h, m.end())
        else:
            m = re.search(r"<article[^>]*>(.*?)</article>", h, re.S | re.I)
            body = m.group(1) if m else h
    paras = _paras(body) if body else []
    if len(paras) < 2:
        m = re.search(r"<body[^>]*>(.*?)</body>", h, re.S | re.I)
        paras = _paras(m.group(1) if m else h)
    lead = _meta(h, "og:description", "description")
    lead = re.sub(r"^\s*(video|podcast|live)\s*[.:|–-]\s*", "", lead, flags=re.I)
    lead = re.sub(r"\s*\(?ANSA\)?\s*$", "", lead).strip()
    if not lead or len(lead) < 60:
        lead = paras[0] if paras else ""
    # se il primo paragrafo replica l'occhiello, lo teniamo nel corpo solo quando
    # l'articolo è breve (le note ANSA di una riga hanno lead == corpo)
    if lead and len(paras) > 1 and _strip_tags(lead)[:70].lower() == _strip_tags(paras[0])[:70].lower():
        paras = paras[1:]
    img = _meta(h, "og:image", "twitter:image")
    if BAD_IMG.search(img or ""):
        img = ""
    if not img:                                          # ripiega sulla prima immagine utile del corpo
        for cand in re.findall(r'<img[^>]+src=["\']([^"\']+)', body or "", re.I)[:8]:
            if not BAD_IMG.search(cand) and not cand.startswith("data:"):
                img = cand
                break
    if img and img.startswith("/"):
        p = urllib.parse.urlparse(url)
        img = "%s://%s%s" % (p.scheme, p.netloc, img)
    m = re.search(r"<time[^>]*datetime=[\"']([^\"']+)", h, re.I)
    published = m.group(1) if m else ""
    # il titolo del feed è già pulito: lo preferiamo a quello della pagina
    page_title = _meta(h, "og:title") or _strip_tags(
        (re.search(r"<title[^>]*>(.*?)</title>", h, re.S | re.I) or [None, ""])[1])
    page_title = re.sub(r"\s+[-|–—]\s+[^-|–—]{2,30}\s*$", "", page_title).strip()
    title = (hint_title or page_title).strip()
    title = re.sub(r"^\s*(video|podcast|live|aggiornato)\s*[.:|–-]\s*", "", title, flags=re.I)
    return {
        "url": url, "title": title[:300], "page_title": page_title[:300],
        "lead": lead[:700], "paragraphs": paras, "img": img,
        "published": published, "site": urllib.parse.urlparse(url).netloc.replace("www.", ""),
        "chars": sum(len(p) for p in paras) + len(lead),
    }


def get_article(url, force=False, hint_title=""):
    key = "art:" + url
    if not force:
        hit = cache_get(key, ARTICLE_TTL)
        if hit:
            return hit
    with _art_sem:
        data = extract_article(http_get(url, timeout=11), url, hint_title)
    if data["paragraphs"] or data["lead"]:
        cache_put(key, data)
    return data


# ------------------------------------------------------------------- immagini
def get_image(url):
    key = "img:" + url
    hit = cache_get(key, IMG_TTL)
    if hit:
        return hit
    if not _safe_host(urllib.parse.urlparse(url).hostname):
        return None
    with _img_sem:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://www.ansa.it/"})
            with urllib.request.urlopen(req, timeout=10) as r:
                ctype = r.headers.get("Content-Type", "")
                blob = r.read(3_000_000)
            if not ctype.startswith("image/") or len(blob) < 600:
                return None
            data = (ctype, blob)
        except Exception:
            return None
    cache_put(key, data)
    return data


# ------------------------------------------------------------------- meteo
WMO = {0: "Sereno", 1: "Prevalentemente sereno", 2: "Poco nuvoloso", 3: "Coperto", 45: "Nebbia",
       48: "Nebbia gelata", 51: "Pioviggine debole", 53: "Pioviggine", 55: "Pioviggine intensa",
       61: "Pioggia debole", 63: "Pioggia", 65: "Pioggia forte", 66: "Pioggia gelata",
       71: "Neve debole", 73: "Neve", 75: "Neve forte", 80: "Rovesci", 81: "Rovesci forti",
       82: "Rovesci violenti", 95: "Temporale", 96: "Temporale con grandine", 99: "Temporale forte"}


def get_weather(force=False):
    key = "weather"
    if not force:
        hit = cache_get(key, WEATHER_TTL)
        if hit:
            return hit
    q = ("https://api.open-meteo.com/v1/forecast?latitude=40.6824&longitude=14.768"
         "&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,precipitation"
         "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code"
         "&timezone=Europe%2FRome&forecast_days=4")
    try:
        raw = json.loads(http_get(q, timeout=8))
        cur = raw["current"]
        daily = raw.get("daily", {})
        out = {
            "temp": round(cur["temperature_2m"]),
            "desc": WMO.get(int(cur.get("weather_code", -1)), "Variabile"),
            "hum": cur.get("relative_humidity_2m"),
            "wind": round(cur.get("wind_speed_10m", 0)),
            "rain": cur.get("precipitation"),
            "code": int(cur.get("weather_code", 0)),
            "days": [
                {"tmax": round(daily["temperature_2m_max"][i]), "tmin": round(daily["temperature_2m_min"][i]),
                 "rain": daily.get("precipitation_probability_max", [0] * 4)[i],
                 "desc": WMO.get(int(daily["weather_code"][i]), ""), "date": daily["time"][i]}
                for i in range(len(daily.get("time", [])))
            ] if daily.get("time") else [],
            "updated": time.time(),
        }
    except Exception as exc:
        out = {"error": str(exc)[:120]}
    cache_put(key, out)
    return out


# ------------------------------------------------------------------- HTTP
class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *a, **kw):
        kw["directory"] = ROOT
        super().__init__(*a, **kw)

    def log_message(self, fmt, *args):
        line = fmt % args
        if "/api/img" in line:
            return
        import sys
        sys.stderr.write("%s %s\n" % (self.address_string(), line))

    def _gzip_ok(self):
        return GZIP and "gzip" in (self.headers.get("Accept-Encoding") or "")

    def _json(self, obj, code=200, extra=None):
        blob = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        headers = {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
                   "Vary": "Accept-Encoding", "X-Content-Type-Options": "nosniff",
                   "Referrer-Policy": "no-referrer-when-downgrade"}
        enc = self._gzip_ok()
        if enc and len(blob) > 860:
            blob = gzip.compress(blob, 5)
            headers["Content-Encoding"] = "gzip"
        headers["Content-Length"] = str(len(blob))
        self.send_response(code)
        for k, v in headers.items():
            self.send_header(k, v)
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(blob)

    def translate_path(self, path):
        """I riepiloghi generati vivono in public/: anche in modalità locale vanno trovati."""
        rel = urllib.parse.urlparse(path).path.strip("/").rstrip("/")
        # /regione/veneto/ e /regioni/ sono file veri public/: senza questo rimando il deep
        # link delle pagine regionali sarebbe un 404 in anteprima e funzionerebbe solo online
        if rel.startswith(("riepilogo", "regione/", "regioni")):
            cand = os.path.join(ROOT, "public", *rel.split("/")) if rel else os.path.join(ROOT, "public")
            if os.path.isdir(cand):
                cand = os.path.join(cand, "index.html")
            if os.path.exists(cand) or rel.startswith("riepilogo"):
                return cand
        return super().translate_path(path)

    def send_head(self):
        """Home page servita compressa (50 KB → ~12 KB); tutto il resto segue la via standard."""
        path = urllib.parse.urlparse(self.path).path
        if self.command == "GET" and path in ("/", "/index.html") and self._gzip_ok():
            try:
                with open(os.path.join(ROOT, "index.html"), "rb") as f:
                    raw = f.read()
            except OSError:
                return super().send_head()
            blob = gzip.compress(raw, 6)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
            self.send_header("Cache-Control", "public, max-age=120")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Length", str(len(blob)))
            self.end_headers()
            return io.BytesIO(blob)          # do_GET la copia nel socket e la chiude
        return super().send_head()

    def _proxy(self, url, hint=""):
        try:
            data = get_article(url, hint_title=hint)
        except Exception as exc:
            return self._json({"error": str(exc)[:200]}, 502)
        return self._json(data)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        path = parsed.path.rstrip("/") or "/"
        force = qs.get("fresh", ["0"])[0] in ("1", "true")

        if path == "/api/news":
            try:
                return self._json(build_news(force))
            except Exception as exc:
                return self._json({"error": "feed non raggiungibili: %s" % str(exc)[:180],
                                   "items": []}, 502)
        if path == "/api/regioni":
            # ?per=12: le pagine statiche vogliono un elenco piu' lungo di quello della home
            try:
                per_chiesto = int(qs.get("per", ["0"])[0] or 0)
            except ValueError:
                per_chiesto = 0
            # 0 (o assente, o scritto male) vuol dire "la vista dell'app": PER_REGIONE
            per = min(20, max(1, per_chiesto)) if per_chiesto > 0 else PER_REGIONE
            try:
                return self._json(build_regioni(force, per))
            except Exception as exc:
                return self._json({"error": "edizioni regionali non raggiungibili: %s" % str(exc)[:180],
                                   "regioni": [], "total": 0}, 502)
        if path == "/api/article":
            if not rate_ok(self.client_address[0], RATE_ARTICLE):
                return self._json({"error": "troppe richieste, riprova tra un minuto"}, 429)
            url = qs.get("url", [""])[0]
            if not url.startswith("http") or not _safe_host(urllib.parse.urlparse(url).hostname):
                return self._json({"error": "url non valido o host non consentito"}, 400)
            return self._proxy(url, qs.get("title", [""])[0][:300])
        if path == "/api/weather":
            return self._json(get_weather(force))
        if path == "/api/img":
            if not rate_ok(self.client_address[0], RATE_IMG):
                self.send_response(429)
                self.send_header("Retry-After", "60")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            url = qs.get("url", [""])[0]
            data = get_image(url) if url.startswith("http") else None
            if not data:
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", data[0])
            self.send_header("Content-Length", str(len(data[1])))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data[1])
            return
        if path == "/api/health":
            return self._json({"ok": True, "ts": time.time()})
        return super().do_GET()

    do_HEAD = do_GET


def refresher():
    """Ogni REFRESH_MIN minuti aggiorna feed e meteo: la home è sempre istantanea."""
    while True:
        time.sleep(NEWS_TTL)
        for fn, nome in ((lambda: build_news(True), "news"), (lambda: build_regioni(True), "regioni"),
                          (lambda: get_weather(True), "meteo")):
            try:
                fn()
                print("refresh %s ok" % nome, flush=True)
            except Exception as exc:
                print("refresh %s fallito: %s" % (nome, exc), flush=True)


if __name__ == "__main__":
    httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    httpd.daemon_threads = True
    threading.Thread(target=lambda: build_news(True), daemon=True).start()   # preriscalda la cache
    threading.Thread(target=refresher, daemon=True).start()
    print("MONDO LIVE · http://%s:%d · %d feed · refresh ogni %d min" % (HOST, PORT, len(FEEDS), REFRESH_MIN), flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
