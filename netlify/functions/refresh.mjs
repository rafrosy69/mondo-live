// Cron ogni 20 minuti: sveglia il container delle notizie e gli fa rigenerare lo snapshot.
// Non puo' "scaldare" la cache di un'altra funzione (ogni funzione ha un bundle proprio),
// quindi passa da HTTP verso l'endpoint pubblico del sito.
import { buildNews, cachePut } from "../../shared/news-core.mjs";

export const config = { name: "refresh", schedule: "*/20 * * * *" };

const BASE = process.env.URL || process.env.DEPLOY_URL || "";

export default async () => {
  if (BASE) {
    try {
      const r = await fetch(BASE + "/api/news?fresh=1", { signal: AbortSignal.timeout(9000) });
      return new Response(`warming ${r.status}`, { headers: { "Content-Type": "text/plain" } });
    } catch { /* se il sito non risponde ancora, costruisco in locale (utile in `netlify dev`) */ }
  }
  const snap = await buildNews({ enrich: true });
  cachePut("news", snap);
  return new Response(`built ${snap.items.length} notizie, ${snap.feeds_ok}/${snap.feeds_total} feed`,
    { headers: { "Content-Type": "text/plain" } });
};
