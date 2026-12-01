/*
  shared/rassegna.mjs — i dati della rassegna giornaliera automatica.

  Perche' esiste: build-riepilogo.mjs, fin qui, pubblicava SOLO i riepiloghi scritti a mano in
  riepiloghi/*.json. Ne esiste uno (2026-11-26) e nessuno ne scrive altri: cosi' la pagina
  «Riepilogo del giorno» resta ferma e non racconta la giornata vera. Questa cartella di funzioni
  costruisce il riepilogo dai titoli che il feed ha mostrato quel giorno, senza inventare niente:
  il «tema del giorno» non e' un commento, e' l'insieme delle testate che hanno raccontato la
  stessa vicenda. Nessun titolo viene riscritto: il titolo del tema e' quello di chi l'ha
  pubblicata per primo, e sotto ci sono le versioni delle altre testate, una per una.

  Nessuna scrittura qui dentro: funzioni pure, verificabili a parte. L'HTML sta in
  build-riepilogo.mjs, che ha gia' il suo foglio di stile.
*/
import { giornoDi, isGiorno, linkNormo, isoRoma, giornoBello } from "./archivio-regioni.mjs";

export const VERSIONE = 1;
export const FINESTRA = 7;          // giorni di rassegna tenuti in vita
export const MAX_PER_GIORNO = 48;   // oltre, la giornata non e' piu' un riassunto
export const MAX_TEMI = 8;          // «i temi del giorno» in cima alla pagina
export const MAX_CODA = 24;         // le altre notizie, in coda
export const MAX_CLUSTER = 8;       // piu' grande di cosi' non e' una notizia, e' un tema vuoto

/* Parole che non identificano niente: funzionismi e refrazi da titolo di giornale.
   Sono in minuscolo senza accenti perche' tokenTitolo li toglie prima di confrontare. */
const STOP = new Set(("a ad al ai alle la le lo gli i il gli un uno una due tre quattro cinque " +
  "di da in con su per tra fra ed e o ne no si non che chi cosa quale quando dove come perche' " +
  " questo questa questi queste quello quella mio tuo suo nostro vostro loro essere avere ha " +
  "anno anni oggi oggi' ieri domani mattina sera ore ora minuto minuti dopo prima ancora " +
  "the a an of and or to in on for with at from by it its is are was were be been have has had " +
  "will would can could should say says said new news day days year years live updates update " +
  "it's don't we're what when where how why which who whom whose this that these those there " +
  "here about after before over under more most all any some such than then them they their " +
  "not only just also very much many much said secondo quanto contro dentro sopra sotto " +
  "tutto tutti tutta tutte niente nessuno altro altri altra altre gia' troppo sempre mai poi " +
  "come pure invece almeno circa verso lungo senza dentro stato stati Italia Mondo Europa " +
  "leggi guarda leggi anche aggiornata aggiornati ultima ultimo punto punto primo " +
  "notizia notizie articolo articles news italy world").split(/\s+/).filter(Boolean));

/* I token distintivi di un titolo: minuscole, senza accenti, lunghi almeno 5, al piu' 14.
   Serve il «piu' distintivo», non il piu' frequente: i token troppo comuni vengono scartati
   dopo, quando si conosce la frequenza nel mucchio. */
export function tokenTitolo(t) {
  const s = String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const out = [];
  for (const grezzo of s.split(/[^a-z0-9']+/)) {
    const w = grezzo.replace(/^'+|'+$/g, "");
    if (w.length < 5 || STOP.has(w)) continue;
    if (/^\d+$/.test(w) && w.length < 4) continue;
    out.push(w);
  }
  return [...new Set(out)].slice(0, 14);
}

/* ANSA mette nei feed l'url con la data a trattini: vive ~24 ore e poi diventa 404 perche' la
   forma canonica del sito usa le barre. Vale anche qui, non solo per i riepiloghi scritti a
   mano: la rassegna di ieri deve restare leggibile domani. */
export function linkBuono(u) {
  const n = linkNormo(u);
  return /ansa\.it/.test(n) ? n.replace(/\/(\d{4})-(\d{2})-(\d{2})\//, (_, y, m, d) => `/${y}/${m}/${d}/`) : n;
}

/* una notizia della fotografia → una riga di archivio: i campi servono tutti alla pagina */
/* Le agenzie premettono la loro sigla al titolo (">>>ANSA/ …"): in una pagina che la testata
   la linka gia' due righe sopra e' rumore. Si toglie solo la sigla iniziale, mai il resto. */
export function pulisciTitolo(t) {
  return String(t || "")
    .replace(/^\s*(?:>{2,}\s*)?(?:ANSA|AGI|Adnkronos|LaPresse|ITALPRESS|Asca|ANSAmed)\s*[\/:]?\s*/i, "")
    .replace(/\s+/g, " ").trim();
}

/* Taglio a parola intera, senza ellissi, senza numeri monchi e senza preposizioni appese:
   "…worth over €153" (million?) e "…sensitive information to" sembrano guasti, non riassunti.
   Si usa anche a video, perche' le righe gia' scritte nello stato non vengono riscritte: se la
   pulizia fosse solo all'ingresso, un titolo sporco resterebbe in pagina per sette giorni. */
export function taglioParola(t, max) {
  const v = pulisciTitolo(t).replace(/\s*…\s*$/, "").trim();
  if (v.length <= max) return v;
  let mozz = v.slice(0, max + 1);
  mozz = mozz.slice(0, mozz.lastIndexOf(" "));
  // via l'ultima parola se e' un numero o un importo senza unita' (153, €153, 12,3, $4)
  while (mozz && /(?:^|[\s(])[-+~]?[$€£¥]?\d[\d.,]*$/.test(mozz)) {
    const sp = mozz.lastIndexOf(" ");
    mozz = sp < 0 ? "" : mozz.slice(0, sp);
  }
  // se l'ultima parola tenuta e' un legamento (a, di, to, of, the…) il taglio non regge:
  // si risale di una parola, al massimo di tre
  const appesi = /^(?:a|ad|al|ai|alle|gli|i|il|lo|la|le|l|di|dello|della|degli|delle|da|dal|in|con|su|per|tra|fra|e|ed|o|ma|che|cui|come|questo|questa|the|to|of|for|and|or|that|with|on|at|by|from|into|over|under)$/i;
  const parole = mozz.split(" ");
  for (let i = 0; i < 3 && parole.length > 1 && appesi.test(parole[parole.length - 1].replace(/[^\wÀ-ɏ']/g, "")); i++) parole.pop();
  return parole.join(" ").replace(/[,;:.»”']\s*$/, "").replace(/\s+/g, " ").trim();
}

export function comprimere(it, quando) {
  return {
    u: linkBuono(it.link),
    t: pulisciTitolo(it.title).slice(0, 220),
    l: String(it.lead || "").replace(/\s+/g, " ").trim().slice(0, 170),
    s: Math.floor(it.ts || quando || 0),
    f: String(it.source || "fonte").replace(/\s+/g, " ").trim().slice(0, 40),
    c: String(it.cat || "mondo").replace(/[^a-z0-9_-]/g, "").slice(0, 20) || "mondo",
    // 1 = titolo in italiano, 0 = in un'altra lingua. Non e' un giudizio: viene dalla testata
    // che lo pubblica (news-core lo decide con LANG_IT) e serve a non far aprire la pagina
    // con un titolo inglese quando ce n'erano di italiani.
    g: it.lang === "en" ? 0 : 1
  };
}

/* giorno per giorno: quello che c'e' gia' non viene riscritto, lo stesso articolo non viene
   contato due volte (e' la stessa identica regola dell'archivio regionale, ma qui le righe
   portano anche la testata, quindi il mergio e' scritto qui e non riusato da archivio-regioni) */
export function unisciGiornate(dst, src, maxPerGiorno = MAX_PER_GIORNO) {
  for (const [g, arr] of Object.entries(src || {})) {
    if (!isGiorno(g) || !Array.isArray(arr)) continue;
    const lista = dst[g] || (dst[g] = []);
    const visti = new Set(lista.map(x => x.u));
    for (const x of arr) {
      if (!x || !x.u || !x.t || visti.has(x.u)) continue;
      visti.add(x.u);
      lista.push({ u: x.u, t: x.t, l: x.l || "", s: Math.floor(x.s || 0), f: x.f || "fonte", c: x.c || "mondo", g: x.g === 0 ? 0 : 1 });
    }
    // piu' recente in cima, ma a parita' di ora l'italiano prima; la chiave u chiude il sort:
    // senza, due righe con lo stesso istante verrebbero ordine diverso a ogni run
    lista.sort((a, b) => (b.s - a.s) || (Number(b.g === 1) - Number(a.g === 1)) || String(a.u).localeCompare(String(b.u)));
    if (lista.length > maxPerGiorno) lista.length = maxPerGiorno;
  }
  return dst;
}

export function vuoto(giorni = FINESTRA) {
  return { versione: VERSIONE, giorni: Math.max(1, giorni | 0), aggiornato: 0, oggi: "", giornate: {} };
}

export function limiti(giorni, oggi) {
  return giornoDi((Date.parse(oggi + "T12:00:00Z") / 1000) - (giorni - 1) * 86400);
}

/* la finestra: oggi e i (giorni-1) precedenti */
export function potaGiorni(arch, oggi, giorni) {
  const limite = limiti(giorni, oggi);
  const rimossi = [];
  for (const g of Object.keys(arch.giornate || {})) {
    if (g < limite) { delete arch.giornate[g]; rimossi.push(g) }
  }
  arch.giorni = giorni;
  return { arch, limite, rimossi };
}

export function giorniDiRassegna(arch) {
  return Object.keys(arch.giornate || {}).filter(isGiorno).sort().reverse();
}

/* ---------------- i temi del giorno ---------------- */

/* Un tema e' un gruppo di notizie che condividono un token distintivo. Non si scrive nessun
   titolo nuovo: si mettono insieme quelli esistenti. I token che compaiono in piu' di un quarto
   dei titoli non servono a distinguere niente, quindi si scartano. */
export function raggruppa(items, o = {}) {
  const maxTemi = o.maxTemi ?? MAX_TEMI;
  const quotaGenerico = o.quotaGenerico ?? 0.25;
  const lista = (items || []).filter(x => x && x.t && x.u);
  const n = lista.length;
  if (!n) return { temi: [], coda: [], totale: 0 };

  const token = lista.map(x => tokenTitolo(x.t));
  const df = new Map();
  token.forEach(ts => { for (const w of new Set(ts)) df.set(w, (df.get(w) || 0) + 1) });
  const tetto = Math.max(3, Math.floor(n * quotaGenerico));

  const padre = lista.map((_, i) => i);
  const cerca = i => { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i] } return i };
  const secchio = new Map();
  token.forEach((ts, i) => {
    for (const w of new Set(ts)) {
      const q = df.get(w) || 0;
      if (q < 2 || q > tetto) continue;           // solo token che distinguono qualcosa
      const gia = secchio.get(w);
      if (gia === undefined) secchio.set(w, i);
      else { const ra = cerca(gia), rb = cerca(i); if (ra !== rb) padre[rb] = ra }
    }
  });

  const gruppi = new Map();
  lista.forEach((x, i) => {
    const r = cerca(i);
    (gruppi.get(r) || gruppi.set(r, []).get(r)).push(i);
  });

  const componenti = [];
  for (const idx of gruppi.values()) {
    if (idx.length < 2 || idx.length > MAX_CLUSTER) continue;
    const suoi = idx.map(i => lista[i]);
    const fonti = [...new Set(suoi.map(x => x.f))];
    if (fonti.length < 2) continue;                 // due feed della stessa testata non sono un tema
    const ultimo = Math.max(...suoi.map(x => x.s || 0));
    const prime = suoi.slice().sort((a, b) => (a.s || 0) - (b.s || 0) || String(a.u).localeCompare(String(b.u)))[0];
    componenti.push({ items: suoi, fonti, q: suoi.length, ultimo, prime });
  }
  const inIt = x => x.items.some(y => y.g !== 0) ? 1 : 0;
  componenti.sort((a, b) => (b.q - a.q) || (inIt(b) - inIt(a)) || (b.fonti.length - a.fonti.length) || (b.ultimo - a.ultimo)
    || String(a.prime.u).localeCompare(String(b.prime.u)));
  const temi = componenti.slice(0, maxTemi);
  const dentro = new Set(temi.flatMap(t => t.items.map(x => x.u)));
  const coda = lista.filter(x => !dentro.has(x.u)).slice(0, MAX_CODA);
  return { temi, coda, totale: n };
}

/* i numeri veri della giornata: niente di inventato, solo conteggi */
export function numeriGiorno(items) {
  const lista = (items || []).filter(Boolean);
  const fonti = new Map();
  let min = 0, max = 0;
  for (const x of lista) {
    fonti.set(x.f || "fonte", (fonti.get(x.f || "fonte") || 0) + 1);
    if (x.s) { min = min ? Math.min(min, x.s) : x.s; max = Math.max(max, x.s) }
  }
  return {
    notizie: lista.length,
    fonti: [...fonti.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([nome, q]) => ({ nome, q })),
    prima: min, ultima: max
  };
}

/* ---------------------------- come si compone una giornata ---------------------------- */

const taglia = (t, n) => {
  const x = String(t || "").replace(/\s+/g, " ").trim();
  return x.length <= n ? x : x.slice(0, n - 1).replace(/[,.;:·-]+\s*$/, "").trimEnd() + "…";
};

/* L'ora in italiano: un giornale locale parla in ora locale (stessa regola di isoRoma) */
function oraIt(ts) {
  if (!ts) return "";
  try {
    return new Date((ts | 0) * 1000).toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
  } catch { return "" }
}

/* nome leggibile delle sezioni: serve a dire DOVE, non a inventare niente */
export const ETICHETTE = {
  mondo: "Mondo", italia: "Italia", politica: "Politica", economia: "Economia",
  tecnologia: "Tecnologia", sport: "Sport", cultura: "Cultura", scienza: "Scienza",
  clima: "Clima e ambiente", campania: "Campania", regione: "Regione"
};
export const etichetta = c => ETICHETTE[String(c || "")] || "Altre";

/* le righe → {nome sezione, items}, nell'ordine in cui le sezioni sono più ricche */
export function sezioniDelGiorno(items, o = {}) {
  const perSezione = o.perSezione ?? 4;
  const mappa = new Map();
  for (const x of items || []) {
    const k = x.c || "mondo";
    if (!mappa.has(k)) mappa.set(k, []);
    mappa.get(k).push(x);
  }
  const ordine = (a, b) => (Number(b.g !== 0) - Number(a.g !== 0)) || ((b.s || 0) - (a.s || 0)) || String(a.u).localeCompare(String(b.u));
  return [...mappa.entries()]
    .map(([c, arr]) => ({ cat: c, nome: etichetta(c), tutte: arr.slice().sort(ordine), q: arr.length }))
    .filter(s => s.q > 0)
    .sort((a, b) => (b.q - a.q) || a.nome.localeCompare(b.nome))
    .map(s => ({ cat: s.cat, nome: s.nome, q: s.q, cima: s.tutte.slice(0, perSezione), resto: s.tutte.slice(perSezione) }));
}

const fonteDi = x => ({ nome: x.f, titolo: taglioParola(x.t, 116), link: x.u, ora: oraIt(x.s) });

/*
  Il riepilogo della giornata, fatto SOLO di dati veri:
   - i TEMI: le vicende che più testate stanno raccontando insieme (il gruppo è un calcolo,
     non un giudizio: non inventiamo niente, diciamo solo chi ne ha scritto e quando);
   - le SEZIONI: come si è distribuita la giornata, con i titoli più recenti per sezione;
   - IL RESTO: le notizie che non sono diventate tema, in ordine di orario.
  Nessun titolo viene riscritto: il titolo del tema è quello di chi ha pubblicato per primo.
*/
export function componi({ items = [], totale, giorno, bei = {}, ora = 0, maxTemi, perSezione } = {}) {
  const r = raggruppa(items, { maxTemi });
  // «LEGGI QUI»: i numeri della giornata si contano su `totale` (la giornata prima del tetto di
  // pagina), non su `items` che è già potato. Se i due numeri divergono la pagina deve dirlo:
  // scrivere «48 notizie» il giorno in cui ne sono uscite 133 non è un errore, ma non è nemmeno
  // quello che è successo, e il lettore si fida della cifra che vede.
  const n = numeriGiorno(Array.isArray(totale) && totale.length ? totale : items);
  const uno = (q, sing, plur) => `${q} ${q === 1 ? sing : plur}`;
  // un titolo troncato a metà parola (“consider fixin…”) sembra un guasto: si taglia
  // all'ultima parola intera e i puntini non ce li mettiamo, non è un riassunto visivo
  // pulizia e taglio: unica implementazione, quella qui sopra. Serve cosi' perche' le righe
  // gia' scritte nello stato non vengono riscritte: se la pulizia fosse solo all'ingresso,
  // un titolo sporco resterebbe in pagina per tutti i sette giorni della finestra.
  const aParole = taglioParola;
  const mostra = (items || []).length;
  const potata = mostra < n.notizie;
  const bella = bei.bella || giornoBello(giorno);
  const dentro = new Set(r.temi.flatMap(t => t.items.map(x => x.u)));
  const sezioni = sezioniDelGiorno(items, { perSezione }).map(s => ({
    ...s, cima: s.cima.filter(x => !dentro.has(x.u)), resto: s.resto.filter(x => !dentro.has(x.u))
  })).filter(s => s.cima.length);

  const temi = r.temi.map(t => {
    // Il titolo del tema non lo inventiamo: è uno di quelli veri. Se una testata italiana l'ha
    // dato, preferiamo quello (un giornale italiano apre in italiano); altrimenti il primo.
    const prima = t.items.filter(x => x.g !== 0).sort((k, j) => (k.s || 0) - (j.s || 0))[0] || t.prime;
    const titoloVero = aParole(prima.t, 88);
    const quante = t.fonti.length;
    const testo = `La stanno raccontando ${quante} ${quante === 1 ? "testata" : "testate"} (${t.fonti.join(", ")}) ` +
      `con ${t.q} ${t.q === 1 ? "titolo" : "titoli"} nei feed di oggi; l'ha data per prima ${prima.f}` +
      (prima.s ? `, alle ${oraIt(prima.s)}` : "") +
      (prima.l ? `. L'occhiello: «${taglia(prima.l, 150)}»` : "") + ".";
    return {
      titolo: titoloVero,
      italiano: prima.g !== 0,
      testo,
      sezione: etichetta(prima.c),
      fonte: t.items.slice().sort((a, b) => (a.s || 0) - (b.s || 0)).map(fonteDi)
    };
  });

  const contate = new Set();
  for (const t of r.temi) for (const x of t.items) contate.add(x.u);
  for (const s of sezioni) for (const x of s.cima) contate.add(x.u);
  const resto = (items || []).filter(x => x && !contate.has(x.u))
    .sort((a, b) => (Number(b.g !== 0) - Number(a.g !== 0)) || ((b.s || 0) - (a.s || 0)) || String(a.u).localeCompare(String(b.u)));
  const coda = resto.slice(0, MAX_CODA).map(fonteDi);
  const nonMostrate = Math.max(0, resto.length - coda.length);

  const righeSezioni = sezioni.map(s => ({
    titolo: `${s.nome}: ${s.q} ${s.q === 1 ? "notizia" : "notizie"}`,
    testo: "I titoli usciti oggi su " + s.nome.toLowerCase() + ": prima quelli in italiano, poi gli altri, " +
      "in ordine di orario decrescente. " +
      (s.q - s.cima.length > 0
        ? (s.q - s.cima.length) + " non stanno qui: sono in fondo alla pagina, fra «Il resto della giornata»."
        : "Stanno qui tutti."),
    sezione: s.nome,
    fonte: s.cima.map(fonteDi)
  }));

  const tutto = [...temi, ...righeSezioni];
  if (coda.length) tutto.push({
    titolo: `Il resto della giornata`,
    testo: "Le altre notizie uscite oggi, in ordine di orario: " +
      (nonMostrate ? `qui le prime ${coda.length}, ${nonMostrate} sono nell'elenco completo in home.` : `tutte qui.`),
    sezione: "Il resto",
    fonte: coda
  });

  const candTitle = temi.filter(t => t.italiano).map(t => t.titolo);
  if (!candTitle.length) {
    const it = (items || []).filter(x => x && x.g !== 0).sort((a, b) => (b.s || 0) - (a.s || 0))[0];
    if (it) candTitle.push(aParole(it.t, 50));
  }
  if (!candTitle.length) candTitle.push(...temi.slice(0, 2).map(t => t.titolo));
  const testa = candTitle.length
    ? candTitle.slice(0, 2).map(t => aParole(t, 50)).join("; ")
    : `${n.notizie} titoli da ${n.fonti.length} testate`;
  // frase intera, non un pezzo da innestare: è ciò che il lettore vede nella card di Google
  const quanti = temi.length
    ? `${temi.length} ${temi.length === 1 ? "tema" : "temi"} raccontat${temi.length === 1 ? "o" : "i"} da più di una redazione`
    : "Oggi nessun tema in comune fra le testate";

  return {
    data: giorno, auto: true, generato: Math.floor(n.ultima || ora || 0),
    titolo: aParole(`Rassegna del ${bella}: ${testa}`, 118),
    sommario: taglia([
      `${uno(n.notizie, "notizia raccolta oggi", "notizie raccolte oggi")} da ${n.fonti.length} ${n.fonti.length === 1 ? "testata" : "testate"} (${n.fonti.map(f => f.nome).join(", ")})`,
      potata ? `Qui ne pubblichiamo ${mostra}, le altre restano nella home` : "",
      quanti,
      "I titoli sono quelli originali delle testate, il link porta all'articolo."
    ].filter(Boolean).map(x => x.replace(/\.+$/, "") + ".").join(" "), 300),
    firma: "Rassegna automatica di MONDO LIVE",
    intro: [
      "Questa pagina la genera il sito a ogni pubblicazione, con le notizie vere raccolte oggi" +
      (potata ? `: ${n.notizie} ne sono uscite, ${mostra} ne pubblichiamo qui perché una pagina deve restare leggibile` : "") + ". " +
      "Quando più testate raccontano la stessa vicenda, la vicenda diventa un tema; sotto, le sezioni " +
      "con i titoli più recenti e il resto della giornata. Nessun titolo è stato riscritto né tradotto: " +
      "l'unica cosa che aggiungiamo noi è l'ordine, e il link porta sempre all'articolo originale."
    ],
    temi: tutto,
    numeri: [
      { valore: String(n.notizie), etichetta: `${n.notizie === 1 ? "notizia" : "notizie"} di oggi da ${n.fonti.length} ${n.fonti.length === 1 ? "testata" : "testate"}` },
      ...(potata ? [{ valore: String(mostra), etichetta: `${mostra === 1 ? "pubblicata qui" : "pubblicate qui"}, le altre sono in home` }] : []),
      { valore: String(temi.length), etichetta: temi.length === 1 ? "tema seguito da più di una redazione" : "temi seguiti da più di una redazione" },
      { valore: String(sezioni.length), etichetta: "sezioni mosse oggi: " + sezioni.map(x => x.nome.toLowerCase()).join(", ") },
      { valore: n.prima && n.ultima ? `${oraIt(n.prima)} → ${oraIt(n.ultima)}` : "—", etichetta: "l'arco della giornata, ora italiana" }
    ],
    domani: [],
    chiusura: "Rassegna automatica: i titoli restano delle testate. Per il commento scritto da noi cerca " +
      "le edizioni senza questa scritta, nell'archivio dei riepiloghi.",
    // dateModified: l'ultima notizia di QUEL giorno, non l'orologio della build. Rigenerare la
    // pagina di ieri non la cambia: un archivio che cambia a ogni run è un archivio che mente.
    modificato: n.ultima ? isoRoma(n.ultima) : (ora ? isoRoma(ora) : "")
  };
}
