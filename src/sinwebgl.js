// Vista sin 3D: sale cuando el navegador no tiene WebGL y la habitación no puede cargar.
// Usa el mismo acceso a la cuenta (acceso.js) y enseña las piezas en una lista. Desde cada fila se puede poner
// el «Valor manual» y marcar «Usar ventas de eBay», con el mismo cambio que guarda la ficha de la habitación.
import { iniciarAcceso } from "./acceso.js";
import { supabase } from "./supabase.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fmt = (n) => (n == null || isNaN(n) ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }));
const hoyISO = () => new Date().toISOString().slice(0, 10);
const FUENTE = { guia: "Guía de precios", ebay: "Ventas de eBay", manual: "Puesto a mano" };

const carga = $("carga");
if (carga) carga.textContent = "Este navegador no puede mostrar la habitación 3D. Abriendo la vista sencilla…";

const estilo = document.createElement("style");
estilo.textContent = `
  #sinwebgl { position: fixed; inset: 0; z-index: 3; overflow: auto; padding: 18px; color: #EEF1F7; background: #070b14;
    font: 14px/1.4 system-ui, sans-serif; }
  #sinwebgl h2 { margin: 0 0 4px; font-size: 20px; }
  #sinwebgl .nota { color: #9fb0cf; margin: 0 0 12px; }
  #sinwebgl .barra { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
  #sinwebgl input[type=search] { flex: 1; min-width: 200px; }
  #sinwebgl input, #sinwebgl button { font: inherit; color: #EEF1F7; background: #0b1122; border: 1px solid rgba(255,255,255,.15);
    border-radius: 8px; padding: 6px 9px; }
  #sinwebgl button { cursor: pointer; }
  #sinwebgl table { width: 100%; border-collapse: collapse; }
  #sinwebgl th, #sinwebgl td { text-align: left; padding: 7px 8px; border-bottom: 1px solid rgba(255,255,255,.08); vertical-align: top; }
  #sinwebgl th { color: #9fb0cf; font-weight: 500; position: sticky; top: -18px; background: #070b14; }
  #sinwebgl td.num { white-space: nowrap; }
  #sinwebgl .edita { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  #sinwebgl .edita input[type=number] { width: 96px; }
  #sinwebgl .ok { color: #9be37a; } #sinwebgl .mal { color: #ff8a80; }
`;
document.head.appendChild(estilo);

const vista = document.createElement("div");
vista.id = "sinwebgl";
vista.hidden = true;
vista.innerHTML = `
  <h2>Mi colección (vista sin 3D)</h2>
  <p class="nota">Este navegador no puede mostrar la habitación 3D, así que aquí tienes tus piezas en una lista.</p>
  <div class="barra">
    <input type="search" id="swBuscar" placeholder="Buscar por nombre, set, código o nota" aria-label="Buscar">
    <span id="swCuenta"></span>
    <button type="button" id="swSalir">Salir de la cuenta</button>
  </div>
  <table>
    <thead><tr><th>Pieza</th><th>Set</th><th>Nota</th><th>Código</th><th>Valor</th><th>Fuente</th><th>Valor manual</th></tr></thead>
    <tbody id="swFilas"></tbody>
  </table>`;
document.body.appendChild(vista);

let piezas = [];

async function leerPiezas() {
  const { data, error } = await supabase.from("documents").select("id,data").eq("collection", "items").limit(5000);
  if (error) throw error;
  return data.map((r) => ({ id: r.id, ...(r.data || {}) }))
    .sort((a, b) => (b.value || 0) * (b.qty || 1) - (a.value || 0) * (a.qty || 1));
}

function pintar() {
  const q = $("swBuscar").value.trim().toLowerCase();
  const lista = piezas.filter((it) => !q || [it.name, it.set, it.code, it.grade, it.kind].join(" ").toLowerCase().includes(q));
  $("swCuenta").textContent = `${lista.length} de ${piezas.length} piezas`;
  $("swFilas").innerHTML = lista.map((it) => `
    <tr data-id="${esc(it.id)}">
      <td>${esc(it.name)}${(it.qty || 1) > 1 ? ` ×${it.qty}` : ""}</td>
      <td>${esc(it.set)}</td>
      <td>${esc(it.grade)}</td>
      <td>${esc(it.code)}</td>
      <td class="num">${fmt(it.value)}</td>
      <td>${esc(FUENTE[it.source] || it.source || "")}${it.valueDate ? `<br><small>${esc(it.valueDate)}</small>` : ""}</td>
      <td><div class="edita">
        <input type="number" step="0.01" min="0" aria-label="Valor manual" placeholder="${it.value ?? ""}">
        <label><input type="checkbox" ${it.source === "ebay" ? "checked" : ""}> Usar ventas de eBay</label>
        <button type="button" data-guardar>Guardar</button>
        <span class="msg"></span>
      </div></td>
    </tr>`).join("");
}

async function guardar(fila) {
  const it = piezas.find((p) => p.id === fila.dataset.id);
  const valor = fila.querySelector("input[type=number]"), ebay = fila.querySelector("input[type=checkbox]").checked;
  const msg = fila.querySelector(".msg");
  const v = parseFloat(valor.value);
  if (!it || isNaN(v)) { msg.className = "msg mal"; msg.textContent = "Escribe un valor"; return; }
  // El mismo cambio que hace la ficha de la habitación al guardar un valor manual.
  const hoy = hoyISO();
  const patch = { value: v, source: ebay ? "ebay" : "manual", sourceName: ebay ? `Ventas eBay: ${fmt(v)} (puesto a mano)` : "Valor puesto a mano",
    valueDate: hoy, history: [...(it.history || []).filter((p) => p.d !== hoy), { d: hoy, v }] };
  msg.className = "msg"; msg.textContent = "Guardando…";
  const { error } = await supabase.rpc("doc_merge", { p_collection: "items", p_id: it.id, p_patch: patch });
  if (error) { msg.className = "msg mal"; msg.textContent = "No se ha guardado: " + error.message; return; }
  Object.assign(it, patch);
  pintar();
  const nueva = $("swFilas").querySelector(`tr[data-id="${CSS.escape(it.id)}"] .msg`);
  if (nueva) { nueva.className = "msg ok"; nueva.textContent = "Guardado"; }
}

$("swBuscar").addEventListener("input", pintar);
$("swFilas").addEventListener("click", (e) => { const b = e.target.closest("[data-guardar]"); if (b) guardar(b.closest("tr")); });
$("swSalir").addEventListener("click", () => supabase.auth.signOut());

iniciarAcceso({
  alEntrar: async () => {
    if (carga) carga.textContent = "Leyendo tu colección…";
    try { piezas = await leerPiezas(); } catch (e) { if (carga) carga.textContent = "No se ha podido leer la colección: " + (e.message || e); return; }
    if (carga) carga.hidden = true;
    vista.hidden = false;
    pintar();
  },
  alSalir: () => location.reload(),
  demo: null,
});
