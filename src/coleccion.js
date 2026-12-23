// La colección dentro de la habitación.
// Lee: con la sesión iniciada, las piezas de Supabase; sin sesión y en desarrollo,
// la copia de migracion/importar.json. Escribe dos cosas: los objetivos nuevos del monitor derecho (guardarObjetivo)
// y las piezas nuevas que se añaden desde su mueble (guardarPieza).
//   · Cartas (Pokémon, Dragon Ball, Fútbol): en su marco de la pared de ladrillo, en slab si están gradeadas.
//   · Sellado y «Varios»: en la vitrina, en su hueco («slot», 3 por balda como en la app), cada unidad por separado.
//   · Juegos: en el expositor de PlayStation (4 por balda), los de PS1 con su caja 3D.
// Las piezas usan los mismos modelos y dibujos que la app (src/slab3d.js, src/caja3d.js).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { supabase, catalogUrl } from "./supabase.js";
import { frontLabel, backLabel, cardFace, genericBack } from "./slab3d.js";
import { lomoBisagra, lomoApertura, traseraGenerica } from "./caja3d.js";

// --- Datos --------------------------------------------------------------------------------------------------
// Sin sesión devuelve null (la habitación enseña su pantalla de acceso); con demo = true (solo en desarrollo),
// la copia de prueba.
export async function leerColeccion(demo = false) {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    const { data, error } = await supabase.from("documents").select("id,collection,data").in("collection", ["items", "media", "wishlist", "meta"]).limit(5000);
    if (error) throw error;
    const items = [], media = {}, objetivos = [], meta = {};
    for (const r of data) {
      if (r.collection === "items") items.push({ id: r.id, ...(r.data || {}) });
      else if (r.collection === "wishlist") objetivos.push({ id: r.id, ...(r.data || {}) });
      else if (r.collection === "meta") meta[r.id] = r.data || {};
      else media[r.id] = r.data || {};
    }
    // Fotos de tus copias (carpeta privada): enlaces firmados de una hora.
    const fotos = new Map(), uid = session.user.id;
    const falta = [...new Set(items.map((i) => i.photo).filter(Boolean))];
    if (falta.length) {
      const { data: f } = await supabase.storage.from("fotos").createSignedUrls(falta.map((p) => `${uid}/${p}`), 3600);
      for (const r of f || []) if (r.signedUrl) fotos.set(r.path.slice(uid.length + 1), r.signedUrl);
    }
    heredarFicha(items);
    // meta/summary: fecha de la última revisión de precios; meta/settings: ajustes (coste de las cartas de sobre).
    return { origen: "sesion", items: items.filter((i) => !i.sold && !i.pending), ventas: items.filter((i) => i.sold), objetivos, media, resumen: meta.summary || null, ajustes: meta.settings || {}, foto: (f) => fotos.get(f) || "" };
  }
  if (!demo || !import.meta.env.DEV) return null;
  const plan = await (await fetch("/migracion/importar.json")).json();
  const items = [], media = {}, objetivos = [], meta = {};
  for (const d of plan.docs) {
    if (d.collection === "meta") meta[d.id] = d.data;
    if (d.collection === "items") items.push({ id: d.id, ...d.data });
    else if (d.collection === "wishlist") objetivos.push({ id: d.id, ...d.data });
    else if (d.collection === "media") media[d.id] = d.data;
  }
  heredarFicha(items);
  return { origen: "demo", items: items.filter((i) => !i.sold && !i.pending), ventas: items.filter((i) => i.sold), objetivos, media, resumen: meta.summary || null, ajustes: meta.settings || {}, foto: (f) => (f ? `/migracion/assets/${f}` : "") };
}

// --- Reglas de la app (copiadas de src/main.js, que no las exporta) ---------------------------------------
const CARDCATS = new Set(["pokemon", "dragonball", "futbol"]);
const isSealed = (it) => it.kind === "Sellado";
const isGraded = (it) => it.kind === "Graded" && !!it.grade;
const isVarios = (it) => it.cat !== "videojuegos" && (isSealed(it) || !CARDCATS.has(it.cat));
const CAB_TYPES = ["sellado", "arte", "vhs", "otro"];
const cabType = (it) => (isSealed(it) ? "sellado" : it.cat === "arte" ? "arte" : it.cat === "vhs" ? "vhs" : "otro");
const platOf = (it) => {
  const m = /\b(?:PS|PlayStation\s*)([1-5])\b|\b(PSP|PS\s?Vita|PSX|PSone)\b/i.exec([it.set, it.name, it.code].join(" "));
  if (!m) return "";
  if (m[1]) return "PS" + m[1];
  const x = m[2].toUpperCase().replace(/\s/g, "");
  return x === "PSX" || x === "PSONE" ? "PS1" : x === "PSVITA" ? "VITA" : x;
};
const RACK_GROUPS = [["PS5"], ["PS4"], ["PS3"], ["PS2"], ["PSP", "VITA"], ["PS1"]];
const MODELS_V = "17";
const modelo = (f) => `${import.meta.env.BASE_URL}modelos/${f}?v=${MODELS_V}`;
const MODELS3D = [
  { re: /juke[\s-]*box|game music collection/i, src: "gameboy-jukebox.glb" },
  // La de Espeon (Day) antes que la de Umbreon (Night): las dos dicen «UPC» y «30th».
  { re: /(?=.*(\bupc\b|ultra[\s-]*premium))(?=.*30th)(?=.*(espeon|\bday\b))/i, src: "upc-30th-espeon.glb" },
  { re: /(\bupc\b|ultra[\s-]*premium).*30th|30th.*(\bupc\b|ultra[\s-]*premium)/i, src: "upc-30th.glb" },
  { re: /(\bupc\b|ultra[\s-]*premium).*charizard|charizard.*(\bupc\b|ultra[\s-]*premium)/i, src: "upc-charizard.glb" },
  { re: /(elite[\s-]*trainer[\s-]*box|\betb\b).*30th|30th.*(elite[\s-]*trainer[\s-]*box|\betb\b)/i, src: "etb-30th.glb" },
  // Chaos Rising: la caja de la ETB 30th (misma forma y medidas) con sus caras (blender/etb-chaos-rising), como en la app.
  { re: /(elite[\s-]*trainer[\s-]*box|\betb\b).*chaos[\s-]*rising|chaos[\s-]*rising.*(elite[\s-]*trainer[\s-]*box|\betb\b)/i, src: "etb-chaos-rising.glb" },
  // Booster box de Dragon Ball Masters B32 (blender/booster-chromatic-ascension, la caja de la ETB con sus medidas reales:
  // 14 × 12,2 × 5,7 cm, de la ficha de Origin Gaming).
  { re: /chromatic[\s-]*ascension/i, src: "booster-chromatic-ascension.glb" },
];
const model3d = (it) => MODELS3D.find((m) => m.re.test(it.name || ""));
// Láminas colgadas en la pared de ladrillo (fuera de la vitrina): papel con su cara y su trasera (fotos del usuario
// enderezadas) dentro de su funda. Medidas en metros; pos = centro, sobre la cara de la pared (z = −2).
// La de Chicago: a la altura de la ventana, centrada en el hueco entre la esquina (x = −2) y la vitrina (x = −1,15).
const LAMINAS3D = [{ re: /minalima.*chicago|harrys*potter.*chicago/i, frente: "lamina-chicago-frente.jpg", trasera: "lamina-chicago-trasera.jpg", ancho: 0.305, alto: 0.406, pos: [-1.575, 1.575, -2] }];
export const colgada = (it) => LAMINAS3D.find((l) => l.re.test(it.name || ""));
const JUEGOS3D = [{ re: /fifa\s*(soccer\s*)?2004/i, id: "fifa-2004", titulo: "FIFA Soccer 2004", editora: "Electronic Arts", codigo: "SLUS-01578", upc: "014633146707" }];
const GDESC = { "10": "GEM MT", "9.5": "MINT+", "9": "MINT", "8.5": "NM-MT+", "8": "NM-MT", "7": "NM" };
function gradeParts(g) { const m = String(g || "").match(/^([A-Za-z]+)\s*([\d.]+)/); return m ? { grader: m[1].toUpperCase(), num: m[2] } : { grader: g || "", num: "" }; }

// Imagen de la pieza como en la app con «Imagen oficial»: la oficial (o su hoja de sprites) y, si no hay, tu foto.
function imagen(it, D) {
  const m = D.media[it.id] || {};
  if (m.official) return { url: catalogUrl(m.official) };
  if (m.sprite) return { sheet: catalogUrl(m.sprite.sheet), cell: m.sprite.cell, rot: !!m.sprite.rot };
  const f = it.photo && D.foto(it.photo);
  return f ? { url: f } : null;
}
// Lo único que escribe la habitación: un objetivo nuevo desde el monitor derecho. Mismo documento que el formulario
// de Objetivos de la app (src/main.js, «wSave») y misma forma de guardarlo que src/store.js (add → set).
// Devuelve el objetivo con su id; sin sesión, lanza un error.
// Con guardar = false (modo prueba) el objetivo solo se crea en memoria.
export async function guardarObjetivo(w, guardar = true) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session && guardar) throw new Error("sin-sesion");
  const id = nuevoId();
  const data = { name: w.name, cat: w.cat, kind: w.kind, grade: w.grade || "", target: w.target ?? null, ref: w.ref || "", added: new Date().toISOString().slice(0, 10) };
  if (!guardar) return { id, ...data };
  const { error } = await supabase.from("documents").upsert({ user_id: session.user.id, collection: "wishlist", id, data }, { onConflict: "user_id,collection,id" });
  if (error) throw error;
  return { id, ...data };
}

// Repetidas: las piezas del mismo producto (mismo modelo o nombre, mismo tipo y nota) comparten la ficha de mercado
// (valor, historial, fuente, referencia, expansión) de la gemela con valor más reciente; el precio de compra y la
// fecha son de cada una. Solo se rellena lo que falta y no se escribe nada en la base de datos.
const claveFicha = (it) => claveProducto(it) + "|" + (it.kind || "") + "|" + (it.grade || "");
const MERCADO = ["value", "history", "source", "sourceName", "ref"];
export function gemela(items, it, campo = "value") {
  const k = claveFicha(it);
  return items.filter((o) => o !== it && o[campo] != null && o[campo] !== "" && claveFicha(o) === k)
    .sort((a, b) => String(b.updated || b.added || "").localeCompare(String(a.updated || a.added || "")))[0] || null;
}
function heredarFicha(items) {
  for (const it of items) {
    if (it.sold) continue;
    if (!it.ref) { const r = gemela(items.filter((o) => !o.sold), it, "ref"); if (r) it.ref = r.ref; }
    if (it.value != null) continue;
    const g = gemela(items.filter((o) => !o.sold), it);
    if (!g) continue;
    for (const c of MERCADO) if (g[c] != null) it[c] = g[c];
    if (!it.set && g.set) it.set = g.set;
    it.heredada = g.id;
  }
}

// Pieza nueva desde su mueble («+ Añadir pieza aquí»): el mismo documento que el formulario «Añadir» de la app
// (src/main.js, «addSave»), guardado como src/store.js (add → set). Ocupa el primer hueco libre de su mueble.
// Con guardar = false (modo prueba) la pieza solo se crea en memoria.
export async function guardarPieza(p, guardar = true) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session && guardar) throw new Error("sin-sesion");
  const id = nuevoId(), hoy = new Date().toISOString().slice(0, 10);
  const data = { name: p.name, cat: p.cat, kind: p.kind, set: p.set || "", grade: p.grade || "", cert: p.cert || "", qty: Math.max(1, p.qty || 1),
    paid: p.paid ?? null, value: p.value ?? null, source: p.source || "manual",
    sourceName: p.sourceName || (p.value == null ? "Pendiente de buscar referencia" : "Valor puesto a mano"),
    ref: p.ref || "", history: p.history || (p.value == null ? [] : [{ d: hoy, v: p.value }]), added: hoy, updated: hoy };
  if (p.pull) { data.paidMode = "pull"; data.paid = null; }
  if (!guardar) return { id, ...data };
  const { error } = await supabase.from("documents").upsert({ user_id: session.user.id, collection: "items", id, data }, { onConflict: "user_id,collection,id" });
  if (error) throw error;
  return { id, ...data };
}
function nuevoId() { const abc = "abcdefghijklmnopqrstuvwxyz0123456789"; return Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => abc[b % abc.length]).join(""); }
// Dónde irá una pieza según su categoría y tipo (las mismas reglas que la app): para el formulario de la habitación.
export function destino(it) {
  if (it.cat === "videojuegos") return "expositor";
  if (isVarios(it)) return "vitrina";
  return "marco_" + it.cat;
}

// Miniatura de la pieza para las listas del ordenador (src/pantallas.js): su imagen entera (sin recortar)
// centrada en un lienzo cuadrado transparente. Se guarda por pieza; null si no hay imagen o no carga.
const miniaturas = new Map();
export function miniatura(it, D, lado = 160) {
  if (miniaturas.has(it.id)) return miniaturas.get(it.id);
  const src = imagen(it, D);
  const p = !src ? Promise.resolve(null) : new Promise((ok) => {
    const i = new Image(); i.crossOrigin = "anonymous";
    i.onerror = () => ok(null);
    i.onload = () => {
      let sx = 0, sy = 0, sw = i.naturalWidth, sh = i.naturalHeight;
      if (src.sheet) { sw /= 10; sh /= 10; sx = (+src.cell % 10) * sw; sy = Math.floor(+src.cell / 10) * sh; }
      const rot = !!(src.sheet && src.rot), w0 = rot ? sh : sw, h0 = rot ? sw : sh, s = Math.min(lado / w0, lado / h0);
      const c = document.createElement("canvas"); c.width = c.height = lado;
      const x = c.getContext("2d");
      x.translate(lado / 2, lado / 2);
      if (rot) x.rotate(Math.PI / 2);
      x.drawImage(i, sx, sy, sw, sh, (-sw * s) / 2, (-sh * s) / 2, sw * s, sh * s);
      ok(c);
    };
    i.src = src.sheet || src.url;
  });
  miniaturas.set(it.id, p);
  return p;
}
function slabData(it, D) {
  const g = gradeParts(it.grade), [n1, ...n2] = String(it.name || "").split(/\s+(?:–|-|\/\/)\s+/);
  const num = (() => { const c = String(it.code || "").trim(); if (!c) return ""; if (c.startsWith("#")) return c; const t = c.split(/\s+/).filter((s) => /\d/.test(s)); return t.length ? "#" + t[t.length - 1] : "#" + c; })();
  return {
    label: { grader: g.grader || "PSA", cert: it.cert || "", qr: it.cert && (g.grader || "PSA") === "PSA" ? `https://www.psacard.com/cert/${it.cert}` : it.cert,
      left: [it.set, n1, [n2.join(" – "), it.serial].filter(Boolean).join(" ")].map((t) => String(t || "").toUpperCase()),
      right: [num, GDESC[g.num] || "", g.num || it.grade || ""] },
    card: imagen(it, D),
    back: it.cat === "pokemon" ? modelo("dorso-pokemon.jpg") : it.cat === "dragonball" ? modelo("dorso-dragonball.jpg") : null,
  };
}

// Huecos como en la app: cada pieza guarda el suyo en «slot»; las que no lo tienen ocupan los primeros libres.
function slotLayout(list) {
  const pos = new Map(), taken = new Set();
  for (const it of list) { const s = it.slot; if (Number.isInteger(s) && s >= 0 && s < 500 && !taken.has(s)) { pos.set(it.id, s); taken.add(s); } }
  let f = 0;
  for (const it of list) if (!pos.has(it.id)) { while (taken.has(f)) f++; pos.set(it.id, f); taken.add(f); }
  return pos;
}

// --- Utilidades de three -----------------------------------------------------------------------------------
const gltf = new GLTFLoader();
const cacheModelos = new Map();
const cargarModelo = (url) => {
  if (!cacheModelos.has(url)) cacheModelos.set(url, gltf.loadAsync(url).then((g) => g.scene));
  return cacheModelos.get(url);
};
// Copia del modelo con materiales propios (para ponerle las caras de esta pieza).
async function copia(url) {
  const o = (await cargarModelo(url)).clone(true);
  o.traverse((m) => { if (m.isMesh) m.material = m.material.clone(); });
  return o;
}
const texCanvas = (c, flip = false) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = flip; t.anisotropy = 8; return t; };
const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin("anonymous");
const texUrl = (u, flip = false) => texLoader.loadAsync(u).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = flip; t.anisotropy = 8; return t; });
function vestir(o, caras) {
  o.traverse((m) => {
    if (!m.isMesh || !(m.material.name in caras)) return;
    const t = caras[m.material.name];
    if (!t) return;
    m.material.map = t;
    m.material.needsUpdate = true;
  });
}
// Caja del objeto ya girado, en sus propias coordenadas (sin la posición).
function medidas(o) { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); }
// Coloca o apoyado en y0, centrado en (x, z), según su caja actual.
function apoyar(o, x, y0, z) {
  const b = medidas(o), c = b.getCenter(new THREE.Vector3());
  o.position.x += x - c.x; o.position.z += z - c.z; o.position.y += y0 - b.min.y;
}

// Caja de un vacío del GLB («Ancla_*» para los huecos, «Zona_*» para los muebles), en coordenadas del mundo.
export function cajaVacio(raiz, nombre) {
  const e = raiz.getObjectByName(nombre);
  if (!e) return null;
  e.updateWorldMatrix(true, false);
  const c = new THREE.Vector3(), s = new THREE.Vector3();
  e.getWorldPosition(c); e.getWorldScale(s);
  s.set(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
  return new THREE.Box3(c.clone().sub(s), c.clone().add(s));
}
const ancla = (raiz, nombre) => cajaVacio(raiz, "Ancla_" + nombre);

// Mejor rejilla para n piezas de iw × ih en un hueco de w × h. Los marcos son grandes (95 × 55 cm) y un slab
// a tamaño real se pierde en ellos: las piezas crecen hasta el doble para llenarlos. A igual escala, menos filas.
function rejilla(n, w, h, iw, ih, hueco, max = 2) {
  let mejor = null;
  // Por número de filas, con las piezas repartidas por igual entre ellas (7 → 4 + 3, no 6 + 1).
  for (let filas = 1; filas <= n; filas++) {
    const cols = Math.ceil(n / filas);
    const s = Math.min(max, (w - hueco * (cols + 1)) / (cols * iw), (h - hueco * (filas + 1)) / (filas * ih));
    if (!mejor || s > mejor.s + 1e-6) mejor = { cols, filas, s };
  }
  return mejor;
}

// --- Montaje -----------------------------------------------------------------------------------------------
// Piezas montadas: { it, obj, mueble } por unidad. La habitación las usa para tocar y para las etiquetas.
let REG = [];
const registrar = (it, obj, mueble) => { obj.userData.pieza = it; REG.push({ it, obj, mueble }); };

export async function montarColeccion(escena, raiz, renderer, D, aviso = () => {}) {
  REG = [];
  // Luz de estudio para las piezas (la habitación trae la suya horneada y no la usa).
  // (Una sola vez: la colección se vuelve a montar al añadir una pieza.)
  if (!escena.userData.estudio) escena.userData.estudio = true;
  else return montarPiezas(escena, raiz, D, aviso);
  const pmrem = new THREE.PMREMGenerator(renderer);
  new HDRLoader().load(modelo("estudio.hdr"), (hdr) => { escena.environment = pmrem.fromEquirectangular(hdr).texture; hdr.dispose(); });
  escena.environmentIntensity = 0.9;
  return montarPiezas(escena, raiz, D, aviso);
}
async function montarPiezas(escena, raiz, D, aviso) {

  const grupo = new THREE.Group();
  grupo.name = "Coleccion";
  escena.add(grupo);
  const tareas = [];
  const items = D.items;

  // 1) Cartas en sus marcos (cada unidad por separado), de más a menos valor.
  for (const cat of ["pokemon", "dragonball", "futbol"]) {
    const caja = ancla(raiz, "Marco_" + cat);
    if (!caja) continue;
    const cartas = items.filter((i) => i.cat === cat && !isSealed(i)).sort((a, b) => (b.value || 0) * (b.qty || 1) - (a.value || 0) * (a.qty || 1));
    const unidades = cartas.flatMap((it) => Array.from({ length: Math.max(1, it.qty || 1) }, () => it));
    if (unidades.length) tareas.push(marco(grupo, caja, unidades, D, "marco_" + cat));
  }
  // 2) Vitrina: sellado y Varios.
  tareas.push(vitrina(grupo, raiz, items.filter((i) => isVarios(i) && !colgada(i)), D));
  // 2b) Láminas colgadas en la pared.
  for (const it of items) { const l = colgada(it); if (l) tareas.push(colgar(grupo, it, l)); }
  // 3) Expositor: juegos.
  tareas.push(expositor(grupo, raiz, items.filter((i) => i.cat === "videojuegos"), D));
  await Promise.all(tareas);
  aviso();
  return { grupo, piezas: REG };
}

// Lámina colgada: el papel (2 mm) con su cara delante y la trasera detrás, la funda de plástico con un brillo suave
// y una sombra difusa sobre el ladrillo, un poco por debajo (la luz de la habitación viene de arriba).
async function colgar(grupo, it, l) {
  const [fr, tr] = await Promise.all([texUrl(modelo(l.frente), true), texUrl(modelo(l.trasera), true)]);
  const canto = new THREE.MeshStandardMaterial({ color: 0xefe9dc, roughness: 0.85 });
  const papel = new THREE.Mesh(new THREE.BoxGeometry(l.ancho, l.alto, 0.002), [canto, canto, canto, canto,
    new THREE.MeshStandardMaterial({ map: fr, roughness: 0.6 }), new THREE.MeshStandardMaterial({ map: tr, roughness: 0.7 })]);
  const funda = new THREE.Mesh(new THREE.PlaneGeometry(l.ancho + 0.012, l.alto + 0.012),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12, depthWrite: false }));
  funda.position.z = 0.0016;
  const c = document.createElement("canvas"); c.width = 256; c.height = 320;
  const x = c.getContext("2d"); x.filter = "blur(16px)"; x.fillStyle = "rgba(0,0,0,.55)"; x.fillRect(40, 40, 176, 240);
  const st = new THREE.CanvasTexture(c); st.colorSpace = THREE.SRGBColorSpace;
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(l.ancho * 256 / 176, l.alto * 320 / 240), new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, toneMapped: false }));
  sombra.position.set(0.006, -0.014, -0.0035);
  sombra.userData.sombra = true;   // la ficha (src/ficha.js) no la lleva al visor
  const g = new THREE.Group();
  g.add(sombra, papel, funda);
  g.position.set(l.pos[0], l.pos[1], l.pos[2] + 0.0045);
  grupo.add(g);
  registrar(it, g, "lamina");
}

// Slab (gradeada) o carta suelta, mirando a +z, con el centro en el origen.
const SLAB = modelo("slab.glb");
async function pieza(it, D) {
  if (isGraded(it)) {
    const o = await copia(SLAB);
    const d = slabData(it, D);
    vestir(o, {
      Etiqueta: texCanvas(frontLabel(d.label)),
      EtiquetaTrasera: texCanvas(backLabel(d.label)),
      Carta: texCanvas(await cardFace(d.card)),
      CartaTrasera: d.back ? await texUrl(d.back) : texCanvas(genericBack(it.cat === "futbol" ? "Fútbol" : "Carta")),
    });
    const p = new THREE.Group(); p.add(o);
    const c = medidas(o).getCenter(new THREE.Vector3()); o.position.sub(c);
    return p;
  }
  // Carta suelta: 63 × 88 mm, con su imagen delante y el dorso detrás.
  const W = 0.063, H = 0.088, p = new THREE.Group();
  const cara = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: texCanvas(await cardFace(imagen(it, D)), true), roughness: 0.35 }));
  cara.position.z = 0.0004;
  const dorsoUrl = it.cat === "pokemon" ? modelo("dorso-pokemon.jpg") : it.cat === "dragonball" ? modelo("dorso-dragonball.jpg") : null;
  const dorso = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: dorsoUrl ? await texUrl(dorsoUrl, true) : texCanvas(genericBack("Carta"), true), roughness: 0.5 }));
  dorso.rotation.y = Math.PI; dorso.position.z = -0.0004;
  p.add(cara, dorso);
  return p;
}

async function marco(grupo, caja, unidades, D, mueble) {
  const piezas = await Promise.all(unidades.map((it) => pieza(it, D).catch((e) => { console.error(it.name, e); return null; })));
  const ok = piezas.filter(Boolean), its = unidades.filter((_, k) => piezas[k]);
  if (!ok.length) return;
  // Todas a la escala del slab, si hay alguno (las sueltas son más pequeñas y quedan centradas en su celda).
  const tam = ok.map((p) => medidas(p).getSize(new THREE.Vector3()));
  const iw = Math.max(...tam.map((t) => t.x)), ih = Math.max(...tam.map((t) => t.y));
  const w = caja.max.x - caja.min.x, h = caja.max.y - caja.min.y;
  const r = rejilla(ok.length, w, h, iw, ih, 0.03);
  const pasoX = (w - r.cols * iw * r.s) / (r.cols + 1), pasoY = (h - r.filas * ih * r.s) / (r.filas + 1);
  ok.forEach((p, k) => {
    const f = Math.floor(k / r.cols), c = k % r.cols;
    // La última fila, centrada.
    const enFila = Math.min(r.cols, ok.length - f * r.cols), desp = ((r.cols - enFila) * (iw * r.s + pasoX)) / 2;
    p.scale.setScalar(r.s);
    const t = tam[k];
    p.position.set(
      caja.min.x + desp + pasoX + c * (iw * r.s + pasoX) + (iw * r.s) / 2,
      caja.max.y - pasoY - f * (ih * r.s + pasoY) - (ih * r.s) / 2,
      caja.max.z + (t.z * r.s) / 2 + 0.003,
    );
    grupo.add(p);
    registrar(its[k], p, mueble);
  });
}

// Pieza de la vitrina, de frente (+z) y apoyada en y=0: modelo 3D o, si no hay, su imagen de pie.
async function pieza3d(it, D) {
  const m = model3d(it);
  if (m) {
    return copia(modelo(m.src));
  }
  // Sin imagen (ni oficial ni foto tuya): papel con el título, como el hueco de la app.
  const img = imagen(it, D);
  const c = img ? await cardFace(img, 700, 900, 0) : sinImagen(it.name || "");
  const alto = it.cat === "arte" ? 0.32 : 0.22, ancho = alto * (c.width / c.height);
  const g = new THREE.Group();
  const cuadro = new THREE.Mesh(new THREE.BoxGeometry(ancho + 0.02, alto + 0.02, 0.012), new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 0.6 }));
  const lam = new THREE.Mesh(new THREE.PlaneGeometry(ancho, alto), new THREE.MeshStandardMaterial({ map: texCanvas(c, true), roughness: 0.55 }));
  lam.position.z = 0.0062;
  g.add(cuadro, lam);
  g.position.y = (alto + 0.02) / 2;
  const p = new THREE.Group(); p.add(g);
  g.rotation.x = -0.08; // apoyada en el fondo
  return p;
}

function sinImagen(titulo) {
  const c = document.createElement("canvas"); c.width = 700; c.height = 900;
  const x = c.getContext("2d");
  x.fillStyle = "#efe9dd"; x.fillRect(0, 0, 700, 900);
  x.strokeStyle = "rgba(60,50,40,.25)"; x.lineWidth = 6; x.strokeRect(40, 40, 620, 820);
  x.fillStyle = "#4a4036"; x.font = "600 44px Figtree, Arial, sans-serif"; x.textAlign = "center";
  const palabras = titulo.split(/\s+/), lineas = [];
  for (const p of palabras) { const l = lineas.length ? lineas[lineas.length - 1] + " " + p : p; if (lineas.length && x.measureText(l).width < 520) lineas[lineas.length - 1] = l; else lineas.push(p); }
  lineas.forEach((l, i) => x.fillText(l, 350, 450 - (lineas.length - 1) * 28 + i * 56));
  return c;
}

// Regla de los repetidos: las unidades del mismo producto (la misma pieza con cantidad > 1, o varias piezas con el
// mismo modelo 3D o el mismo nombre) se apilan de dos en dos: 1.ª y 2.ª en un hueco, una encima de otra; la 3.ª pasa
// al siguiente hueco libre y la 4.ª encima, y así sucesivamente. Todas salen del mismo tamaño.
const claveProducto = (it) => (model3d(it) || {}).src || "nombre:" + (it.name || "").trim().toLowerCase();
async function vitrina(grupo, raiz, lista, D) {
  const niveles = [0, 1, 2, 3].map((k) => ancla(raiz, "Vitrina_" + k)).filter(Boolean);
  if (!niveles.length || !lista.length) return;
  const COLS = 3, POR_HUECO = 2, ti = (it) => CAB_TYPES.indexOf(cabType(it));
  // Productos: cada uno con todas sus unidades (de una o de varias piezas).
  const productos = new Map();
  // (Las más antiguas primero: la primera que compraste queda abajo del montón.)
  for (const it of [...lista].sort((a, b) => ti(a) - ti(b) || String(a.added || "").localeCompare(String(b.added || "")))) {
    const k = claveProducto(it);
    if (!productos.has(k)) productos.set(k, { clave: k, items: [], unidades: [] });
    const p = productos.get(k);
    p.items.push(it);
    for (let u = 0; u < Math.max(1, it.qty || 1); u++) p.unidades.push(it);
  }
  // Hueco del producto: el de su primera pieza (la de hueco más bajo); los siguientes, los primeros libres detrás.
  const lista1 = [...productos.values()].map((p) => {
    const conHueco = p.items.filter((i) => Number.isInteger(i.slot)).sort((a, b) => a.slot - b.slot);
    return { ...(conHueco[0] || p.items[0]), id: p.clave };
  });
  const pos = slotLayout(lista1), ocupado = new Set(pos.values());
  const huecos = [];
  VIT = { productos, pos, niveles, COLS, ocupante: new Map() };
  for (const p of productos.values()) {
    const n = Math.ceil(p.unidades.length / POR_HUECO);
    let s = pos.get(p.clave);
    for (let h = 0; h < n; h++) {
      if (h > 0) { let f = s + 1; while (ocupado.has(f)) f++; s = f; ocupado.add(s); }
      huecos.push({ p, s, unidades: p.unidades.slice(h * POR_HUECO, (h + 1) * POR_HUECO) });
      VIT.ocupante.set(s, p.clave);
    }
  }
  // 1) Modelos de cada hueco y la escala a la que cabrían (apilados).
  const colocados = (await Promise.all(huecos.map(async (h) => {
    const balda = Math.floor(h.s / COLS), col = h.s % COLS;
    const nivel = niveles[niveles.length - 1 - balda]; // el hueco 0 está arriba, como en la app
    if (!nivel) { console.warn("No cabe en la vitrina:", h.p.items[0].name); return null; }
    const objs = (await Promise.all(h.unidades.map((it) => pieza3d(it, D).then((o) => ({ it, o })).catch((e) => { console.error(it.name, e); return null; })))).filter(Boolean);
    if (!objs.length) return null;
    // Cada producto, a la medida de un hueco (sin crecer aunque el de al lado esté libre).
    const anchoHueco = (nivel.max.x - nivel.min.x) / COLS;
    const t = medidas(objs[0].o).getSize(new THREE.Vector3());
    const ancho = anchoHueco, alto = nivel.max.y - nivel.min.y - 0.015;
    const cabe = Math.min(1, (ancho * 0.95) / t.x, alto / (t.y * objs.length));
    return { clave: h.p.clave, s: h.s, nivel, col, objs, anchoHueco, ancho, t, cabe };
  }))).filter(Boolean);
  // 2) Mismo producto, mismo tamaño en todos sus huecos (el del hueco con menos sitio).
  const escala = new Map();
  for (const c of colocados) escala.set(c.clave, Math.min(escala.get(c.clave) ?? 1, c.cabe));
  // 3) Cada pieza con su pequeño giro, apoyada en la balda y con la trasera a la misma distancia del fondo (FONDO).
  const FONDO = 0.02, porNivel = new Map();
  for (const c of colocados) {
    const { clave, s, nivel, col, objs, anchoHueco, ancho, t } = c, s1 = escala.get(clave);
    const xc = nivel.min.x + col * anchoHueco + ancho / 2;
    objs.forEach(({ it, o }, k) => {
      o.scale.multiplyScalar(s1);
      o.rotation.y = objs.length > 1 ? (k % 2 ? 0.05 : -0.04) : -0.12;
      apoyar(o, xc, nivel.min.y + k * t.y * s1, 0);
      o.position.z += nivel.min.z + FONDO - medidas(o).min.z;
      o.userData.hueco = s; o.userData.clave = clave;
      grupo.add(o);
      registrar(it, o, "vitrina");
    });
    if (!porNivel.has(nivel)) porNivel.set(nivel, []);
    porNivel.get(nivel).push(c);
  }
  // 4) En cada balda, el mismo espacio entre los productos (montones) y hasta los laterales, en su orden. Un hueco
  // vacío sigue guardando su sitio (cuenta como un producto del ancho medio de la balda): nadie se corre hacia él.
  for (const [nivel, cs] of porNivel) {
    const cols = Array.from({ length: COLS }, (_, k) => cs.find((c) => c.col === k) || null);
    const cajas = cols.map((c) => c && c.objs.reduce((b, { o }) => b.union(medidas(o)), new THREE.Box3()));
    const anchos = cajas.map((b) => b && b.max.x - b.min.x), llenos = anchos.filter((w) => w != null);
    const medio = llenos.reduce((a, w) => a + w, 0) / llenos.length;
    const total = anchos.reduce((a, w) => a + (w ?? medio), 0);
    const hueco = Math.max(0.005, (nivel.max.x - nivel.min.x - total) / (COLS + 1));
    let x = nivel.min.x + hueco;
    cols.forEach((c, k) => {
      if (c) { const dx = x - cajas[k].min.x; c.objs.forEach(({ o }) => { o.position.x += dx; }); }
      x += (anchos[k] ?? medio) + hueco;
    });
  }
}

// --- Mover productos de hueco en la vitrina (arrastrándolos en la habitación) ---
let VIT = null;   // la última vitrina montada: productos, hueco de cada uno (pos), baldas y quién ocupa cada hueco
// Hueco de la vitrina bajo un punto del mundo: { s, caja } (caja: el hueco entero, para marcarlo) o null.
export function huecoEn(p) {
  if (!VIT) return null;
  const { niveles, COLS } = VIT;
  // La balda: la más alta cuya base queda por debajo del punto.
  let i = -1;
  niveles.forEach((n, k) => { if (n.min.y <= p.y + 0.02 && (i < 0 || n.min.y > niveles[i].min.y)) i = k; });
  if (i < 0) return null;
  const n = niveles[i], w = (n.max.x - n.min.x) / COLS;
  if (p.x < n.min.x - 0.05 || p.x > n.max.x + 0.05) return null;
  const col = Math.min(COLS - 1, Math.max(0, Math.floor((p.x - n.min.x) / w)));
  const balda = niveles.length - 1 - i;
  const caja = new THREE.Box3(new THREE.Vector3(n.min.x + col * w, n.min.y, n.min.z), new THREE.Vector3(n.min.x + (col + 1) * w, n.max.y, n.max.z));
  return { s: balda * COLS + col, caja };
}
// Lleva un producto (todas sus piezas) al hueco s; si estaba ocupado, el otro producto pasa al que deja libre.
// Devuelve los cambios [{ it, slot }] (solo las piezas cuyo hueco cambia) sin aplicarlos.
export function cambioDeHueco(clave, s) {
  if (!VIT || !VIT.productos.has(clave)) return [];
  const desde = VIT.pos.get(clave);
  if (desde === s) return [];
  const nuevo = new Map(VIT.pos), otro = VIT.ocupante.get(s);
  nuevo.set(clave, s);
  if (otro && otro !== clave) nuevo.set(otro, desde);
  const cambios = [];
  for (const p of VIT.productos.values()) for (const it of p.items) { const h = nuevo.get(p.clave); if (it.slot !== h) cambios.push({ it, slot: h }); }
  return cambios;
}
// Lo mismo en el expositor de juegos (mira a +x: los huecos van de +z, a la izquierda, a −z).
export function huecoJuegoEn(p) {
  if (!EXP) return null;
  const i = EXP.niveles.findIndex((n) => n.min.y <= p.y + 0.02), n = EXP.niveles[i];
  if (!n || p.z < n.min.z - 0.05 || p.z > n.max.z + 0.05) return null;
  const w = (n.max.z - n.min.z) / EXP.COLS, c = Math.min(EXP.COLS - 1, Math.max(0, Math.floor((n.max.z - p.z) / w)));
  return { s: i * EXP.COLS + c, caja: new THREE.Box3(new THREE.Vector3(n.min.x, n.min.y, n.max.z - (c + 1) * w), new THREE.Vector3(n.max.x, n.max.y, n.max.z - c * w)) };
}
export function cambioDeJuego(id, s) {
  if (!EXP || !EXP.pos.has(id) || EXP.pos.get(id) === s) return [];
  const nuevo = new Map(EXP.pos), desde = nuevo.get(id);
  for (const [otro, h] of nuevo) if (h === s) nuevo.set(otro, desde);
  nuevo.set(id, s);
  return EXP.juegos.filter((it) => it.slot !== nuevo.get(it.id)).map((it) => ({ it, slot: nuevo.get(it.id) }));
}
// Guarda los huecos (como la app al arrastrar en su vitrina: src/main.js, moveSlot) y los pone ya en memoria.
export async function guardarHuecos(cambios, guardar = true) {
  for (const c of cambios) c.it.slot = c.slot;
  if (!guardar) return;
  const r = await Promise.all(cambios.map((c) => supabase.rpc("doc_merge", { p_collection: "items", p_id: c.it.id, p_patch: { slot: c.slot } })));
  const e = r.find((x) => x.error);
  if (e) throw e.error;
}

// Cambia campos de una pieza (como db.doc("items/…").update de la app) y guarda un documento de meta (ajustes).
export async function cambiarPieza(id, patch) {
  const { error } = await supabase.rpc("doc_merge", { p_collection: "items", p_id: id, p_patch: patch });
  if (error) throw error;
}
// Borra un documento (un objetivo quitado, o la pieza al deshacer «Ya lo tengo») y vuelve a poner uno con su id
// (el objetivo al deshacer), como db.doc(…).delete() y .set() de la app.
export async function quitarDoc(coleccion, id) {
  const { error } = await supabase.from("documents").delete().eq("collection", coleccion).eq("id", id);
  if (error) throw error;
}
export async function ponerDoc(coleccion, id, data) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("sin-sesion");
  const { error } = await supabase.from("documents").upsert({ user_id: session.user.id, collection: coleccion, id, data }, { onConflict: "user_id,collection,id" });
  if (error) throw error;
}
export async function guardarMeta(id, data) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("sin-sesion");
  const { error } = await supabase.from("documents").upsert({ user_id: session.user.id, collection: "meta", id, data }, { onConflict: "user_id,collection,id" });
  if (error) throw error;
}

// Juego de pie mirando a +z: caja de PS1 en 3D o una caja genérica con su portada.
const CAJA = modelo("caja-ps1.glb");
const vertical = (c) => { const v = document.createElement("canvas"); v.width = c.height; v.height = c.width; const x = v.getContext("2d"); x.translate(v.width, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); return v; };
async function juego(it, D) {
  const img = imagen(it, D);
  if ((platOf(it) || "PS1") === "PS1") {
    const J0 = JUEGOS3D.find((j) => j.re.test(it.name || "")) || {};
    const J = { titulo: J0.titulo || it.name || "", editora: J0.editora || "", codigo: J0.codigo || it.code || "", upc: J0.upc || "" };
    const f = (n) => modelo(`juegos/${J0.id}-${n}.jpg`);
    const o = await copia(CAJA);
    vestir(o, {
      Portada: J0.id ? await texUrl(f("portada")) : texCanvas(await cardFace(img, 900, 900, 0)),
      Trasera: J0.id ? await texUrl(f("trasera")) : texCanvas(traseraGenerica(J)),
      Lomo: J0.id ? await texUrl(f("lomo")) : texCanvas(vertical(lomoBisagra(J))),
      LomoDerecho: J0.id ? await texUrl(f("lomo-derecho")) : texCanvas(vertical(lomoApertura(J))),
    });
    return o;
  }
  // Caja de DVD/Blu-ray: 13,5 × 19 × 1,4 cm.
  const cara = texCanvas(await cardFace(img, 540, 760, 0), true);
  const negro = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.4 });
  const o = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.19, 0.014), [negro, negro, negro, negro, new THREE.MeshStandardMaterial({ map: cara, roughness: 0.3 }), negro]);
  o.position.y = 0.095;
  const g = new THREE.Group(); g.add(o);
  return g;
}

let EXP = null;   // el último expositor montado: baldas y hueco de cada juego
async function expositor(grupo, raiz, juegos, D) {
  EXP = null;
  const niveles = [0, 1, 2, 3, 4].map((k) => ancla(raiz, "PlayStation_" + k)).filter(Boolean);
  if (!niveles.length || !juegos.length) return;
  const COLS = 4, gi = (it) => RACK_GROUPS.findIndex((ps) => ps.includes(platOf(it) || "PS1"));
  const orden = [...juegos].sort((a, b) => gi(a) - gi(b));
  const pos = slotLayout(orden);
  EXP = { juegos: orden, pos, COLS, niveles: [...niveles].reverse() };   // de arriba abajo
  await Promise.all(orden.map(async (it) => {
    const s = pos.get(it.id), balda = Math.floor(s / COLS), col = s % COLS;
    const nivel = niveles[niveles.length - 1 - balda];
    if (!nivel) { console.warn("No cabe en el expositor:", it.name); return; }
    const q = Math.max(1, it.qty || 1);
    // El expositor mira a +x: los huecos van a lo largo de z (de -z a +z visto de frente, de izquierda a derecha).
    const largo = nivel.max.z - nivel.min.z, hueco = largo / COLS;
    for (let k = 0; k < q; k++) {
      const o = await juego(it, D).catch((e) => { console.error(it.name, e); return null; });
      if (!o) continue;
      const envuelto = new THREE.Group(); envuelto.add(o);
      envuelto.rotation.y = Math.PI / 2 - 0.1;
      const t = medidas(envuelto).getSize(new THREE.Vector3());
      const s1 = Math.min(1, (hueco * 0.9) / (t.z * q), (nivel.max.y - nivel.min.y - 0.02) / t.y);
      envuelto.scale.setScalar(s1);
      const zc = nivel.max.z - col * hueco - hueco / 2 + ((q - 1) * t.z * s1) / 2 - k * t.z * s1; // de izquierda (+z) a derecha (-z) mirando el mueble
      apoyar(envuelto, (nivel.min.x + nivel.max.x) / 2 + 0.02, nivel.min.y, zc);
      envuelto.userData.hueco = s; envuelto.userData.clave = it.id;
      grupo.add(envuelto);
      registrar(it, envuelto, "expositor");
    }
  }));
}
