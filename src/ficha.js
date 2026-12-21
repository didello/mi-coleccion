// Ficha completa de una pieza dentro de la habitación.
// La pieza sale de su balda y se queda delante, en su propio visor 3D (se gira con el dedo o el ratón), con la
// habitación desenfocada detrás; a la derecha (en el móvil, abajo) un panel con todo lo de la ficha: valor,
// tendencia, precios de mercado, últimas ventas, población PSA, datos, vender, editar y borrar.
// Guarda en Supabase (update = doc_merge, delete, add = upsert) salvo con guardar = false (pruebas:
// solo en memoria).
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { supabase } from "./supabase.js";
import { ventasDe, enlaceVenta } from "./ventas-ebay.js";

// --- Formatos y reglas (los de la app) -------------------------------------------------------------------------
const CATS = { pokemon: "Pokémon", dragonball: "Dragon Ball", futbol: "Fútbol", arte: "Arte", videojuegos: "Videojuegos", vhs: "VHS", otro: "Otro" };
const CATC = { pokemon: "#f5c84b", dragonball: "#ff8a3d", futbol: "#4fd1a5", arte: "#c084fc", videojuegos: "#60a5fa", vhs: "#f472b6", otro: "#9fb0cf" };
const SRC = { guia: "Guía de precios", ebay: "Ventas eBay", manual: "Sin comparables", revisar: "Revisar versión" };
const fmt = (n) => (n == null || isNaN(n) ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }));
const fmt0 = (n) => (n == null || isNaN(n) ? "—" : "$" + Math.round(n).toLocaleString("en-US"));
const pct = (n) => (n == null || !isFinite(n) ? "" : (n >= 0 ? "+" : "−") + Math.abs(n * 100).toFixed(Math.abs(n) < 0.1 ? 1 : 0) + "%");
const nES = (n) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("es-ES"));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const dateES = (d) => (d ? new Date(d + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "");
const hoyLocal = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const hoyISO = () => new Date().toISOString().slice(0, 10);
const haceDias = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const isSealed = (it) => it.kind === "Sellado";
const isGame = (it) => it.cat === "videojuegos";
const esCarta = (it) => ["pokemon", "dragonball", "futbol"].includes(it.cat);   // Raw / PSA 9 / PSA 10 solo en cartas
const isGraded = (it) => it.kind === "Graded" && !!it.grade;
const plOf = (it) => (it.value == null || it.paid == null ? null : (it.value - it.paid) * (it.qty || 1));
const hist = (it) => (it.history || []).filter((p) => p.v != null).sort((a, b) => (a.d < b.d ? -1 : 1));
function mediaDesde(it, n) { const c = haceDias(n), h = hist(it).filter((p) => p.d > c); return h.length ? { v: h.reduce((a, p) => a + p.v, 0) / h.length, n: h.length } : null; }
function tendencia(it, n) { const h = hist(it).filter((p) => p.d > haceDias(n)); return h.length < 2 || !h[0].v ? null : h[h.length - 1].v / h[0].v - 1; }
function notaPartes(g) { const m = String(g || "").match(/^([A-Za-z]+)\s*([\d.]+)/); return m ? { grader: m[1].toUpperCase(), num: m[2] } : { grader: g || "", num: "" }; }
const esGuia = (u) => /^https:\/\/www\.(pricecharting|sportscardspro)\.com\/game\//.test(u || "");
function ventasEbay(it) {
  const q = [it.name, it.set, isGraded(it) && it.grade && !String(it.name).includes(it.grade) ? it.grade : ""].filter(Boolean).join(" ");
  return "https://www.ebay.com/sch/i.html?_nkw=" + encodeURIComponent(q) + "&LH_Sold=1&LH_Complete=1";
}
function pullPct(D) { const v = D.ajustes && D.ajustes.pullPct; return typeof v === "number" && v >= 0 && v <= 1 ? v : 0.5; }

// --- Guardar (como src/store.js) -------------------------------------------------------------------------------
async function actualizar(id, patch) { const { error } = await supabase.rpc("doc_merge", { p_collection: "items", p_id: id, p_patch: patch }); if (error) throw error; }
async function borrar(c, id) { const { error } = await supabase.from("documents").delete().eq("collection", c).eq("id", id); if (error) throw error; }
async function poner(c, id, data) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("sin-sesion");
  const { error } = await supabase.from("documents").upsert({ user_id: session.user.id, collection: c, id, data }, { onConflict: "user_id,collection,id" });
  if (error) throw error;
}
const nuevoId = () => { const abc = "abcdefghijklmnopqrstuvwxyz0123456789"; return Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => abc[b % abc.length]).join(""); };

// --- Gráfica de la tendencia (SVG con detalle al pasar el ratón o el dedo) ---------------------------------------
// linea: [{d, v}] (precio mensual de PriceCharting o el historial de la pieza); ventas: [{d, p, t, u}] (ventas reales).
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const MESL = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function pasoRedondo(r, n) { const raw = r / Math.max(1, n), mag = Math.pow(10, Math.floor(Math.log10(raw || 1))); for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * mag) return m * mag; return 10 * mag; }
function grafica(cont, linea, ventas, { mensual, color, etiqueta }) {
  const w = Math.max(280, Math.round(cont.clientWidth || 380)), h = 180, P = [12, 14, 24, 56];
  const T = (d) => +new Date(d + "T12:00:00");
  const ts = [...linea.map((p) => T(p.d)), ...ventas.map((s) => T(s.d))], t0 = Math.min(...ts), t1 = Math.max(...ts);
  const vs = [...linea.map((p) => p.v), ...ventas.map((s) => s.p)];
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (lo === hi) { lo *= 0.9; hi = hi * 1.1 || 1; }
  const st = pasoRedondo(hi - lo, 4);
  lo = Math.max(0, Math.floor((lo - (hi - lo) * 0.08) / st) * st); hi = Math.ceil((hi + (hi - lo) * 0.05) / st) * st;
  const x = (d) => (t1 === t0 ? P[3] + (w - P[1] - P[3]) / 2 : P[3] + ((T(d) - t0) / (t1 - t0)) * (w - P[1] - P[3]));
  const y = (v) => P[0] + (1 - (v - lo) / (hi - lo || 1)) * (h - P[0] - P[2]);
  let g = "";
  for (let v = lo; v <= hi + st / 2; v += st) g += `<line x1="${P[3]}" x2="${w - P[1]}" y1="${y(v)}" y2="${y(v)}" class="fg-gl"/><text x="${P[3] - 8}" y="${y(v) + 4}" text-anchor="end" class="fg-ax">${fmt0(v)}</text>`;
  // Fechas del eje: meses (con año) si abarca más de ~2 meses; si no, días.
  const dias = (t1 - t0) / 864e5;
  if (dias > 62) {
    const meses = []; for (let d = new Date(t0); d <= new Date(t1); d.setMonth(d.getMonth() + 1, 1)) meses.push(d.toISOString().slice(0, 7));
    const salto = Math.ceil(meses.length / 5);
    meses.forEach((m, i) => { const d = m + "-01"; if (i % salto || T(d) < t0) return; g += `<text x="${x(d)}" y="${h - 6}" text-anchor="middle" class="fg-ax">${MES[+m.slice(5) - 1]} ${m.slice(2, 4)}</text>`; });
  } else if (t1 > t0) {
    for (let k = 0; k <= 3; k++) { const t = new Date(t0 + ((t1 - t0) * k) / 3), d = t.toISOString().slice(0, 10); g += `<text x="${x(d)}" y="${h - 6}" text-anchor="${k === 0 ? "start" : k === 3 ? "end" : "middle"}" class="fg-ax">${t.getDate()} ${MES[t.getMonth()]}</text>`; }
  }
  const pts = linea.map((p) => `${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`);
  if (linea.length > 1) g += `<path d="M${pts.join(" L")} L${x(linea.at(-1).d)},${y(lo)} L${x(linea[0].d)},${y(lo)}Z" fill="${color}" opacity=".12"/><polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
  const geo = [];
  linea.forEach((p) => { g += `<circle cx="${x(p.d)}" cy="${y(p.v)}" r="2.6" fill="${color}"/>`; geo.push({ x: x(p.d), y: y(p.v), k: "m", d: p.d, v: p.v }); });
  ventas.forEach((s) => { g += `<circle cx="${x(s.d)}" cy="${y(s.p)}" r="4.3" fill="#34d26b" stroke="#0b1222" stroke-width="1.5"/>`; geo.push({ x: x(s.d), y: y(s.p), k: "s", d: s.d, v: s.p, t: s.t }); });
  // El detalle va en una franja fija encima de la gráfica (no flota sobre ella), y una línea vertical marca el punto.
  const AYUDA = `<span class="fg-tip-ayuda">Pasa el cursor o el dedo por la gráfica para ver cada precio.</span>`;
  cont.innerHTML = `<div class="fg-tip" aria-live="polite">${AYUDA}</div><div class="fg-plot"><svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Evolución del precio">${g}</svg><i class="fg-vl" hidden></i><i class="fg-aro" hidden></i></div>`;
  const plot = cont.querySelector(".fg-plot"), svg = cont.querySelector("svg"), aro = cont.querySelector(".fg-aro"), vl = cont.querySelector(".fg-vl"), tip = cont.querySelector(".fg-tip");
  const tendenciaEn = (d) => { // precio de la línea ese día (entre dos meses, la parte proporcional)
    if (!linea.length) return null; const t = T(d);
    if (t <= T(linea[0].d)) return linea[0].v;
    for (let i = 1; i < linea.length; i++) if (t <= T(linea[i].d)) { const a = linea[i - 1], b = linea[i], f = (t - T(a.d)) / (T(b.d) - T(a.d)); return a.v + (b.v - a.v) * f; }
    return linea.at(-1).v;
  };
  const quitar = () => { aro.hidden = vl.hidden = true; tip.innerHTML = AYUDA; };
  let temp = 0;
  cont.onpointerleave = quitar;
  cont.onpointerup = cont.onpointercancel = (e) => { if (e.pointerType !== "mouse") { clearTimeout(temp); temp = setTimeout(quitar, 1500); } };
  cont.onpointermove = cont.onpointerdown = (e) => {
    clearTimeout(temp);
    if (!geo.length) return;
    const r = svg.getBoundingClientRect(), br = plot.getBoundingClientRect(), sx = r.width / w, sy = r.height / h;
    const mx = (e.clientX - r.left) / sx, my = (e.clientY - r.top) / sy;
    let p = null, best = Infinity;
    for (const q of geo) { const dd = (q.x - mx) ** 2 + ((q.y - my) * 0.6) ** 2; if (dd < best) { best = dd; p = q; } }
    const px = r.left - br.left + p.x * sx, py = r.top - br.top + p.y * sy;
    const col = p.k === "s" ? "#34d26b" : color;
    aro.style.cssText = `left:${px}px;top:${py}px;border-color:${col}`;
    vl.style.cssText = `left:${px}px;top:${r.top - br.top + P[0] * sy}px;height:${(h - P[0] - P[2]) * sy}px;background:${col}`;
    if (p.k === "s") {
      const tv = mensual || etiqueta ? tendenciaEn(p.d) : null, dv = tv ? p.v - tv : null;
      tip.innerHTML = `<div class="fg-tip-l1"><i style="background:#34d26b"></i><b>Venta · ${esc(dateES(p.d))}</b><em>${fmt(p.v)}</em>${tv ? `<span class="${dv >= 0 ? "pos" : "neg"}">${dv >= 0 ? "+" : "−"}${pct(Math.abs(dv) / tv)} vs. tendencia (${fmt(tv)})</span>` : ""}</div>${p.t ? `<div class="fg-tt" title="${esc(p.t)}">${esc(p.t)}</div>` : ""}`;
    } else tip.innerHTML = `<div class="fg-tip-l1"><i style="background:${color}"></i><b>${mensual ? `PriceCharting · ${MESL[+p.d.slice(5, 7) - 1]} ${p.d.slice(0, 4)}` : esc(dateES(p.d))}</b><em>${fmt(p.v)}</em><span>${mensual ? "precio del mes" : etiqueta || "precio"}</span></div>`;
    aro.hidden = vl.hidden = false;
  };
}

// --- Contenido del panel ---------------------------------------------------------------------------------------
function panelHTML(it, D, est) {
  const q = it.qty || 1, pl = plOf(it), h = hist(it), md = D.media[it.id] || {}, m = md.market || {};
  const a7 = mediaDesde(it, 7), a30 = mediaDesde(it, 30), tr = tendencia(it, 30);
  const tags = [];
  if (it.grade) tags.push(`<span class="fg-tag fg-slab">${esc(it.grade)}</span>`);
  if (it.kind && it.kind !== "Graded") tags.push(`<span class="fg-tag">${esc(it.kind)}</span>`);
  if (q > 1) tags.push(`<span class="fg-tag">×${q}</span>`);
  if (it.paidMode === "pull") tags.push(`<span class="fg-tag" title="${esc(it.paidNote || "")}">De sobre/caja</span>`);
  if (it.serial) tags.push(`<span class="fg-tag">${esc(it.serial)}</span>`);
  const mediana = isSealed(it) && it.source === "guia" && /^Mediana de \d+ ventas/.test(it.sourceName || "");
  tags.push(`<span class="fg-tag">${mediana ? "Mediana de ventas" : SRC[it.source] || "Sin comparables"}</span>`);
  const trTxt = tr == null ? "Sin datos" : Math.abs(tr) < 0.01 ? "Estable" : tr > 0 ? "Al alza" : "A la baja";
  const nMed = (x) => (x ? `${x.n} precio${x.n > 1 ? "s" : ""}` : "sin precios");
  const miClave = isGame(it) ? (isSealed(it) ? "new" : it.kind === "Graded" ? "" : "loose") : isSealed(it) ? "sealed" : (() => { const g = notaPartes(it.grade); if (!it.grade) return "raw"; if (g.num === "10") return "psa10"; if (g.num === "9") return "psa9"; return ""; })();
  const mt = (k, l) => {
    const mia = miClave === k, propia = mia && m[k] == null && it.value != null && (it.source === "guia" || it.source === "ebay"), v = propia ? it.value : m[k];
    return `<div class="fg-stat${mia ? " me" : ""}"><div class="l">${l}${mia ? " · la tuya" : ""}</div><div class="v">${fmt(v)}</div><div class="s">${propia ? "tu referencia de precio" : v == null ? "sin ventas" : "mercado"}</div></div>`;
  };
  const mensual = it.source !== "ebay" && md.pc && (md.pc.monthly || []).length;   // con eBay, la gráfica es de eBay
  const ventas = it.lastSales;
  // Piezas valoradas con eBay: sus ventas apuntadas a mano (PriceCharting no tiene ventas de ellas).
  const ebay = it.source === "ebay", vEbay = ebay ? ventasDe(it) : [];
  const filaEbay = (s) => { const u = enlaceVenta(s), d = `<span class="sd">${esc(dateES(s.d))}</span><span class="st">${esc(s.t || "Venta sin título")}${s.o ? ` <em class="fg-oferta" title="Se aceptó una oferta: el precio real fue más bajo y eBay no lo enseña">· oferta aceptada</em>` : ""}</span><span class="sp">${fmt(s.p)}</span>`; return u ? `<a class="fg-venta" href="${esc(u)}" target="_blank" rel="noopener" title="Ver la venta en eBay">${d}</a>` : `<div class="fg-venta">${d}</div>`; };
  const ventasHTML = ebay ? (vEbay.length
      ? vEbay.slice(0, 5).map(filaEbay).join("") + `<div class="fg-msg">${vEbay.length} venta${vEbay.length > 1 ? "s" : ""} de eBay apuntada${vEbay.length > 1 ? "s" : ""} (precio sin envío)${vEbay.length > 5 ? "; en la gráfica salen todas" : ""}. <a href="${esc(ventasEbay(it))}" target="_blank" rel="noopener">Ver vendidos en eBay</a></div>`
      : `<div class="fg-msg">Todavía no hay ventas de eBay apuntadas para esta pieza.</div>`)
    : !ventas ? `<div class="fg-msg">${it.source === "guia" && it.ref ? "Aparecerán tras la próxima revisión de precios." : "No hay ventas de esta pieza en PriceCharting."}</div>`
    : !ventas.length ? `<div class="fg-msg">PriceCharting no tiene ventas recientes de esta pieza.</div>`
    : ventas.map((s) => { const d = `<span class="sd">${esc(dateES(s.d))}</span><span class="st">${esc(s.t || "Venta sin título")}</span><span class="sp">${fmt(s.p)}</span>`; return s.u ? `<a class="fg-venta" href="${esc(s.u)}" target="_blank" rel="noopener" title="Ver la venta en eBay">${d}</a>` : `<div class="fg-venta">${d}</div>`; }).join("");
  const pop = md.pop, g = notaPartes(it.grade);
  const popHTML = !isGraded(it) ? "" : !pop
    ? `<section><div class="fg-cab"><h3>Población PSA</h3><span class="fg-msg">sin datos todavía</span></div><div class="fg-msg">Todavía no hay datos de población para esta pieza.</div></section>`
    : `<section><div class="fg-cab"><h3>Población PSA</h3><span class="fg-msg">${esc(pop.src || "")} · ${esc(dateES(pop.d))}${pop.url ? ` · <a href="${esc(pop.url)}" target="_blank" rel="noopener">ver</a>` : ""}</span></div>
      <div class="fg-stats"><div class="fg-stat me"><div class="l">Con tu nota (${esc(g.num ? "PSA " + g.num : it.grade)})</div><div class="v">${nES(pop.mine)}</div><div class="s">la tuya es una</div></div>
      <div class="fg-stat"><div class="l">Con nota mayor</div><div class="v ${pop.higher ? "" : "pos"}">${nES(pop.higher)}</div><div class="s">${pop.higher ? "por encima" : "ninguna por encima"}</div></div>
      <div class="fg-stat"><div class="l">Total gradeadas</div><div class="v">${nES(pop.total)}</div><div class="s">${pop.total <= 10 ? "Muy escasa" : pop.total <= 100 ? "Escasa" : pop.total <= 1000 ? "Media" : "Muy común"}</div></div></div>
      <div class="fg-msg">${pop.total ? `El ${String(Math.round((pop.g10 / pop.total) * 1000) / 10).replace(".", ",")}% de las gradeadas saca PSA 10 (${nES(pop.g10)} de ${nES(pop.total)})` : ""}${pop.g9 != null ? ` · PSA 9: ${nES(pop.g9)}` : ""}${pop.allGraders ? ` · Todas las empresas: ${nES(pop.allGraders)}` : ""}.${pop.note ? " " + esc(pop.note) + "." : ""}</div></section>`;
  const pp = Math.round(pullPct(D) * 100);
  return `
    <div class="fg-kicker"><i style="background:${CATC[it.cat] || "#9fb0cf"}"></i>${esc([CATS[it.cat], it.set].filter(Boolean).join(" · "))}</div>
    <h2 class="fg-nombre">${esc(it.name)}</h2>
    <div class="fg-tags">${tags.join("")}</div>
    <div class="fg-valor"><div><div class="v">${it.value == null ? "Sin valor" : fmt(it.value * q)}</div><div class="u">${q > 1 ? `${fmt(it.value)} por unidad · ` : ""}${it.paidMode === "pull" ? (it.paid == null ? "coste de sobre: esperando precio raw" : "coste estimado (sobre/caja) " + fmt(it.paid * q)) : "pagado " + fmt(it.paid != null ? it.paid * q : null)}</div></div>${pl == null ? "" : `<span class="fg-pill ${pl >= 0 ? "up" : "down"}">${pl >= 0 ? "▲ +" : "▼ −"}${fmt(Math.abs(pl))}${it.paid ? " · " + pct(pl / (it.paid * q)) : ""}</span>`}</div>

    <section>
      <div class="fg-cab"><h3>Tendencia</h3>${tr == null ? `<span class="fg-pill flat">sin datos</span>` : `<span class="fg-pill ${Math.abs(tr) < 0.005 ? "flat" : tr > 0 ? "up" : "down"}">${tr > 0.005 ? "▲" : tr < -0.005 ? "▼" : "•"} ${pct(tr)} · 30 d</span>`}</div>
      ${mensual || h.length || vEbay.length ? `<div class="fg-graf" data-graf></div>${mensual ? `<div class="fg-ley"><span><i style="background:#f5c84b"></i>Precio mensual (PriceCharting)</span><span><i style="background:#34d26b"></i>Venta real</span></div>` : vEbay.length ? `<div class="fg-ley"><span><i style="background:#f5c84b"></i>Mediana de las últimas 10 ventas (eBay)</span><span><i style="background:#34d26b"></i>Venta en eBay</span></div>` : ""}` : `<div class="fg-msg">Aún no hay historial de precios para esta pieza.</div>`}
      <div class="fg-stats">
        <div class="fg-stat"><div class="l">Media 7 días</div><div class="v">${a7 ? fmt(a7.v) : "—"}</div><div class="s">${nMed(a7)}</div></div>
        <div class="fg-stat"><div class="l">Media 30 días</div><div class="v">${a30 ? fmt(a30.v) : "—"}</div><div class="s">${nMed(a30)}</div></div>
        <div class="fg-stat"><div class="l">Tendencia 30 d</div><div class="v ${tr == null ? "" : tr > 0 ? "pos" : tr < 0 ? "neg" : ""}">${trTxt}</div><div class="s">${tr == null ? "falta historial" : pct(tr)}</div></div>
      </div>
      ${h.length && h.length < 7 ? `<div class="fg-msg">El historial empezó el ${esc(dateES(h[0].d))}: las medias se completan con cada revisión diaria.</div>` : ""}
    </section>

    <section>
      <div class="fg-cab"><h3>Precios de mercado</h3><span class="fg-msg">${m.d ? `${esc(md.src || "")} · ${esc(dateES(m.d))}` : "sin referencia"}</span></div>
      <div class="fg-stats${!isGame(it) && ((isSealed(it) && !mediana) || (!isSealed(it) && !esCarta(it))) ? " uno" : ""}">${isGame(it) ? mt("loose", "Loose") + mt("cib", "Complete") + mt("new", "New") : isSealed(it) ? (mediana
          ? `<div class="fg-stat me"><div class="l">Sellado · la tuya</div><div class="v">${fmt(it.value)}</div><div class="s">${esc((it.sourceName.match(/^Mediana de \d+ ventas/) || [""])[0].toLowerCase())}</div></div><div class="fg-stat"><div class="l">Guía PriceCharting</div><div class="v">${fmt(m.sealed)}</div><div class="s">solo como referencia</div></div>`
          : mt("sealed", "Sellado")) : esCarta(it) ? mt("raw", "Raw") + mt("psa9", "PSA 9") + mt("psa10", "PSA 10")
        : `<div class="fg-stat me"><div class="l">Precio de referencia · la tuya</div><div class="v">${fmt(it.value)}</div><div class="s">${it.value == null ? "sin ventas todavía" : esc(it.sourceName || SRC[it.source] || "")}</div></div>`}</div>
      ${m.note ? `<div class="fg-msg">${esc(m.note)}</div>` : ""}
      ${isSealed(it) && !isGame(it) && ebay ? `<div class="fg-aviso">Precio puesto a mano con las <b>ventas cerradas de eBay</b>${it.valueDate ? ` (${esc(dateES(it.valueDate))})` : ""}: la mediana de las últimas ventas de cajas selladas, sin lotes ni cajas abiertas. PriceCharting no tiene ventas de esta caja; las de eBay salen abajo y en la gráfica.</div>` : ""}
      ${isSealed(it) && !isGame(it) && !ebay ? `<div class="fg-aviso">${mediana ? `Precio = ${esc(it.sourceName.replace(/ · (PriceCharting|SportsCardsPro)$/, ""))}.` : "Precio de la guía de PriceCharting: no hay ventas recientes suficientes para calcular la mediana."} En los sellados el precio es la <b>mediana de las últimas 10 ventas reales</b> de los últimos 30 días (eBay y TCGplayer, vía PriceCharting), sin lotes ni cajas abiertas; si hay menos de 3, las 5 últimas de 90 días. Así una venta suelta muy cara o muy barata no lo mueve.</div>` : ""}
      <h4>Últimas ventas${ebay ? " (eBay)" : ""}</h4>${ventasHTML}
    </section>
    ${popHTML}
    <!--fin-resumen-->

    <section>
      <h3>Datos</h3>
      <dl class="fg-datos">
        ${it.code ? `<dt>Código</dt><dd>${esc(it.code)}</dd>` : ""}
        ${it.cert ? `<dt>Certificado</dt><dd>${esc(it.cert)}</dd>` : ""}
        <dt>Precio unidad</dt><dd>${fmt(it.value)}</dd>
        <dt>Fuente</dt><dd>${esc(it.sourceName || SRC[it.source] || "")}${it.ref ? ` · <a href="${esc(it.ref)}" target="_blank" rel="noopener">ver referencia</a>` : ""}</dd>
        ${it.added ? `<dt>Añadida</dt><dd>${esc(dateES(it.added))}</dd>` : ""}
        ${it.updated ? `<dt>Revisado</dt><dd>${esc(dateES(it.updated))}</dd>` : ""}
      </dl>
      ${it.note ? `<p class="fg-nota">${esc(it.note)}</p>` : ""}
    </section>

    <section>
      <label class="fg-chk"><span><input type="checkbox" data-c="vendida"${est.vender ? " checked" : ""}> Vendida</span><small>Sale de tu colección y pasa a Ventas.</small></label>
      <div class="fg-form" data-vender${est.vender ? "" : " hidden"}>
        <label>Fecha de venta<input data-c="sfecha" type="date" max="${hoyLocal()}" value="${hoyLocal()}"></label>
        <label>${q > 1 ? "Importe total" : "Importe"} ($)<input data-c="simporte" type="number" step="0.01" min="0" inputmode="decimal"></label>
        ${q > 1 ? `<label>Cantidad vendida<input data-c="scant" type="number" min="1" max="${q}" value="${q}"></label>` : ""}
        <div class="fg-botones"><button type="button" class="fg-prim" data-a="vender">Mover a Ventas</button></div>
      </div>
    </section>

    <section>
      <h3>Editar</h3>
      <div class="fg-form">
        <label>Pagado (unidad)<input data-c="pagado" type="number" step="0.01" min="0" value="${it.paid ?? ""}"${it.paidMode === "pull" ? " disabled" : ""}></label>
        <label>Cantidad<input data-c="cant" type="number" min="1" value="${q}"></label>
        <label class="ancho fg-chk"><span><input type="checkbox" data-c="sobre"${it.paidMode === "pull" ? " checked" : ""}> Obtenida de sobres / caja</span><small>${it.paidMode === "pull" && it.paidNote ? esc(it.paidNote) : `El coste será el ${pp}% del precio raw del día en que se registre.`}</small></label>
        ${isGraded(it) ? `<label class="ancho">Nº de certificado<input data-c="cert" inputmode="numeric" value="${esc(it.cert || "")}" placeholder="sale en la etiqueta del slab"></label>` : ""}
        <label class="ancho">Valor manual (unidad)<input data-c="valor" type="number" step="0.01" min="0" value="${it.source === "guia" || it.source === "ebay" ? "" : (it.value ?? "")}" placeholder="${it.source === "guia" ? "se actualiza solo cada día" : it.source === "ebay" ? "precio de ventas eBay" : ""}"></label>
        <label class="ancho">Enlace de PriceCharting / SportsCardsPro<input data-c="ref" type="url" value="${esc(it.ref || "")}" placeholder="https://www.pricecharting.com/game/…"></label>
        ${it.priceNote && it.source !== "ebay" ? `<div class="ancho fg-aviso">${esc(it.priceNote)}</div>` : ""}
        <label class="ancho fg-chk"><span><input type="checkbox" data-c="ebay"${it.source === "ebay" ? " checked" : ""}> Usar ventas de eBay</span><small>Mira las ventas cerradas y escribe el precio en «Valor manual». La revisión diaria no lo cambia.</small><a data-c="ebaylink" href="${esc(ventasEbay(it))}" target="_blank" rel="noopener"${it.source === "ebay" ? "" : " hidden"}>Ver ventas en eBay</a></label>
        <div class="fg-botones ancho">
          <button type="button" class="fg-prim" data-a="guardar">Guardar cambios</button>
          ${est.borrar ? `<button type="button" class="fg-peligro" data-a="borrar-si">Sí, borrar</button><button type="button" data-a="borrar-no">No</button>` : `<button type="button" data-a="borrar">Borrar</button>`}
        </div>
      </div>
    </section>`;
}

// --- Abrir / cerrar --------------------------------------------------------------------------------------------
let abierta = null;
export const fichaAbierta = () => !!abierta;
export function cerrarFicha() { if (abierta) abierta.cerrar(); }

// Mediana de las últimas n ventas (como mucho) en cada fecha con ventas: [{d, v}] de la más vieja a la más nueva.
function medianaMovil(ventas, n = 10) {
  const asc = [...ventas].sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)), dias = [...new Set(asc.map((s) => s.d))];
  return dias.map((d) => {
    const v = asc.filter((s) => s.d <= d).slice(-n).map((s) => s.p).sort((a, b) => a - b), m = v.length >> 1;
    return { d, v: Math.round((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) * 100) / 100 };
  });
}

// Dibuja la gráfica de la ficha dentro de cont (si el panel tiene su hueco [data-graf]).
function pintarGrafica(cont, it, D) {
  const g = cont.querySelector("[data-graf]");
  if (g) {
    const md = D.media[it.id] || {}, mensual = it.source !== "ebay" && md.pc && (md.pc.monthly || []).length;
    let linea, ventas = [];
    if (mensual) {
      const ult = md.pc.monthly.at(-1)[0], desdeF = new Date(new Date(ult + "T12:00:00").setFullYear(new Date(ult + "T12:00:00").getFullYear() - 1)).toISOString().slice(0, 10);
      linea = md.pc.monthly.filter((p) => p[0] >= desdeF).map((p) => ({ d: p[0], v: p[1] }));
      ventas = (md.pc.sales || []).filter((s) => s.d >= desdeF);
    } else {
      linea = hist(it).map((p) => ({ d: p.d, v: p.v }));
      // Piezas con «Usar ventas de eBay»: en vez del precio de PriceCharting (no lo hay), la línea es la mediana de
      // las últimas 10 ventas de eBay en cada fecha con ventas (la misma regla con la que se pone su precio), y
      // encima las ventas de eBay apuntadas como puntos (último año).
      if (it.source === "ebay") {
        const desdeF = haceDias(365), todas = ventasDe(it);
        linea = medianaMovil(todas).filter((p) => p.d >= desdeF);
        ventas = todas.filter((s) => s.d >= desdeF).map((s) => ({ d: s.d, p: s.p, t: (s.t || "") + (s.o ? " · oferta aceptada (precio real más bajo)" : "") }));
      }
    }
    const tr = tendencia(it, 30), ebay = !mensual && it.source === "ebay";
    grafica(g, linea, ventas, { mensual: !!mensual, color: mensual || ebay ? "#f5c84b" : tr != null && tr < -0.005 ? "#ff8a80" : "#c6f36b", etiqueta: ebay ? "mediana de las últimas 10 ventas" : "" });
  }
}

// Solo la parte de arriba de la ficha (valor, tendencia con su gráfica, precios de mercado y últimas ventas), sin
// visor 3D ni botones: la abre la vista sin 3D (src/sinwebgl.js) para ver lo mismo que la ficha de la habitación.
export function abrirResumenFicha({ it, D, alCerrar }) {
  if (abierta) abierta.cerrar(true);
  document.getElementById("fichaG")?.remove();
  const raiz = document.createElement("div");
  raiz.id = "fichaG"; raiz.className = "dentro resumen";
  raiz.innerHTML = `<button type="button" class="fg-cerrar">✕ Volver a la lista</button><aside class="fg-panel" tabindex="-1"><div class="fg-cont"></div></aside>`;
  document.body.append(raiz);
  const cont = raiz.querySelector(".fg-cont");
  cont.innerHTML = panelHTML(it, { media: {}, ajustes: {}, ...D }, { vender: false, borrar: false }).split("<!--fin-resumen-->")[0];
  pintarGrafica(cont, it, { media: {}, ...D });
  const cerrar = () => { raiz.remove(); removeEventListener("keydown", tecla); alCerrar && alCerrar(); };
  const tecla = (e) => { if (e.key === "Escape") cerrar(); };
  addEventListener("keydown", tecla);
  raiz.querySelector(".fg-cerrar").addEventListener("click", cerrar);
  return { cerrar };
}

// it: la pieza; obj: su objeto 3D en la habitación; desde: su rectángulo en pantalla (para que salga de ahí);
// D: los datos (items, media, ventas); guardar: si se escribe en la base de datos.
// alCambiar(tipo): "editada" | "vendida" | "borrada" (la habitación vuelve a montar las piezas); alCerrar(): al cerrarse.
export function abrirFichaPieza({ it, obj, desde, D, guardar, alCambiar, alCerrar, aviso, salir, textoCerrar = "Volver a la balda" }) {
  if (abierta) abierta.cerrar(true);
  const raiz = document.createElement("div");
  raiz.id = "fichaG";
  raiz.innerHTML = `<div class="fg-visor"><canvas></canvas><div class="fg-pista">Arrastra para girarla · rueda o pellizco para acercarte</div></div>
    <button type="button" class="fg-cerrar">✕ ${esc(textoCerrar)}</button>
    <aside class="fg-panel" tabindex="-1"><div class="fg-asa"></div><div class="fg-cont"></div></aside>
    <div class="fg-toast" hidden></div>`;
  document.body.append(raiz);
  const visor = raiz.querySelector(".fg-visor"), lienzo = visor.querySelector("canvas"), panel = raiz.querySelector(".fg-panel"), cont = raiz.querySelector(".fg-cont"), toast = raiz.querySelector(".fg-toast");
  let tt = 0;
  const avisar = (t) => { toast.textContent = t; toast.hidden = false; clearTimeout(tt); tt = setTimeout(() => (toast.hidden = true), 3200); aviso && aviso(t); };

  // Visor 3D: una copia de la pieza (comparte geometrías y texturas), centrada, con la luz de estudio de la habitación.
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const escena = new THREE.Scene(), camara = new THREE.PerspectiveCamera(30, 1, 0.005, 50);
  new HDRLoader().load(import.meta.env.BASE_URL + "modelos/estudio.hdr", (hdr) => {
    const pm = new THREE.PMREMGenerator(renderer); escena.environment = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
  });
  escena.environmentIntensity = 0.9;   // la misma luz de estudio que en la habitación (src/coleccion.js)
  const sol = new THREE.DirectionalLight(0xffffff, 0.35); sol.position.set(1, 2, 3); escena.add(sol);
  const copia = obj.clone(true);
  copia.traverse((o) => { if (o.userData && o.userData.sombra) o.visible = false; });
  copia.position.set(0, 0, 0); copia.rotation.set(0, 0, 0); copia.scale.copy(obj.getWorldScale(new THREE.Vector3()));
  // Su giro en la balda se quita (de frente); solo cuenta lo que se ve, no la sombra de apoyo.
  const pivote = new THREE.Group(); pivote.add(copia); escena.add(pivote);
  const caja = new THREE.Box3().setFromObject(copia), centro = caja.getCenter(new THREE.Vector3()), tam = caja.getSize(new THREE.Vector3());
  copia.position.sub(centro);
  const radio = tam.length() / 2 || 0.1;
  const controles = new OrbitControls(camara, lienzo);
  controles.enablePan = false; controles.enableDamping = true; controles.dampingFactor = 0.08;
  controles.autoRotate = true; controles.autoRotateSpeed = 1.6;
  controles.minDistance = radio * 1.4; controles.maxDistance = radio * 6;
  controles.addEventListener("start", () => (controles.autoRotate = false));
  const encajar = () => {
    const r = visor.getBoundingClientRect(), wv = Math.max(1, r.width), hv = Math.max(1, r.height);
    renderer.setSize(wv, hv, false); camara.aspect = wv / hv; camara.updateProjectionMatrix();
    const f = THREE.MathUtils.degToRad(camara.fov) / 2, dist = (radio * 1.45) / Math.sin(Math.min(f, Math.atan(Math.tan(f) * camara.aspect)));
    return dist;
  };
  const d0 = encajar();
  camara.position.set(Math.sin(-0.45) * d0, radio * 0.25, Math.cos(-0.45) * d0); controles.target.set(0, 0, 0); controles.update();
  const alRedimensionar = () => encajar();
  addEventListener("resize", alRedimensionar);
  renderer.setAnimationLoop(() => { controles.update(); renderer.render(escena, camara); });

  // Entrada: la pieza sale de su sitio en la balda hacia el centro del visor; el panel entra desde su lado.
  requestAnimationFrame(() => {
    raiz.classList.add("dentro");
    if (desde && visor.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const r = visor.getBoundingClientRect(), cx = desde.x + desde.w / 2 - (r.left + r.width / 2), cy = desde.y + desde.h / 2 - (r.top + r.height / 2);
      const s = Math.max(0.12, Math.min(0.8, desde.h / (r.height * 0.7)));
      lienzo.animate([{ transform: `translate(${cx}px, ${cy}px) scale(${s})`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 650, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  });

  // Panel.
  const est = { vender: false, borrar: false };
  const pintar = () => {
    const sc = panel.scrollTop;
    cont.innerHTML = panelHTML(it, D, est);
    pintarGrafica(cont, it, D);
    panel.scrollTop = sc;
  };
  pintar();
  const campo = (c) => cont.querySelector(`[data-c="${c}"]`);
  cont.addEventListener("change", (e) => {
    const c = e.target.dataset.c;
    if (c === "sobre") campo("pagado").disabled = e.target.checked;
    if (c === "ebay") campo("ebaylink").hidden = !e.target.checked;
    if (c === "vendida") { est.vender = e.target.checked; cont.querySelector("[data-vender]").hidden = !est.vender; if (est.vender) campo("simporte").focus(); }
  });
  let ocupado = false;
  cont.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || ocupado) return;
    const a = b.dataset.a;
    if (a === "borrar") { est.borrar = true; pintar(); return; }
    if (a === "borrar-no") { est.borrar = false; pintar(); return; }
    ocupado = true;
    try {
      if (a === "borrar-si") {
        if (guardar) { await borrar("items", it.id); try { await borrar("media", it.id); } catch (_) {} }
        D.items.splice(D.items.indexOf(it), 1);
        avisar(guardar ? "Pieza borrada" : "Pieza borrada (prueba: no se ha guardado)");
        cerrar(); alCambiar && alCambiar("borrada");
        return;
      }
      if (a === "vender") {
        const d = campo("sfecha").value, precio = parseFloat(campo("simporte").value), qty = it.qty || 1, n = qty > 1 ? parseInt(campo("scant").value, 10) : 1;
        if (!d || d > hoyLocal()) { avisar("Indica la fecha de venta (no puede ser futura)"); campo("sfecha").focus(); return; }
        if (!(precio > 0)) { avisar("Indica el importe de la venta"); campo("simporte").focus(); return; }
        if (!(n >= 1 && n <= qty)) { avisar(`La cantidad vendida debe estar entre 1 y ${qty}`); campo("scant").focus(); return; }
        const sold = { d, price: precio };
        if (n < qty) { // venta parcial: las vendidas pasan a una pieza aparte y el resto sigue en la colección
          const { id: _id, heredada: _h, ...resto } = it, id = nuevoId(), nueva = { ...resto, qty: n, sold };
          if (guardar) { await poner("items", id, nueva); if (D.media[it.id]) try { await poner("media", id, D.media[it.id]); } catch (_) {} await actualizar(it.id, { qty: qty - n }); }
          it.qty = qty - n; (D.ventas || (D.ventas = [])).push({ id, ...nueva }); if (D.media[it.id]) D.media[id] = D.media[it.id];
          avisar(`Movida a Ventas: ${fmt(precio)}`); est.vender = false; pintar(); alCambiar && alCambiar("editada");
          return;
        }
        if (guardar) await actualizar(it.id, { sold });
        it.sold = sold; D.items.splice(D.items.indexOf(it), 1); (D.ventas || (D.ventas = [])).push(it);
        avisar(`Movida a Ventas: ${fmt(precio)}${guardar ? "" : " (prueba: no se ha guardado)"}`);
        cerrar(); alCambiar && alCambiar("vendida");
        return;
      }
      if (a === "guardar") {
        const pagado = parseFloat(campo("pagado").value), cant = parseInt(campo("cant").value, 10), vs = campo("valor").value, sobre = campo("sobre").checked, ebay = campo("ebay").checked;
        const patch = { qty: cant > 0 ? cant : 1 };
        if (sobre) { if (it.paidMode !== "pull") { patch.paidMode = "pull"; patch.paid = null; patch.paidNote = ""; } }
        else { patch.paid = isNaN(pagado) ? null : pagado; if (it.paidMode === "pull") { patch.paidMode = ""; patch.paidNote = ""; } }
        if (vs === "" && ebay && it.source !== "ebay") { avisar("Escribe en «Valor manual» el precio que veas en las ventas de eBay"); campo("valor").focus(); return; }
        if (vs !== "") {
          const v = parseFloat(vs);
          if (!isNaN(v)) { const hoy = hoyISO(); Object.assign(patch, { value: v, source: ebay ? "ebay" : "manual", sourceName: ebay ? `Ventas eBay: ${fmt(v)} (puesto a mano)` : "Valor puesto a mano", valueDate: hoy, history: [...(it.history || []).filter((p) => p.d !== hoy), { d: hoy, v }] }); }
        }
        const ce = campo("cert"); if (ce) { const c = ce.value.replace(/\s+/g, ""); if (c !== (it.cert || "")) patch.cert = c; }
        const ref = campo("ref").value.trim(), guia = esGuia(ref);
        let msg = "Cambios guardados";
        if (ref !== (it.ref || "")) { patch.ref = ref; if (it.priceNote) patch.priceNote = null; }
        if (vs === "" && !ebay) {
          if ((it.source === "manual" || it.source === "ebay") && guia) { patch.source = "manual"; patch.sourceName = "Pendiente de buscar referencia"; }
          else if (it.source === "ebay") { patch.source = "manual"; patch.sourceName = "Valor puesto a mano"; }
          else if (it.source === "guia" && !guia) { patch.source = "manual"; patch.sourceName = ref ? "Último precio de la guía (el enlace no es de PriceCharting ni SportsCardsPro)" : "Último precio de la guía (sin enlace)"; }
        }
        if (patch.sourceName === "Pendiente de buscar referencia") msg = "Guardado. El precio se actualizará en la próxima revisión diaria";
        else if (ref && !guia && patch.ref != null) msg = "Enlace guardado. Solo los de PriceCharting o SportsCardsPro actualizan el precio";
        if (guardar) await actualizar(it.id, patch);
        Object.assign(it, patch);
        if (it.priceNote === null) delete it.priceNote;
        avisar(guardar ? msg : msg + " (prueba: no se ha guardado)");
        pintar(); alCambiar && alCambiar("editada");
      }
    } catch (err) {
      console.error(err);
      avisar(a === "vender" ? "No se pudo guardar la venta. Inténtalo otra vez." : a === "borrar-si" ? "No se pudo borrar. Inténtalo otra vez." : "No se pudo guardar. Revisa los números e inténtalo otra vez.");
    } finally { ocupado = false; }
  });

  // En el móvil el panel es una hoja: el asa la sube o la baja.
  raiz.querySelector(".fg-asa").addEventListener("click", () => raiz.classList.toggle("hoja-arriba"));

  function cerrar(rapido) {
    if (!abierta) return;
    abierta = null;
    removeEventListener("resize", alRedimensionar);
    raiz.classList.remove("dentro");
    const fin = () => { renderer.setAnimationLoop(null); controles.dispose(); renderer.dispose(); raiz.remove(); };
    if (rapido) fin(); else setTimeout(fin, 320);
    alCerrar && alCerrar();
  }
  // Cerrar: lo decide la habitación (salir = un paso atrás en el historial, que acaba llamando a cerrar()).
  raiz.querySelector(".fg-cerrar").addEventListener("click", () => (salir ? salir() : cerrar()));
  abierta = { cerrar, it };
  setTimeout(() => panel.focus({ preventScroll: true }), 50);
  return abierta;
}
