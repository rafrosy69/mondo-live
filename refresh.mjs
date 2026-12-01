// Cron ogni 20 minuti: sveglia il container delle notizie e gli fa rigenerare lo snapshot.
// Non puo' "scaldare" la cache di un'altra funzione (ogni funzione ha un bundle proprio),
// quindi passa da HTTP verso l'endpoint pubblico del sito.
import { buildNews, buildRegioni, cachePut } from "../../shared/news-core.mjs";

export const config = { name: "refresh", schedule: "*/20 * * * *" };

const BASE = process.env.URL || process.env.DEPLOY_URL || "";

export default async () => {
  if (BASE) {
    try {
      const r = await fetch(BASE + "/api/news?fresh=1", { signal: AbortSignal.timeout(9000) });
      const rr = await fetch(BASE + "/api/regioni?fresh=1", { signal: AbortSignal.timeout(12000) });
      return new Response(`warming news ${r.status} · regioni ${rr.status}`, { headers: { "Content-Type": "text/plain" } });
    } catch { /* se il sito non risponde ancora, costruisco in locale (utile in `netlify dev`) */ }
  }
  const snap = await buildNews({ enrich: true });
  cachePut("news", snap);
  let reg = { total: 0, feeds_ok: 0, feeds_total: 0 };
  try { reg = await buildRegioni(); cachePut("regioni", reg); } catch (e) {}
  return new Response(`built ${snap.items.length} notizie (${snap.feeds_ok}/${snap.feeds_total} feed) · ` +
    `${reg.total} regionali (${reg.feeds_ok}/${reg.feeds_total})`,
    { headers: { "Content-Type": "text/plain" } });
};
