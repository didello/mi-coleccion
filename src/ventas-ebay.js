// Ventas de eBay apuntadas a mano para las piezas que se valoran con eBay («Usar ventas de eBay», source "ebay").
// PriceCharting no tiene ventas de esas piezas, así que su ficha («Últimas ventas» y la gráfica) usa estas.
//
// Se guardan en el documento de la pieza, en `ebaySales`: [{ d, p, t, n, o }]
//   d: fecha de la venta (AAAA-MM-DD) · p: precio en USD sin envío · t: título corto del anuncio
//   n: número de artículo de eBay (sirve para no repetir ventas y para el enlace) · o: true si se aceptó una oferta
//   (entonces p es el precio publicado y el real fue más bajo; eBay no lo enseña).
// La revisión diaria (scripts/update-prices.mjs) no toca este campo.

export const MAX_VENTAS = 100;

// Enlace a la venta en eBay (solo si el número es un número de artículo).
export const enlaceVenta = (s) => (/^\d{9,15}$/.test(String((s && s.n) || "")) ? "https://www.ebay.com/itm/" + s.n : "");

// "180,00" / "1.234,56" / "180.00" / "$180" → 180
function precio(txt) {
  let s = String(txt || "").replace(/[^\d.,]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const v = parseFloat(s);
  return isNaN(v) ? null : Math.round(v * 100) / 100;
}

// Lee líneas con el formato del registro de ventas:
//   2026-12-19 | 180,00 | no | título corto | 138019233861
// (fecha | precio USD sin envío | oferta aceptada sí/no | título | número de artículo). Lo que va entre paréntesis
// detrás de «no»/«sí» o del número se ignora. Devuelve { ventas, malas } (malas = líneas que no se entienden).
export function leerLineas(texto) {
  const ventas = [], malas = [];
  for (const bruta of String(texto || "").split(/\r?\n/)) {
    const l = bruta.replace(/^\s*[-*•]\s*/, "").trim();
    if (!l) continue;
    const c = l.split("|").map((x) => x.trim());
    const d = (c[0] || "").match(/^\d{4}-\d{2}-\d{2}$/), p = precio(c[1]), n = ((c[4] || "").match(/\d{9,15}/) || [""])[0];
    if (!d || p == null || c.length < 5 || !n) { malas.push(l); continue; }
    ventas.push({ d: d[0], p, t: (c[3] || "").slice(0, 140), n, o: /^(s[ií]|yes|y)(?![a-z])/i.test(c[2] || "") });
  }
  return { ventas, malas };
}

// Junta las ventas que ya tenía la pieza con las nuevas, sin repetir número de artículo; de la más nueva a la más vieja.
export function juntarVentas(antes, nuevas) {
  const porN = new Map();
  for (const s of [...(antes || []), ...(nuevas || [])]) if (s && s.n && s.d && s.p != null) porN.set(String(s.n), { ...s, n: String(s.n) });
  return [...porN.values()].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)).slice(0, MAX_VENTAS);
}

// Ventas de la pieza ordenadas de la más nueva a la más vieja.
export const ventasDe = (it) => juntarVentas(it && it.ebaySales, []);
