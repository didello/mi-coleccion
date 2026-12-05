// Laboratorio de la habitación 3D: los monitores en el móvil.
// En una pantalla estrecha la pantalla apaisada del ordenador se queda en un cuarto de su tamaño y no se lee.
// Al tocar un monitor, su contenido se abre a pantalla completa y en vertical: las mismas pestañas
// (Resumen, Ventas, Evolución, en el orden que tengas) más Objetivos, con los mismos datos y cálculos
// que lab/pantallas.js. En el ordenador no se usa: allí sigue la pantalla 3D.
import { ordenPestanas, PESTANAS, totales, serie, ventana, cambio, tendencia, coste, fechaCorta, RANGOS, CATN, CATC, catDe, grafica, fmt, fmt0, pct } from "./pantallas.js";

export const esMovil = () => matchMedia("(max-width: 700px)").matches;

const VERDE = "#9be37a", ROJO = "#ff8a80", GRIS = "#8d9bb8";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const signo = (n) => (n >= 0 ? "+" : "−");
const clase = (n) => (n == null ? "" : n >= 0 ? "pos" : "neg");

let raiz = null, est = null;   // est: { pc (del monitor izquierdo), D, tab, miniatura, alCambiar, abrirApp, nuevoObjetivo, volver }

// Abre la vista. tab: "objetivos" (monitor derecho) o la pestaña del izquierdo.
export function abrirMovil(opciones) {
  est = { ...opciones };
  if (!raiz) {
    raiz = document.createElement("section");
    raiz.id = "movilPc";
    raiz.setAttribute("aria-label", "Ordenador");
    document.body.append(raiz);
    raiz.addEventListener("click", alTocar);
    // Deslizar a los lados: pestaña de al lado.
    let p0 = null;
    raiz.addEventListener("pointerdown", (e) => { p0 = e.target.closest(".mp-chips") ? null : { x: e.clientX, y: e.clientY }; });
    raiz.addEventListener("pointerup", (e) => {
      if (!p0) return;
      const dx = e.clientX - p0.x, dy = e.clientY - p0.y;
      p0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) irPaso(dx < 0 ? 1 : -1);
    });
  }
  pintar();
  raiz.scrollTop = 0;
  requestAnimationFrame(() => raiz.classList.add("visible"));
}
export function cerrarMovil() {
  if (!raiz) return;
  raiz.classList.remove("visible");
  est = null;
}
export const movilAbierto = () => !!est;
export function repintarMovil() { if (est) pintar(); }

const pestanas = () => [...ordenPestanas(), "objetivos"];
const nombre = (id) => (id === "objetivos" ? "Objetivos" : PESTANAS.find((p) => p.id === id).nombre);
function ir(tab) {
  if (!est || tab === est.tab) return;
  est.tab = tab;
  if (tab !== "objetivos") { est.pc.ir(tab); est.alCambiar(); }
  pintar();
  raiz.scrollTop = 0;
  raiz.querySelector(".mp-tab.act")?.scrollIntoView({ inline: "center", block: "nearest" });
}
function irPaso(paso) { const l = pestanas(), i = l.indexOf(est.tab) + paso; if (i >= 0 && i < l.length) ir(l[i]); }

function alTocar(e) {
  const b = e.target.closest("[data-accion]");
  if (!b || !est) return;
  const [a, v] = b.dataset.accion.split(":");
  if (a === "tab") ir(v);
  else if (a === "volver") est.volver();
  else if (a === "abrir") est.abrirApp(est.tab === "objetivos" ? "/?tab=wish&desde=habitacion" : `/?tab=${PESTANAS.find((p) => p.id === est.tab).app}&desde=habitacion`);
  else if (a === "nuevo") est.nuevoObjetivo();
  else if (a === "rango") { est.pc.evo.rango = v; est.pc.pintar(); est.alCambiar(); pintar(); }
  else if (a === "cat") { est.pc.evo.cat = v; est.pc.pintar(); est.alCambiar(); pintar(); }
}

// --- Piezas de la vista ---
function cifra(titulo, valor, sub = "", cls = "", subCls = cls) {
  return `<div class="mp-cifra"><span>${esc(titulo)}</span><b class="${cls}">${esc(valor)}</b>${sub ? `<small class="${subCls}">${esc(sub)}</small>` : ""}</div>`;
}
function fila(it, arriba, abajo, derecha, derechaSub = "", cls = "") {
  return `<div class="mp-fila"><span class="mp-mini" data-mini="${esc(it.id)}" style="--c:${CATC[catDe(it)] || GRIS}"></span>
    <div class="mp-txt"><b>${esc(arriba)}</b><small>${esc(abajo)}</small></div>
    <div class="mp-der"><b class="${cls}">${esc(derecha)}</b>${derechaSub ? `<small class="${cls}">${esc(derechaSub)}</small>` : ""}</div></div>`;
}
const vacio = (a, b) => `<div class="mp-vacio"><b>${esc(a)}</b><span>${esc(b)}</span></div>`;
// Gráfica: un lienzo del ancho de la pantalla, dibujado con la misma función que el monitor.
let graficas = [];
function lienzo(series, fechas, alto = 190) { graficas.push({ series, fechas, alto }); return `<canvas class="mp-graf" data-g="${graficas.length - 1}" style="height:${alto}px"></canvas>`; }
const leyenda = (l) => `<div class="mp-ley">${l.map(([t, c, d]) => `<span><i style="--c:${c}" class="${d ? "disc" : ""}"></i>${esc(t)}</span>`).join("")}</div>`;

function resumen(D) {
  const its = D.items || [];
  if (!its.length) return vacio("Tu colección está vacía", "Añade piezas desde sus muebles");
  const t = totales(its), s = serie(its), c30 = cambio(s, 30), v = D.ventas || [], vend = v.reduce((a, i) => a + i.sold.price, 0);
  const by = {}; let tot = 0;
  for (const it of its) { if (it.value == null) continue; const k = catDe(it); by[k] = (by[k] || 0) + it.value * (it.qty || 1); tot += it.value * (it.qty || 1); }
  return `<h2>Tu colección <small>${t.pcs} pieza${t.pcs === 1 ? "" : "s"}</small></h2>
    <div class="mp-cifras">
      ${cifra("Valor de mercado", fmt0(t.val), c30 ? `${c30.d >= 0 ? "▲ +" : "▼ −"}${fmt0(Math.abs(c30.d))} en 30 días` : "", "", clase(c30 && c30.d))}
      ${cifra("Invertido", fmt0(t.inv))}
      ${cifra("Ganancia", signo(t.gan) + fmt0(Math.abs(t.gan)), t.base ? pct(t.gan / t.base) : "", clase(t.gan))}
      ${cifra("Vendido", fmt0(vend), `${v.length} venta${v.length === 1 ? "" : "s"} · ${(D.objetivos || []).length} objetivos`)}
    </div>
    <h3>Reparto por categoría</h3>
    ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, val]) => `<div class="mp-barra"><div><span>${esc(CATN[k])}</span><small>${fmt0(val)} · ${Math.round((val / tot) * 100)}%</small></div><i><b style="width:${Math.max(3, (100 * val) / tot)}%;background:${CATC[k]}"></b></i></div>`).join("")}
    <h3>Valor en el tiempo</h3>
    ${s.length ? lienzo([{ puntos: s.map((p) => p.invested), color: GRIS, discontinua: true }, { puntos: s.map((p) => p.value), color: VERDE, relleno: true }], s.map((p) => p.d)) + leyenda([["Valor de mercado", VERDE], ["Invertido", GRIS, true]]) : `<p class="mp-nota">Aún no hay historial de precios</p>`}`;
}

function ventas(D) {
  const l = [...(D.ventas || [])].sort((a, b) => (a.sold.d < b.sold.d ? 1 : -1));
  if (!l.length) return vacio("Aún no has vendido nada", "Las piezas vendidas aparecerán aquí");
  const total = l.reduce((a, i) => a + i.sold.price, 0), con = l.filter((i) => coste(i) != null);
  const cst = con.reduce((a, i) => a + coste(i), 0), gan = con.reduce((a, i) => a + i.sold.price, 0) - cst;
  const dias = [...new Set(l.map((i) => i.sold.d))].sort();
  let a = 0, b = 0; const pv = [0], pc = [0];
  for (const d of dias) { for (const i of l) if (i.sold.d === d) { a += i.sold.price; b += coste(i) || 0; } pv.push(a); pc.push(b); }
  return `<h2>Ventas <small>${l.length} venta${l.length === 1 ? "" : "s"}</small></h2>
    <div class="mp-cifras tres">
      ${cifra("Vendido", fmt(total))}${cifra("Coste", fmt(cst))}
      ${cifra("Ganancia", con.length ? signo(gan) + fmt(Math.abs(gan)) : "—", cst ? pct(gan / cst) : "", clase(gan))}
    </div>
    <h3>Acumulado</h3>
    ${lienzo([{ puntos: pc, color: ROJO, discontinua: true }, { puntos: pv, color: VERDE, relleno: true }], null, 170)}
    ${leyenda([["Vendido", VERDE], ["Coste", ROJO, true]])}
    <h3>Últimas ventas</h3>
    ${l.map((it) => { const c0 = coste(it), d = c0 == null ? null : it.sold.price - c0; return fila(it, it.name || "", [CATN[it.cat], fechaCorta(it.sold.d)].filter(Boolean).join(" · "), fmt(it.sold.price), d == null ? "" : signo(d) + fmt(Math.abs(d)), clase(d)); }).join("")}`;
}

function objetivos(D) {
  const l = [...(D.objetivos || [])].sort((a, b) => (b.added || "").localeCompare(a.added || ""));
  return `<h2>Mis objetivos <small>${l.length} en la lista</small></h2>
    <button type="button" class="mp-nuevo" data-accion="nuevo">+ Añadir objetivo</button>
    ${l.length ? l.map((w) => fila(w, w.name || "", [CATN[w.cat] || "Otro", w.grade || w.kind].filter(Boolean).join(" · "), w.target != null ? "≤ " + fmt(w.target) : "sin precio", "", w.target != null ? "pos" : "")).join("")
      : vacio("Aún no tienes objetivos", "Pulsa «+ Añadir objetivo» para apuntar lo que buscas")}`;
}

function evolucion(D) {
  const ctx = est.pc, todas = D.items || [];
  const cats = [...new Set(todas.map(catDe))].sort((a, b) => Object.keys(CATN).indexOf(a) - Object.keys(CATN).indexOf(b));
  if (ctx.evo.cat !== "todas" && !cats.includes(ctx.evo.cat)) ctx.evo.cat = "todas";
  const its = ctx.evo.cat === "todas" ? todas : todas.filter((it) => catDe(it) === ctx.evo.cat);
  const s = serie(its), rango = ctx.evo.rango, col = ctx.evo.cat === "todas" ? VERDE : CATC[ctx.evo.cat];
  const nomRango = RANGOS.find((r) => r[0] === rango)[1].toLowerCase();
  let h = `<h2>Evolución</h2>
    <div class="mp-chips">${RANGOS.map(([k, t]) => `<button type="button" data-accion="rango:${k}" class="${rango === k ? "act" : ""}">${t}</button>`).join("")}</div>
    <div class="mp-chips">${["todas", ...cats].map((k) => `<button type="button" data-accion="cat:${k}" class="${ctx.evo.cat === k ? "act" : ""}">${k === "todas" ? "Todas" : `<i style="--c:${CATC[k]}"></i>${esc(CATN[k])}`}</button>`).join("")}</div>`;
  if (!s.length) return h + vacio("Aún no hay historial de precios", "Se irá llenando con cada revisión de precios");
  const tt = totales(its);
  h += `<div class="mp-cifras">${cifra("Valor ahora", fmt0(tt.val), `Invertido ${fmt0(tt.inv)}`)}
    ${[[7, "Últimos 7 días"], [30, "Últimos 30 días"], ["all", `Desde el ${fechaCorta(s[0].d)}`]].map(([d, t]) => { const c = cambio(s, d); return cifra(t, c ? `${c.d >= 0 ? "▲ +" : "▼ −"}${fmt0(Math.abs(c.d))}` : "—", c && c.r != null ? pct(c.r) : "sin cambios", clase(c && c.d)); }).join("")}</div>`;
  const v = ventana(s, rango === "all" ? "all" : +rango);
  h += `<h3>Valor · ${nomRango}</h3>`;
  if (v.length) h += lienzo([{ puntos: v.map((p) => p.invested), color: GRIS, discontinua: true }, { puntos: v.map((p) => p.value), color: col, relleno: true }], v.map((p) => p.d)) + leyenda([["Valor de mercado", col], ["Invertido", GRIS, true]]);
  const dias = rango === "all" ? "all" : +rango;
  const mv = its.map((it) => ({ it, r: tendencia(it, dias) })).filter((m) => m.r != null && Math.abs(m.r) >= 0.0005).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 8);
  h += `<h3>Más se mueven · ${nomRango}</h3>`;
  h += mv.length ? mv.map(({ it, r }) => fila(it, it.name || "", [it.grade || it.kind, fmt0(it.value)].filter(Boolean).join(" · "), (r >= 0 ? "▲ " : "▼ ") + pct(r).replace(/^[+−]/, ""), "", clase(r))).join("") : `<p class="mp-nota">Sin cambios en este periodo</p>`;
  return h;
}
const VISTAS = { resumen, ventas, objetivos, evolucion };
const URLS = new WeakMap();   // miniatura (lienzo) → su imagen, para no convertirla en cada repintado

function pintar() {
  const D = est.D, tab = est.tab;
  graficas = [];
  raiz.innerHTML = `<header class="mp-cab">
      <button type="button" class="mp-volver" data-accion="volver">← Escritorio</button>
      <button type="button" class="mp-abrir" data-accion="abrir">Abrir en la app ↗</button>
      <nav class="mp-tabs" role="tablist">${pestanas().map((id) => `<button type="button" role="tab" aria-selected="${id === tab}" class="mp-tab ${id === tab ? "act" : ""}" data-accion="tab:${id}">${nombre(id)}</button>`).join("")}</nav>
    </header>
    <div class="mp-cuerpo">${VISTAS[tab](D)}</div>`;
  // Gráficas al ancho real (y nítidas en pantallas de alta densidad).
  raiz.querySelectorAll(".mp-graf").forEach((c) => {
    const g = graficas[+c.dataset.g], w = c.clientWidth, h = g.alto, r = devicePixelRatio || 1;
    c.width = w * r; c.height = h * r;
    const x = c.getContext("2d");
    x.setTransform(r, 0, 0, r, 0, 0);
    grafica(x, 64, 10, w - 76, h - 40, g.series, g.fechas);
  });
  // Miniaturas (las mismas que en la pantalla 3D): llegan cuando cargan.
  const porId = new Map([...(D.items || []), ...(D.ventas || []), ...(D.objetivos || [])].map((it) => [it.id, it]));
  raiz.querySelectorAll("[data-mini]").forEach((el) => {
    const it = porId.get(el.dataset.mini);
    if (!it || !est.miniatura) return;
    est.miniatura(it, D).then((c) => {
      if (!c || !el.isConnected) return;
      if (!URLS.has(c)) URLS.set(c, c.toDataURL());
      el.style.backgroundImage = `url(${URLS.get(c)})`; el.classList.add("con");
    });
  });
}
