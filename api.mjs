// Il "backend" del sito, in un'unica funzione.
// Perche' una sola funzione: Netlify impacchetta ogni funzione separatamente, quindi la
// cache in memoria NON e' condivisa fra funzioni diverse. Stando tutti nello stesso
// modulo, /api/news preriscalda la cache usata poi da /api/article (e viceversa).
import { buildNews, buildRegioni, enrichSnapshot, getArticle, getWeather, allowedUrl, cacheGet, cachePut, json, NEWS_TTL, PER_REGIONE } from "../../shared/news-core.mjs";

export const config = { name: "api", path: ["/api/*"] };

export default async (req, ctx) => {
  const u = new URL(req.url);
  const route = u.pathname.replace(/^.*\/api\/?/, "").replace(/^\.netlify\/functions\/api\/?/, "") || "news";

  if (route === "health") {
    return json({ ok: true, mode: "netlify", ts: Date.now() / 1000 });
  }

  if (route === "news") {
    const force = u.searchParams.get("fresh") === "1";
    let snap = force ? null : cacheGet("news", NEWS_TTL);
    if (!snap) {
      try {
        // budget corto: le prime immagini arrivano nella stessa risposta, il resto dopo
        snap = await buildNews({ enrich: false });
        if (!snap.items.length) throw new Error("feed vuoto");
        await enrichSnapshot(snap, snap.items, 2500);
        cachePut("news", snap);
        if (ctx?.waitUntil) ctx.waitUntil(enrichSnapshot(snap, snap.items, 9000).then(() => cachePut("news", snap)));
      } catch (e) {
        return json({ error: "feed non raggiungibili: " + String(e?.message || e).slice(0, 160), items: [] }, 502);
      }
    }
    return json(snap);
  }

  // le 20 edizioni regionali: snapshot a se', cache propria, stessa scadenza delle notizie
  if (route === "regioni") {
    const force = u.searchParams.get("fresh") === "1";
    // ?per=12: le pagine statiche vogliono un elenco piu' lungo di quello della home
    // 0 (o assente, o scritto male) vuol dire "non ho chiesto niente": non va trasformato in 1
    const perChiesto = Number(u.searchParams.get("per")) || 0;
    const perArg = perChiesto > 0 ? Math.min(20, Math.max(1, perChiesto)) : 0;
    // chiave per-lunghezza: lo snapshot da 12 delle pagine statiche non deve sovrascrivere
    // quello da 6 che vede la vista "Regione" nell'app
    const chiave = perArg && perArg !== PER_REGIONE ? "regioni:" + perArg : "regioni";
    let snap = force ? null : cacheGet(chiave, NEWS_TTL);
    if (!snap) {
      try {
        snap = await buildRegioni(perArg ? { per: perArg } : {});
        if (!snap.total) throw new Error("nessuna notizia regionale");
        cachePut(chiave, snap);
      } catch (e) {
        return json({ error: "edizioni regionali non raggiungibili: " + String(e?.message || e).slice(0, 160),
                      regioni: [], total: 0 }, 502);
      }
    }
    return json(snap);
  }

  if (route === "article") {
    const link = u.searchParams.get("url") || "";
    if (!/^https?:/.test(link) || !allowedUrl(link)) return json({ error: "url non valido o host non consentito" }, 400);
    try {
      return json(await getArticle(link, u.searchParams.get("title") || ""));
    } catch (e) {
      return json({ error: String(e?.message || e).slice(0, 200) }, 502);
    }
  }

  if (route === "weather") {
    return json(await getWeather());
  }

  if (route === "img") {
    const link = u.searchParams.get("url") || "";
    if (!/^https?:/.test(link) || !allowedUrl(link)) return json({ error: "host non consentito" }, 400);
    try {
      const res = await fetch(link, { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.ansa.it/" }, signal: AbortSignal.timeout(7000) });
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !type.startsWith("image/")) return new Response("non trovato", { status: 404 });
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 3_000_000) return new Response("immagine troppo grande", { status: 413 });
      return new Response(buf, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" } });
    } catch (e) {
      return new Response(String(e?.message || e).slice(0, 100), { status: 502 });
    }
  }

  return json({ error: "rota sconosciuta", routes: ["news", "regioni", "article", "img", "weather", "health"] }, 404);
};
