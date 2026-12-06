// Los monitores de la habitación en el móvil.
// En una pantalla estrecha la pantalla apaisada del ordenador se queda en un cuarto de su tamaño y no se lee.
// Al tocar un monitor, su contenido se abre a pantalla completa y en vertical: las mismas pestañas
// (Resumen, Ventas, Evolución, en el orden que tengas) más Objetivos, con los mismos datos y cálculos
// que src/pantallas.js. En el ordenador no se usa: allí sigue la pantalla 3D.
import { productosTabla, filtrarTabla, NOTA_VENTAS, listaObjetivos, subObjetivo, refUrl, estadoPrecios, pullPct, listaColeccion, subtitulo, ganancia, ORDENES, ordenPestanas, PESTANAS, totales, serie, ventana, cambio, tendencia, coste, fechaCorta, RANGOS, CATN, CATC, catDe, grafica, fmt, fmt0, pct } from "./pantallas.js";

export const esMovil = () => matchMedia("(max-width: 700px)").matches;

const VERDE = "#9be37a", ROJO = "#ff8a80", GRIS = "#8d9bb8";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const signo = (n) => (n >= 0 ? "+" : "−");
const clase = (n) => (n == null ? "" : n >= 0 ? "pos" : "neg");

let confirmarVenta = null;   // venta con «¿Seguro?» abierto
let confirmarObj = null;     // objetivo con «¿Quitar?» abierto
let tablaSel = null;        // producto abierto en la Tabla (null: la lista)
let raiz = null, est = null;   // est: { pc (del monitor izquierdo), D, tab, miniatura, alCambiar, abrirFicha, nuevoObjetivo, volver }

// Abre la vista. tab: "objetivos" (monitor derecho) o la pestaña del izquierdo.
export function abrirMovil(opciones) {
  est = { ...opciones };
  if (!raiz) {
    raiz = document.createElement("section");
    raiz.id = "movilPc";
    raiz.setAttribute("aria-label", "Ordenador");
    document.body.append(raiz);
    raiz.addEventListener("click", alTocar);
    // Buscador de Colección: solo se repinta la lista, para no perder el teclado.
    raiz.addEventListener("input", (e) => {
      if (!e.target.matches(".mp-buscar input") || !est) return;
      est.pc.col.q = e.target.value; est.pc.col.pag = 0; est.pc.pintar(); est.alCambiar();
      const l = raiz.querySelector(".mp-lista"); if (l) { l.innerHTML = filasColeccion(est.D); minis(est.D, l); }
      const n = raiz.querySelector(".mp-cuantas"); if (n) n.textContent = cuantas(est.D);
    });
    // Buscador de la Tabla: igual, solo la lista.
    raiz.addEventListener("input", (e) => {
      if (!e.target.matches(".mp-tbuscar input") || !est) return;
      est.pcDer.col.q = e.target.value; est.pcDer.tbl.pag = 0; est.pcDer.pintar(); est.alCambiar();
      const l = raiz.querySelector(".mp-tlista"); if (l) { l.innerHTML = filasTabla(est.D); minis(est.D, l); }
      const b = raiz.querySelector(".mp-ttodos"); if (b) b.outerHTML = botonTodos(est.D);
    });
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

const pestanas = () => [...ordenPestanas(), "objetivos", "tabla"];
const nombre = (id) => (id === "objetivos" ? "Objetivos" : id === "tabla" ? "Tabla" : PESTANAS.find((p) => p.id === id).nombre);
function ir(tab) {
  if (!est || tab === est.tab) return;
  est.tab = tab;
  if (tab === "tabla" || tab === "objetivos") { est.pcDer.dtab = tab; est.pcDer.pintar(); est.alCambiar(); }
  else { est.pc.ir(tab); est.alCambiar(); }
  pintar();
  raiz.scrollTop = 0;
  raiz.querySelector(".mp-tab.act")?.scrollIntoView({ inline: "center", block: "nearest" });
}
function irPaso(paso) { const l = pestanas(), i = l.indexOf(est.tab) + paso; if (i >= 0 && i < l.length) ir(l[i]); }

function alTocar(e) {
  const b = e.target.closest("[data-accion]");
  if (!b || !est) return;
  const s = b.dataset.accion, i = s.indexOf(":"), a = i < 0 ? s : s.slice(0, i), v = i < 0 ? "" : s.slice(i + 1);
  if (a === "tab") ir(v);
  else if (a === "volver") est.volver();
  else if (a === "nuevo") est.nuevoObjetivo();
  else if (a === "rango") { est.pc.evo.rango = v; est.pc.pintar(); est.alCambiar(); pintar(); }
  else if (a === "cat") { est.pc.evo.cat = v; est.pc.pintar(); est.alCambiar(); pintar(); }
  else if (a === "colcat") { est.pc.col.cat = v; est.pc.col.pag = 0; est.pc.pintar(); est.alCambiar(); pintar(); }
  else if (a === "orden") { est.pc.col.orden = v; est.pc.pintar(); est.alCambiar(); pintar(); }
  else if (a === "ficha") est.abrirFicha && est.abrirFicha(v);
  else if (a === "pull") est.ajustePull && est.ajustePull();
  else if (a === "confirmar") { confirmarVenta = v; pintar(); }
  else if (a === "nodeshacer") { confirmarVenta = null; pintar(); }
  else if (a === "deshacer") { confirmarVenta = null; est.deshacerVenta && est.deshacerVenta(v); }
  else if (a === "wquitar") { confirmarObj = v; pintar(); }
  else if (a === "wno") { confirmarObj = null; pintar(); }
  else if (a === "tsel") { tablaSel = v; est.pcDer.tbl.sel = v; est.pcDer.pintar(); est.alCambiar(); pintar(); raiz.scrollTop = 0; }
  else if (a === "tvolver") { tablaSel = null; pintar(); raiz.scrollTop = 0; }
  else if (a === "tmarca") { const m = est.pcDer.tbl.marc, k = m.indexOf(v); if (k >= 0) m.splice(k, 1); else m.push(v); est.pcDer.pintar(); est.alCambiar(); pintarTablaLista(); }
  else if (a === "ttodos") { est.pcDer.accion({ ttodos: true }); est.alCambiar(); pintarTablaLista(); }
  else if (a === "texcel") est.descargarTabla && est.descargarTabla(est.pcDer.tbl.marc);
  else if (["ebay", "wref", "tengo", "wsi"].includes(a)) { if (a === "wsi") confirmarObj = null; est.objetivo && est.objetivo(a, v); }
}

// --- Piezas de la vista ---
function cifra(titulo, valor, sub = "", cls = "", subCls = cls) {
  return `<div class="mp-cifra"><span>${esc(titulo)}</span><b class="${cls}">${esc(valor)}</b>${sub ? `<small class="${subCls}">${esc(sub)}</small>` : ""}</div>`;
}
function fila(it, arriba, abajo, derecha, derechaSub = "", cls = "", subCls = cls) {
  return `<div class="mp-fila"><span class="mp-mini" data-mini="${esc(it.id)}" style="--c:${CATC[catDe(it)] || GRIS}"></span>
    <div class="mp-txt"><b>${esc(arriba)}</b><small>${esc(abajo)}</small></div>
    <div class="mp-der"><b class="${cls}">${esc(derecha)}</b>${derechaSub ? `<small class="${subCls}">${esc(derechaSub)}</small>` : ""}</div></div>`;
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
  const ep = estadoPrecios(D), np = its.filter((i) => i.paidMode === "pull").length;
  return `<h2>Tu colección <small>${t.pcs} pieza${t.pcs === 1 ? "" : "s"}</small></h2>
    <p class="mp-nota">${[ep.sinValor ? `${ep.sinValor} sin valorar` : "", ep.fiable != null ? `precio fiable en el ${ep.fiable}%` : "", ep.revisado ? `precios revisados el ${fechaCorta(ep.revisado)}` : "aún sin revisión de precios"].filter(Boolean).join(" · ")}</p>
    <div class="mp-cifras">
      ${cifra("Valor de mercado", fmt0(t.val), c30 ? `${c30.d >= 0 ? "▲ +" : "▼ −"}${fmt0(Math.abs(c30.d))} en 30 días` : "", "", clase(c30 && c30.d))}
      ${cifra("Invertido", fmt0(t.inv), ep.sinPagado ? `${ep.sinPagado} sin precio de compra` : "coste de compra")}
      ${cifra("Ganancia", signo(t.gan) + fmt0(Math.abs(t.gan)), t.base ? pct(t.gan / t.base) : "", clase(t.gan))}
      ${cifra("Vendido", fmt0(vend), `${v.length} venta${v.length === 1 ? "" : "s"} · ${(D.objetivos || []).length} objetivos`)}
    </div>
    <h3>Reparto por categoría</h3>
    ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, val]) => `<div class="mp-barra"><div><span>${esc(CATN[k])}</span><small>${fmt0(val)} · ${Math.round((val / tot) * 100)}%</small></div><i><b style="width:${Math.max(3, (100 * val) / tot)}%;background:${CATC[k]}"></b></i></div>`).join("")}
    <button type="button" class="mp-pull" data-accion="pull"><span>Cartas de sobre: coste al ${Math.round(pullPct(D) * 100)}% del raw${np ? ` · ${np} pieza${np > 1 ? "s" : ""}` : ""}</span><b>Cambiar</b></button>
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
    <h3>Todas las ventas</h3>
    ${l.map((it) => { const c0 = coste(it), d = c0 == null ? null : it.sold.price - c0, conf = confirmarVenta === it.id;
      return fila(it, it.name || "", [CATN[it.cat], (it.qty || 1) > 1 ? "×" + it.qty : "", fechaCorta(it.sold.d)].filter(Boolean).join(" · "), fmt(it.sold.price), d == null ? "sin coste" : signo(d) + fmt(Math.abs(d)), "", clase(d))
        + `<div class="mp-deshacer">${conf ? `<span>¿Vuelve a tu colección?</span><button type="button" data-accion="nodeshacer">No</button><button type="button" class="si" data-accion="deshacer:${esc(it.id)}">Sí, deshacer</button>` : `<button type="button" data-accion="confirmar:${esc(it.id)}">Deshacer venta</button>`}</div>`; }).join("")}
    ${l.length - con.length ? `<p class="mp-nota">${l.length - con.length} sin precio de compra: no cuenta${l.length - con.length === 1 ? "" : "n"} en la ganancia.</p>` : ""}`;
}

function objetivos(D) {
  const l = listaObjetivos(D);
  return `<h2>Mis objetivos <small>${l.length} en la lista</small></h2>
    <button type="button" class="mp-nuevo" data-accion="nuevo">+ Añadir objetivo</button>
    ${l.length ? l.map((w) => { const id = esc(w.id), conf = confirmarObj === w.id;
      return fila(w, w.name || "", subObjetivo(w), w.target != null ? "≤ " + fmt(w.target) : "sin precio", "", w.target != null ? "pos" : "")
        + `<div class="mp-deshacer mp-obj">${conf ? `<span>¿Quitar de tus objetivos?</span><button type="button" data-accion="wno">No</button><button type="button" class="si" data-accion="wsi:${id}">Sí, quitar</button>`
          : `<button type="button" data-accion="ebay:${id}">eBay ↗</button>${refUrl(w) ? `<button type="button" data-accion="wref:${id}">Ref ↗</button>` : ""}<button type="button" data-accion="tengo:${id}">Ya lo tengo</button><button type="button" data-accion="wquitar:${id}">Quitar</button>`}</div>`; }).join("")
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
  h += mv.length ? mv.map(({ it, r }) => `<button type="button" class="mp-boton-fila" data-accion="ficha:${esc(it.id)}">` + fila(it, it.name || "", [it.grade || it.kind, fmt0(it.value)].filter(Boolean).join(" · "), (r >= 0 ? "▲ " : "▼ ") + pct(r).replace(/^[+−]/, ""), "", clase(r)) + "</button>").join("") : `<p class="mp-nota">Sin cambios en este periodo</p>`;
  return h;
}
// Colección: buscador, orden y categoría; la lista entera (con el dedo se desplaza). Tocando una pieza, su ficha.
const cuantas = (D) => { const l = listaColeccion(D, est.pc.col); return `${l.length} pieza${l.length === 1 ? "" : "s"} · ${fmt0(l.reduce((a, it) => a + (it.value == null ? 0 : it.value * (it.qty || 1)), 0))}`; };
function filasColeccion(D) {
  const l = listaColeccion(D, est.pc.col);
  if (!l.length) return vacio("Ninguna pieza coincide", "Prueba con otra búsqueda o categoría");
  return l.map((it) => { const g = ganancia(it); return `<button type="button" class="mp-boton-fila" data-accion="ficha:${esc(it.id)}">${fila(it, it.name || "", subtitulo(it), it.value == null ? "Sin valor" : fmt(it.value * (it.qty || 1)), g == null ? "" : `${g >= 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(g))}`, "", clase(g))}</button>`; }).join("");
}
function coleccion(D) {
  const col = est.pc.col, todas = D.items || [];
  const cats = [...new Set(todas.map(catDe))].sort((a, b) => Object.keys(CATN).indexOf(a) - Object.keys(CATN).indexOf(b));
  if (col.cat !== "todas" && !cats.includes(col.cat)) col.cat = "todas";
  return `<h2>Colección <small class="mp-cuantas">${cuantas(D)}</small></h2>
    <label class="mp-buscar"><span aria-hidden="true">⌕</span><input type="search" placeholder="Buscar en tu colección…" value="${esc(col.q)}" autocomplete="off" enterkeyhint="search"></label>
    <div class="mp-chips">${ORDENES.map(([k, t]) => `<button type="button" data-accion="orden:${k}" class="${col.orden === k ? "act" : ""}">${t}</button>`).join("")}</div>
    <div class="mp-chips">${["todas", ...cats].map((k) => `<button type="button" data-accion="colcat:${k}" class="${col.cat === k ? "act" : ""}">${k === "todas" ? "Todas" : `<i style="--c:${CATC[k]}"></i>${esc(CATN[k])}`}</button>`).join("")}</div>
    <div class="mp-lista">${filasColeccion(D)}</div>`;
}
// Tabla: los productos con precio de la guía. Lista (casilla para el Excel) y, tocando uno, su detalle.
const filtrados = (D) => filtrarTabla(productosTabla(D), est.pcDer.col.q);
function botonTodos(D) {
  const l = filtrados(D), todos = l.length && l.every((p) => est.pcDer.tbl.marc.includes(p.k));
  return `<button type="button" class="mp-ttodos" data-accion="ttodos">${todos ? "Quitar marcas" : "Marcar todos"}</button>`;
}
function filasTabla(D) {
  const l = filtrados(D), m = est.pcDer.tbl.marc;
  if (!l.length) return vacio("Ningún producto coincide", "Prueba con otra búsqueda");
  return l.map((p) => `<div class="mp-tfila"><button type="button" class="mp-casilla ${m.includes(p.k) ? "si" : ""}" aria-pressed="${m.includes(p.k)}" aria-label="Marcar para el Excel" data-accion="tmarca:${esc(p.k)}"></button>
    <button type="button" class="mp-boton-fila" data-accion="tsel:${esc(p.k)}">${fila(p.it, p.nombre + (p.qty > 1 ? "  ×" + p.qty : ""), p.tipo, p.valor == null ? "—" : fmt(p.valor), p.gan == null ? "" : `${p.gan >= 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(p.gan))}`, "", clase(p.gan))}</button></div>`).join("");
}
function pintarTablaLista() {
  if (tablaSel) return pintar();
  const l = raiz.querySelector(".mp-tlista"); if (l) { l.innerHTML = filasTabla(est.D); minis(est.D, l); }
  const b = raiz.querySelector(".mp-ttodos"); if (b) b.outerHTML = botonTodos(est.D);
  const x = raiz.querySelector(".mp-texcel"); if (x) { const n = est.pcDer.tbl.marc.length; x.textContent = `Descargar Excel (${n})`; x.disabled = !n; }
}
function tabla(D) {
  const todos = productosTabla(D), n = est.pcDer.tbl.marc.length;
  if (!todos.length) return vacio("Ninguna pieza con precio de la guía", "Aquí salen las que la revisión diaria valora con PriceCharting");
  const p = tablaSel && todos.find((q) => q.k === tablaSel);
  if (!p) {
    tablaSel = null;
    return `<h2>Tabla <small>${todos.length} producto${todos.length === 1 ? "" : "s"} con precio de la guía</small></h2>
      <label class="mp-buscar mp-tbuscar"><span aria-hidden="true">⌕</span><input type="search" placeholder="Buscar producto…" value="${esc(est.pcDer.col.q)}" autocomplete="off" enterkeyhint="search"></label>
      <div class="mp-tbarra">${botonTodos(D)}<button type="button" class="mp-nuevo mp-texcel" data-accion="texcel"${n ? "" : " disabled"}>Descargar Excel (${n})</button></div>
      <div class="mp-tlista">${filasTabla(D)}</div>`;
  }
  const [tipo, nota] = p.tipo.split(" · ");
  return `<button type="button" class="mp-tvolver" data-accion="tvolver">‹ Volver a la lista</button>
    <p class="mp-nota">${esc([CATN[p.cat], p.set].filter(Boolean).join(" · "))}</p>
    <h2>${esc(p.nombre)}</h2>
    <div class="mp-cifras">
      ${cifra("Tipo", tipo, nota || (p.qty > 1 ? "×" + p.qty : ""))}
      ${cifra("Fecha de compra", p.compra ? fechaCorta(p.compra) + " " + p.compra.slice(0, 4) : "—", p.compraImportada ? "día en que se importó" : "día en que la añadiste")}
      ${cifra(p.sobre ? "Coste estimado" : "Pagado", p.pagado == null ? "—" : fmt(p.pagado), p.qty > 1 && p.pagadoTotal != null ? `${fmt(p.pagadoTotal)} por ×${p.qty}` : "por unidad")}
      ${cifra("Valor hoy", p.valor == null ? "—" : fmt(p.valor), p.gan == null ? "" : `${p.gan >= 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(p.gan))}${p.ganPct != null ? " · " + pct(p.ganPct) : ""}`, "", clase(p.gan))}
    </div>
    <h3>Últimas 10 ventas</h3>
    <p class="mp-nota">${esc(NOTA_VENTAS)}</p>
    ${p.ventas.length ? `<div class="mp-ventas">${p.ventas.map((v) => `<${v.u ? `a href="${esc(v.u)}" target="_blank" rel="noopener"` : "div"} class="mp-venta"><span>${esc(fechaCorta(v.d))} ${v.d.slice(2, 4)}</span><i>${esc(v.t || "—")}</i><b>${fmt(v.p)}</b>${v.u ? "<em>eBay ↗</em>" : ""}</${v.u ? "a" : "div"}>`).join("")}</div>` : `<p class="mp-nota">Aún no hay ventas guardadas</p>`}
    <h3>Precio por mes</h3>
    <p class="mp-nota">Guía: precio de PriceCharting a final de mes</p>
    <table class="mp-meses"><thead><tr><th>Mes</th><th>Guía</th><th>Media ventas</th><th>Nº</th></tr></thead><tbody>
      ${p.meses.map((m) => `<tr><td>${esc(m.nombre)}</td><td>${m.guia == null ? "—" : fmt0(m.guia)}</td><td>${m.media == null ? "—" : fmt0(m.media)}</td><td>${m.n || "—"}</td></tr>`).join("")}
    </tbody></table>`;
}
const VISTAS = { resumen, coleccion, ventas, objetivos, evolucion, tabla };
const URLS = new WeakMap();   // miniatura (lienzo) → su imagen, para no convertirla en cada repintado

function pintar() {
  const D = est.D, tab = est.tab;
  graficas = [];
  raiz.innerHTML = `<header class="mp-cab">
      <button type="button" class="mp-volver" data-accion="volver">← Escritorio</button>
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
  minis(D, raiz);
}
// Miniaturas (las mismas que en la pantalla 3D): llegan cuando cargan.
function minis(D, cont) {
  const porId = new Map([...(D.items || []), ...(D.ventas || []), ...(D.objetivos || [])].map((it) => [it.id, it]));
  cont.querySelectorAll("[data-mini]").forEach((el) => {
    const it = porId.get(el.dataset.mini);
    if (!it || !est.miniatura) return;
    est.miniatura(it, D).then((c) => {
      if (!c || !el.isConnected) return;
      if (!URLS.has(c)) URLS.set(c, c.toDataURL());
      el.style.backgroundImage = `url(${URLS.get(c)})`; el.classList.add("con");
    });
  });
}
