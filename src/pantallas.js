// Los dos monitores del escritorio son un ordenador. El izquierdo es un navegador a pantalla completa con cuatro
// pestañas (Resumen, Colección, Ventas y Evolución) que se pueden arrastrar para cambiarlas de orden (el orden se
// guarda en el navegador) y abre en Resumen. El derecho tiene solo tus Objetivos, con «+ Añadir objetivo». Se
// dibujan en un lienzo puesto encima de la pantalla del modelo (blender/habitacion/modelo.py: brazo en BX, BY =
// -1.95, 0.45; trasera de los monitores en XM = -1.86; giro de ±6° alrededor del poste).
// Todo se dibuja en unidades lógicas de 1280 × 736 (la proporción de la pantalla, 60,4 × 34,7 cm) y el lienzo
// real es más grande (ESCALA) para que se lea bien de cerca.
import * as THREE from "three";

const W = 1280, H = 736, ESCALA = 1.6;
const FONT = "Figtree, Arial, sans-serif";
const fmt = (n) => (n == null || isNaN(n) ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }));
const fmt0 = (n) => (n == null || isNaN(n) ? "—" : "$" + Math.round(n).toLocaleString("en-US"));
const pct = (n) => (n == null || !isFinite(n) ? "" : (n >= 0 ? "+" : "−") + Math.abs(n * 100).toFixed(Math.abs(n) < 0.1 ? 1 : 0) + "%");
const CATN = { pokemon: "Pokémon", dragonball: "Dragon Ball", futbol: "Fútbol", arte: "Arte", videojuegos: "Videojuegos", vhs: "VHS", otro: "Otro" };
const CATC = { pokemon: "#ffcb3d", dragonball: "#ff8a3d", futbol: "#57e37a", videojuegos: "#4fa3ff", arte: "#c48aff", vhs: "#ff5fa8", otro: "#8d9bb8" };
const VERDE = "#9be37a", ROJO = "#ff8a80", TENUE = "#8d9bb8", TINTA = "#eef1f7", LINEA = "rgba(255,255,255,.08)";
const CAJA = "rgba(255,255,255,.045)";
const catDe = (it) => (CATN[it.cat] ? it.cat : "otro");

export const PESTANAS = [
  { id: "resumen", nombre: "Resumen", ruta: "resumen", app: "col" },
  { id: "coleccion", nombre: "Colección", ruta: "coleccion", app: "col" },
  { id: "ventas", nombre: "Ventas", ruta: "ventas", app: "sales" },
  { id: "evolucion", nombre: "Evolución", ruta: "evolucion", app: "evo" },
];
// Orden de las pestañas del monitor izquierdo, guardado en el navegador. (Objetivos va aparte, en el derecho.)
let ORDEN = (() => {
  const g = JSON.parse(localStorage.getItem("hab-pestanas") || "[]").filter((id) => PESTANAS.some((p) => p.id === id));
  const o = [...g, ...PESTANAS.map((p) => p.id).filter((id) => !g.includes(id))];
  if (!g.includes("coleccion") && g.length) { o.splice(o.indexOf("coleccion"), 1); o.splice(o.indexOf("resumen") + 1, 0, "coleccion"); }
  return o;
})();
const ORDENADORES = [];

// Zonas fijas que se pueden tocar (unidades lógicas).
const TAB_X0 = 96, TAB_W = 196, TAB_PASO = TAB_W + 4, TAB_Y0 = 8, TAB_Y1 = 46;
const CONT = 92;   // donde empieza el contenido

// --- Utilidades de dibujo ---
function recorta(x, t, max) {
  if (x.measureText(t).width <= max) return t;
  while (t.length > 1 && x.measureText(t + "…").width > max) t = t.slice(0, -1);
  return t + "…";
}
function redondo(x, x0, y0, w, h, r) { x.beginPath(); x.roundRect(x0, y0, w, h, r); }
function texto(x, t, px, py, { size = 20, peso = 500, color = TINTA, alin = "left", max = 0 } = {}) {
  x.fillStyle = color; x.font = `${peso} ${size}px ${FONT}`; x.textAlign = alin;
  x.fillText(max ? recorta(x, t, max) : t, px, py); x.textAlign = "left";
}
function ancho(x, t, size, peso = 500) { x.font = `${peso} ${size}px ${FONT}`; return x.measureText(t).width; }
function vacio(x, linea1, linea2, cy = CONT + (H - CONT) / 2) {
  texto(x, linea1, W / 2, cy, { size: 34, peso: 600, alin: "center" });
  texto(x, linea2, W / 2, cy + 44, { size: 24, peso: 400, color: TENUE, alin: "center" });
}
function cifra(x, x0, y0, w, h, titulo, valor, color = TINTA, sub = "", subColor = TENUE) {
  redondo(x, x0, y0, w, h, 14); x.fillStyle = CAJA; x.fill();
  texto(x, titulo, x0 + 20, y0 + 32, { size: 17, color: TENUE });
  texto(x, valor, x0 + 20, y0 + (h > 105 ? 76 : 70), { size: h > 105 ? 36 : 32, peso: 700, color, max: w - 40 });
  if (sub) texto(x, sub, x0 + 20, y0 + (h > 105 ? 106 : 94), { size: 16, peso: 600, color: subColor, max: w - 40 });
}
const signo = (n) => (n >= 0 ? "+" : "−");
const colorDe = (n) => (n == null ? TENUE : n >= 0 ? VERDE : ROJO);
// Miniatura de una pieza (cuadrada, la imagen entera centrada) o un hueco si aún no ha cargado o no tiene.
function mini(x, ctx, it, x0, y0, lado) {
  redondo(x, x0, y0, lado, lado, 8); x.fillStyle = "rgba(255,255,255,.06)"; x.fill();
  const c = ctx.miniatura(it);
  if (c) { x.save(); redondo(x, x0, y0, lado, lado, 8); x.clip(); x.drawImage(c, x0 + 3, y0 + 3, lado - 6, lado - 6); x.restore(); }
  else { x.beginPath(); x.arc(x0 + lado / 2, y0 + lado / 2, 5, 0, 7); x.fillStyle = CATC[catDe(it)] || TENUE; x.fill(); }
}
// Gráfica de líneas: series = [{ puntos: [v…], color, nombre, discontinua, relleno, escalon }], con eje de importes
// redondo a la izquierda. Con fechas (AAAA-MM-DD, una por punto) cada punto va en su día real y el eje rotula días,
// semanas o meses según el periodo; al pasar el ratón (ordenador) sale una línea con la ficha de ese día.
// opts: { fin: rotula el último valor de cada serie a la derecha; ganancia: la ficha añade última serie − primera }.
let PINTA = null;   // el ordenador que se está pintando (para la ficha al pasar el ratón)
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const dia = (d) => new Date(d + "T12:00:00");
const fechaLarga = (d) => { const t = dia(d); return `${t.getDate()} ${MESES[t.getMonth()]} ${t.getFullYear()}`; };
function pasoRedondo(rango, marcas) {
  const bruto = rango / marcas, e = Math.pow(10, Math.floor(Math.log10(bruto))), m = bruto / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
}
function grafica(x, gx, gy, gw, gh, series, fechas, opts = {}) {
  const todos = series.flatMap((s) => s.puntos);
  if (!todos.length) return;
  const conFechas = fechas && fechas.length === Math.max(...series.map((s) => s.puntos.length));
  if (opts.fin) gw -= 92;   // sitio para rotular el último valor
  // Eje de importes: marcas redondas (1, 2, 2,5 o 5 × 10ⁿ) que abarcan los datos con un poco de aire.
  let lo = Math.min(...todos), hi = Math.max(...todos);
  if (lo === hi) { lo = lo * 0.9; hi = hi * 1.1 || 1; }
  const paso = pasoRedondo(hi - lo, 4);
  lo = Math.max(0, Math.floor((lo - (hi - lo) * 0.05) / paso) * paso); hi = Math.ceil((hi + (hi - lo) * 0.05) / paso) * paso;
  const n = Math.max(...series.map((s) => s.puntos.length));
  const t0 = conFechas ? dia(fechas[0]).getTime() : 0, t1 = conFechas ? dia(fechas[fechas.length - 1]).getTime() : 0;
  const px = (i) => (conFechas ? (t1 === t0 ? gx + gw / 2 : gx + (gw * (dia(fechas[i]).getTime() - t0)) / (t1 - t0)) : n === 1 ? gx + gw / 2 : gx + (gw * i) / (n - 1));
  const pt = (t) => gx + (gw * (t - t0)) / (t1 - t0 || 1);
  const py = (v) => gy + gh - (gh * (v - lo)) / (hi - lo);
  x.lineWidth = 1.5;
  for (let v = lo; v <= hi + paso / 2; v += paso) {
    const y = py(v);
    x.strokeStyle = v === lo ? "rgba(255,255,255,.2)" : LINEA; x.beginPath(); x.moveTo(gx, y); x.lineTo(gx + gw, y); x.stroke();
    texto(x, fmt0(v), gx - 12, y + 6, { size: 15, color: TENUE, alin: "right" });
  }
  // Eje de fechas: días (hasta 10), lunes de cada semana (hasta 70) o el 1 de cada mes; el año, al cambiar.
  if (conFechas && t1 > t0) {
    const dias = (t1 - t0) / 864e5, marcas = [];
    const d = new Date(t0); d.setHours(12, 0, 0, 0);
    if (dias <= 10) for (; d.getTime() <= t1; d.setDate(d.getDate() + 1)) marcas.push([d.getTime(), `${d.getDate()} ${MESES[d.getMonth()]}`]);
    else if (dias <= 70) { d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); for (; d.getTime() <= t1; d.setDate(d.getDate() + 7)) marcas.push([d.getTime(), `${d.getDate()} ${MESES[d.getMonth()]}`]); }
    else { d.setDate(1); d.setMonth(d.getMonth() + 1); for (; d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) marcas.push([d.getTime(), MESES[d.getMonth()] + (d.getMonth() === 0 ? " " + d.getFullYear() : "")]); }
    let ult = -1e9;
    for (const [t, et] of marcas) {
      const X = pt(t), w = ancho(x, et, 15);
      x.strokeStyle = "rgba(255,255,255,.22)"; x.beginPath(); x.moveTo(X, gy + gh); x.lineTo(X, gy + gh + 7); x.stroke();
      if (X - w / 2 > ult + 14 && X + w / 2 <= gx + gw + 40) { texto(x, et, X, gy + gh + 28, { size: 15, color: "#b9c3d8", alin: "center" }); ult = X + w / 2; }
    }
  } else if (fechas && fechas.length) {
    texto(x, fechaCorta(fechas[0]), gx, gy + gh + 26, { size: 15, color: TENUE });
    if (fechas.length > 1) texto(x, fechaCorta(fechas[fechas.length - 1]), gx + gw, gy + gh + 26, { size: 15, color: TENUE, alin: "right" });
  }
  const linea = (s) => { x.beginPath(); s.puntos.forEach((v, i) => { if (!i) x.moveTo(px(i), py(v)); else { if (s.escalon) x.lineTo(px(i), py(s.puntos[i - 1])); x.lineTo(px(i), py(v)); } }); };
  for (const s of series) {
    if (!s.puntos.length) continue;
    if (s.relleno && s.puntos.length > 1) {
      const g = x.createLinearGradient(0, gy, 0, gy + gh); g.addColorStop(0, s.color + "55"); g.addColorStop(1, s.color + "00");
      linea(s); x.lineTo(px(s.puntos.length - 1), gy + gh); x.lineTo(px(0), gy + gh); x.closePath(); x.fillStyle = g; x.fill();
    }
    x.strokeStyle = s.color; x.lineWidth = s.discontinua ? 2.5 : 4; x.lineJoin = "round"; x.setLineDash(s.discontinua ? [8, 8] : []);
    linea(s); x.stroke(); x.setLineDash([]);
    // En escalones, un punto el día que sube (una compra).
    if (s.escalon) s.puntos.forEach((v, i) => { if (i && v > s.puntos[i - 1]) { x.beginPath(); x.arc(px(i), py(v), 5, 0, 7); x.fillStyle = s.color; x.fill(); } });
    const u = s.puntos.length - 1;
    if (!s.discontinua) { x.beginPath(); x.arc(px(u), py(s.puntos[u]), 7, 0, 7); x.fillStyle = s.color; x.fill(); }
  }
  // Último valor de cada serie, a la derecha (sin pisarse).
  if (opts.fin) {
    const ets = series.filter((s) => s.puntos.length).map((s) => ({ s, y: py(s.puntos[s.puntos.length - 1]) + 6 })).sort((a, b) => a.y - b.y);
    for (let k = 1; k < ets.length; k++) ets[k].y = Math.max(ets[k].y, ets[k - 1].y + 22);
    for (const { s, y } of ets) texto(x, fmt0(s.puntos[s.puntos.length - 1]), px(s.puntos.length - 1) + 14, y, { size: s.discontinua ? 15 : 17, peso: s.discontinua ? 500 : 700, color: s.color });
  }
  // Ficha del día bajo el ratón.
  if (conFechas && PINTA) {
    const k = PINTA.grafs.length;
    PINTA.grafs.push({ x0: gx - 8, x1: gx + gw + 8, y0: gy, y1: gy + gh + 10, xs: fechas.map((_, i) => px(i)) });
    const cr = PINTA.cruz;
    if (cr && cr.g === k && cr.i < n) {
      const i = cr.i, X = px(i);
      x.strokeStyle = "rgba(255,255,255,.4)"; x.lineWidth = 1.5; x.beginPath(); x.moveTo(X, gy); x.lineTo(X, gy + gh); x.stroke();
      for (const s of series) if (s.puntos[i] != null) { x.beginPath(); x.arc(X, py(s.puntos[i]), 7, 0, 7); x.fillStyle = s.color; x.fill(); x.strokeStyle = "#0b1120"; x.lineWidth = 3; x.stroke(); }
      const filas = [[fechaLarga(fechas[i]), TINTA, 700]];
      for (const s of [...series].reverse()) if (s.nombre && s.puntos[i] != null) filas.push([`${s.nombre}  ${fmt(Math.round(s.puntos[i] * 100) / 100)}`, s.color, 600]);
      if (opts.ganancia && series.length > 1) {
        const d = series[series.length - 1].puntos[i] - series[0].puntos[i];
        filas.push([`${opts.ganancia}  ${signo(d)}${fmt(Math.round(Math.abs(d) * 100) / 100)}`, colorDe(d), 700]);
      }
      const bw = Math.max(...filas.map(([t, , p]) => ancho(x, t, 17, p))) + 32, bh = 22 + filas.length * 28;
      let bx = X + 16; if (bx + bw > gx + gw + 90) bx = X - 16 - bw;
      redondo(x, bx, gy + 6, bw, bh, 12); x.fillStyle = "rgba(14,20,38,.96)"; x.fill(); x.strokeStyle = "rgba(255,255,255,.16)"; x.lineWidth = 1.5; x.stroke();
      filas.forEach(([t, c, p], j) => texto(x, t, bx + 16, gy + 6 + 34 + j * 28, { size: 17, peso: p, color: c }));
    }
  }
}
function leyenda(x, px, py, items) {
  for (const [t, c, disc] of items) {
    x.strokeStyle = c; x.lineWidth = disc ? 2.5 : 4; x.setLineDash(disc ? [6, 6] : []);
    x.beginPath(); x.moveTo(px, py - 6); x.lineTo(px + 26, py - 6); x.stroke(); x.setLineDash([]);
    texto(x, t, px + 34, py, { size: 16, color: TENUE });
    px += 34 + ancho(x, t, 16) + 28;
  }
}
// Botón tocable: se dibuja y se apunta su zona (ctx.zonas) con su acción.
function boton(x, ctx, x0, y0, w, h, t, accion, activo, color) {
  const hov = ctx.hover && JSON.stringify(ctx.hover) === JSON.stringify(accion);
  redondo(x, x0, y0, w, h, h / 2);
  x.fillStyle = activo ? "#2a3963" : hov ? "rgba(255,255,255,.1)" : "rgba(255,255,255,.05)"; x.fill();
  if (activo) { x.strokeStyle = "rgba(238,241,247,.35)"; x.lineWidth = 1.5; x.stroke(); }
  let tx = x0 + w / 2;
  if (color) { x.beginPath(); x.arc(x0 + 18, y0 + h / 2, 5, 0, 7); x.fillStyle = color; x.fill(); tx += 8; }
  texto(x, t, tx, y0 + h / 2 + 6, { size: 16, peso: activo ? 600 : 500, color: activo ? TINTA : TENUE, alin: "center" });
  ctx.zonas.push({ x0, y0, x1: x0 + w, y1: y0 + h, accion });
}

// --- Cálculos (los mismos que la app: src/main.js, totals y seriesFor) ---
const hist = (it) => (it.history || []).filter((p) => p.v != null).sort((a, b) => (a.d < b.d ? -1 : 1));
function totales(items) {
  let inv = 0, val = 0, pcs = 0, conPagado = 0, valConPagado = 0;
  for (const it of items) {
    const q = it.qty || 1; pcs += q;
    if (it.paid != null) inv += it.paid * q;
    if (it.value != null) val += it.value * q;
    if (it.paid != null && it.value != null) { conPagado += it.paid * q; valConPagado += it.value * q; }
  }
  return { inv, val, pcs, gan: valConPagado - conPagado, base: conPagado };
}
function serie(items) {
  const fechas = [...new Set(items.flatMap((it) => (it.history || []).map((p) => p.d)))].sort();
  return fechas.map((d) => {
    let value = 0, invested = 0;
    for (const it of items) {
      // Lo invertido cuenta desde que tienes la pieza (su primer precio o, si aún no tiene, el día que la añadiste).
      const h = hist(it).filter((p) => p.d <= d), q = it.qty || 1;
      if (it.paid != null && (h.length || (it.added && it.added <= d))) invested += it.paid * q;
      if (h.length) value += h[h.length - 1].v * q;
    }
    return { d, value, invested };
  });
}
const haceDias = (n) => { const c = new Date(); c.setDate(c.getDate() - n); return c.toISOString().slice(0, 10); };
// Puntos de un periodo: el último punto anterior al corte (de dónde se parte) y todos los de después.
function ventana(puntos, dias) {
  if (dias === "all") return puntos;
  const c = haceDias(dias), antes = puntos.filter((p) => p.d <= c), dentro = puntos.filter((p) => p.d > c);
  return antes.length ? [antes[antes.length - 1], ...dentro] : dentro;
}
// Cambio de valor en un periodo: { d (importe), r (proporción) } o null si no hay dos puntos.
function cambio(puntos, dias, campo = "value") {
  const v = ventana(puntos, dias);
  if (v.length < 2) return null;
  const a = v[0][campo], b = v[v.length - 1][campo];
  return { d: b - a, r: a ? b / a - 1 : null };
}
function tendencia(it, dias) {
  const c = cambio(hist(it), dias, "v");
  return c ? c.r : null;
}
// Lo que la app enseñaba arriba: piezas sin valorar o sin precio de compra, parte del valor con precio fiable
// (guía o eBay) y la fecha de la última revisión diaria de precios (meta/summary).
function estadoPrecios(D) {
  const its = D.items || [];
  let val = 0, fiable = 0;
  for (const it of its) { if (it.value == null) continue; const v = it.value * (it.qty || 1); val += v; if (it.source === "guia" || it.source === "ebay") fiable += v; }
  const r = D.resumen;
  return { sinValor: its.filter((i) => i.value == null).length, sinPagado: its.filter((i) => i.paid == null).length, fiable: val ? Math.round((fiable / val) * 100) : null,
    revisado: r && r.updated ? r.updated : null, proxima: r && r.nextCheck ? r.nextCheck : null };
}
const pullPct = (D) => { const v = D.ajustes && D.ajustes.pullPct; return typeof v === "number" && v >= 0 && v <= 1 ? v : 0.5; };
const coste = (it) => (it.paid == null ? null : it.paid * (it.qty || 1));
const fechaCorta = (d) => new Date(d + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const RANGOS = [["7", "7 días"], ["30", "30 días"], ["all", "Todo"]];

// --- Colección: lista de las piezas con buscador, categoría y orden (como la pestaña Colección de la app) ---
const ORDENES = [["valor", "Valor"], ["ganancia", "Ganancia"], ["nombre", "Nombre"], ["recientes", "Recientes"]];
const sinAcentos = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ganancia = (it) => (it.value == null || it.paid == null ? null : (it.value - it.paid) * (it.qty || 1));
function listaColeccion(D, col) {
  const q = sinAcentos(col.q).trim().split(/\s+/).filter(Boolean);
  const l = (D.items || []).filter((it) => (col.cat === "todas" || catDe(it) === col.cat)
    && q.every((p) => sinAcentos([it.name, it.set, it.code, it.grade, it.kind, it.serial, CATN[catDe(it)]].join(" ")).includes(p)));
  const val = (it) => (it.value == null ? -1 : it.value * (it.qty || 1));
  const por = { valor: (a, b) => val(b) - val(a), ganancia: (a, b) => (ganancia(b) ?? -1e9) - (ganancia(a) ?? -1e9), nombre: (a, b) => String(a.name).localeCompare(String(b.name), "es"), recientes: (a, b) => String(b.added || "").localeCompare(String(a.added || "")) };
  return l.sort(por[col.orden] || por.valor);
}
const subtitulo = (it) => [CATN[catDe(it)], it.grade || it.kind, (it.qty || 1) > 1 ? "×" + it.qty : "", it.set].filter(Boolean).join(" · ");
const POR_PAG = 7;
function coleccion(x, D, ctx) {
  const todas = D.items || [], col = ctx.col;
  const cats = [...new Set(todas.map(catDe))].sort((a, b) => Object.keys(CATN).indexOf(a) - Object.keys(CATN).indexOf(b));
  if (col.cat !== "todas" && !cats.includes(col.cat)) col.cat = "todas";
  const l = listaColeccion(D, col), pags = Math.max(1, Math.ceil(l.length / POR_PAG));
  col.pag = Math.max(0, Math.min(col.pag, pags - 1));
  texto(x, "Colección", 48, CONT + 54, { size: 34, peso: 700 });
  const tot = l.reduce((a, it) => a + (it.value == null ? 0 : it.value * (it.qty || 1)), 0);
  texto(x, `${l.length} pieza${l.length === 1 ? "" : "s"} · ${fmt0(tot)}`, 48 + ancho(x, "Colección", 34, 700) + 18, CONT + 52, { size: 18, color: TENUE });
  ORDENES.forEach(([k, t], i) => boton(x, ctx, W - 48 - (ORDENES.length - i) * 116 + 8, CONT + 24, 108, 38, t, { orden: k }, col.orden === k));
  // Buscador (al tocarlo se escribe en una barra de la habitación) y categorías.
  const bz = { x0: 48, y0: CONT + 76, x1: 48 + 330, y1: CONT + 112 }, hovB = ctx.hover && ctx.hover.buscar;
  redondo(x, bz.x0, bz.y0, bz.x1 - bz.x0, bz.y1 - bz.y0, 18);
  x.fillStyle = hovB ? "rgba(255,255,255,.1)" : "rgba(255,255,255,.06)"; x.fill();
  if (col.escribiendo) { x.strokeStyle = VERDE; x.lineWidth = 2; x.stroke(); }
  texto(x, "⌕", bz.x0 + 16, bz.y0 + 26, { size: 20, color: TENUE });
  texto(x, col.q || "Buscar en tu colección…", bz.x0 + 42, bz.y0 + 24, { size: 17, color: col.q ? TINTA : TENUE, max: bz.x1 - bz.x0 - 60 });
  ctx.zonas.push({ ...bz, accion: { buscar: true } });
  let cx = bz.x1 + 14;
  for (const k of ["todas", ...cats]) {
    const t = k === "todas" ? "Todas" : CATN[k], w = ancho(x, t, 16) + (k === "todas" ? 36 : 52);
    if (cx + w > W - 48) break;
    boton(x, ctx, cx, CONT + 76, w, 36, t, { colcat: k }, col.cat === k, k === "todas" ? null : CATC[k]);
    cx += w + 10;
  }
  if (!l.length) return vacio(x, todas.length ? "Ninguna pieza coincide" : "Tu colección está vacía", todas.length ? "Prueba con otra búsqueda o categoría" : "Añade piezas desde sus muebles", CONT + 330);
  // Filas: miniatura, nombre, datos, valor y ganancia. Tocando una se abre su ficha.
  l.slice(col.pag * POR_PAG, col.pag * POR_PAG + POR_PAG).forEach((it, k) => {
    const y = CONT + 128 + k * 68, g = ganancia(it), hov = ctx.hover && ctx.hover.ficha === it.id;
    redondo(x, 48, y, W - 96, 60, 12); x.fillStyle = hov ? "rgba(255,255,255,.09)" : CAJA; x.fill();
    mini(x, ctx, it, 54, y + 4, 52);
    texto(x, it.name || "", 120, y + 26, { size: 20, peso: 600, max: W - 520 });
    texto(x, subtitulo(it), 120, y + 49, { size: 15, color: TENUE, max: W - 520 });
    texto(x, it.value == null ? "Sin valor" : fmt(it.value * (it.qty || 1)), W - 72, y + 27, { size: 21, peso: 700, alin: "right", color: it.value == null ? TENUE : TINTA });
    if (g != null) texto(x, `${g >= 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(g))}${it.paid ? "  " + pct(g / (it.paid * (it.qty || 1))) : ""}`, W - 72, y + 49, { size: 15, peso: 600, color: colorDe(g), alin: "right" });
    else texto(x, it.paid == null ? "sin precio de compra" : "sin valor", W - 72, y + 49, { size: 14, color: TENUE, alin: "right" });
    ctx.zonas.push({ x0: 48, y0: y, x1: W - 48, y1: y + 60, accion: { ficha: it.id } });
  });
  // Páginas.
  if (pags > 1) {
    const py = H - 44;
    if (col.pag > 0) boton(x, ctx, W / 2 - 170, py, 110, 34, "‹ Anterior", { pag: -1 });
    texto(x, `Página ${col.pag + 1} de ${pags}`, W / 2, py + 23, { size: 16, color: TENUE, alin: "center" });
    if (col.pag < pags - 1) boton(x, ctx, W / 2 + 60, py, 110, 34, "Siguiente ›", { pag: 1 });
  }
}

// --- Pestañas ---
function resumen(x, D, ctx) {
  const its = D.items || [];
  if (!its.length) return vacio(x, "Tu colección está vacía", "Añade piezas desde sus muebles");
  const t = totales(its), s = serie(its), c30 = cambio(s, 30);
  texto(x, "Tu colección", 48, CONT + 58, { size: 34, peso: 700 });
  const ep = estadoPrecios(D);
  texto(x, [`${t.pcs} pieza${t.pcs === 1 ? "" : "s"}`, ep.sinValor ? `${ep.sinValor} sin valorar` : "", ep.fiable != null ? `precio fiable en el ${ep.fiable}%` : "",
    ep.revisado ? `precios revisados el ${fechaCorta(ep.revisado)}` : "aún sin revisión de precios"].filter(Boolean).join(" · "), W - 48, CONT + 56, { size: 17, color: TENUE, alin: "right" });
  const cw = (W - 96 - 3 * 18) / 4, cy = CONT + 84;
  cifra(x, 48, cy, cw, 124, "Valor de mercado", fmt0(t.val), TINTA, c30 ? `${c30.d >= 0 ? "▲ +" : "▼ −"}${fmt0(Math.abs(c30.d))} en 30 días` : "", colorDe(c30 && c30.d));
  cifra(x, 48 + (cw + 18), cy, cw, 124, "Invertido", fmt0(t.inv), TINTA, ep.sinPagado ? `${ep.sinPagado} sin precio de compra` : "coste de compra");
  cifra(x, 48 + 2 * (cw + 18), cy, cw, 124, "Ganancia", signo(t.gan) + fmt0(Math.abs(t.gan)), colorDe(t.gan), t.base ? pct(t.gan / t.base) : "", colorDe(t.gan));
  const v = D.ventas || [], vend = v.reduce((a, i) => a + i.sold.price, 0);
  cifra(x, 48 + 3 * (cw + 18), cy, cw, 124, "Vendido", fmt0(vend), TINTA, `${v.length} venta${v.length === 1 ? "" : "s"} · ${(D.objetivos || []).length} objetivos`);
  const by = {}; let tot = 0;
  for (const it of its) { if (it.value == null) continue; const k = catDe(it); by[k] = (by[k] || 0) + it.value * (it.qty || 1); tot += it.value * (it.qty || 1); }
  const y0 = cy + 124 + 50;
  texto(x, "Reparto por categoría", 48, y0, { size: 22, peso: 600 });
  Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([k, val], i) => {
    const y = y0 + 26 + i * 56;
    texto(x, CATN[k], 48, y + 20, { size: 19 });
    texto(x, `${fmt0(val)} · ${Math.round((val / tot) * 100)}%`, 600, y + 20, { size: 18, color: TENUE, alin: "right" });
    redondo(x, 48, y + 32, 552, 10, 5); x.fillStyle = LINEA; x.fill();
    redondo(x, 48, y + 32, Math.max(10, (552 * val) / tot), 10, 5); x.fillStyle = CATC[k]; x.fill();
  });
  // Cartas de sobre: su coste estimado es este porcentaje del precio raw (se cambia tocándolo).
  const np = its.filter((i) => i.paidMode === "pull").length, pw = 552, py = H - 52;
  const hovP = ctx.hover && ctx.hover.pull;
  redondo(x, 48, py, pw, 38, 19); x.fillStyle = ctx.pullEditando ? "rgba(155,227,122,.12)" : hovP ? "rgba(255,255,255,.1)" : CAJA; x.fill();
  texto(x, `Cartas de sobre: coste al ${Math.round(pullPct(D) * 100)}% del raw${np ? ` · ${np} pieza${np > 1 ? "s" : ""}` : ""}`, 66, py + 25, { size: 16, color: TINTA, max: pw - 110 });
  texto(x, "Cambiar", 48 + pw - 18, py + 25, { size: 16, peso: 600, color: VERDE, alin: "right" });
  ctx.zonas.push({ x0: 48, y0: py, x1: 48 + pw, y1: py + 38, accion: { pull: true } });
  texto(x, "Valor en el tiempo", 690, y0, { size: 22, peso: 600 });
  if (s.length) grafica(x, 760, y0 + 34, W - 48 - 760, H - 40 - (y0 + 34) - 30, [{ puntos: s.map((p) => p.invested), color: "#8d9bb8", discontinua: true, escalon: true, nombre: "Invertido" }, { puntos: s.map((p) => p.value), color: VERDE, relleno: true, nombre: "Valor" }], s.map((p) => p.d), { fin: true, ganancia: "Ganancia" });
  else texto(x, "Aún no hay historial de precios", 690, y0 + 50, { size: 18, color: TENUE });
}

function ventas(x, D, ctx) {
  const l = [...(D.ventas || [])].sort((a, b) => (a.sold.d < b.sold.d ? 1 : -1));
  if (!l.length) return vacio(x, "Aún no has vendido nada", "Las piezas vendidas aparecerán aquí");
  const total = l.reduce((a, i) => a + i.sold.price, 0), con = l.filter((i) => coste(i) != null);
  const cst = con.reduce((a, i) => a + coste(i), 0), gan = con.reduce((a, i) => a + i.sold.price, 0) - cst;
  texto(x, "Ventas", 48, CONT + 58, { size: 34, peso: 700 });
  texto(x, `${l.length} venta${l.length === 1 ? "" : "s"}`, W - 48, CONT + 56, { size: 20, color: TENUE, alin: "right" });
  const cw = (W - 96 - 2 * 18) / 3, cy = CONT + 84;
  cifra(x, 48, cy, cw, 110, "Vendido", fmt(total));
  cifra(x, 48 + cw + 18, cy, cw, 110, "Coste", fmt(cst));
  cifra(x, 48 + 2 * (cw + 18), cy, cw, 110, "Ganancia", con.length ? signo(gan) + fmt(Math.abs(gan)) + (cst ? "  " + pct(gan / cst) : "") : "—", colorDe(gan));
  const dias = [...new Set(l.map((i) => i.sold.d))].sort();
  let a = 0, b = 0; const pv = [0], pc = [0];
  for (const d of dias) { for (const i of l) if (i.sold.d === d) { a += i.sold.price; b += coste(i) || 0; } pv.push(a); pc.push(b); }
  const gy = cy + 110 + 60;
  texto(x, "Acumulado", 48, gy - 18, { size: 22, peso: 600 });
  grafica(x, 118, gy + 10, 500, H - 70 - gy - 10, [{ puntos: pc, color: ROJO, discontinua: true }, { puntos: pv, color: VERDE, relleno: true }]);
  leyenda(x, 118, H - 22, [["Vendido", VERDE], ["Coste", ROJO, true]]);
  const POR = 5, pags = Math.ceil(l.length / POR), v = ctx.ven;
  v.pag = Math.max(0, Math.min(v.pag, pags - 1));
  texto(x, "Todas las ventas", 680, gy - 18, { size: 22, peso: 600 });
  if (pags > 1) {
    texto(x, `${v.pag + 1} / ${pags}`, W - 48 - 96, gy - 19, { size: 16, color: TENUE, alin: "center" });
    if (v.pag > 0) boton(x, ctx, W - 48 - 150, gy - 42, 34, 32, "‹", { vpag: -1 });
    if (v.pag < pags - 1) boton(x, ctx, W - 48 - 34, gy - 42, 34, 32, "›", { vpag: 1 });
  }
  l.slice(v.pag * POR, v.pag * POR + POR).forEach((it, k) => {
    const y = gy + 4 + k * 76, c0 = coste(it), d = c0 == null ? null : it.sold.price - c0, conf = v.confirmar === it.id;
    mini(x, ctx, it, 680, y, 62);
    texto(x, it.name || "", 758, y + 26, { size: 20, peso: 600, max: 190 });
    texto(x, [CATN[it.cat], (it.qty || 1) > 1 ? "×" + it.qty : "", fechaCorta(it.sold.d)].filter(Boolean).join(" · "), 758, y + 52, { size: 16, color: TENUE, max: 190 });
    texto(x, fmt(it.sold.price), W - 48, y + 26, { size: 22, peso: 700, alin: "right" });
    texto(x, d == null ? "sin coste" : signo(d) + fmt(Math.abs(d)) + (c0 ? "  " + pct(d / c0) : ""), W - 48, y + 52, { size: 16, peso: 600, color: d == null ? TENUE : colorDe(d), alin: "right" });
    // Deshacer: devuelve la pieza a la colección (a su mueble). El primer toque pide confirmación.
    if (conf) { boton(x, ctx, 960, y + 6, 96, 30, "Sí, volver", { deshacer: it.id }, true); boton(x, ctx, 960, y + 40, 96, 26, "No", { nodeshacer: true }); }
    else boton(x, ctx, 960, y + 16, 96, 30, "Deshacer", { confirmar: it.id });
  });
  const sin = l.length - con.length;
  if (sin) texto(x, `${sin} venta${sin === 1 ? "" : "s"} sin precio de compra: no cuenta${sin === 1 ? "" : "n"} en la ganancia`, 680, H - 14, { size: 14, color: TENUE });
}

// Objetivos (monitor derecho): cada uno con «eBay ↗», «Ref ↗» si tiene, «Ya lo tengo» (pasa a la colección) y
// «Quitar» (pide confirmación), como la lista de la app. 6 por página.
export const ebayUrl = (w) => "https://www.ebay.com/sch/i.html?_nkw=" + encodeURIComponent(w.name || "");
export const refUrl = (w) => (/^https?:\/\//i.test(w.ref || "") ? w.ref : "");
export const listaObjetivos = (D) => [...(D.objetivos || [])].sort((a, b) => (b.added || "").localeCompare(a.added || ""));
export const subObjetivo = (w) => [CATN[w.cat] || "Otro", w.grade || w.kind, w.added ? "desde el " + fechaCorta(w.added) : ""].filter(Boolean).join(" · ");
function objetivos(x, D, ctx) {
  const l = listaObjetivos(D);
  if (!l.length) return vacio(x, "Aún no tienes objetivos", "Pulsa «+ Añadir objetivo» para apuntar lo que buscas");
  const o = ctx.obj, POR = 6, pags = Math.ceil(l.length / POR);
  o.pag = Math.max(0, Math.min(o.pag, pags - 1));
  texto(x, "Objetivos", 48, CONT + 58, { size: 34, peso: 700 });
  texto(x, `${l.length} en la lista`, W - 48, CONT + 56, { size: 20, color: TENUE, alin: "right" });
  l.slice(o.pag * POR, o.pag * POR + POR).forEach((w, i) => {
    const y = CONT + 92 + i * 76, conf = o.confirmar === w.id;
    redondo(x, 48, y, W - 96, 66, 12); x.fillStyle = CAJA; x.fill();
    mini(x, ctx, w, 56, y + 5, 56);
    texto(x, subObjetivo(w).toUpperCase(), 128, y + 26, { size: 14, color: TENUE, max: 520 });
    texto(x, w.name || "", 128, y + 52, { size: 22, peso: 600, max: 560 });
    // Botones de derecha a izquierda.
    let bx = W - 60;
    const pon = (t, accion, activo) => { const bw = ancho(x, t, 16) + 30; bx -= bw; boton(x, ctx, bx, y + 16, bw, 34, t, accion, activo); bx -= 8; };
    if (conf) { pon("No", { wno: true }); pon("Sí, quitar", { wsi: w.id }, true); pon("¿Quitar?", { wno: true }); }
    else { pon("Quitar", { wquitar: w.id }); pon("Ya lo tengo", { tengo: w.id }); if (refUrl(w)) pon("Ref ↗", { wref: w.id }); pon("eBay ↗", { ebay: w.id }); }
    texto(x, w.target != null ? "≤ " + fmt(w.target) : "sin precio", W - 434, y + 42, { size: 24, peso: 700, color: w.target != null ? VERDE : TENUE, alin: "right" });
  });
  if (pags > 1) {
    texto(x, `${o.pag + 1} / ${pags}`, W / 2, H - 29, { size: 16, color: TENUE, alin: "center" });
    if (o.pag > 0) boton(x, ctx, W / 2 - 84, H - 52, 40, 34, "‹", { opag: -1 });
    if (o.pag < pags - 1) boton(x, ctx, W / 2 + 44, H - 52, 40, 34, "›", { opag: 1 });
  }
}

// --- Tabla (monitor derecho): las piezas con precio de la guía, una por producto, con sus ventas y su precio por mes.
// Las de «Ventas eBay» y «Sin comparables» se quedan fuera: su precio no se revisa.
const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function tipoDe(it) {
  const k = String(it.kind || "").toLowerCase();
  if (catDe(it) === "videojuegos") return it.grade ? "Videojuego gradeado · " + it.grade : k === "sellado" ? "Videojuego precintado" : "Videojuego";
  if (catDe(it) === "vhs") return "VHS";
  if (k === "sellado") return "Producto sellado";
  if (k === "lámina" || k === "lamina" || catDe(it) === "arte") return "Lámina";
  if (it.grade || k === "graded") return "Carta gradeada" + (it.grade ? " · " + it.grade : "");
  return "Carta sin gradear";
}
const claveTabla = (it) => [String(it.name || "").trim().toLowerCase(), it.kind || "", it.grade || ""].join("|");
export function productosTabla(D) {
  const grupos = new Map();
  for (const it of D.items || []) {
    if (it.source !== "guia") continue;
    const k = claveTabla(it);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(it);
  }
  const hoy = new Date(), meses = [];
  for (let i = 0; i < 12; i++) { const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1); meses.push(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0")); }
  return [...grupos.entries()].map(([k, its]) => {
    const it = its[0], qty = its.reduce((a, i) => a + (i.qty || 1), 0);
    const conPago = its.filter((i) => i.paid != null), qPago = conPago.reduce((a, i) => a + (i.qty || 1), 0);
    const pagadoTotal = qPago ? conPago.reduce((a, i) => a + i.paid * (i.qty || 1), 0) : null;
    const pagado = qPago ? pagadoTotal / qPago : null;
    const valor = it.value, valorTotal = valor == null ? null : valor * qty;
    const gan = valor == null || pagado == null ? null : (valor - pagado) * qPago;
    const pc = ((D.media || {})[it.id] || {}).pc || {};
    const todas = (pc.sales && pc.sales.length ? pc.sales : it.lastSales || []).filter((s) => s && s.d && s.p != null).sort((a, b) => (a.d < b.d ? 1 : -1));
    const mensual = pc.monthly || [];
    const porMes = meses.map((m) => {
      const g = mensual.filter((p) => String(p[0]).startsWith(m)).at(-1), v = todas.filter((s) => s.d.startsWith(m));
      return { m, nombre: MESES_L[+m.slice(5) - 1] + " " + m.slice(0, 4), guia: g ? g[1] : null, media: v.length ? v.reduce((a, s) => a + s.p, 0) / v.length : null, n: v.length };
    });
    // Fecha de compra: el día en que se añadió; las importadas al empezar no lo tienen y se usa su primer día con precio.
    const altas = its.map((i) => ({ d: i.added || (i.history || []).map((h) => h.d).sort()[0], importada: !i.added })).filter((a) => a.d).sort((a, b) => (a.d < b.d ? -1 : 1));
    return { k, it, ids: its.map((i) => i.id), nombre: it.name || "", cat: catDe(it), set: it.set || "", tipo: tipoDe(it), qty, compra: altas[0] ? altas[0].d : null, compraImportada: !!(altas[0] && altas[0].importada),
      pagado, pagadoTotal, sobre: its.some((i) => i.paidMode === "pull"), valor, valorTotal, gan, ganPct: gan != null && pagadoTotal ? gan / pagadoTotal : null,
      ventas: todas.slice(0, 10), meses: porMes, ref: it.ref || "", revisado: it.updated || null };
  }).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
export const NOTA_VENTAS = "Ventas cerradas registradas en PriceCharting, misma nota que la tuya, sin lotes";
export function filtrarTabla(l, q) {
  const p = sinAcentos(q).trim().split(/\s+/).filter(Boolean);
  return p.length ? l.filter((x) => p.every((w) => sinAcentos([x.nombre, x.set, x.tipo, CATN[x.cat]].join(" ")).includes(w))) : l;
}
const fechaDia = (d) => (d ? fechaLarga(d) : "—");
function dato(x, x0, y0, w, h, titulo, valor, color = TINTA, sub = "", subColor = TENUE) {
  redondo(x, x0, y0, w, h, 12); x.fillStyle = CAJA; x.fill();
  texto(x, titulo, x0 + 16, y0 + 26, { size: 15, color: TENUE });
  texto(x, valor, x0 + 16, y0 + 56, { size: 22, peso: 700, color, max: w - 28 });
  if (sub) texto(x, sub, x0 + 16, y0 + 80, { size: 14, peso: 600, color: subColor, max: w - 28 });
}
const T_POR = 10;
function tabla(x, D, ctx) {
  const t = ctx.tbl, todos = productosTabla(D);
  if (!todos.length) return vacio("Ninguna pieza con precio de la guía", "Aquí salen las que la revisión diaria valora con PriceCharting");
  t.marc = t.marc.filter((k) => todos.some((p) => p.k === k));
  const l = filtrarTabla(todos, ctx.col.q), pags = Math.max(1, Math.ceil(l.length / T_POR));
  t.pag = Math.max(0, Math.min(t.pag, pags - 1));
  if (!todos.some((p) => p.k === t.sel)) t.sel = (l[0] || todos[0]).k;
  // Lista (izquierda): casilla para la descarga y, tocando la fila, su detalle.
  const LX = 16, LW = 380;
  if (!l.length) texto(x, "Ningún producto coincide", LX + LW / 2, CONT + 60, { size: 18, color: TENUE, alin: "center" });
  l.slice(t.pag * T_POR, t.pag * T_POR + T_POR).forEach((p, i) => {
    const y = CONT + 12 + i * 56, sel = p.k === t.sel, marc = t.marc.includes(p.k), hov = ctx.hover && ctx.hover.tsel === p.k, hovM = ctx.hover && ctx.hover.tmarca === p.k;
    redondo(x, LX, y, LW, 50, 10); x.fillStyle = sel ? "#22305a" : hov ? "rgba(255,255,255,.09)" : CAJA; x.fill();
    if (sel) { x.strokeStyle = "rgba(238,241,247,.3)"; x.lineWidth = 1.5; x.stroke(); }
    redondo(x, LX + 12, y + 13, 24, 24, 6);
    if (marc) { x.fillStyle = VERDE; x.fill(); texto(x, "✓", LX + 24, y + 32, { size: 18, peso: 800, color: "#0b1122", alin: "center" }); }
    else { x.strokeStyle = hovM ? TINTA : "rgba(238,241,247,.45)"; x.lineWidth = 2; x.stroke(); }
    ctx.zonas.push({ x0: LX, y0: y, x1: LX + 46, y1: y + 50, accion: { tmarca: p.k } });
    mini(x, ctx, p.it, LX + 50, y + 5, 40);
    texto(x, p.nombre + (p.qty > 1 ? "  ×" + p.qty : ""), LX + 100, y + 22, { size: 16, peso: 600, max: LW - 112 });
    texto(x, p.tipo, LX + 100, y + 42, { size: 13, color: TENUE, max: LW - 112 });
    ctx.zonas.push({ x0: LX + 46, y0: y, x1: LX + LW, y1: y + 50, accion: { tsel: p.k } });
  });
  if (pags > 1) {
    const py = H - 46;
    texto(x, `${t.pag + 1} / ${pags}`, LX + LW / 2, py + 23, { size: 16, color: TENUE, alin: "center" });
    if (t.pag > 0) boton(x, ctx, LX + LW / 2 - 84, py, 40, 34, "‹", { tpag: -1 });
    if (t.pag < pags - 1) boton(x, ctx, LX + LW / 2 + 44, py, 40, 34, "›", { tpag: 1 });
  }
  // Detalle (derecha).
  const p = todos.find((q) => q.k === t.sel), DX = LX + LW + 24, DW = W - 16 - DX;
  x.fillStyle = LINEA; x.fillRect(DX - 12, CONT + 12, 1, H - CONT - 24);
  texto(x, [CATN[p.cat], p.set].filter(Boolean).join(" · ").toUpperCase(), DX, CONT + 32, { size: 14, color: TENUE, max: DW });
  texto(x, p.nombre, DX, CONT + 64, { size: 28, peso: 700, max: DW });
  const cw = (DW - 3 * 10) / 4, cy = CONT + 80, ch = 92;
  dato(x, DX, cy, cw, ch, "Tipo", p.tipo.split(" · ")[0], TINTA, p.tipo.split(" · ")[1] || (p.qty > 1 ? "×" + p.qty : ""));
  dato(x, DX + cw + 10, cy, cw, ch, "Fecha de compra", fechaDia(p.compra), TINTA, p.compraImportada ? "día en que se importó" : "día en que la añadiste");
  dato(x, DX + 2 * (cw + 10), cy, cw, ch, p.sobre ? "Coste estimado" : "Pagado", p.pagado == null ? "—" : fmt(p.pagado), TINTA, p.qty > 1 && p.pagadoTotal != null ? `${fmt(p.pagadoTotal)} por ×${p.qty}` : p.qty > 1 ? "" : "por unidad");
  dato(x, DX + 3 * (cw + 10), cy, cw, ch, "Valor hoy", p.valor == null ? "—" : fmt(p.valor), TINTA, p.gan == null ? (p.qty > 1 && p.valorTotal != null ? fmt(p.valorTotal) + " en total" : "") : `${p.gan >= 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(p.gan))}${p.ganPct != null ? "  " + pct(p.ganPct) : ""}`, colorDe(p.gan));
  // Últimas 10 ventas.
  const vy = cy + ch + 34, VW = Math.round(DW * 0.56);
  texto(x, "Últimas 10 ventas", DX, vy, { size: 19, peso: 700 });
  texto(x, NOTA_VENTAS, DX, vy + 20, { size: 12, color: TENUE, max: VW });
  if (!p.ventas.length) texto(x, "Aún no hay ventas guardadas", DX, vy + 56, { size: 15, color: TENUE });
  p.ventas.forEach((s, i) => {
    const y = vy + 32 + i * 33, hov = s.u && ctx.hover && ctx.hover.tventa === s.u;
    if (i % 2 === 0 || hov) { redondo(x, DX - 6, y, VW + 6, 30, 6); x.fillStyle = hov ? "rgba(255,255,255,.1)" : "rgba(255,255,255,.03)"; x.fill(); }
    texto(x, fechaCorta(s.d) + " " + s.d.slice(2, 4), DX, y + 20, { size: 13, color: TENUE });
    texto(x, s.t || "—", DX + 82, y + 20, { size: 13, max: VW - 82 - 150 });
    texto(x, fmt(s.p), DX + VW - 62, y + 20, { size: 15, peso: 700, alin: "right" });
    if (s.u) { texto(x, "eBay ↗", DX + VW - 4, y + 20, { size: 13, peso: 600, color: hov ? TINTA : "#7fb5ff", alin: "right" }); ctx.zonas.push({ x0: DX - 6, y0: y, x1: DX + VW, y1: y + 30, accion: { tventa: s.u } }); }
  });
  // Precio por mes (12 meses).
  const MX = DX + VW + 22, MW = DX + DW - MX;
  texto(x, "Precio por mes", MX, vy, { size: 19, peso: 700 });
  texto(x, "Guía: precio de PriceCharting a final de mes", MX, vy + 20, { size: 12, color: TENUE, max: MW });
  const c1 = MX + MW * 0.5, c2 = MX + MW * 0.8, c3 = MX + MW - 10;
  texto(x, "Mes", MX, vy + 44, { size: 12, peso: 600, color: TENUE });
  texto(x, "Guía", c1, vy + 44, { size: 12, peso: 600, color: TENUE, alin: "right" });
  texto(x, "Media ventas", c2, vy + 44, { size: 12, peso: 600, color: TENUE, alin: "right" });
  texto(x, "Nº", c3, vy + 44, { size: 12, peso: 600, color: TENUE, alin: "right" });
  p.meses.forEach((m, i) => {
    const y = vy + 50 + i * 26.5;
    if (i % 2 === 0) { redondo(x, MX - 6, y, MW + 6, 25, 5); x.fillStyle = "rgba(255,255,255,.03)"; x.fill(); }
    texto(x, m.nombre, MX, y + 18, { size: 13, color: TINTA, max: MW * 0.5 - 60 });
    texto(x, m.guia == null ? "—" : fmt0(m.guia), c1, y + 18, { size: 13, peso: 600, color: m.guia == null ? TENUE : TINTA, alin: "right" });
    texto(x, m.media == null ? "—" : fmt0(m.media), c2, y + 18, { size: 13, peso: 600, color: m.media == null ? TENUE : TINTA, alin: "right" });
    texto(x, m.n ? String(m.n) : "—", c3, y + 18, { size: 13, color: m.n ? TINTA : TENUE, alin: "right" });
  });
}

// Evolución: periodo de la gráfica (7 días, 30 días o todo) y categoría; cifras de 7 y 30 días y desde el inicio.
function evolucion(x, D, ctx) {
  const todas = D.items || [];
  const cats = [...new Set(todas.map(catDe))].sort((a, b) => Object.keys(CATN).indexOf(a) - Object.keys(CATN).indexOf(b));
  if (ctx.evo.cat !== "todas" && !cats.includes(ctx.evo.cat)) ctx.evo.cat = "todas";
  const its = ctx.evo.cat === "todas" ? todas : todas.filter((it) => catDe(it) === ctx.evo.cat);
  const s = serie(its), rango = ctx.evo.rango, col = ctx.evo.cat === "todas" ? VERDE : CATC[ctx.evo.cat];
  // Cabecera: título y periodo.
  texto(x, "Evolución", 48, CONT + 54, { size: 34, peso: 700 });
  RANGOS.forEach(([k, t], i) => boton(x, ctx, W - 48 - (3 - i) * 108 + 8, CONT + 24, 100, 38, t, { rango: k }, rango === k));
  // Categorías.
  let cx = 48;
  for (const k of ["todas", ...cats]) {
    const t = k === "todas" ? "Todas" : CATN[k], w = ancho(x, t, 16) + (k === "todas" ? 36 : 52);
    boton(x, ctx, cx, CONT + 76, w, 36, t, { cat: k }, ctx.evo.cat === k, k === "todas" ? null : CATC[k]);
    cx += w + 10;
  }
  if (!s.length) return vacio(x, "Aún no hay historial de precios", "Se irá llenando con cada revisión de precios", CONT + 340);
  // Cifras: valor actual, 7 días, 30 días y desde el inicio.
  const u = s[s.length - 1], cy = CONT + 130, cw = (W - 96 - 3 * 16) / 4;
  const tt = totales(its);   // lo de ahora, como en Resumen (cuenta también las piezas aún sin historial)
  cifra(x, 48, cy, cw, 104, "Valor ahora", fmt0(tt.val), TINTA, `Invertido ${fmt0(tt.inv)}`);
  [[7, "Últimos 7 días"], [30, "Últimos 30 días"], ["all", `Desde el ${fechaCorta(s[0].d)}`]].forEach(([d, t], i) => {
    const c = cambio(s, d);
    cifra(x, 48 + (i + 1) * (cw + 16), cy, cw, 104, t, c ? `${c.d >= 0 ? "▲ +" : "▼ −"}${fmt0(Math.abs(c.d))}` : "—", colorDe(c && c.d), c && c.r != null ? pct(c.r) : "sin cambios", colorDe(c && c.d));
  });
  // Gráfica del periodo.
  const v = ventana(s, rango === "all" ? "all" : +rango), gy = cy + 104 + 34;
  texto(x, `Valor · ${RANGOS.find((r) => r[0] === rango)[1].toLowerCase()}`, 48, gy, { size: 20, peso: 600 });
  if (v.length) grafica(x, 118, gy + 22, 660, H - 66 - (gy + 22), [{ puntos: v.map((p) => p.invested), color: "#8d9bb8", discontinua: true, escalon: true, nombre: "Invertido" }, { puntos: v.map((p) => p.value), color: col, relleno: true, nombre: "Valor" }], v.map((p) => p.d), { fin: true, ganancia: "Ganancia" });
  leyenda(x, 118, H - 6, [["Valor de mercado", col], ["Invertido", "#8d9bb8", true]]);
  // Las que más se mueven en el periodo, con su miniatura.
  const dias = rango === "all" ? "all" : +rango;
  texto(x, `Más se mueven · ${RANGOS.find((r) => r[0] === rango)[1].toLowerCase()}`, 830, gy, { size: 20, peso: 600 });
  const mv = its.map((it) => ({ it, r: tendencia(it, dias) })).filter((m) => m.r != null && Math.abs(m.r) >= 0.0005).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 5);
  if (!mv.length) texto(x, "Sin cambios en este periodo", 830, gy + 44, { size: 18, color: TENUE });
  mv.forEach(({ it, r }, k) => {
    const y = gy + 16 + k * 66;
    redondo(x, 830, y, W - 48 - 830, 58, 12); x.fillStyle = ctx.hover && ctx.hover.ficha === it.id ? "rgba(255,255,255,.09)" : CAJA; x.fill();
    ctx.zonas.push({ x0: 830, y0: y, x1: W - 48, y1: y + 58, accion: { ficha: it.id } });
    mini(x, ctx, it, 836, y + 4, 50);
    texto(x, it.name || "", 896, y + 25, { size: 17, peso: 600, max: 230 });
    texto(x, [it.grade || it.kind, fmt0(it.value)].filter(Boolean).join(" · "), 896, y + 47, { size: 14, color: TENUE, max: 230 });
    texto(x, (r >= 0 ? "▲ " : "▼ ") + pct(r).replace(/^[+−]/, ""), W - 60, y + 37, { size: 18, peso: 700, color: colorDe(r), alin: "right" });
  });
}
const DIBUJO = { resumen, coleccion, ventas, objetivos, evolucion };

// --- El navegador ---
function navegador(c, ctx, D) {
  const x = c.getContext("2d"), tab = ctx.tab, sobre = ctx.hover, arr = ctx.arrastre;
  ctx.zonas = []; ctx.grafs = []; PINTA = ctx;
  x.setTransform(ESCALA, 0, 0, ESCALA, 0, 0);
  x.textBaseline = "alphabetic";
  const g = x.createLinearGradient(0, CONT, 0, H); g.addColorStop(0, "#111a33"); g.addColorStop(1, "#070b14");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // Barra de pestañas con los tres botones de la ventana.
  x.fillStyle = "#05080f"; x.fillRect(0, 0, W, TAB_Y1);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => { x.beginPath(); x.arc(26 + i * 22, 27, 7, 0, 7); x.fillStyle = col; x.fill(); });
  if (ctx.solo) return ventanaSola(x, ctx, D);
  const pestana = (id, x0) => {
    const p = PESTANAS.find((q) => q.id === id), act = id === tab, hov = sobre && sobre.tab === id && !act;
    x.beginPath(); x.roundRect(x0, TAB_Y0, TAB_W, TAB_Y1 - TAB_Y0 + 2, [10, 10, 0, 0]);
    x.fillStyle = act ? "#172038" : hov ? "rgba(255,255,255,.07)" : "#0b0f1b"; x.fill();
    if (arr && arr.id === id && arr.movido) { x.strokeStyle = "rgba(238,241,247,.3)"; x.lineWidth = 1.5; x.stroke(); }
    x.beginPath(); x.arc(x0 + 20, 28, 6, 0, 7); x.fillStyle = act ? VERDE : TENUE; x.fill();
    texto(x, p.nombre, x0 + 36, 34, { size: 17, peso: act ? 600 : 500, color: act ? TINTA : TENUE });
    texto(x, "⋮⋮", x0 + TAB_W - 20, 33, { size: 13, color: "rgba(141,155,184,.45)", alin: "center" });
  };
  ORDEN.forEach((id, i) => { if (!(arr && arr.movido && arr.id === id)) pestana(id, TAB_X0 + i * TAB_PASO); });
  if (arr && arr.movido) pestana(arr.id, Math.max(TAB_X0 - 20, Math.min(TAB_X0 + (ORDEN.length - 1) * TAB_PASO + 20, arr.x - arr.dx)));   // la que se arrastra, encima
  // Barra de direcciones.
  x.fillStyle = "#172038"; x.fillRect(0, TAB_Y1, W, CONT - TAB_Y1);
  texto(x, "‹   ›   ↻", 22, 76, { size: 20, color: TENUE });
  redondo(x, 120, 53, W - 144, 32, 16); x.fillStyle = "#0b1122"; x.fill();
  const ruta = PESTANAS.find((p) => p.id === tab).ruta;
  texto(x, "🔒", 138, 75, { size: 14, color: TENUE });
  texto(x, "micoleccion.app/", 162, 75, { size: 17, color: TENUE });
  texto(x, ruta, 162 + ancho(x, "micoleccion.app/", 17), 75, { size: 17, color: TINTA });
  x.fillStyle = LINEA; x.fillRect(0, CONT - 1, W, 1);
  DIBUJO[tab](x, D, ctx);
}

// Monitor derecho: dos pestañas, Objetivos (con «+ Añadir objetivo») y Tabla (buscador y descarga en Excel).
const DTABS = [["objetivos", "Objetivos"], ["tabla", "Tabla"]];
function ventanaSola(x, ctx, D) {
  DTABS.forEach(([id, nombre], i) => {
    const x0 = TAB_X0 + i * TAB_PASO, act = ctx.dtab === id, hov = ctx.hover && ctx.hover.dtab === id && !act;
    x.beginPath(); x.roundRect(x0, TAB_Y0, TAB_W, TAB_Y1 - TAB_Y0 + 2, [10, 10, 0, 0]);
    x.fillStyle = act ? "#172038" : hov ? "rgba(255,255,255,.07)" : "#0b0f1b"; x.fill();
    x.beginPath(); x.arc(x0 + 20, 28, 6, 0, 7); x.fillStyle = act ? VERDE : TENUE; x.fill();
    texto(x, nombre, x0 + 36, 34, { size: 17, peso: act ? 600 : 500, color: act ? TINTA : TENUE });
    ctx.zonas.push({ x0, y0: TAB_Y0, x1: x0 + TAB_W, y1: TAB_Y1, accion: { dtab: id } });
  });
  x.fillStyle = "#172038"; x.fillRect(0, TAB_Y1, W, CONT - TAB_Y1);
  const verde = (n, t, accion, apagado) => {
    const hov = !apagado && ctx.hover && JSON.stringify(ctx.hover) === JSON.stringify(accion);
    redondo(x, n.x0, n.y0, n.x1 - n.x0, n.y1 - n.y0, 16); x.fillStyle = apagado ? "rgba(155,227,122,.25)" : hov ? "#b4ef93" : VERDE; x.fill();
    texto(x, t, (n.x0 + n.x1) / 2, 75, { size: 17, peso: 700, color: apagado ? "rgba(11,17,34,.6)" : "#0b1122", alin: "center" });
    ctx.zonas.push({ ...n, accion });
  };
  if (ctx.dtab === "tabla") {
    const col = ctx.col, bz = { x0: 16, y0: 53, x1: 396, y1: 85 }, hovB = ctx.hover && ctx.hover.buscar;
    redondo(x, bz.x0, bz.y0, bz.x1 - bz.x0, bz.y1 - bz.y0, 16); x.fillStyle = hovB ? "#1a2442" : "#0b1122"; x.fill();
    if (col.escribiendo) { x.strokeStyle = VERDE; x.lineWidth = 2; x.stroke(); }
    texto(x, "⌕", bz.x0 + 14, 76, { size: 19, color: TENUE });
    texto(x, col.q || "Buscar producto…", bz.x0 + 38, 75, { size: 16, color: col.q ? TINTA : TENUE, max: bz.x1 - bz.x0 - 52 });
    ctx.zonas.push({ ...bz, accion: { buscar: true } });
    const l = filtrarTabla(productosTabla(D), col.q), todos = l.length && l.every((p) => ctx.tbl.marc.includes(p.k));
    boton(x, ctx, 410, 53, 170, 32, todos ? "Quitar marcas" : "Marcar todos", { ttodos: true });
    const n = ctx.tbl.marc.length, t = `Descargar Excel (${n})`, w = ancho(x, t, 17, 700) + 40;
    verde({ x0: W - 24 - w, y0: 53, x1: W - 24, y1: 85 }, t, { texcel: true }, !n);
    if (!n) texto(x, "Marca los productos que quieras descargar", W - 36 - w, 75, { size: 15, color: TENUE, alin: "right" });
  } else verde({ x0: 24, y0: 53, x1: 250, y1: 85 }, "+ Añadir objetivo", { nuevo: true });
  x.fillStyle = LINEA; x.fillRect(0, CONT - 1, W, 1);
  (ctx.dtab === "tabla" ? tabla : objetivos)(x, D, ctx);
}

// Vuelve a pintar los dos monitores (por ejemplo, con un objetivo nuevo en D.objetivos).
export function repintarPantallas() { ORDENADORES.forEach((o) => o.pintar()); }

// Qué hay en un punto (unidades lógicas): { tab }, { abrir }, una acción del contenido ({ rango }, { cat }) o null.
function zona(ctx, px, py) {
  if (!ctx.solo && py >= TAB_Y0 && py <= TAB_Y1) {
    const i = Math.floor((px - TAB_X0) / TAB_PASO);
    if (i >= 0 && i < ORDEN.length && px - TAB_X0 - i * TAB_PASO <= TAB_W) return { tab: ORDEN[i] };
  }
  const z = ctx.zonas.find((z) => px >= z.x0 && px <= z.x1 && py >= z.y0 && py <= z.y1);
  return z ? z.accion : null;
}

// Pone un ordenador en cada pantalla. Devuelve [{ obj, pantalla, pc }]. Lo que se toca llega con la uv de la malla.
const BX = -1.95, BY = 0.45, XM = -1.86;
export function montarPantallas(escena, D, estado = {}, miniatura = null) {
  const res = [];
  for (const [pantalla, y0, y1, giro, inicial, solo] of [
    ["izquierda", BY - 0.625, BY - 0.005, 6, "resumen", false],
    ["derecha", BY + 0.005, BY + 0.625, -6, "objetivos", true],
  ]) {
    const c = document.createElement("canvas"); c.width = W * ESCALA; c.height = H * ESCALA;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const guardado = estado[pantalla] || {};
    const minis = new Map();
    const pc = {
      solo, tab: !solo && PESTANAS.some((p) => p.id === guardado.tab) ? guardado.tab : inicial,
      evo: { rango: "30", cat: "todas", ...(guardado.evo || {}) },
      col: { q: "", cat: "todas", orden: "valor", pag: 0, ...(guardado.col || {}), escribiendo: false },
      ven: { pag: 0, confirmar: null },
      obj: { pag: 0, confirmar: null },
      dtab: guardado.dtab === "tabla" ? "tabla" : "objetivos",
      tbl: { sel: null, pag: 0, ...(guardado.tbl || {}), marc: [...((guardado.tbl || {}).marc || [])] },
      hover: null, arrastre: null, zonas: [], grafs: [], cruz: null,
      pintar() { navegador(c, pc, D); PINTA = null; t.needsUpdate = true; },
      // Miniaturas: la primera vez se piden y, al llegar, se vuelve a pintar.
      miniatura(it) {
        if (!miniatura) return null;
        if (!minis.has(it.id)) { minis.set(it.id, null); miniatura(it, D).then((m) => { if (m) { minis.set(it.id, m); pc.pintar(); } }); }
        return minis.get(it.id);
      },
      estado() { const { escribiendo, ...col } = pc.col; return { tab: pc.tab, evo: pc.evo, col, dtab: pc.dtab, tbl: pc.tbl }; },
      ir(tab) { if (DIBUJO[tab] && tab !== pc.tab) { pc.tab = tab; pc.pintar(); } },
      // Hace lo que toca la acción; devuelve true si cambia algo que haya que guardar.
      accion(z) {
        if (z.tab) { pc.ir(z.tab); return true; }
        if (z.rango) { pc.evo.rango = z.rango; pc.pintar(); return true; }
        if (z.cat) { pc.evo.cat = z.cat; pc.pintar(); return true; }
        if (z.colcat) { pc.col.cat = z.colcat; pc.col.pag = 0; pc.pintar(); return true; }
        if (z.orden) { pc.col.orden = z.orden; pc.col.pag = 0; pc.pintar(); return true; }
        if (z.pag) { pc.col.pag += z.pag; pc.pintar(); return true; }
        if (z.vpag) { pc.ven.pag += z.vpag; pc.ven.confirmar = null; pc.pintar(); return false; }
        if (z.confirmar) { pc.ven.confirmar = z.confirmar; pc.pintar(); return false; }
        if (z.nodeshacer) { pc.ven.confirmar = null; pc.pintar(); return false; }
        if (z.opag) { pc.obj.pag += z.opag; pc.obj.confirmar = null; pc.pintar(); return false; }
        if (z.wquitar) { pc.obj.confirmar = z.wquitar; pc.pintar(); return false; }
        if (z.wno) { pc.obj.confirmar = null; pc.pintar(); return false; }
        if (z.dtab) { pc.dtab = z.dtab; pc.pintar(); return true; }
        if (z.tsel) { pc.tbl.sel = z.tsel; pc.pintar(); return true; }
        if (z.tmarca) { const m = pc.tbl.marc, i = m.indexOf(z.tmarca); if (i >= 0) m.splice(i, 1); else m.push(z.tmarca); pc.pintar(); return true; }
        if (z.ttodos) { const l = filtrarTabla(productosTabla(D), pc.col.q).map((p) => p.k), todos = l.length && l.every((k) => pc.tbl.marc.includes(k)); pc.tbl.marc = todos ? pc.tbl.marc.filter((k) => !l.includes(k)) : [...new Set([...pc.tbl.marc, ...l])]; pc.pintar(); return true; }
        if (z.tpag) { pc.tbl.pag += z.tpag; pc.pintar(); return true; }
        return false;
      },
      zona(uv) { return uv ? zona(pc, uv.x * W, (1 - uv.y) * H) : null; },
      sobre(uv) {
        if (pc.arrastre) return true;
        // Ratón sobre una gráfica con fechas: la ficha del día más cercano.
        const gx = uv ? uv.x * W : -1, gy = uv ? (1 - uv.y) * H : -1, kg = (pc.grafs || []).findIndex((g) => gx >= g.x0 && gx <= g.x1 && gy >= g.y0 && gy <= g.y1);
        let cruz = null;
        if (kg >= 0) { const xs = pc.grafs[kg].xs; let b = 0; xs.forEach((v, i) => { if (Math.abs(v - gx) < Math.abs(xs[b] - gx)) b = i; }); cruz = { g: kg, i: b }; }
        if (JSON.stringify(cruz) !== JSON.stringify(pc.cruz)) { pc.cruz = cruz; pc.pintar(); }
        const z = pc.zona(uv), k = z ? JSON.stringify(z) : "";
        if (k !== (pc.hover ? JSON.stringify(pc.hover) : "")) { pc.hover = z; pc.pintar(); }
        return !!z && !(z.tab && z.tab === pc.tab);
      },
      // Arrastrar una pestaña para cambiarla de sitio.
      agarrar(uv) {
        const z = pc.zona(uv);
        if (pc.solo || !z || !z.tab) return false;
        const px = uv.x * W;
        pc.arrastre = { id: z.tab, x: px, x0: px, dx: px - (TAB_X0 + ORDEN.indexOf(z.tab) * TAB_PASO), movido: false };
        return true;
      },
      arrastrar(uv) {
        const a = pc.arrastre;
        if (!a || !uv) return;
        a.x = uv.x * W;
        if (!a.movido && Math.abs(a.x - a.x0) < 8) return;
        a.movido = true;
        const i = Math.max(0, Math.min(ORDEN.length - 1, Math.round((a.x - a.dx - TAB_X0) / TAB_PASO)));
        if (ORDEN.indexOf(a.id) !== i) { ORDEN = ORDEN.filter((id) => id !== a.id); ORDEN.splice(i, 0, a.id); }
        pc.pintar();
      },
      // Devuelve true si se ha arrastrado (entonces no es un toque).
      soltar() {
        const a = pc.arrastre;
        pc.arrastre = null;
        if (!a) return false;
        if (a.movido) { localStorage.setItem("hab-pestanas", JSON.stringify(ORDEN)); ORDENADORES.forEach((o) => o.pintar()); }
        return a.movido;
      },
    };
    ORDENADORES.push(pc);
    pc.pintar();
    const ancho = y1 - y0 - 0.016, alto = 1.222 - 0.875;
    const plano = new THREE.Mesh(new THREE.PlaneGeometry(ancho, alto), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    // Coordenadas de Blender (x, y, z) → three (x, z, -y); el giro alrededor de Z de Blender es el giro alrededor de Y aquí.
    const pivote = new THREE.Group();
    pivote.position.set(XM, 0, -BY);
    pivote.rotation.y = THREE.MathUtils.degToRad(giro);
    plano.position.set(0.0285, (0.875 + 1.222) / 2, -((y0 + y1) / 2 - BY));
    plano.rotation.y = Math.PI / 2;   // mira a +x, hacia la habitación
    plano.name = "Pantalla_" + pantalla;
    pivote.add(plano);
    escena.add(pivote);
    pivote.updateMatrixWorld(true);   // para que su caja (encuadre de la cámara) salga ya en su sitio
    res.push({ obj: plano, pantalla, pc });
  }
  return res;
}

// Para la versión de móvil de los monitores (src/pantallas-movil.js): los mismos datos, cálculos y gráfica.
export const ordenPestanas = () => ORDEN;
export { estadoPrecios, pullPct, listaColeccion, subtitulo, ganancia, ORDENES, totales, serie, ventana, cambio, tendencia, coste, fechaCorta, RANGOS, CATN, CATC, catDe, grafica, fmt, fmt0, pct };
