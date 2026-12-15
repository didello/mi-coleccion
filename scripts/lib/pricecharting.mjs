// Lee los precios de una ficha de PriceCharting o SportsCardsPro (misma web, mismo formato).
// Las cartas usan las columnas: Ungraded · Grade 7 · Grade 8 · Grade 9 · Grade 9.5 · PSA 10.
// Los productos sellados (ETB, colecciones) muestran su precio en la primera columna.
// Los videojuegos usan las mismas casillas con otro sentido: Loose (raw) · Complete (g7) · New (g8) · Graded (psa9).

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

const FIELDS = {
  used_price: "raw",
  complete_price: "g7",
  new_price: "g8",
  graded_price: "psa9",
  box_only_price: "g95",
  manual_only_price: "psa10",
};

export function isPriceGuideUrl(url) {
  return /^https:\/\/www\.(pricecharting|sportscardspro)\.com\/game\//.test(url || "");
}

export function parsePrices(html) {
  const out = {};
  for (const [id, key] of Object.entries(FIELDS)) {
    const m = html.match(new RegExp(`id="${id}"[^>]*>\\s*<span[^>]*>\\s*([^<]*?)\\s*<`));
    if (!m) continue;
    const n = parseFloat(m[1].replace(/[$,\s]/g, ""));
    if (Number.isFinite(n)) out[key] = n;
  }
  return out;
}

// Ventas cerradas de la ficha («Sold Listings»): una pestaña por columna de precio, las más recientes primero.
const SALES_TAB = { raw: "used", g7: "cib", g8: "new", psa9: "graded", g95: "box-only", psa10: "manual-only" };
const strip = (s) => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
export function parseSales(html) {
  const out = {};
  for (const [key, tab] of Object.entries(SALES_TAB)) {
    const i = html.indexOf(`<div class="completed-auctions-${tab}"`);
    if (i < 0) continue;
    const j = html.indexOf('<div class="completed-auctions-', i + 10);
    const block = html.slice(i, j < 0 ? undefined : j);
    const list = [];
    for (const row of block.split(/<tr id="/).slice(1)) {
      const id = row.slice(0, row.indexOf('"'));
      const d = (row.match(/<td class="date">\s*(\d{4}-\d{2}-\d{2})\s*<\/td>/) || [])[1];
      const p = parseFloat(((row.match(/class="js-price"[^>]*>\s*([^<]+)</) || [])[1] || "").replace(/[$,\s]/g, ""));
      if (!d || !Number.isFinite(p)) continue;
      const t = strip((row.match(/<td class="title">\s*<a[^>]*>([\s\S]*?)<\/a>/) || [])[1] || "");
      const sale = { d, p, t: t.slice(0, 120) };
      if (/^ebay-\d+$/.test(id)) sale.u = `https://www.ebay.com/itm/${id.slice(5)}`;
      list.push(sale);
    }
    out[key] = list.sort((a, b) => b.d.localeCompare(a.d));
  }
  return out;
}

// Historial mensual de la guía (la gráfica de la propia ficha): un precio por mes y columna, en céntimos.
const CHART_KEY = { raw: "used", g7: "cib", g8: "new", psa9: "graded", g95: "boxonly", psa10: "manualonly" };
export function parseHistory(html) {
  const m = html.match(/chart_data\s*=\s*(\{[\s\S]*?\});/);
  if (!m) return {};
  let data;
  try { data = JSON.parse(m[1]); } catch { return {}; }
  const out = {};
  for (const [key, ck] of Object.entries(CHART_KEY)) {
    const list = (data[ck] || []).filter(([, v]) => v > 0).map(([t, v]) => [new Date(t).toISOString().slice(0, 10), Math.round(v) / 100]);
    if (list.length) out[key] = list;
  }
  return out;
}

export async function fetchPrices(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} en ${url}`), { status: res.status });
  const html = await res.text();
  const prices = parsePrices(html);
  // Ventas e historial van aparte (no enumerables) para no contar como un precio más.
  Object.defineProperty(prices, "sales", { value: parseSales(html), enumerable: false });
  Object.defineProperty(prices, "history", { value: parseHistory(html), enumerable: false });
  return prices;
}

// Qué columna corresponde a la pieza según su tipo y nota.
export const isGame = (item) => item.cat === "videojuegos";

// Columna de la ficha que le toca a la pieza (null si su nota no tiene columna).
export function fieldFor(item) {
  if (isGame(item)) {
    if (item.kind === "Sellado") return "g8"; // New
    if (item.kind === "Graded") return "psa9"; // Graded
    return "raw"; // Loose
  }
  if (item.kind === "Sellado") return "raw";
  if (item.kind !== "Graded" || !item.grade) return "raw";
  const num = (String(item.grade).match(/([\d.]+)/) || [])[1];
  return { 10: "psa10", 9.5: "g95", 9: "psa9", 8: "g8", 7: "g7" }[num] || null;
}

export function priceFor(item, prices) {
  const k = fieldFor(item);
  return k ? prices[k] ?? null : null;
}

// ---------- Solo ventas de la misma pieza ----------
// La lista de ventas de PriceCharting mezcla a veces lotes (varias cajas o cartas juntas), otras versiones
// (p. ej. «Day & Night» en la UPC Night) u otras notas. Se quedan solo las que son exactamente la pieza:
//  - fuera lotes y packs (lot, bundle, x2, «2 boxes», «Day & Night»…);
//  - sellados: fuera cajas vacías, abiertas o sin cartas;
//  - gradeadas: si el título nombra una nota, tiene que ser la suya (misma empresa y número);
//  - cartas sin gradear: fuera las que nombran una nota (son slabs).
// No se filtra por precio: una venta cara o barata de la misma pieza también cuenta.
const LOT = /\b(lots?|bundles?|bulk|set of|pair|combo|both|x\s?[2-9]|[2-9]\s?x|[2-9]\s*(?:boxes|box|packs|units|cases|pcs|pieces|sets|copies))\b|\bday\s*(?:&|and|\+|\/)\s*night\b|\bnight\s*(?:&|and|\+|\/)\s*day\b/i;
const NOT_SEALED = /\b(empty|opened|open box|no cards|box only|damaged|resealed)\b/i;
const GRADE = /\b(PSA|BGS|BECKETT|CGC|SGC|TAG|ACE)\s*(?:graded\s*|gem\s*mint\s*)?(\d{1,2}(?:\.5)?)\b/gi;
const graderOf = (g) => (g.toUpperCase() === "BECKETT" ? "BGS" : g.toUpperCase());
// Precio de la guía en una fecha a partir del historial mensual (parte proporcional entre dos meses).
export function trendAt(monthly, d) {
  if (!monthly || !monthly.length) return null;
  const T = (x) => +new Date(x + "T12:00:00Z"), t = T(d);
  if (t <= T(monthly[0][0])) return monthly[0][1];
  for (let i = 1; i < monthly.length; i++) {
    const [d1, v1] = monthly[i];
    if (t <= T(d1)) { const [d0, v0] = monthly[i - 1]; return v0 + ((v1 - v0) * (t - T(d0))) / (T(d1) - T(d0)); }
  }
  return monthly.at(-1)[1];
}
export function sameItemSale(item, sale) {
  const t = sale.t || "";
  if (LOT.test(t)) return false;
  if (item.kind === "Sellado" && NOT_SEALED.test(t)) return false;
  const grades = [...t.matchAll(GRADE)];
  if (item.kind === "Graded" && item.grade) {
    const m = String(item.grade).match(/([A-Za-z]+)\s*(\d{1,2}(?:\.5)?)/);
    if (m && grades.some((g) => graderOf(g[1]) !== graderOf(m[1]) || g[2] !== m[2])) return false;
  } else if (!isGame(item) && item.kind !== "Sellado" && grades.length) return false;
  return true;
}
function salesOf(item, prices) {
  const k = fieldFor(item);
  if (!k || !prices.sales || !prices.sales[k]) return [];
  return prices.sales[k].filter((s) => sameItemSale(item, s));
}

// Precio de un sellado: la mediana de sus ventas cerradas recientes (de la propia ficha, que son ventas de eBay
// y TCGplayer), en vez del precio resumen de la guía, que en productos nuevos o con pocas ventas da bandazos.
// La mediana hace que una venta suelta muy cara o muy barata no cambie el precio.
//  · Últimos 30 días: las 10 ventas más recientes, si hay al menos 3.
//  · Si no, últimos 90 días: las 5 más recientes, si hay al menos 3.
//  · Si no hay suficientes, null (se usa la guía y se avisa).
export const SEALED_RULE = [
  { days: 30, max: 10, min: 3 },
  { days: 90, max: 5, min: 3 },
];
const median = (xs) => {
  const a = [...xs].sort((x, y) => x - y), m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
export function sealedMedian(item, prices, today) {
  const sales = salesOf(item, prices).filter((s) => s.p > 0);
  const T = (x) => +new Date(x + "T12:00:00Z");
  for (const r of SEALED_RULE) {
    const recent = sales.filter((s) => (T(today) - T(s.d)) / 86400000 <= r.days).slice(0, r.max);
    if (recent.length >= r.min) {
      const v = Math.round(median(recent.map((s) => s.p)) * 100) / 100;
      return { v, n: recent.length, days: r.days, from: recent.at(-1).d, to: recent[0].d, lo: Math.min(...recent.map((s) => s.p)), hi: Math.max(...recent.map((s) => s.p)) };
    }
  }
  return null;
}

// Las 3 ventas cerradas más recientes de la pieza.
export function lastSalesFor(item, prices) {
  return salesOf(item, prices).slice(0, 3);
}

// Datos de la gráfica de la ficha: historial mensual de su columna y sus ventas cerradas (hasta 60).
export function guideChartFor(item, prices) {
  const k = fieldFor(item);
  if (!k) return null;
  const monthly = (prices.history && prices.history[k]) || [], sales = salesOf(item, prices).slice(0, 60);
  return monthly.length || sales.length ? { monthly, sales } : null;
}

// ---------- Buscar la ficha de una pieza que no tiene enlace ----------
// Solo PriceCharting: SportsCardsPro (fútbol) bloquea a GitHub y el resto de categorías no está en la guía.
const SEARCHABLE = { pokemon: /pokemon/i, dragonball: /dragon ball/i, videojuegos: null };
const CARD_SETS = /pokemon|dragon ball|magic|yugioh|yu-gi-oh|one piece|lorcana|digimon|marvel|star wars|weiss|garbage pail|union arena|flesh/i;
// Palabras que indican otra versión de la carta: si la ficha las tiene y la pieza no, se descarta.
const VARIANT = new Set(["holo", "foil", "reverse", "spr", "alternate", "alt", "art", "1st", "first", "edition", "shadowless", "promo", "gold", "silver", "parallel", "prerelease", "stamped", "jumbo", "japanese", "sealed", "error", "misprint", "staff", "serial", "sp", "scr", "gdr", "ssr"]);
const STOP = new Set(["the", "of", "and", "de", "la", "el", "y", "a", "with", "an", "card", "carta", "tcg", "ccg"]);
// Abreviaturas de consola → nombre de la consola en PriceCharting (el «Set» de la ficha).
const PLATFORMS = {
  ps1: "playstation", psx: "playstation", ps2: "playstation 2", ps3: "playstation 3", ps4: "playstation 4", ps5: "playstation 5",
  psp: "psp", n64: "nintendo 64", gc: "gamecube", gamecube: "gamecube", nes: "nes", snes: "super nintendo",
  gb: "gameboy", gbc: "gameboy color", gba: "gameboy advance", nds: "nintendo ds", "3ds": "nintendo 3ds",
  wii: "wii", wiiu: "wii u", switch: "nintendo switch", xbox: "xbox", x360: "xbox 360",
};

export const canSearchGuide = (item) => item.cat in SEARCHABLE;

const words = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w));

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

export function parseSearch(html) {
  const out = [];
  for (const row of html.split(/<tr id="product-/).slice(1)) {
    const t = row.match(/<td class="title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!t || !isPriceGuideUrl(t[1])) continue;
    const c = row.match(/<a href="\/console\/[^"]*">([\s\S]*?)<\/a>/);
    out.push({ url: decode(t[1]), title: decode(t[2]), set: c ? decode(c[1]) : "" });
  }
  return out;
}

// Puntúa una ficha: cuántas palabras de la pieza aparecen en ella, descartando otras versiones y otros números.
export function scoreCandidate(item, cand) {
  const mine = words([item.name, item.set, item.code].join(" "));
  const theirs = new Set(words(cand.title + " " + cand.set));
  const own = new Set(mine);
  const re = SEARCHABLE[item.cat];
  if (re && !re.test(cand.set)) return 0;
  if (item.cat === "videojuegos") {
    if (CARD_SETS.test(cand.set)) return 0;
    const pf = mine.find((w) => PLATFORMS[w]);
    if (pf && words(cand.set).filter((w) => w !== "pal" && w !== "jp").join(" ") !== words(PLATFORMS[pf]).join(" ")) return 0;
  }
  // Versiones europea o japonesa solo si la pieza lo dice.
  if (words(cand.set).some((w) => (w === "pal" || w === "jp" || w === "japanese") && !own.has(w))) return 0;
  // La ficha tiene que nombrar lo principal de la pieza (su primera palabra).
  const titleWords = words(cand.title);
  if (!titleWords.includes(mine[0])) return 0;
  // Números de carta: si la pieza los tiene, la ficha debe tener los mismos.
  const nums = (ws) => ws.filter((w) => /\d/.test(w) && !/^(19|20)\d\d$/.test(w) && !PLATFORMS[w]);
  if (nums(mine).length && nums(titleWords).some((n) => !own.has(n))) return 0;
  if (titleWords.some((w) => VARIANT.has(w) && !own.has(w))) return 0;
  const all = mine.filter((w) => !PLATFORMS[w]); // la consola ya se ha comprobado arriba
  const hit = all.filter((w) => theirs.has(w)).length;
  const extra = titleWords.filter((w) => !own.has(w)).length;
  return hit / all.length - extra * 0.05;
}

async function search(q) {
  const res = await fetch("https://www.pricecharting.com/search-products?type=prices&q=" + encodeURIComponent(q), {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} buscando «${q}»`), { status: res.status });
  // Con un solo resultado PriceCharting abre directamente la ficha.
  if (isPriceGuideUrl(res.url)) {
    const html = await res.text();
    const title = decode((html.match(/<h1[^>]*id="product_name"[^>]*>([\s\S]*?)<\/h1>/) || [, ""])[1].replace(/<[^>]+>/g, " "));
    return [{ url: res.url.split("?")[0], title, set: title }];
  }
  return parseSearch(await res.text());
}

// Devuelve { url, title, set, score } con la ficha más probable, o null si no hay una clara.
export async function findGuideUrl(item) {
  if (!canSearchGuide(item)) return null;
  const base = [item.name, item.code && !String(item.name).includes(item.code) ? item.code : ""].join(" ");
  const q = words(base).map((w) => PLATFORMS[w] || w).join(" ");
  let cands = await search(q);
  if (!cands.length && item.set) cands = await search(words(item.name).join(" "));
  const scored = cands
    .map((c) => ({ ...c, score: scoreCandidate(item, c) }))
    .filter((c) => c.score >= 0.6)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return null;
  if (scored[1] && scored[0].score - scored[1].score < 0.1) return null; // dos fichas igual de probables: mejor no adivinar
  return scored[0];
}
