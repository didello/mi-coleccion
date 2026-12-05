// Los dos monitores del escritorio son un ordenador. El izquierdo es un navegador a pantalla completa con tres
// pestañas (Resumen, Ventas y Evolución) que se pueden arrastrar para cambiarlas de orden (el orden se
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
  { id: "ventas", nombre: "Ventas", ruta: "ventas", app: "sales" },
  { id: "evolucion", nombre: "Evolución", ruta: "evolucion", app: "evo" },
];
// Orden de las pestañas del monitor izquierdo, guardado en el navegador. (Objetivos va aparte, en el derecho.)
let ORDEN = (() => {
  const g = JSON.parse(localStorage.getItem("hab-pestanas") || "[]").filter((id) => PESTANAS.some((p) => p.id === id));
  return [...g, ...PESTANAS.map((p) => p.id).filter((id) => !g.includes(id))];
})();
const ORDENADORES = [];

// Zonas fijas que se pueden tocar (unidades lógicas).
const TAB_X0 = 96, TAB_W = 196, TAB_PASO = TAB_W + 4, TAB_Y0 = 8, TAB_Y1 = 46;
const ABRIR = { x0: 1060, x1: 1264, y0: 53, y1: 85 };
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
// Gráfica de líneas: series = [{ puntos: [v…], color, discontinua, relleno }], con eje de importes a la izquierda.
function grafica(x, gx, gy, gw, gh, series, fechas) {
  const todos = series.flatMap((s) => s.puntos);
  if (!todos.length) return;
  let lo = Math.min(...todos), hi = Math.max(...todos);
  if (lo === hi) { lo *= 0.9; hi = hi * 1.1 || 1; }
  const sp = hi - lo; lo = Math.max(0, lo - sp * 0.1); hi += sp * 0.1;
  const n = Math.max(...series.map((s) => s.puntos.length));
  const px = (i) => (n === 1 ? gx + gw / 2 : gx + (gw * i) / (n - 1)), py = (v) => gy + gh - (gh * (v - lo)) / (hi - lo);
  x.lineWidth = 1.5;
  for (let k = 0; k <= 3; k++) {
    const v = lo + ((hi - lo) * k) / 3, y = py(v);
    x.strokeStyle = LINEA; x.beginPath(); x.moveTo(gx, y); x.lineTo(gx + gw, y); x.stroke();
    texto(x, fmt0(v), gx - 10, y + 6, { size: 15, color: TENUE, alin: "right" });
  }
  if (fechas && fechas.length) {
    texto(x, fechaCorta(fechas[0]), gx, gy + gh + 26, { size: 15, color: TENUE });
    if (fechas.length > 1) texto(x, fechaCorta(fechas[fechas.length - 1]), gx + gw, gy + gh + 26, { size: 15, color: TENUE, alin: "right" });
  }
  for (const s of series) {
    if (!s.puntos.length) continue;
    if (s.relleno && s.puntos.length > 1) {
      const g = x.createLinearGradient(0, gy, 0, gy + gh); g.addColorStop(0, s.color + "55"); g.addColorStop(1, s.color + "00");
      x.beginPath(); s.puntos.forEach((v, i) => (i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))));
      x.lineTo(px(s.puntos.length - 1), gy + gh); x.lineTo(px(0), gy + gh); x.closePath(); x.fillStyle = g; x.fill();
    }
    x.strokeStyle = s.color; x.lineWidth = s.discontinua ? 2.5 : 4; x.lineJoin = "round"; x.setLineDash(s.discontinua ? [8, 8] : []);
    x.beginPath(); s.puntos.forEach((v, i) => (i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v)))); x.stroke();
    x.setLineDash([]);
    const u = s.puntos.length - 1;
    if (!s.discontinua) { x.beginPath(); x.arc(px(u), py(s.puntos[u]), 7, 0, 7); x.fillStyle = s.color; x.fill(); }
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
      const h = hist(it).filter((p) => p.d <= d); if (!h.length) continue;
      const q = it.qty || 1; value += h[h.length - 1].v * q; if (it.paid != null) invested += it.paid * q;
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
const coste = (it) => (it.paid == null ? null : it.paid * (it.qty || 1));
const fechaCorta = (d) => new Date(d + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const RANGOS = [["7", "7 días"], ["30", "30 días"], ["all", "Todo"]];

// --- Pestañas ---
function resumen(x, D, ctx) {
  const its = D.items || [];
  if (!its.length) return vacio(x, "Tu colección está vacía", "Añade piezas en la app");
  const t = totales(its), s = serie(its), c30 = cambio(s, 30);
  texto(x, "Tu colección", 48, CONT + 58, { size: 34, peso: 700 });
  texto(x, `${t.pcs} pieza${t.pcs === 1 ? "" : "s"}`, W - 48, CONT + 56, { size: 20, color: TENUE, alin: "right" });
  const cw = (W - 96 - 3 * 18) / 4, cy = CONT + 84;
  cifra(x, 48, cy, cw, 124, "Valor de mercado", fmt0(t.val), TINTA, c30 ? `${c30.d >= 0 ? "▲ +" : "▼ −"}${fmt0(Math.abs(c30.d))} en 30 días` : "", colorDe(c30 && c30.d));
  cifra(x, 48 + (cw + 18), cy, cw, 124, "Invertido", fmt0(t.inv));
  cifra(x, 48 + 2 * (cw + 18), cy, cw, 124, "Ganancia", signo(t.gan) + fmt0(Math.abs(t.gan)), colorDe(t.gan), t.base ? pct(t.gan / t.base) : "", colorDe(t.gan));
  const v = D.ventas || [], vend = v.reduce((a, i) => a + i.sold.price, 0);
  cifra(x, 48 + 3 * (cw + 18), cy, cw, 124, "Vendido", fmt0(vend), TINTA, `${v.length} venta${v.length === 1 ? "" : "s"} · ${(D.objetivos || []).length} objetivos`);
  const by = {}; let tot = 0;
  for (const it of its) { if (it.value == null) continue; const k = catDe(it); by[k] = (by[k] || 0) + it.value * (it.qty || 1); tot += it.value * (it.qty || 1); }
  const y0 = cy + 124 + 50;
  texto(x, "Reparto por categoría", 48, y0, { size: 22, peso: 600 });
  Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([k, val], i) => {
    const y = y0 + 30 + i * 58;
    texto(x, CATN[k], 48, y + 20, { size: 19 });
    texto(x, `${fmt0(val)} · ${Math.round((val / tot) * 100)}%`, 600, y + 20, { size: 18, color: TENUE, alin: "right" });
    redondo(x, 48, y + 32, 552, 10, 5); x.fillStyle = LINEA; x.fill();
    redondo(x, 48, y + 32, Math.max(10, (552 * val) / tot), 10, 5); x.fillStyle = CATC[k]; x.fill();
  });
  texto(x, "Valor en el tiempo", 690, y0, { size: 22, peso: 600 });
  if (s.length) grafica(x, 760, y0 + 34, W - 48 - 760, H - 40 - (y0 + 34) - 30, [{ puntos: s.map((p) => p.invested), color: "#8d9bb8", discontinua: true }, { puntos: s.map((p) => p.value), color: VERDE, relleno: true }], s.map((p) => p.d));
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
  texto(x, "Últimas ventas", 680, gy - 18, { size: 22, peso: 600 });
  l.slice(0, 5).forEach((it, k) => {
    const y = gy + 4 + k * 76, c0 = coste(it), d = c0 == null ? null : it.sold.price - c0;
    mini(x, ctx, it, 680, y, 62);
    texto(x, it.name || "", 758, y + 26, { size: 20, peso: 600, max: 320 });
    texto(x, [CATN[it.cat], fechaCorta(it.sold.d)].filter(Boolean).join(" · "), 758, y + 52, { size: 16, color: TENUE });
    texto(x, fmt(it.sold.price), W - 48, y + 26, { size: 22, peso: 700, alin: "right" });
    if (d != null) texto(x, signo(d) + fmt(Math.abs(d)), W - 48, y + 52, { size: 16, peso: 600, color: colorDe(d), alin: "right" });
  });
}

function objetivos(x, D, ctx) {
  const l = [...(D.objetivos || [])].sort((a, b) => (b.added || "").localeCompare(a.added || ""));
  if (!l.length) return vacio(x, "Aún no tienes objetivos", "Pulsa «+ Añadir objetivo» para apuntar lo que buscas");
  texto(x, "Objetivos", 48, CONT + 58, { size: 34, peso: 700 });
  texto(x, `${l.length} en la lista`, W - 48, CONT + 56, { size: 20, color: TENUE, alin: "right" });
  const filas = l.slice(0, 7);
  filas.forEach((w, i) => {
    const y = CONT + 92 + i * 76;
    redondo(x, 48, y, W - 96, 66, 12); x.fillStyle = CAJA; x.fill();
    mini(x, ctx, w, 56, y + 5, 56);
    texto(x, [CATN[w.cat] || "Otro", w.grade || w.kind].filter(Boolean).join(" · ").toUpperCase(), 128, y + 26, { size: 14, color: TENUE });
    texto(x, w.name || "", 128, y + 52, { size: 22, peso: 600, max: W - 560 });
    texto(x, w.target != null ? "≤ " + fmt(w.target) : "sin precio", W - 72, y + 42, { size: 24, peso: 700, color: w.target != null ? VERDE : TENUE, alin: "right" });
  });
  if (l.length > filas.length) texto(x, `y ${l.length - filas.length} más…`, 48, H - 12, { size: 18, color: TENUE });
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
  if (v.length) grafica(x, 118, gy + 22, 660, H - 52 - (gy + 22), [{ puntos: v.map((p) => p.invested), color: "#8d9bb8", discontinua: true }, { puntos: v.map((p) => p.value), color: col, relleno: true }], v.map((p) => p.d));
  leyenda(x, 118, H - 6, [["Valor de mercado", col], ["Invertido", "#8d9bb8", true]]);
  // Las que más se mueven en el periodo, con su miniatura.
  const dias = rango === "all" ? "all" : +rango;
  texto(x, `Más se mueven · ${RANGOS.find((r) => r[0] === rango)[1].toLowerCase()}`, 830, gy, { size: 20, peso: 600 });
  const mv = its.map((it) => ({ it, r: tendencia(it, dias) })).filter((m) => m.r != null && Math.abs(m.r) >= 0.0005).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 5);
  if (!mv.length) texto(x, "Sin cambios en este periodo", 830, gy + 44, { size: 18, color: TENUE });
  mv.forEach(({ it, r }, k) => {
    const y = gy + 16 + k * 66;
    redondo(x, 830, y, W - 48 - 830, 58, 12); x.fillStyle = CAJA; x.fill();
    mini(x, ctx, it, 836, y + 4, 50);
    texto(x, it.name || "", 896, y + 25, { size: 17, peso: 600, max: 230 });
    texto(x, [it.grade || it.kind, fmt0(it.value)].filter(Boolean).join(" · "), 896, y + 47, { size: 14, color: TENUE, max: 230 });
    texto(x, (r >= 0 ? "▲ " : "▼ ") + pct(r).replace(/^[+−]/, ""), W - 60, y + 37, { size: 18, peso: 700, color: colorDe(r), alin: "right" });
  });
}
const DIBUJO = { resumen, ventas, objetivos, evolucion };

// --- El navegador ---
function navegador(c, ctx, D) {
  const x = c.getContext("2d"), tab = ctx.tab, sobre = ctx.hover, arr = ctx.arrastre;
  ctx.zonas = [];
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
  redondo(x, 120, 53, 920, 32, 16); x.fillStyle = "#0b1122"; x.fill();
  const ruta = PESTANAS.find((p) => p.id === tab).ruta;
  texto(x, "🔒", 138, 75, { size: 14, color: TENUE });
  texto(x, "micoleccion.app/", 162, 75, { size: 17, color: TENUE });
  texto(x, ruta, 162 + ancho(x, "micoleccion.app/", 17), 75, { size: 17, color: TINTA });
  redondo(x, ABRIR.x0, ABRIR.y0, ABRIR.x1 - ABRIR.x0, ABRIR.y1 - ABRIR.y0, 16);
  x.fillStyle = sobre && sobre.abrir ? "#2d3a5e" : "#222d4b"; x.fill();
  texto(x, "Abrir en la app ↗", (ABRIR.x0 + ABRIR.x1) / 2, 75, { size: 16, peso: 600, alin: "center" });
  x.fillStyle = LINEA; x.fillRect(0, CONT - 1, W, 1);
  DIBUJO[tab](x, D, ctx);
}

// Monitor de una sola pantalla (el derecho, Objetivos): título en la barra y debajo «+ Añadir objetivo».
function ventanaSola(x, ctx, D) {
  texto(x, "Mis objetivos", W / 2, 34, { size: 18, peso: 600, color: TENUE, alin: "center" });
  x.fillStyle = "#172038"; x.fillRect(0, TAB_Y1, W, CONT - TAB_Y1);
  const n = { x0: 24, y0: 53, x1: 250, y1: 85 }, hov = ctx.hover && ctx.hover.nuevo;
  redondo(x, n.x0, n.y0, n.x1 - n.x0, n.y1 - n.y0, 16); x.fillStyle = hov ? "#b4ef93" : VERDE; x.fill();
  texto(x, "+ Añadir objetivo", (n.x0 + n.x1) / 2, 75, { size: 17, peso: 700, color: "#0b1122", alin: "center" });
  ctx.zonas.push({ ...n, accion: { nuevo: true } });
  redondo(x, ABRIR.x0, ABRIR.y0, ABRIR.x1 - ABRIR.x0, ABRIR.y1 - ABRIR.y0, 16);
  x.fillStyle = ctx.hover && ctx.hover.abrir ? "#2d3a5e" : "#222d4b"; x.fill();
  texto(x, "Abrir en la app ↗", (ABRIR.x0 + ABRIR.x1) / 2, 75, { size: 16, peso: 600, alin: "center" });
  x.fillStyle = LINEA; x.fillRect(0, CONT - 1, W, 1);
  objetivos(x, D, ctx);
}

// Vuelve a pintar los dos monitores (por ejemplo, con un objetivo nuevo en D.objetivos).
export function repintarPantallas() { ORDENADORES.forEach((o) => o.pintar()); }

// Qué hay en un punto (unidades lógicas): { tab }, { abrir }, una acción del contenido ({ rango }, { cat }) o null.
function zona(ctx, px, py) {
  if (!ctx.solo && py >= TAB_Y0 && py <= TAB_Y1) {
    const i = Math.floor((px - TAB_X0) / TAB_PASO);
    if (i >= 0 && i < ORDEN.length && px - TAB_X0 - i * TAB_PASO <= TAB_W) return { tab: ORDEN[i] };
  }
  if (px >= ABRIR.x0 && px <= ABRIR.x1 && py >= ABRIR.y0 && py <= ABRIR.y1) return { abrir: true };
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
      hover: null, arrastre: null, zonas: [],
      pintar() { navegador(c, pc, D); t.needsUpdate = true; },
      // Miniaturas: la primera vez se piden y, al llegar, se vuelve a pintar.
      miniatura(it) {
        if (!miniatura) return null;
        if (!minis.has(it.id)) { minis.set(it.id, null); miniatura(it, D).then((m) => { if (m) { minis.set(it.id, m); pc.pintar(); } }); }
        return minis.get(it.id);
      },
      estado() { return { tab: pc.tab, evo: pc.evo }; },
      ir(tab) { if (DIBUJO[tab] && tab !== pc.tab) { pc.tab = tab; pc.pintar(); } },
      // Hace lo que toca la acción; devuelve true si cambia algo que haya que guardar.
      accion(z) {
        if (z.tab) { pc.ir(z.tab); return true; }
        if (z.rango) { pc.evo.rango = z.rango; pc.pintar(); return true; }
        if (z.cat) { pc.evo.cat = z.cat; pc.pintar(); return true; }
        return false;
      },
      zona(uv) { return uv ? zona(pc, uv.x * W, (1 - uv.y) * H) : null; },
      sobre(uv) {
        if (pc.arrastre) return true;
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
      url() { return `/?tab=${pc.solo ? "wish" : PESTANAS.find((p) => p.id === pc.tab).app}&desde=habitacion`; },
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

// Para la versión de móvil de los monitores (lab/pantallas-movil.js): los mismos datos, cálculos y gráfica.
export const ordenPestanas = () => ORDEN;
export { totales, serie, ventana, cambio, tendencia, coste, fechaCorta, RANGOS, CATN, CATC, catDe, grafica, fmt, fmt0, pct };
