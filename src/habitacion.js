// Mi Colección: la habitación 3D. Es la web entera (index.html): la colección vive en sus muebles y los dos
// monitores del escritorio hacen de ordenador (Resumen, Colección, Evolución, Ventas y Objetivos).
// Se pasea por dentro: arrastrar mira alrededor, W A S D (o pellizcar, o la rueda) anda, y tocar un mueble o una
// pieza lleva hasta ella; la barra de abajo salta de un sitio a otro. La luz y los materiales, en src/cuarto.js.
import * as THREE from "three";
import { abrirMovil, cerrarMovil, repintarMovil, movilAbierto, esMovil } from "./pantallas-movil.js";
import { leerColeccion, montarColeccion, cajaVacio, miniatura, guardarObjetivo, guardarPieza, destino, gemela, huecoEn, huecoJuegoEn, cambioDeHueco, cambioDeJuego, guardarHuecos, cambiarPieza, guardarMeta, quitarDoc, ponerDoc } from "./coleccion.js";
import { montarCuarto, vestirPiezas, tonoPiezas, finas, ledCuarto } from "./cuarto.js";
import { montarPantallas, repintarPantallas, ebayUrl, refUrl } from "./pantallas.js";
import { excelTabla } from "./excel.js";
import { iniciarAcceso } from "./acceso.js";
import { registerSW } from "virtual:pwa-register";
import { abrirFichaPieza, fichaAbierta, cerrarFicha } from "./ficha.js";

// En el móvil (pantalla táctil o estrecha) se dibuja más ligero: menos resolución y texturas a la mitad.
const LIGERO = matchMedia("(pointer: coarse)").matches || matchMedia("(max-width: 700px)").matches;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, LIGERO ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
document.body.appendChild(renderer.domElement);
const lienzo = renderer.domElement;

const escena = new THREE.Scene();
const camara = new THREE.PerspectiveCamera(60, 1, 0.03, 80);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const $ = (id) => document.getElementById(id);
const aviso = $("aviso"), salir = $("salir"), carga = $("carga"), barra = $("vistas"), rotulo = $("rotulo");
function medida() {
  camara.aspect = innerWidth / innerHeight;
  camara.fov = camara.aspect < 1 ? 72 : 60;
  camara.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
medida();

// Tiras LED de la vitrina: el color se elige en su tarjeta y se guarda en el navegador (src/cuarto.js lo aplica).
const LED_COLORES = [
  ["Cálida", "#ffc98a"], ["Blanca", "#ffffff"], ["Rosa", "#ff5fa8"], ["Morada", "#9a6bff"],
  ["Azul", "#4fa3ff"], ["Cian", "#3ff0e0"], ["Verde", "#57e37a"], ["Roja", "#ff4848"], ["Apagadas", "#000000"],
];
const LED = { color: new THREE.Color(localStorage.getItem("hab-led") || LED_COLORES[0][1]) };
function ponerLed(hex, guardar = true) {
  LED.color.set(hex);
  if (guardar) localStorage.setItem("hab-led", "#" + LED.color.getHexString());
  ledCuarto(hex);
}
function selectorLed() {
  const actualHex = "#" + LED.color.getHexString();
  return `<div class="t-led"><span>Luz LED</span><div class="t-colores">${LED_COLORES.map(([n, h]) =>
    `<button class="t-color${h === actualHex ? " sel" : ""}" data-led="${h}" title="${n}" style="--c:${h}"></button>`).join("")}
    <label class="t-color t-otro" title="Otro color"><input type="color" value="${actualHex === "#000000" ? "#ffc98a" : actualHex}"></label></div></div>`;
}
function enganchaSelectorLed(cont) {
  const marcar = (hex) => cont.querySelectorAll(".t-color[data-led]").forEach((b) => b.classList.toggle("sel", b.dataset.led === hex));
  cont.querySelectorAll(".t-color[data-led]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); ponerLed(b.dataset.led); marcar(b.dataset.led); }));
  const inp = cont.querySelector(".t-otro input");
  inp.addEventListener("input", () => { ponerLed(inp.value); marcar(inp.value); });
}

// --- Cámara: pasear y mirar, con inercia --------------------------------------------------------------------
let modo = "cargando";          // cargando | dentro (paseando) | fuera (la maqueta flotando) | volando (hacia un mueble o una pieza) | mueble | pieza
const cam = { p: v3(0, 1.6, 0), g: 0, i: 0, vg: 0, vi: 0, v: v3(0, 0, 0) };   // sitio, giro e inclinación, y sus velocidades
let vuelo = null;               // { p0, p1, g0, g1, i0, i1, t0, dur, fin }
const estadoCam = () => ({ p: cam.p.clone(), g: cam.g, i: cam.i });
const angulos = (a, b) => { const d = b.clone().sub(a).normalize(); return [Math.atan2(-d.x, -d.z), Math.asin(d.y)]; };
function volarA({ p, g, i }, dur, fin) {
  g = cam.g + Math.atan2(Math.sin(g - cam.g), Math.cos(g - cam.g));   // por el camino corto
  cam.vg = cam.vi = 0; cam.v.set(0, 0, 0);
  if (!dur) { vuelo = null; cam.p.copy(p); cam.g = g; cam.i = i; fin && fin(); return; }
  vuelo = { p0: cam.p.clone(), p1: p.clone(), g0: cam.g, g1: g, i0: cam.i, i1: i, t0: performance.now(), dur, fin };
}
const mirando = (pos, target) => { const [g, i] = angulos(pos, target); return { p: pos, g, i }; };
const volar = (pos, target, dur, fin) => volarA(mirando(pos, target), dur, fin);

// Vista que encuadra un mueble entero en cualquier pantalla (de la caja a, b, mirándola desde dir), sin salir del cuarto.
function deFrente(a, b, dir, ojos = 1.15) {
  const c = a.clone().add(b).multiplyScalar(0.5), n = dir.clone().normalize(), t = b.clone().sub(a);
  const vf = Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2), an = Math.abs(n.x) > Math.abs(n.z) ? t.z : t.x;
  const d = Math.max(t.y / 2 / vf / 0.8, an / 2 / (vf * camara.aspect) / 0.88), p = c.clone().addScaledVector(n, d);
  p.x = THREE.MathUtils.clamp(p.x, -1.8, 1.8); p.z = THREE.MathUtils.clamp(p.z, -1.8, 1.8); p.y = Math.max(p.y, ojos);
  c.y -= d * vf * 0.06;                                    // la barra de abajo tapa un poco
  return { pos: p, target: c };
}
// Los sitios de la barra. Los que son un mueble abren su tarjeta; «Habitación» y «Cuadros», solo la vista.
const VISTAS = {
  "Fuera": { ver: () => vistaFuera() },
  "Habitación": { ver: () => ({ pos: v3(1.72, 1.72, 1.42), target: v3(-1.0, 0.95, -1.1) }) },
  "Escritorio": { mueble: "escritorio", ver: () => ({ pos: v3(-0.55, 1.42, 0.62), target: v3(-1.95, 0.98, -0.42) }) },
  "Vitrina": { mueble: "vitrina", ver: () => deFrente(v3(-1.15, 0.05, -1.6), v3(-0.25, 1.97, -1.6), v3(0.55, 0, 1), 1.62) },
  "Cuadros": { ver: () => deFrente(v3(0.03, 1.1, -1.95), v3(1.87, 2.3, -1.95), v3(0, 0, 1)) },
  "Juegos": { mueble: "expositor", ver: () => deFrente(v3(-1.7, 0, 0.68), v3(-1.7, 1.78, 1.77), v3(1, 0, -0.42)) },
};
for (const n of Object.keys(VISTAS)) { const b = document.createElement("button"); b.type = "button"; b.textContent = n; b.addEventListener("click", () => irVista(n)); barra.append(b); }
function marcarVista(n) { for (const b of barra.children) { b.classList.toggle("act", b.textContent === n); if (b.textContent === n) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); } }
const nombreVista = (m) => (m ? Object.keys(VISTAS).find((n) => VISTAS[n].mueble === m.id) || (m.id.startsWith("marco") ? "Cuadros" : "") : "");
const estoyEn = (n) => cam.p.distanceTo(VISTAS[n].ver().pos) < 0.6;
let tPista = 0;
function pista(t, ms = 5000) { aviso.textContent = t; aviso.classList.remove("oculto"); clearTimeout(tPista); tPista = setTimeout(() => aviso.classList.add("oculto"), ms); }
const quitarPista = () => aviso.classList.add("oculto");
// Desde fuera: el cuarto entero, flotando y girando despacio por el lado abierto (nunca por detrás de las paredes).
const FUERA = { th: Math.PI / 4, alt: 0.5, vth: 0, valt: 0, dir: 1, pausa: 0 }, TH = [0.14, Math.PI / 2 - 0.14], ALT = [0.12, 1.05];
const QUIETO = matchMedia("(prefers-reduced-motion: reduce)").matches;
function vistaFuera() {
  const vf = THREE.MathUtils.degToRad(camara.fov) / 2, hf = Math.atan(Math.tan(vf) * camara.aspect), d = Math.max(3.5 / Math.sin(vf), 2.95 / Math.sin(hf));
  const c = v3(0, 1.0 - d * 0.03, 0), k = Math.cos(FUERA.alt);
  return { pos: v3(Math.sin(FUERA.th) * k, Math.sin(FUERA.alt), Math.cos(FUERA.th) * k).multiplyScalar(d).add(c), target: c };
}
function girarFuera(dt, ahora) {
  const f = FUERA, auto = !QUIETO && !dedos.size && ahora > f.pausa;
  if (auto) {
    if (f.th > TH[1] - 0.12) f.dir = -1; else if (f.th < TH[0] + 0.12) f.dir = 1;
    f.vth += (f.dir * 0.07 - f.vth) * Math.min(1, dt * 1.2);
  } else { f.vth *= Math.exp(-dt * 5); if (Math.abs(f.vth) < 1e-4) f.vth = 0; }
  f.valt *= Math.exp(-dt * 5); if (Math.abs(f.valt) < 1e-4) f.valt = 0;
  f.th = THREE.MathUtils.clamp(f.th + f.vth * dt, ...TH); f.alt = THREE.MathUtils.clamp(f.alt + f.valt * dt, ...ALT);
  const e = vistaFuera(); cam.p.copy(e.pos); [cam.g, cam.i] = angulos(e.pos, e.target);
}
// ¿Echarse atrás desde aquí saca del cuarto? Solo por las dos paredes del lado abierto.
const atrasSale = () => { const x = cam.p.x + Math.sin(cam.g) * 0.3, z = cam.p.z + Math.cos(cam.g) * 0.3; return x > 1.8 || z > 1.8; };
async function irVista(n, dur = 1500) {
  if (!DATOS && dur) return;
  await cerrarNiveles();
  modo = "dentro"; rotulo.hidden = true;
  if (n === "Fuera") {
    Object.assign(FUERA, { th: Math.PI / 4, alt: 0.5, vth: 0, valt: 0 });
    marcarVista(n); quitarPista(); modo = "volando";
    const e = vistaFuera();
    return volar(e.pos, e.target, 1900, () => { modo = "fuera"; FUERA.pausa = performance.now() + 600; pista("Arrastra para girarla · toca un mueble para ir a él"); });
  }
  const v = VISTAS[n], m = v.mueble && MUEBLES.find((x) => x.id === v.mueble);
  quitarPista();
  if (m) return irMueble(m, true, dur, true);
  marcarVista(n);
  const e = v.ver();
  if (afuera) modo = "volando";                            // entrando desde fuera no se puede cortar a medias
  volar(e.pos, e.target, dur, () => { modo = "dentro"; });
}

// Muebles que no se atraviesan andando: [x0, x1, z0, z1]; C, el sitio del cuerpo.
const C = 0.2, OBST = [[-2, -1.25, -1.35, 0.35], [-1.15, -0.25, -2, -1.58], [-1.1, -0.45, -0.85, -0.2], [0, 1.95, -1.98, -1.08], [-2, -1.68, 0.7, 1.75], [-0.45, 1.15, 1.55, 1.95], [-1.75, -1.3, -1.9, -1.45]];
const cabe = (x, z) => Math.abs(x) < 2 - C && Math.abs(z) < 2 - C && !OBST.some(([a, b, c, d]) => x > a - C && x < b + C && z > c - C && z < d + C);
const teclas = new Set();
addEventListener("keyup", (e) => teclas.delete(e.code));
addEventListener("blur", () => teclas.clear());
const empuje = (n) => cam.v.add(v3(-Math.sin(cam.g) * n, 0, -Math.cos(cam.g) * n));
// Al pasear se deja el mueble en el que se estaba.
function aPasear() { if (pila.length) cerrarNiveles(); vuelo = null; marcarVista(""); quitarPista(); }
function moverCamara(dt, ahora) {
  if (vuelo) {
    const f = vuelo, t = Math.min(1, (ahora - f.t0) / f.dur), k = t * t * t * (t * (t * 6 - 15) + 10);
    cam.p.lerpVectors(f.p0, f.p1, k); cam.g = f.g0 + (f.g1 - f.g0) * k; cam.i = f.i0 + (f.i1 - f.i0) * k;
    if (t >= 1) { vuelo = null; f.fin && f.fin(); }
  } else if (modo === "fuera") girarFuera(dt, ahora);
  else if (modo === "dentro") {
    const t = (...l) => (l.some((q) => teclas.has(q)) ? 1 : 0);
    const ad = t("KeyW", "ArrowUp") - t("KeyS", "ArrowDown"), la = t("KeyD") - t("KeyA");
    cam.vg += (t("ArrowLeft", "KeyQ") - t("ArrowRight", "KeyE")) * dt * 12;
    const s = Math.sin(cam.g), c = Math.cos(cam.g), n = Math.hypot(ad, la) || 1;
    cam.v.x += ((-s * ad + c * la) / n) * dt * 13; cam.v.z += ((-c * ad - s * la) / n) * dt * 13;
    cam.v.multiplyScalar(Math.exp(-dt * 8)); cam.vg *= Math.exp(-dt * 9); cam.vi *= Math.exp(-dt * 9);
    // Casi parada: quieta del todo (así deja de dibujarse).
    if (cam.v.lengthSq() < 1e-7) cam.v.set(0, 0, 0);
    if (Math.abs(cam.vg) < 1e-4) cam.vg = 0;
    if (Math.abs(cam.vi) < 1e-4) cam.vi = 0;
    cam.g += cam.vg * dt; cam.i = THREE.MathUtils.clamp(cam.i + cam.vi * dt, -1.1, 1.1);
    const nx = cam.p.x + cam.v.x * dt, nz = cam.p.z + cam.v.z * dt, dentro = !cabe(cam.p.x, cam.p.z);
    if (dentro || cabe(nx, cam.p.z)) cam.p.x = THREE.MathUtils.clamp(nx, -1.8, 1.8); else cam.v.x = 0;
    if (dentro || cabe(cam.p.x, nz)) cam.p.z = THREE.MathUtils.clamp(nz, -1.8, 1.8); else cam.v.z = 0;
  }
  camara.position.copy(cam.p); camara.rotation.set(cam.i, cam.g, 0, "YXZ");
  camara.updateMatrixWorld();
  const af = Math.abs(cam.p.x) > 2.02 || Math.abs(cam.p.z) > 2.02;
  if (af !== afuera) { afuera = af; desdeFuera(af); $("fondo").style.display = af ? "" : "none"; }
}
let afuera = false, desdeFuera = () => {};
salir.addEventListener("click", () => history.back());

// --- Tocar y arrastrar ---------------------------------------------------------------------------------------
const rayo = new THREE.Raycaster();
const apuntar = (x, y) => rayo.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camara);
const enOrdenador = () => modo === "pieza" && piezaSel && piezaSel.it.pc;
// Qué hay bajo el puntero: una pieza ({ p, m, cerca }) o un mueble ({ m } o { vista }). Lo tapado no cuenta.
const caja3 = (...l) => new THREE.Box3(v3(l[0], l[2], l[4]), v3(l[1], l[3], l[5]));
const ZONAS = [["Escritorio", caja3(-2, -1.2, 0.02, 1.3, -1.4, 0.4)], ["Escritorio", caja3(-1.2, -0.35, 0.02, 1.45, -0.95, -0.05)],   // la silla, también
  ["Vitrina", caja3(-1.17, -0.23, 0.02, 1.98, -2, -1.56)], ["Cuadros", caja3(0.03, 1.87, 1.1, 2.35, -2.01, -1.88)], ["Juegos", caja3(-2.01, -1.64, 0.02, 1.8, 0.68, 1.77)]];
const primerSolido = () => (RAIZ ? rayo.intersectObject(RAIZ, true).find((q) => q.object.isMesh && q.object.visible) : null);
function objetivo(x, y) {
  apuntar(x, y);
  const todas = MUEBLES.flatMap((m) => m.piezas);
  const h = rayo.intersectObjects(todas.map((p) => p.obj), true)[0], s = primerSolido();
  if (h && !(s && s.distance < h.distance - 0.03)) {
    let o = h.object;
    while (o && !o.userData.pieza) o = o.parent;
    const m = o && MUEBLES.find((q) => q.piezas.some((p) => p.obj === o));
    if (m) { const n = nombreVista(m); return { p: m.piezas.find((p) => p.obj === o), m, cerca: m === actual || !n || estoyEn(n) || h.distance < 1.3 }; }
  }
  if (!s) return null;
  const marco = MUEBLES.find((m) => m.id.startsWith("marco") && m.caja.containsPoint(s.point));
  if (marco && (estoyEn("Cuadros") || s.distance < 1.3 || esCuadro(actual))) return marco === actual ? null : { m: marco };
  const z = ZONAS.find(([, c]) => c.containsPoint(s.point));
  if (!z || nombreVista(actual) === z[0] || (!pila.length && !VISTAS[z[0]].mueble && estoyEn(z[0]))) return null;
  return { vista: z[0] };
}
async function tocar(x, y) {
  rotulo.hidden = true;
  if (!DATOS || modo === "volando") return;
  if (enOrdenador()) return tocarPantalla(x, y);
  const h = objetivo(x, y);
  if (modo === "pieza") {
    if (h && h.p && h.m === actual) return h.p.it === piezaSel.it ? verFicha(piezaSel) : irPiezaVecina(h.p);
    return history.back();                                 // tocar fuera la cierra
  }
  if (modo === "fuera") {
    const n = h ? h.vista || nombreVista(h.m) : "Habitación";
    if (n) return irVista(n);
    modo = "dentro"; return irMueble(h.m, true, 1500, true);
  }
  if (!h) return;
  if (h.p && h.m === actual) return irPieza(h.p);
  if (h.p && h.cerca) { await cerrarNiveles(); return irDirecta(h.p, h.m); }
  if (h.p || h.vista) return irVista(h.vista || nombreVista(h.m));
  if (esCuadro(actual) && esCuadro(h.m)) return volarACuadro(h.m);
  await cerrarNiveles();
  irMueble(h.m);
}

// Mover de sitio: arrastrar una caja de la vitrina o un juego a otro hueco (si está ocupado, se intercambian).
let MOVER = null;   // { p, x, y, activo, objs: [{ o, p0 }], plano, punto0, s0, destino }
let guardandoHueco = false;
const marcaHueco = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false }));
marcaHueco.visible = false; marcaHueco.renderOrder = 9;
escena.add(marcaHueco);
const puntoEnPlano = (x, y, plano) => { apuntar(x, y); return rayo.ray.intersectPlane(plano, v3(0, 0, 0)); };
function cogerPieza(e) {
  MOVER = null;
  if (e.button || !DATOS || guardandoHueco || (modo !== "dentro" && modo !== "mueble")) return;
  const h = objetivo(e.clientX, e.clientY);
  if (h && h.p && h.cerca && h.p.obj.userData.hueco != null) MOVER = { p: h.p, x: e.clientX, y: e.clientY, activo: false, destino: null, juego: h.m.id === "expositor" };
}
function moverA(x, y) {
  const m = MOVER;
  if (!m.activo) {
    m.activo = true; m.s0 = m.p.obj.userData.hueco; m.clave = m.p.obj.userData.clave;
    vuelo = null; rotulo.hidden = true; quitarPista(); etiquetas.classList.add("oculto"); lienzo.style.cursor = "grabbing";
    const suyas = MUEBLES.find((q) => q.id === m.p.mueble).piezas.filter((q) => q.obj.userData.hueco === m.s0);
    m.objs = suyas.map((q) => ({ o: q.obj, p0: q.obj.position.clone() }));
    const c = new THREE.Box3(); m.objs.forEach(({ o }) => c.expandByObject(o));
    m.plano = new THREE.Plane().setFromNormalAndCoplanarPoint(m.juego ? v3(1, 0, 0) : v3(0, 0, 1), c.getCenter(v3(0, 0, 0)));
    m.punto0 = puntoEnPlano(m.x, m.y, m.plano);
  }
  const q = m.punto0 && puntoEnPlano(x, y, m.plano);
  if (!q) return;
  const d = q.clone().sub(m.punto0); d[m.juego ? "x" : "z"] = 0.05;
  m.objs.forEach(({ o, p0 }) => o.position.copy(p0).add(d));
  // Apuntar al suelo de la balda de abajo (visto desde arriba cae algo por debajo de ella) cuenta como esa balda.
  const en = m.juego ? huecoJuegoEn : huecoEn, sube = v3(0, 0.05, 0);
  let h = en(q);
  for (let i = 0; !h && i < 6; i++) h = en(q.add(sube));
  m.destino = h ? h.s : null;
  marcaHueco.visible = !!h && h.s !== m.s0;
  if (h) { h.caja.getCenter(marcaHueco.position); h.caja.getSize(marcaHueco.scale); }
  despierto = performance.now() + 900;
}
// Suelta lo que se lleva (vale = false: lo devuelve a su sitio). Devuelve true si se estaba moviendo algo.
function soltarMover(vale) {
  const m = MOVER; MOVER = null; marcaHueco.visible = false;
  if (!m || !m.activo) return false;
  lienzo.style.cursor = ""; despierto = performance.now() + 900;
  const cambios = vale && m.destino != null ? (m.juego ? cambioDeJuego : cambioDeHueco)(m.clave, m.destino) : [];
  if (!cambios.length) { m.objs.forEach(({ o, p0 }) => o.position.copy(p0)); return true; }
  const antes = cambios.map(({ it }) => ({ it, slot: it.slot }));
  guardandoHueco = true;
  guardarHuecos(cambios, guardarDatos())
    .catch((err) => { console.error(err); for (const a of antes) a.it.slot = a.slot; avisoBreve("No se pudo guardar el cambio de sitio. Inténtalo otra vez."); })
    .then(remontar).catch(console.error).finally(() => (guardandoHueco = false));
  return true;
}

const dedos = new Map();
let dedo = null, toque = null, inicio = null, pinza = 0, pinza0 = 0;
lienzo.addEventListener("pointerdown", (e) => {
  dedos.set(e.pointerId, e);
  lienzo.setPointerCapture(e.pointerId);
  dedo = { x: e.clientX, y: e.clientY };
  if (dedos.size > 1) { toque = inicio = null; soltarMover(false); return; }
  toque = inicio = { x: e.clientX, y: e.clientY };
  // En el ordenador, una pestaña se puede arrastrar para cambiarla de orden.
  if (enOrdenador()) piezaSel.it.pc.agarrar(uvPantalla(e.clientX, e.clientY)); else cogerPieza(e);
});
// Con una pieza delante (o un cuadro, con el dedo), deslizar pasa a la de al lado en vez de girar la vista.
const deslizando = (e) => modo === "pieza" || (modo === "mueble" && esCuadro(actual) && e.pointerType !== "mouse");
lienzo.addEventListener("pointermove", (e) => {
  if (!dedos.has(e.pointerId)) return senalar(e);
  dedos.set(e.pointerId, e);
  if (enOrdenador() && piezaSel.it.pc.arrastre) { piezaSel.it.pc.arrastrar(uvPantalla(e.clientX, e.clientY)); lienzo.style.cursor = "grabbing"; return; }
  if (MOVER) { if (MOVER.activo || Math.hypot(e.clientX - MOVER.x, e.clientY - MOVER.y) > 9) { toque = inicio = null; moverA(e.clientX, e.clientY); } return; }
  if (deslizando(e) || modo === "volando" || !DATOS) return;
  if (toque) { if (Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 7) return; toque = null; dedo = { x: e.clientX, y: e.clientY }; if (modo !== "fuera") aPasear(); lienzo.style.cursor = "grabbing"; }
  if (dedos.size === 2) {
    const [a, b] = [...dedos.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (!pinza) { pinza = pinza0 = d; return; }
    if (modo === "fuera") { if (d > pinza0 * 1.15) { pinza = 0; irVista("Habitación"); } return; }
    if (d < pinza0 * 0.88 && modo === "dentro" && atrasSale()) { pinza = 0; return irVista("Fuera"); }
    if (pila.length || vuelo) aPasear();
    empuje((d - pinza) * 0.02);
    pinza = d; return;
  }
  if (modo === "fuera") {
    const k = 22 / innerHeight;
    FUERA.vth = THREE.MathUtils.clamp(FUERA.vth - (e.clientX - dedo.x) * k, -3, 3); FUERA.valt = THREE.MathUtils.clamp(FUERA.valt + (e.clientY - dedo.y) * k, -3, 3);
    FUERA.pausa = performance.now() + 4000; dedo = { x: e.clientX, y: e.clientY }; return;
  }
  const k = 15.6 / innerHeight;
  cam.vg += (e.clientX - dedo.x) * k; cam.vi += (e.clientY - dedo.y) * k;
  dedo = { x: e.clientX, y: e.clientY };
});
function soltarDedo(e) {
  dedos.delete(e.pointerId); pinza = 0; lienzo.style.cursor = "";
  const q = [...dedos.values()][0]; if (q) dedo = { x: q.clientX, y: q.clientY };
}
lienzo.addEventListener("pointercancel", (e) => { soltarDedo(e); toque = inicio = null; soltarMover(false); });
lienzo.addEventListener("pointerup", (e) => {
  const t = toque, i = inicio, desliza = deslizando(e); toque = inicio = null;
  soltarDedo(e);
  if (soltarMover(true)) return;
  if (enOrdenador() && piezaSel.it.pc.soltar()) return;
  if (!i || fichaAbierta()) return;
  const dx = e.clientX - i.x, dy = e.clientY - i.y;
  if (desliza) {
    // Hacia la izquierda, la siguiente; hacia arriba, la de abajo (como pasar página).
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) return irVecino(dx < 0 ? 1 : -1);
    if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.5) return irVertical(dy < 0 ? 1 : -1);
  }
  if (t && Math.hypot(dx, dy) < 8) tocar(e.clientX, e.clientY);
});
lienzo.addEventListener("wheel", (e) => {
  e.preventDefault();
  if (!DATOS || modo === "volando") return;
  if (modo === "pieza") { if (e.deltaY > 0 && !piezaSel.it.pc && !fichaAbierta()) history.back(); return; }
  if (modo === "fuera") { if (e.deltaY < 0) irVista("Habitación"); return; }
  if (e.deltaY > 0 && modo === "dentro" && !vuelo && atrasSale()) return irVista("Fuera");
  aPasear(); empuje(-Math.sign(e.deltaY) * 0.55);
}, { passive: false });
// El nombre de lo que hay bajo el ratón.
let tMira = 0;
lienzo.addEventListener("pointerleave", () => (rotulo.hidden = true));
function senalar(e) {
  if (e.pointerType !== "mouse" || e.buttons || performance.now() - tMira < 90 || !DATOS) return;
  tMira = performance.now();
  if (enOrdenador()) { rotulo.hidden = true; lienzo.style.cursor = piezaSel.it.pc.sobre(uvPantalla(e.clientX, e.clientY)) ? "pointer" : ""; return; }
  const h = modo === "volando" ? null : objetivo(e.clientX, e.clientY);
  const t = !h ? "" : h.vista || (h.p ? (h.p === piezaSel ? "" : h.cerca ? h.p.it.name || "Ordenador" : nombreVista(h.m)) : h.m.nombre);
  lienzo.style.cursor = h ? "pointer" : "";
  rotulo.hidden = !t;
  if (t) { rotulo.textContent = t; rotulo.style.transform = `translate(${Math.min(e.clientX + 16, innerWidth - rotulo.offsetWidth - 10)}px, ${Math.max(10, e.clientY - 38)}px)`; }
}

// --- Fase 3: muebles y piezas ----------------------------------------------------------------------------
// Dentro de la habitación, tocar un mueble acerca la cámara de frente a él: arriba sale su resumen (piezas,
// valor y ganancia) y debajo de cada pieza su precio. Tocar una pieza la acerca y saca su tarjeta rápida,
// con «Ver ficha» para abrir su ficha completa. «Atrás» (botón, Esc o el atrás del navegador) deshace paso a paso.
const fmt = (n) => (n == null || isNaN(n) ? "—" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }));
const fmt0 = (n) => (n == null || isNaN(n) ? "—" : "$" + Math.round(n).toLocaleString("en-US"));
const pct = (n) => (n == null || !isFinite(n) ? "" : (n >= 0 ? "+" : "−") + Math.abs(n * 100).toFixed(Math.abs(n) < 0.1 ? 1 : 0) + "%");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plOf = (it) => (it.value == null || it.paid == null ? null : (it.value - it.paid) * (it.qty || 1));
function tendencia(it, dias) {
  const c = new Date(); c.setDate(c.getDate() - dias);
  const desde = c.toISOString().slice(0, 10);
  const h = (it.history || []).filter((p) => p.v != null && p.d > desde).sort((a, b) => (a.d < b.d ? -1 : 1));
  return h.length < 2 || !h[0].v ? null : h[h.length - 1].v / h[0].v - 1;
}
const CATN = { pokemon: "Pokémon", dragonball: "Dragon Ball", futbol: "Fútbol", arte: "Arte", videojuegos: "Videojuegos", vhs: "VHS", otro: "Otro" };

let MUEBLES = [];          // { id, nombre, caja, normal, piezas: [{it, obj}] }
let actual = null;         // mueble en el que estamos
let piezaSel = null;       // { it, obj } de la tarjeta rápida
let vuelta = null;         // cámara a la que volver al salir del mueble (estadoCam)
let vueltaMueble = null;   // cámara del mueble, para volver desde la pieza

// Encuadre de una caja vista desde dir: distancia para que quepa con un margen.
function encuadre(caja, dir, margen) {
  const c = caja.getCenter(new THREE.Vector3()), t = caja.getSize(new THREE.Vector3());
  const ancho = Math.abs(dir.x) > Math.abs(dir.z) ? t.z : t.x, fondo = Math.abs(dir.x) > Math.abs(dir.z) ? t.x : t.z;
  const vfov = THREE.MathUtils.degToRad(camara.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * camara.aspect);
  const d = Math.max(t.y / 2 / Math.tan(vfov / 2), ancho / 2 / Math.tan(hfov / 2)) * margen + fondo / 2;
  return { pos: c.clone().addScaledVector(dir, d), target: c };
}

let DATOS = null;
function prepararMuebles(raiz, piezas, cajaVacio, pantallas = []) {
  const def = [
    { id: "marco_pokemon", nombre: "Pokémon", vacio: "Ancla_Marco_pokemon", dir: [0, 0, 1], crecer: 0.06 },
    { id: "marco_dragonball", nombre: "Dragon Ball", vacio: "Ancla_Marco_dragonball", dir: [0, 0, 1], crecer: 0.06 },
    { id: "marco_futbol", nombre: "Fútbol", vacio: "Ancla_Marco_futbol", dir: [0, 0, 1], crecer: 0.06 },
    { id: "vitrina", nombre: "Vitrina · Varios", vacio: "Zona_Vitrina", dir: [0, 0, 1], crecer: 0 },
    // El expositor se mira un poco desde el centro de la habitación, para que la tele no lo tape.
    { id: "expositor", nombre: "PlayStation", vacio: "Zona_PlayStation", dir: [1, 0, -0.45], crecer: 0 },
  ];
  MUEBLES = def.map((m) => {
    const caja = cajaVacio(raiz, m.vacio);
    if (!caja) return null;
    caja.expandByScalar(m.crecer);
    if (m.id.startsWith("marco")) { caja.min.z -= 0.05; caja.max.z += 0.08; }
    return { ...m, caja, normal: new THREE.Vector3(...m.dir).normalize(), piezas: piezas.filter((p) => p.mueble === m.id) };
  }).filter(Boolean);
  // Láminas colgadas en la pared de ladrillo: un «mueble» con su propia caja, que se mira de frente.
  const lam = piezas.filter((p) => p.mueble === "lamina");
  if (lam.length) {
    const caja = new THREE.Box3();
    lam.forEach((p) => caja.expandByObject(p.obj));
    caja.expandByScalar(0.05);
    MUEBLES.push({ id: "lamina", nombre: "Lámina · " + (lam[0].it.name || "").replace(/^láminas*/i, ""), caja, normal: new THREE.Vector3(0, 0, 1), piezas: lam });
  }
  // El escritorio: sus dos monitores son un ordenador (src/pantallas.js). Cada pantalla se toca como una pieza.
  if (pantallas.length) {
    const caja = new THREE.Box3();
    pantallas.forEach((p) => caja.expandByObject(p.obj));
    caja.expandByScalar(0.04);
    const ps = pantallas.map((p) => { const it = { id: "pantalla_" + p.pantalla, pantalla: p.pantalla, pc: p.pc }; p.obj.userData.pieza = it; return { it, obj: p.obj }; });
    MUEBLES.push({ id: "escritorio", nombre: "Escritorio", caja, normal: new THREE.Vector3(1, 0, 0), piezas: ps });
  }
}

// --- Paneles ---
const tarjeta = $("tarjeta"), ficha = $("ficha"), etiquetas = $("etiquetas");
function resumenEscritorio() {
  const v = DATOS.ventas || [], o = DATOS.objetivos || [];
  const total = v.reduce((a, i) => a + i.sold.price, 0), con = v.filter((i) => i.paid != null);
  const cst = con.reduce((a, i) => a + i.paid * (i.qty || 1), 0), gan = con.reduce((a, i) => a + i.sold.price, 0) - cst;
  tarjeta.innerHTML = `<div class="t-nombre">Escritorio</div>
    <div class="t-fila"><span>Toca un monitor para usarlo</span></div>
    <div class="t-fila"><span>Objetivos</span><b>${o.length}</b></div>
    <div class="t-fila"><span>Vendido (${v.length})</span><b>${fmt(total)}</b></div>
    ${con.length ? `<div class="t-fila"><span>Ganancia en ventas</span><b class="${gan >= 0 ? "pos" : "neg"}">${gan >= 0 ? "+" : "−"}${fmt(Math.abs(gan))}${cst ? " · " + pct(gan / cst) : ""}</b></div>` : ""}`;
  tarjeta.classList.toggle("plegada", esMovil());
  tarjeta.classList.remove("sin-plegar");
  ponerTirador();
  tarjeta.classList.remove("oculto");
  etiquetas.innerHTML = ""; ETIQ = [];
}
// Tamaño de la tarjeta: se arrastra su esquina de abajo a la derecha y todo (letra incluida) crece o encoge en
// proporción (escala desde la esquina de arriba a la izquierda). Se guarda en el navegador.
const ZOOM_MIN = 0.6, ZOOM_MAX = 1.5;
let zoomTarjeta = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +localStorage.getItem("hab-tarjeta-zoom") || 1));
tarjeta.style.transform = `scale(${zoomTarjeta})`;
function ponerTirador() {
  const t = document.createElement("span");
  t.className = "t-tamano"; t.title = "Arrastra para cambiar el tamaño"; t.setAttribute("aria-hidden", "true");
  tarjeta.append(t);
}
let tirando = null;
tarjeta.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".t-tamano")) return;
  e.preventDefault(); e.stopPropagation();
  tirando = { x: e.clientX, y: e.clientY, z0: zoomTarjeta, w0: tarjeta.getBoundingClientRect().width, h0: tarjeta.getBoundingClientRect().height };
  e.target.setPointerCapture(e.pointerId);
});
tarjeta.addEventListener("pointermove", (e) => {
  if (!tirando) return;
  const t = tirando, f = Math.max((t.w0 + e.clientX - t.x) / t.w0, (t.h0 + e.clientY - t.y) / t.h0);
  zoomTarjeta = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, t.z0 * f));
  tarjeta.style.transform = `scale(${zoomTarjeta})`;
});
const soltarTirador = () => { if (!tirando) return; tirando = null; localStorage.setItem("hab-tarjeta-zoom", zoomTarjeta.toFixed(3)); };
tarjeta.addEventListener("pointerup", soltarTirador);
tarjeta.addEventListener("pointercancel", soltarTirador);
tarjeta.addEventListener("click", (e) => { if (e.target.closest(".t-tamano")) e.stopPropagation(); }, true);
// En el móvil la tarjeta va plegada (nombre y valor): tocando el nombre se despliega.
tarjeta.addEventListener("click", (e) => { if (esMovil() && e.target.closest(".t-nombre")) tarjeta.classList.toggle("plegada"); });
function resumen(m) {
  if (m.id === "escritorio") return resumenEscritorio();
  const its = [...new Set(m.piezas.map((p) => p.it))];
  const uds = its.reduce((a, i) => a + (i.qty || 1), 0), valor = its.reduce((a, i) => a + (i.value || 0) * (i.qty || 1), 0);
  const con = its.filter((i) => plOf(i) != null), pl = con.reduce((a, i) => a + plOf(i), 0), pagado = con.reduce((a, i) => a + i.paid * (i.qty || 1), 0);
  tarjeta.innerHTML = `<div class="t-nombre">${esc(m.nombre)}</div>
    <div class="t-fila"><span>${uds} pieza${uds === 1 ? "" : "s"}</span><b>${fmt0(valor)}</b></div>
    ${con.length ? `<div class="t-fila"><span>Ganancia</span><b class="${pl >= 0 ? "pos" : "neg"}">${pl >= 0 ? "+" : "−"}${fmt0(Math.abs(pl))}${pagado ? " · " + pct(pl / pagado) : ""}</b></div>` : ""}
    ${m.id === "vitrina" ? selectorLed() : ""}
    ${opcMueble(m) ? '<button type="button" class="t-anadir">+ Añadir pieza aquí</button>' : ""}`;
  if (m.id === "vitrina") enganchaSelectorLed(tarjeta);
  tarjeta.classList.toggle("plegada", esMovil());
  tarjeta.classList.remove("sin-plegar");
  const anadir = tarjeta.querySelector(".t-anadir");
  if (anadir) anadir.addEventListener("click", () => abrirNuevaPieza(m));
  ponerTirador();
  tarjeta.classList.remove("oculto");
  // Una etiqueta de precio por pieza (las unidades de una misma pieza comparten etiqueta, como en la app). Si en un
  // hueco hay apiladas piezas distintas del mismo producto (compradas por separado), cada una lleva la suya, en
  // fila bajo el montón: la de la caja de abajo a la izquierda.
  const porPieza = new Map();
  for (const p of m.piezas) {
    if (!porPieza.has(p.it)) porPieza.set(p.it, new THREE.Box3());
    porPieza.get(p.it).union(new THREE.Box3().setFromObject(p.obj));
  }
  const pilas = [];
  for (const [it, caja] of porPieza) {
    const encima = (c) => {
      const solapeX = Math.min(c.max.x, caja.max.x) - Math.max(c.min.x, caja.min.x), solapeZ = Math.min(c.max.z, caja.max.z) - Math.max(c.min.z, caja.min.z);
      const hueco = Math.max(c.min.y - caja.max.y, caja.min.y - c.max.y);
      return solapeX > 0.5 * Math.min(c.max.x - c.min.x, caja.max.x - caja.min.x) && solapeZ > 0 && hueco < 0.015;
    };
    const pila = pilas.find((q) => encima(q.caja));
    if (pila) { pila.caja.union(caja); pila.piezas.push({ it, y: caja.min.y }); } else pilas.push({ caja: caja.clone(), piezas: [{ it, y: caja.min.y }] });
  }
  etiquetas.innerHTML = "";
  ETIQ = pilas.flatMap(({ caja, piezas }) => {
    piezas.sort((a, b) => a.y - b.y);
    const punto = new THREE.Vector3((caja.min.x + caja.max.x) / 2, caja.min.y, (caja.min.z + caja.max.z) / 2);
    // Piezas del montón con el mismo precio de compra comparten etiqueta (×2); con precios distintos, una cada una.
    const grupos = [];
    for (const { it } of piezas) {
      const g = grupos.find((g) => mismaCompra(g.it, it));
      if (g) { g.q += it.qty || 1; g.v = g.v == null || it.value == null ? null : g.v + it.value * (it.qty || 1); }
      else grupos.push({ it, q: it.qty || 1, v: it.value == null ? null : it.value * (it.qty || 1) });
    }
    return grupos.map(({ q, v }, i) => {
      const el = document.createElement("div");
      el.className = "etiq";
      el.textContent = (v == null ? "—" : fmt0(v)) + (q > 1 ? ` ×${q}` : "");
      etiquetas.append(el);
      return { el, punto, dx: (i - (grupos.length - 1) / 2) * 64 };
    });
  });
}
let ETIQ = [];
// Dos piezas apiladas «son la misma compra» si costaron lo mismo (precio y forma de pago): una etiqueta y sin ↑ ↓.
const mismaCompra = (a, b) => (a.paid ?? null) === (b.paid ?? null) && (a.paidMode || "") === (b.paidMode || "");
const _v = new THREE.Vector3();
function moverEtiquetas() {
  const ver = modo === "mueble" && !(MOVER && MOVER.activo);
  etiquetas.classList.toggle("oculto", !ver);
  if (!ver) return;
  for (const e of ETIQ) {
    _v.copy(e.punto).project(camara);
    e.el.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth + (e.dx || 0)}px, ${((1 - _v.y) / 2) * innerHeight + 6}px) translateX(-50%)`;
  }
}
// Vista de ordenador: la pantalla de frente llenando la ventana (con un margen arriba y abajo para el botón de
// volver y para que se vea el marco del monitor). Se toca dentro: pestañas, listas y botones.
function encuadrePantalla(obj) {
  const c = obj.getWorldPosition(new THREE.Vector3()), n = obj.getWorldDirection(new THREE.Vector3());
  const g = obj.geometry.parameters, vfov = THREE.MathUtils.degToRad(camara.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * camara.aspect);
  const fv = Math.max(0.5, (innerHeight - 2 * 64) / innerHeight), fh = innerWidth > 700 ? 0.94 : 0.98;
  const d = Math.max(g.height / 2 / Math.tan(vfov / 2) / fv, g.width / 2 / Math.tan(hfov / 2) / fh);
  return { pos: c.clone().addScaledVector(n, d), target: c };
}
function uvPantalla(x, y) {
  rayo.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camara);
  const hit = rayo.intersectObject(piezaSel.obj, false)[0];
  return hit ? hit.uv : null;
}
// Buscador de la pestaña Colección: una barra con su campo de texto en la habitación (escribir en la pantalla 3D
// sería incómodo); lo que se escribe filtra la lista del monitor al momento. Intro, Esc o tocar fuera la cierran.
const buscador = $("buscador"), campoBuscar = buscador.querySelector("input");
let pcBuscando = null;
function guardarEstadoPc(pc) {
  const p = MUEBLES.flatMap((m) => m.piezas).find((q) => q.it.pc === pc);
  if (!p) return;
  const est = JSON.parse(sessionStorage.getItem("hab-pc") || "{}");
  est[p.it.pantalla] = pc.estado();
  sessionStorage.setItem("hab-pc", JSON.stringify(est));
}
function abrirBuscador(pc, letra = "") {
  pcBuscando = pc;
  pc.col.escribiendo = true;
  campoBuscar.value = pc.col.q + letra;
  if (letra) campoBuscar.dispatchEvent(new Event("input"));
  buscador.classList.remove("oculto");
  campoBuscar.focus();
  pc.pintar();
}
function cerrarBuscador() {
  if (!pcBuscando) return;
  const pc = pcBuscando;
  pcBuscando = null;
  pc.col.escribiendo = false;
  buscador.classList.add("oculto");
  campoBuscar.blur();
  pc.pintar();
  guardarEstadoPc(pc);
}
campoBuscar.addEventListener("input", () => { if (!pcBuscando) return; pcBuscando.col.q = campoBuscar.value; pcBuscando.col.pag = 0; pcBuscando.tbl.pag = 0; pcBuscando.pintar(); });
campoBuscar.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrarBuscador(); }
});
buscador.querySelector(".b-borrar").addEventListener("pointerdown", (e) => { e.preventDefault(); campoBuscar.value = ""; campoBuscar.dispatchEvent(new Event("input")); });
campoBuscar.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== campoBuscar) cerrarBuscador(); }, 150));
// Deshacer una venta (pestaña Ventas): la pieza vuelve a la colección y a su mueble (como la app: sold = null).
async function deshacerVenta(id, pc) {
  const it = DATOS && (DATOS.ventas || []).find((i) => i.id === id);
  if (!it) return;
  try {
    if (guardarDatos()) await cambiarPieza(id, { sold: null });
    DATOS.ventas.splice(DATOS.ventas.indexOf(it), 1);
    delete it.sold;
    DATOS.items.push(it);
    if (pc) pc.ven.confirmar = null;
    await remontar();
    avisoBreve(`«${it.name}» vuelve a tu colección${guardarDatos() ? "" : " (prueba: no se ha guardado)"}`);
  } catch (e) { console.error(e); avisoBreve("No se pudo deshacer la venta. Inténtalo otra vez."); }
}
// Aviso corto abajo (lo que la app enseñaba en su «toast»).
let tAviso = 0;
function avisoBreve(t, accion) {
  const el = $("avisoBreve");
  el.textContent = t;
  if (accion) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = accion.texto;
    b.addEventListener("click", () => { el.classList.add("oculto"); accion.hacer(); });
    el.append(b);
  }
  el.classList.remove("oculto");
  clearTimeout(tAviso); tAviso = setTimeout(() => el.classList.add("oculto"), accion ? 7000 : 3200);
}
// --- Objetivos (monitor derecho), como la lista de la app ---------------------------------------------------
const prueba = () => (guardarDatos() ? "" : " (prueba: no se ha guardado)");
const objetivoDe = (id) => DATOS && (DATOS.objetivos || []).find((w) => w.id === id);
function abrirFuera(url) { if (url) window.open(url, "_blank", "noopener"); }
// «Quitar»: borra el objetivo (ya confirmado en la pantalla).
async function quitarObjetivo(id, pc) {
  const w = objetivoDe(id);
  if (!w) return;
  try {
    if (guardarDatos()) await quitarDoc("wishlist", id);
    DATOS.objetivos.splice(DATOS.objetivos.indexOf(w), 1);
    if (pc) pc.obj.confirmar = null;
    repintarPantallas(); repintarMovil();
    avisoBreve("Quitado de tus objetivos" + prueba());
  } catch (e) { console.error(e); avisoBreve("No se pudo quitar. Inténtalo otra vez."); }
}
// «Ya lo tengo»: el objetivo pasa a la colección como pieza nueva sin precio (igual que la app) y sale de la lista.
// El aviso trae «Deshacer»: vuelve el objetivo y se borra la pieza.
const CATS_PIEZA = ["pokemon", "dragonball", "futbol", "arte", "videojuegos", "vhs", "otro"];
async function yaLoTengo(id) {
  const w = objetivoDe(id);
  if (!w) return;
  const g = guardarDatos();
  let pieza;
  try { pieza = await guardarPieza({ name: w.name, cat: CATS_PIEZA.includes(w.cat) ? w.cat : "otro", kind: w.kind || "Suelta", grade: w.grade || "", ref: w.ref || "" }, g); }
  catch (e) { console.error(e); avisoBreve("No se pudo pasar a tu colección. Inténtalo otra vez."); return; }
  try { if (g) await quitarDoc("wishlist", id); } catch (e) { console.error(e); }
  DATOS.objetivos.splice(DATOS.objetivos.indexOf(w), 1);
  DATOS.items.push(pieza);
  await remontar();
  avisoBreve(`«${w.name}» ya está en tu colección. Pon cuánto pagaste en su ficha.${prueba()}`, { texto: "Deshacer", hacer: () => deshacerTengo(w, pieza) });
}
async function deshacerTengo(w, pieza) {
  try {
    if (guardarDatos()) { const { id, ...data } = w; await ponerDoc("wishlist", id, data); await quitarDoc("items", pieza.id); }
    const i = DATOS.items.indexOf(pieza); if (i >= 0) DATOS.items.splice(i, 1);
    DATOS.objetivos.push(w);
    await remontar();
    avisoBreve("Vuelve a estar en tus objetivos" + prueba());
  } catch (e) { console.error(e); avisoBreve("No se pudo deshacer."); }
}
// Cartas de sobre: el porcentaje del precio raw que cuenta como coste (meta/settings.pullPct, como la app).
const ajustePull = $("ajustePull"), campoPull = ajustePull.querySelector("input");
let pcPull = null;
function abrirAjustePull(pc) {
  pcPull = pc; if (pc) { pc.pullEditando = true; pc.pintar(); }
  const v = DATOS.ajustes && typeof DATOS.ajustes.pullPct === "number" ? DATOS.ajustes.pullPct : 0.5;
  campoPull.value = Math.round(v * 100);
  ajustePull.classList.remove("oculto");
  campoPull.focus(); campoPull.select();
}
function cerrarAjustePull() {
  ajustePull.classList.add("oculto");
  if (pcPull) { pcPull.pullEditando = false; pcPull.pintar(); pcPull = null; }
}
async function guardarPull(v) {
  if (isNaN(v) || v < 0 || v > 100) { avisoBreve("Pon un porcentaje entre 0 y 100"); return false; }
  const ajustes = { ...(DATOS.ajustes || {}), pullPct: v / 100 };
  try {
    if (guardarDatos()) await guardarMeta("settings", ajustes);
    DATOS.ajustes = ajustes;
    repintarPantallas(); repintarMovil();
    avisoBreve(`Nuevas cartas de sobre: coste al ${v}% del raw${guardarDatos() ? "" : " (prueba: no se ha guardado)"}`);
    costesSobre();
    return true;
  } catch (e) { console.error(e); avisoBreve("No se pudo guardar el porcentaje."); return false; }
}
ajustePull.addEventListener("submit", async (e) => { e.preventDefault(); if (await guardarPull(parseFloat(campoPull.value))) cerrarAjustePull(); });
ajustePull.querySelector(".cancelar").addEventListener("click", cerrarAjustePull);
campoPull.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cerrarAjustePull(); } });
// Coste de las cartas de sobre que aún no lo tienen: el porcentaje del precio raw del día en que lo hay (lo hacía la
// app al abrirse, src/main.js ensurePullCosts; la revisión diaria no lo hace). Queda fijo. En desarrollo no escribe
// en la base de datos sola: solo dice en la consola qué guardaría.
const sobreOcupadas = new Set();
async function costesSobre() {
  if (!DATOS || DATOS.origen !== "sesion") return;
  const pc = DATOS.ajustes && typeof DATOS.ajustes.pullPct === "number" ? DATOS.ajustes.pullPct : 0.5, hoy = new Date().toISOString().slice(0, 10);
  for (const it of DATOS.items) {
    if (it.paidMode !== "pull" || it.paid != null || it.pending || sobreOcupadas.has(it.id)) continue;
    const m = (DATOS.media[it.id] || {}).market || {};
    const raw = m.raw != null ? m.raw : it.kind !== "Graded" && it.kind !== "Sellado" && (it.source === "guia" || it.source === "ebay") ? it.value : null;
    if (raw == null) continue;
    const patch = { paid: Math.round(raw * pc * 100) / 100, paidNote: `Coste estimado: ${Math.round(pc * 100)}% de $${Number(raw).toLocaleString("en-US", { minimumFractionDigits: raw % 1 ? 2 : 0, maximumFractionDigits: 2 })} (precio raw del ${new Date(hoy + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })})` };
    if (import.meta.env.DEV || !guardarDatos()) { console.info("[cartas de sobre] guardaría", it.name, patch); continue; }
    sobreOcupadas.add(it.id);
    try { await cambiarPieza(it.id, patch); Object.assign(it, patch); } catch (e) { console.error(e); } finally { sobreOcupadas.delete(it.id); }
  }
}
function tocarPantalla(x, y) {
  const uv = uvPantalla(x, y), pc = piezaSel.it.pc;
  if (!uv) return history.back();   // fuera de la pantalla: volver al escritorio
  const z = pc.zona(uv);
  if (!z) return;
  // Pestaña, periodo o categoría: se apunta cómo queda cada monitor para encontrarlo igual al volver.
  if (pc.accion(z)) {
    const est = JSON.parse(sessionStorage.getItem("hab-pc") || "{}");
    est[piezaSel.it.pantalla] = pc.estado();
    sessionStorage.setItem("hab-pc", JSON.stringify(est));
  } else if (z.nuevo) {
    abrirNuevoObjetivo();
  } else if (z.ficha) {
    const it = DATOS && DATOS.items.find((i) => i.id === z.ficha);
    if (it) { cerrarBuscador(); fichaDe(it, "Volver a la lista"); }
  } else if (z.buscar) {
    abrirBuscador(pc);
  } else if (z.deshacer) {
    deshacerVenta(z.deshacer, pc);
  } else if (z.pull) {
    abrirAjustePull(pc);
  } else if (z.ebay) {
    abrirFuera(objetivoDe(z.ebay) && ebayUrl(objetivoDe(z.ebay)));
  } else if (z.wref) {
    abrirFuera(objetivoDe(z.wref) && refUrl(objetivoDe(z.wref)));
  } else if (z.tengo) {
    yaLoTengo(z.tengo);
  } else if (z.wsi) {
    quitarObjetivo(z.wsi, pc);
  } else if (z.tventa) {
    abrirFuera(z.tventa);
  } else if (z.texcel) {
    descargarTabla(pc.tbl.marc);
  }
}
// Tabla: los productos marcados en un Excel, uno por pestaña.
function descargarTabla(claves) {
  if (!DATOS) return;
  if (!claves.length) return avisoBreve("Marca los productos que quieras descargar");
  const blob = excelTabla(DATOS, claves);
  if (!blob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mi-coleccion-tabla-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Objetivo nuevo desde el monitor derecho. Al guardarlo aparece en el monitor (y en el móvil).
const nuevoObj = $("nuevoObj"), fObj = nuevoObj.querySelector("form"), msgObj = nuevoObj.querySelector(".msg");
const formAbierto = () => !!document.querySelector(".modal:not(.oculto)");
function abrirNuevoObjetivo() {
  fObj.reset(); msgObj.textContent = "";
  nuevoObj.classList.remove("oculto"); nuevoObj.setAttribute("aria-hidden", "false");
  setTimeout(() => fObj.name.focus(), 50);
}
function cerrarNuevoObjetivo() { nuevoObj.classList.add("oculto"); nuevoObj.setAttribute("aria-hidden", "true"); document.activeElement && document.activeElement.blur(); }
nuevoObj.querySelector(".cancelar").addEventListener("click", cerrarNuevoObjetivo);
nuevoObj.addEventListener("click", (e) => { if (e.target === nuevoObj) cerrarNuevoObjetivo(); });
fObj.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = fObj.name.value.trim();
  if (!name) { msgObj.textContent = "Escribe qué buscas"; fObj.name.focus(); return; }
  const t = parseFloat(fObj.target.value), boton = fObj.querySelector(".primario");
  boton.disabled = true; msgObj.textContent = "";
  try {
    const w = await guardarObjetivo({ name, cat: fObj.cat.value, kind: fObj.kind.value, grade: fObj.grade.value.trim(), target: isNaN(t) ? null : t, ref: fObj.ref.value.trim() }, guardarDatos());
    (DATOS.objetivos = DATOS.objetivos || []).push(w);
    repintarPantallas(); repintarMovil();
    cerrarNuevoObjetivo();
    avisoBreve("Añadido a tus objetivos" + prueba());
  } catch (err) {
    msgObj.textContent = err.message === "sin-sesion" ? "Inicia sesión para guardar objetivos" : "No se pudo guardar. Inténtalo otra vez.";
  } finally { boton.disabled = false; }
});

// Pieza nueva desde su mueble: solo las categorías y tipos que van a ese mueble (las mismas reglas que la app).
// Al guardarla se vuelve a montar la colección y aparece en el primer hueco libre.
const OPC_MUEBLE = {
  marco: (cat) => ({ cats: [[cat, CATN[cat]]], tipos: () => [["Graded", "Graded (gradeada)"], ["Suelta", "Suelta (sin gradear)"]] }),
  vitrina: { cats: [["otro", "Varios (figuras, consolas, objetos…)"], ["arte", "Láminas / arte"], ["vhs", "VHS"], ["pokemon", "Pokémon (sellado)"], ["dragonball", "Dragon Ball (sellado)"], ["futbol", "Fútbol (sellado)"]],
    tipos: (cat) => (cat === "arte" ? [["Lámina", "Lámina"]] : ["pokemon", "dragonball", "futbol"].includes(cat) ? [["Sellado", "Sellado (caja, ETB, sobres…)"]] : [["Suelta", "Sin sellar"], ["Sellado", "Sellado"]]) },
  expositor: { cats: [["videojuegos", "Videojuegos"]], tipos: () => [["Sellado", "Sellado (nuevo)"], ["Suelta", "Suelto"], ["Graded", "Graded"]] },
};
const opcMueble = (m) => (m.id.startsWith("marco_") ? OPC_MUEBLE.marco(m.id.slice(6)) : OPC_MUEBLE[m.id]);
const nuevaPieza = $("nuevaPieza"), fPz = nuevaPieza.querySelector("form"), msgPz = nuevaPieza.querySelector(".msg");
let muebleNuevo = null;
const opciones = (l) => l.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("");
function tiposPieza() {
  const o = opcMueble(muebleNuevo), prev = fPz.kind.value;
  fPz.kind.innerHTML = opciones(o.tipos(fPz.cat.value));
  if ([...fPz.kind.options].some((x) => x.value === prev)) fPz.kind.value = prev;
  dondePieza();
}
function dondePieza() {
  const g = fPz.kind.value === "Graded";
  nuevaPieza.querySelectorAll('[data-solo="graded"]').forEach((l) => (l.hidden = !g));
  const balda = { arte: "láminas", vhs: "VHS", otro: "varios" }[fPz.cat.value];
  fPz.querySelector(".donde").textContent = muebleNuevo.id === "vitrina"
    ? `Irá a la vitrina, balda de ${fPz.kind.value === "Sellado" ? "sellado" : balda}, en el primer hueco libre.`
    : `Irá ${muebleNuevo.id === "expositor" ? "al expositor de PlayStation" : "al marco de " + muebleNuevo.nombre}, en el primer hueco libre.`;
}
fPz.cat.addEventListener("change", tiposPieza);
fPz.kind.addEventListener("change", dondePieza);
function abrirNuevaPieza(m) {
  muebleNuevo = m;
  fPz.reset(); msgPz.textContent = "";
  const o = opcMueble(m);
  fPz.cat.innerHTML = opciones(o.cats);
  nuevaPieza.querySelector('[data-solo="cat"]').hidden = o.cats.length < 2;
  fPz.querySelector("h3").textContent = "Añadir pieza · " + m.nombre;
  tiposPieza();
  nuevaPieza.classList.remove("oculto"); nuevaPieza.setAttribute("aria-hidden", "false");
  setTimeout(() => fPz.name.focus(), 50);
}
function cerrarNuevaPieza() { nuevaPieza.classList.add("oculto"); nuevaPieza.setAttribute("aria-hidden", "true"); document.activeElement && document.activeElement.blur(); }
nuevaPieza.querySelector(".cancelar").addEventListener("click", cerrarNuevaPieza);
nuevaPieza.addEventListener("click", (e) => { if (e.target === nuevaPieza) cerrarNuevaPieza(); });
fPz.pull.addEventListener("change", () => { fPz.paid.disabled = fPz.pull.checked; });
fPz.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = fPz.name.value.trim();
  if (!name) { msgPz.textContent = "Pon al menos el nombre"; fPz.name.focus(); return; }
  const num = (x) => { const v = parseFloat(x.value); return isNaN(v) ? null : v; };
  const p = { name, cat: fPz.cat.value, kind: fPz.kind.value, set: fPz.set.value.trim(), grade: fPz.kind.value === "Graded" ? fPz.grade.value.trim() : "",
    cert: fPz.kind.value === "Graded" ? fPz.cert.value.replace(/s+/g, "") : "", qty: Math.max(1, parseInt(fPz.qty.value, 10) || 1),
    paid: fPz.pull.checked ? null : num(fPz.paid), pull: fPz.pull.checked, value: num(fPz.value), ref: fPz.ref.value.trim() };
  if (destino(p) !== muebleNuevo.id) { msgPz.textContent = "Esta pieza no va en este mueble"; return; }
  // Si ya tienes ese producto: sin enlace, se usa el del primero; sin valor, su ficha de mercado (valor, historial).
  const r = !p.ref && DATOS ? gemela(DATOS.items, p, "ref") : null;
  if (r) Object.assign(p, { ref: r.ref, set: p.set || r.set || "" });
  const g = p.value == null && DATOS ? gemela(DATOS.items, p) : null;
  if (g) Object.assign(p, { value: g.value, history: g.history, source: g.source, sourceName: g.sourceName, ref: p.ref || g.ref || "", set: p.set || g.set || "" });
  const boton = fPz.querySelector(".primario");
  boton.disabled = true; msgPz.textContent = "";
  try {
    const it = await guardarPieza(p, guardarDatos());
    cerrarNuevaPieza();
    await ponerPieza(it);
  } catch (err) {
    console.error(err);
    msgPz.textContent = err.message === "sin-sesion" ? "Inicia sesión para añadir piezas" : "No se pudo guardar. Inténtalo otra vez.";
  } finally { boton.disabled = false; }
});
// Móvil: las cajas (ETB, UPC) llevan una capa de barniz (clearcoat) que duplica los reflejos que calcula la GPU en
// cada píxel; en el móvil se quita (se nota apenas un brillo menos) y el resto del material queda igual.
function aligerar(grupo) {
  if (!LIGERO) return;
  grupo.traverse((o) => {
    if (o.isMesh) for (const m of [].concat(o.material)) if (m.clearcoat) { m.clearcoat = 0; m.needsUpdate = true; }
  });
}
// Miniatura de las listas del ordenador: la imagen de la pieza (oficial o foto) y, si no tiene, una foto de su
// pieza 3D de la habitación (una caja recién añadida, por ejemplo), hecha aparte con su luz de estudio.
let PIEZAS3D = [];
const fotos3d = new Map();
let lienzo3d = null;
function foto3d(it, lado = 160) {
  if (fotos3d.has(it.id)) return fotos3d.get(it.id);
  const p = PIEZAS3D.find((q) => q.it.id === it.id);
  if (!p || !escena.environment) return null;
  const m = MUEBLES.find((q) => q.id === p.mueble);
  const esc = new THREE.Scene();
  esc.environment = escena.environment; esc.environmentIntensity = escena.environmentIntensity;
  const copia = p.obj.clone(true);
  p.obj.updateWorldMatrix(true, true);
  p.obj.matrixWorld.decompose(copia.position, copia.quaternion, copia.scale);
  esc.add(copia, new THREE.AmbientLight(0xffffff, 0.5));
  copia.updateMatrixWorld(true);
  const caja = new THREE.Box3().setFromObject(copia), c = caja.getCenter(new THREE.Vector3()), r = caja.getSize(new THREE.Vector3()).length() / 2;
  if (!isFinite(r) || r <= 0) return null;
  // De frente (hacia la habitación), un poco de lado y desde algo más arriba: se ven el frontal y un canto.
  const dir = (m ? m.normal.clone() : new THREE.Vector3(0, 0, 1)).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.4).add(new THREE.Vector3(0, 0.25, 0)).normalize();
  const cam = new THREE.PerspectiveCamera(28, 1, r / 20, r * 20);
  cam.position.copy(c).addScaledVector(dir, (r / Math.sin(THREE.MathUtils.degToRad(14))) * 0.82);
  cam.lookAt(c);
  const luz = new THREE.DirectionalLight(0xffffff, 1.4);
  luz.position.copy(cam.position).add(new THREE.Vector3(0, r * 2, 0)); luz.target = copia; esc.add(luz);
  const N = lado * 2;
  if (!lienzo3d) lienzo3d = new THREE.WebGLRenderTarget(N, N, { samples: 4 });
  lienzo3d.texture.colorSpace = THREE.SRGBColorSpace;
  const antes = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alfa = renderer.getClearAlpha();
  renderer.setRenderTarget(lienzo3d); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(esc, cam);
  const px = new Uint8Array(N * N * 4);
  renderer.readRenderTargetPixels(lienzo3d, 0, 0, N, N, px);
  renderer.setRenderTarget(antes); renderer.setClearColor(color, alfa);
  // WebGL lee de abajo arriba: se da la vuelta al pasarla a un lienzo.
  const tmp = document.createElement("canvas"); tmp.width = tmp.height = N;
  const img = tmp.getContext("2d").createImageData(N, N);
  for (let y = 0; y < N; y++) img.data.set(px.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4);
  tmp.getContext("2d").putImageData(img, 0, 0);
  const out = document.createElement("canvas"); out.width = out.height = lado;
  out.getContext("2d").drawImage(tmp, 0, 0, lado, lado);
  fotos3d.set(it.id, out);
  return out;
}
// (La luz de estudio llega un poco después que las piezas: se espera a ella.)
const conLuz = () => new Promise((ok) => { const t0 = Date.now(), mira = () => (escena.environment || Date.now() - t0 > 15000 ? ok() : setTimeout(mira, 250)); mira(); });
const miniaturaPieza = (it, D) => miniatura(it, D).then((c) => c || conLuz().then(() => foto3d(it)));

// Lee la colección y la monta en los muebles (una sola vez por carga de página).
let acceso = null, cargada = false;
function cargarColeccion(demo = false) {
  if (cargada) return;
  cargada = true;
  estado.textContent = "Cargando tu colección…";
  leerColeccion(demo)
    .then((D) => {
      if (!D) { cargada = false; estado.textContent = ""; acceso && acceso.mostrar(); return; }
      return montarColeccion(escena, RAIZ, renderer, D).then((res) => {
        aligerar(res.grupo); vestirPiezas(res.piezas);
        DATOS = D; grupoCol = res.grupo; PIEZAS3D = res.piezas;
        prepararMuebles(RAIZ, res.piezas, cajaVacio, montarPantallas(escena, D, JSON.parse(sessionStorage.getItem("hab-pc") || "{}"), miniaturaPieza));
        avisoEbay();
        costesSobre();
        estado.textContent = (D.origen === "sesion" ? "Tu colección" : "Copia de prueba") + " · " + D.items.length + " piezas";
        $("salirCuenta").hidden = D.origen !== "sesion";
        $("exportar").hidden = false;
        barra.classList.remove("oculto"); marcarVista("Habitación");
        pista(LIGERO ? "Toca un mueble o una pieza · arrastra para mirar" : "Pulsa un mueble o una pieza · arrastra para mirar · W A S D para pasear", 9000);
      });
    })
    .catch((e) => { console.error(e); cargada = false; estado.textContent = "No se ha podido cargar la colección"; });
}
// Salir: sin ventana del navegador; el botón pide un segundo toque para confirmar.
let salirListo = 0;
$("salirCuenta").addEventListener("click", (e) => {
  const b = e.currentTarget;
  if (Date.now() < salirListo) { b.textContent = "Saliendo…"; b.disabled = true; acceso && acceso.salir(); return; }
  salirListo = Date.now() + 4000;
  b.textContent = "¿Seguro? Toca otra vez";
  setTimeout(() => { if (!b.disabled) b.textContent = "Salir de la cuenta"; }, 4000);
});
// Mete la pieza en los datos y vuelve a montar la colección (las demás conservan sus huecos).
let RAIZ = null, grupoCol = null;
async function ponerPieza(it) {
  DATOS.items.push(it);
  await remontar();
}
// Vuelve a montar las piezas en los muebles (pieza nueva o cambio de hueco) y repinta lo que depende de ellas.
async function remontar() {
  const res = await montarColeccion(escena, RAIZ, renderer, DATOS);
  aligerar(res.grupo); vestirPiezas(res.piezas);
  if (grupoCol) escena.remove(grupoCol);
  grupoCol = res.grupo; PIEZAS3D = res.piezas;
  for (const m of MUEBLES) if (m.id !== "escritorio") m.piezas = res.piezas.filter((p) => p.mueble === m.id);
  if (actual && modo === "mueble") resumen(actual);
  flechas();
  $("estado").textContent = (DATOS.origen === "sesion" ? "Tu colección" : "Copia de prueba") + " · " + DATOS.items.length + " piezas";
  repintarPantallas(); repintarMovil();
  avisoEbay();
  costesSobre();
}

// Cambios hechos desde otro sitio (el móvil, otra pestaña, la revisión diaria…): al volver a esta pestaña, y cada
// pocos minutos mientras se ve, se lee otra vez la colección; si ha cambiado, se vuelven a montar las piezas y se
// repintan los monitores. Si en ese momento se está mirando una pieza o una ficha, espera a que se deje.
const CAMPOS = ["items", "ventas", "objetivos", "media", "resumen", "ajustes"];
const huella = (D) => JSON.stringify(CAMPOS.map((k) => D[k] ?? null));
let releyendo = false, ultimaLectura = Date.now(), pendiente = null;
const libre = () => !fichaAbierta() && !formAbierto() && !MOVER && !guardandoHueco && (["dentro", "fuera", "mueble"].includes(modo) || (modo === "pieza" && piezaSel && piezaSel.it.pc));
async function releerColeccion(forzar = false) {
  if (releyendo || !DATOS || DATOS.origen !== "sesion" || (import.meta.env.DEV && window.__labSinGuardar)) return;
  if (!forzar && Date.now() - ultimaLectura < 15000) return;
  releyendo = true;
  try {
    const D = pendiente || await leerColeccion();
    ultimaLectura = Date.now();
    if (!D || huella(D) === huella(DATOS)) { pendiente = null; return; }
    if (!libre()) { pendiente = D; return; }   // se aplica en la siguiente vuelta
    pendiente = null;
    for (const k of CAMPOS) DATOS[k] = D[k];   // el mismo objeto: los monitores lo siguen usando
    await remontar();
  } catch (e) { console.error(e); } finally { releyendo = false; }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") releerColeccion(); });
addEventListener("focus", () => releerColeccion());
setInterval(() => { if (pendiente && document.visibilityState === "visible") releerColeccion(true); }, 10000);
setInterval(() => { if (document.visibilityState === "visible") releerColeccion(true); }, 3 * 60 * 1000);

// --- Aviso de eBay: desde el día 1 de cada mes, las piezas con precio de ventas de eBay puesto a mano en un mes
// anterior (como la app, src/main.js renderEbayDue). Tocando una se abre su ficha para ponerle el precio nuevo.
function ebayPuestoEl(it) {
  if (it.valueDate) return it.valueDate;
  const h = (it.history || []).filter((p) => p.v != null).sort((a, b) => (a.d < b.d ? -1 : 1));
  let i = h.length - 1;
  while (i > 0 && h[i - 1].v === it.value) i--;
  return h.length ? h[i].d : "";
}
function avisoEbay() {
  const el = $("avisoEbay");
  if (!DATOS) { el.hidden = true; return; }
  const mes = new Date().toISOString().slice(0, 7) + "-01";
  const toca = DATOS.items.filter((it) => it.source === "ebay" && !it.pending && ebayPuestoEl(it) < mes);
  el.hidden = !toca.length;
  if (!toca.length) return;
  el.innerHTML = `<button type="button" class="ae-cab">Toca repasar los precios de eBay de este mes · ${toca.length} pieza${toca.length > 1 ? "s" : ""} <span>▾</span></button>
    <div class="ae-lista">${toca.map((it) => `<button type="button" data-ebay="${esc(it.id)}">${esc(it.name)}</button>`).join("")}
    <small>Mira las ventas cerradas y pon el valor a mano en su ficha.</small></div>`;
}
$("avisoEbay").addEventListener("click", (e) => {
  const el = $("avisoEbay");
  if (e.target.closest(".ae-cab")) { el.classList.toggle("abierto"); return; }
  const b = e.target.closest("[data-ebay]");
  if (!b || !DATOS) return;
  const it = DATOS.items.find((x) => x.id === b.dataset.ebay);
  el.classList.remove("abierto");
  if (it) fichaDe(it);
});

// --- Exportar: la colección en CSV (como el botón «Exportar» de la app), con el historial de precios y las ventas.
$("exportar").addEventListener("click", () => {
  if (!DATOS) return;
  const CAT = { pokemon: "Pokémon", dragonball: "Dragon Ball", futbol: "Fútbol", arte: "Arte", videojuegos: "Videojuegos", vhs: "VHS", otro: "Otro" };
  const FUENTE = { guia: "Guía de precios", ebay: "Ventas eBay", manual: "Sin comparables", revisar: "Revisar versión" };
  const q = (v) => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const cols = ["Nombre", "Categoría", "Tipo", "Set", "Código", "Nota", "Cert", "Cantidad", "Pagado unidad", "Valor unidad", "Pagado total", "Valor total", "Ganancia", "Ganancia %", "Fuente", "Referencia", "Revisado"];
  const filas = [...DATOS.items].sort((a, b) => (b.value || 0) * (b.qty || 1) - (a.value || 0) * (a.qty || 1)).map((it) => {
    const n = it.qty || 1, pl = it.value != null && it.paid != null ? (it.value - it.paid) * n : null;
    return [it.name, CAT[it.cat], it.kind, it.set, it.code, it.grade, it.cert, n, it.paid, it.value, it.paid != null ? +(it.paid * n).toFixed(2) : "", it.value != null ? +(it.value * n).toFixed(2) : "",
      pl != null ? +pl.toFixed(2) : "", pl != null && it.paid ? +((pl / (it.paid * n)) * 100).toFixed(1) : "", FUENTE[it.source] || "", it.ref, it.updated].map(q).join(",");
  });
  const ventas = (DATOS.ventas || []).length ? ["", "Ventas,Fecha,Cantidad,Importe,Coste", ...[...DATOS.ventas].sort((a, b) => (a.sold.d < b.sold.d ? 1 : -1))
    .map((it) => [q(it.name), it.sold.d, it.qty || 1, it.sold.price, it.paid == null ? "" : +(it.paid * (it.qty || 1)).toFixed(2)].join(","))] : [];
  const historial = ["", "Historial,Fecha,Valor unidad", ...DATOS.items.flatMap((it) => (it.history || []).map((p) => [q(it.name), p.d, p.v].join(",")))];
  const csv = "\ufeff" + [cols.join(","), ...filas, ...historial, ...ventas].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `mi-coleccion-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// Monitor en el móvil: su contenido a pantalla completa y en vertical (src/pantallas-movil.js).
function abrirPcMovil(p) {
  const izq = actual.piezas.find((q) => q.it.pantalla === "izquierda").it, der = actual.piezas.find((q) => q.it.pantalla === "derecha").it;
  abrirMovil({
    pc: izq.pc, D: DATOS, miniatura: miniaturaPieza,
    pcDer: der.pc, descargarTabla,
    tab: p.it.pantalla === "derecha" ? der.pc.dtab : izq.pc.tab,
    alCambiar() { const e = JSON.parse(sessionStorage.getItem("hab-pc") || "{}"); e.izquierda = izq.pc.estado(); e.derecha = der.pc.estado(); sessionStorage.setItem("hab-pc", JSON.stringify(e)); },
    nuevoObjetivo: abrirNuevoObjetivo, volver: () => history.back(),
    abrirFicha: (id) => { const it = DATOS.items.find((i) => i.id === id); if (it) fichaDe(it, "Volver a la lista"); },
    deshacerVenta: (id) => deshacerVenta(id), ajustePull: () => abrirAjustePull(null),
    objetivo: (a, id) => { const w = objetivoDe(id); if (a === "ebay") abrirFuera(w && ebayUrl(w)); else if (a === "wref") abrirFuera(w && refUrl(w)); else if (a === "tengo") yaLoTengo(id); else if (a === "wsi") quitarObjetivo(id); },
  });
  flechas();
}
function abrirFicha(p) {
  if (p.it.pantalla) { if (esMovil()) abrirPcMovil(p); return; }
  const it = p.it, q = it.qty || 1, pl = plOf(it), t30 = tendencia(it, 30);
  const datos = [CATN[it.cat], it.set].filter(Boolean).join(" · ");
  const chips = [it.grade, it.kind && it.kind !== "Graded" ? it.kind : "", q > 1 ? "×" + q : "", it.serial].filter(Boolean);
  ficha.innerHTML = `<div class="f-datos">${esc(datos)}</div><div class="f-nombre">${esc(it.name)}</div>
    ${chips.length ? `<div class="f-chips">${chips.map((c) => `<span>${esc(c)}</span>`).join("")}</div>` : ""}
    <div class="f-cifras">
      <div><span>Valor${q > 1 ? ` (×${q})` : ""}</span><b>${it.value == null ? "—" : fmt0(it.value * q)}</b></div>
      <div><span>${it.paidMode === "pull" ? "Coste estimado" : "Pagado"}</span><b>${it.paid == null ? "—" : fmt(it.paid * q)}</b></div>
      <div><span>Ganancia</span><b class="${pl == null ? "" : pl >= 0 ? "pos" : "neg"}">${pl == null ? "—" : (pl >= 0 ? "+" : "−") + fmt(Math.abs(pl))}</b></div>
      <div><span>30 días</span><b class="${t30 == null ? "" : t30 >= 0 ? "pos" : "neg"}">${t30 == null ? "—" : (t30 >= 0 ? "▲ " : "▼ ") + pct(t30)}</b></div>
    </div>
    <a class="f-ver" href="#">Ver ficha</a>`;
  ficha.classList.remove("oculto");
}

// --- Pasos ---
const pila = [];   // niveles abiertos: "dentro" | "mueble" | "pieza"
function abrir(nivel, historia = true) { pila.push(nivel); if (historia) history.pushState({ hab: pila.length }, ""); }
function textoAtras() {
  salir.textContent = enOrdenador() ? "← Volver al escritorio" : modo === "pieza" ? "← Volver al mueble" : "← Volver a la habitación";
  salir.classList.toggle("oculto", !pila.length);
  document.body.classList.toggle("en-pieza", pila[pila.length - 1] === "pieza");
}
// Cierra de golpe lo que haya abierto (mueble, pieza) y quita sus pasos del historial, sin mover la cámara.
let alVolver = null;
function cerrarNiveles() {
  const n = pila.length;
  if (!n) return Promise.resolve();
  cerrarBuscador(); cerrarAjustePull(); cerrarMovil();
  if (piezaSel && piezaSel.it.pc) piezaSel.it.pc.sobre(null);
  for (const el of [ficha, tarjeta, etiquetas]) el.classList.add("oculto");
  pila.length = 0; actual = piezaSel = null; vuelo = null; modo = "dentro";
  marcarVista(""); flechas(); textoAtras();
  return new Promise((ok) => {
    const t = setTimeout(() => { alVolver = null; ok(); }, 800);
    alVolver = () => { clearTimeout(t); ok(); };
    history.go(-n);
  });
}
// Lo que se encuadra de un mueble: los marcos enteros; la vitrina y el expositor, solo las baldas con piezas
// (así la cámara se acerca más y no se le cruzan la silla ni la tele).
function zonaVista(m) {
  if (m.id.startsWith("marco") || !m.piezas.length) return m.caja;
  const c = new THREE.Box3();
  m.piezas.forEach((p) => c.expandByObject(p.obj));
  const z = m.caja.clone();
  z.min.y = Math.max(m.caja.min.y, c.min.y - 0.06);
  z.max.y = Math.min(m.caja.max.y, Math.max(c.max.y + 0.1, z.min.y + 0.55));
  return z;
}
const vistaMueble = (m) => { const v = Object.values(VISTAS).find((x) => x.mueble === m.id); return v ? v.ver() : encuadre(zonaVista(m), m.normal, 1.12); };
// desdeBarra: «Volver» lleva a la vista de la habitación en vez de a donde se estaba.
function irMueble(m, historia = true, dur = 1200, desdeBarra = false) {
  if (!m || modo !== "dentro" || pila.length || alVolver) return;
  actual = m;
  const h = VISTAS["Habitación"].ver();
  vuelta = desdeBarra ? mirando(h.pos, h.target) : estadoCam();
  modo = "volando";
  quitarPista(); marcarVista(nombreVista(m));
  abrir("mueble", historia); textoAtras();
  const e = vistaMueble(m);
  volar(e.pos, e.target, dur, () => {
    modo = "mueble"; textoAtras(); resumen(m); flechas();
    if ((m.id === "vitrina" || m.id === "expositor") && m.piezas.length) pista("Arrastra " + (m.id === "vitrina" ? "una caja" : "un juego") + " para cambiar de sitio · toca para ver de cerca");
  });
}
// De un toque a una pieza que está cerca, sin pararse en su mueble («Volver» sí pasa por él).
function irDirecta(p, m) {
  if (modo !== "dentro" || pila.length || alVolver) return;
  actual = m; vuelta = estadoCam();
  abrir("mueble");
  modo = "mueble";
  irPieza(p);
  const e = vistaMueble(m); vueltaMueble = mirando(e.pos, e.target);
}
// Cámara para ver una pieza de cerca: todas sus unidades (las dos ETB apiladas, por ejemplo) o, si es un
// monitor, su pantalla de frente.
const FRENTES = { expositor: v3(1, 0, 0) };
function encuadrePieza(p) {
  if (p.it.pc) return encuadrePantalla(p.obj);
  const caja = new THREE.Box3();
  actual.piezas.filter((q) => q.it === p.it).forEach((q) => caja.expandByObject(q.obj));
  const c = caja.getCenter(v3(0, 0, 0)), t = caja.getSize(v3(0, 0, 0)), n = FRENTES[actual.id] || actual.normal;
  const vf = Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2), an = Math.abs(n.x) > 0.5 ? t.z : t.x, fo = Math.abs(n.x) > 0.5 ? t.x : t.z;
  const d = Math.max(0.24, t.y / 2 / vf / 0.5, an / 2 / (vf * camara.aspect) / 0.72) + fo / 2;
  c.y -= d * vf * 0.24;                                    // la tarjeta tapa la parte de abajo: la pieza, algo más arriba
  return { pos: c.clone().addScaledVector(n, d), target: c };
}
function irPieza(p, historia = true, dur = 800) {
  piezaSel = p;
  vueltaMueble = estadoCam();
  modo = "volando"; quitarPista(); rotulo.hidden = true;
  etiquetas.classList.add("oculto");
  tarjeta.classList.add("oculto");   // la pieza (o la pantalla), sin nada que la tape
  const e = encuadrePieza(p);
  volar(e.pos, e.target, dur, () => { modo = "pieza"; textoAtras(); abrirFicha(p); flechas(); });
  abrir("pieza", historia); textoAtras();
}

// --- Pasar a la pieza (o al monitor) de al lado sin salir: flechas ‹ ›, deslizar a los lados y las teclas ← → ---
// Orden del mueble tal como se ve: de arriba abajo por filas y, en cada fila, de izquierda a derecha.
// cosas: [{ x, caja }] → x en el orden en que se ven mirando desde normal.
function ordenVisto(cosas, normal) {
  const derecha = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), normal).normalize();
  const l = cosas.map((o) => { const c = o.caja.getCenter(new THREE.Vector3()); return { x: o.x, alto: c.y, fila: o.fila ?? c.y, lado: c.dot(derecha) }; });
  l.sort((a, b) => b.fila - a.fila);
  const filas = [];
  for (const e of l) { const f = filas.find((f) => Math.abs(f[0].fila - e.fila) < 0.12); f ? f.push(e) : filas.push([e]); }
  // En una pila (misma columna) se va de abajo arriba: primero la caja de abajo y luego la de encima.
  return filas.flatMap((f) => f.sort((a, b) => (Math.abs(a.lado - b.lado) < 0.04 ? a.alto - b.alto : a.lado - b.lado))).map((e) => e.x);
}
function vecinos() {
  if (!actual) return [];
  const grupos = new Map();
  for (const p of actual.piezas) {
    if (!grupos.has(p.it)) grupos.set(p.it, { x: p, caja: new THREE.Box3() });
    grupos.get(p.it).caja.expandByObject(p.obj);
  }
  // Montones: una caja apoyada justo encima de otra (misma columna) va en la pila de la de abajo. A los lados se
  // recorren los montones (se entra por la caja de abajo); arriba y abajo, las cajas de un mismo montón.
  const derecha = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), actual.normal).normalize();
  const lado = (g) => g.caja.getCenter(new THREE.Vector3()).dot(derecha);
  const gs = [...grupos.values()].sort((a, b) => a.caja.min.y - b.caja.min.y), bases = [];
  for (const g of gs) {
    const abajo = gs.find((h) => h !== g && h.base && Math.abs(h.caja.max.y - g.caja.min.y) < 0.03 && Math.abs(lado(h) - lado(g)) < 0.04);
    g.base = abajo ? abajo.base : g;
    if (abajo) { if (!g.base.pila.some((q) => mismaCompra(q.it, g.x.it))) g.base.pila.push(g.x); } else { g.pila = [g.x]; bases.push(g); }
  }
  for (const g of gs) { g.x.pila = g.base.pila; g.x.baseMonton = g.base.x; }
  return ordenVisto(bases, actual.normal);
}
// Montón de la pieza abierta (de abajo arriba) y su posición en él.
function enPila() {
  const l = vecinos(), yo = actual.piezas.find((p) => p.it === piezaSel.it), base = yo && yo.baseMonton;
  const pila = base ? base.pila : [];
  return { l, base, pila, j: pila.findIndex((q) => mismaCompra(q.it, piezaSel.it) && (q.it === piezaSel.it || !pila.some((r) => r.it === piezaSel.it))) };
}
// Los cuadros de la pared también se recorren entre sí (los demás muebles no): Pokémon, Dragon Ball y Fútbol.
const esCuadro = (m) => !!m && m.id.startsWith("marco");
const cuadros = () => ordenVisto(MUEBLES.filter(esCuadro).map((m) => ({ x: m, caja: m.caja })), new THREE.Vector3(0, 0, 1));
const enPieza = () => modo === "pieza" || (modo === "volando" && pila[pila.length - 1] === "pieza");
const enCuadro = () => esCuadro(actual) && (modo === "mueble" || (modo === "volando" && pila[pila.length - 1] === "mueble"));
const btnAnt = $("ant"), btnSig = $("sig"), btnArr = $("arr"), btnAbj = $("abj");
// El cuadro que queda justo encima (dir -1) o debajo (dir 1) del actual: el más cercano en altura y, a igualdad, el más alineado.
// Si se acaba de llegar en vertical, la dirección contraria devuelve al cuadro de antes.
let vinoVertical = null;
function cuadroVertical(dir) {
  if (!esCuadro(actual)) return null;
  if (vinoVertical && vinoVertical.a === actual && vinoVertical.dir === -dir) return vinoVertical.desde;
  const c0 = actual.caja.getCenter(new THREE.Vector3());
  const lado = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), actual.normal).normalize();
  let mejor = null, nota = Infinity;
  for (const m of MUEBLES.filter(esCuadro)) {
    if (m === actual) continue;
    const c = m.caja.getCenter(new THREE.Vector3()), dy = (c0.y - c.y) * dir;
    if (dy < 0.12) continue;
    const n = dy + Math.abs(c.clone().sub(c0).dot(lado)) * 2;
    if (n < nota) { nota = n; mejor = m; }
  }
  return mejor;
}
function flechas() {
  let l = [], i = -1;
  let pilaV = null;
  let vPieza = null;
  if (enPieza() && piezaSel) { const e = enPila(); l = e.l; i = l.indexOf(e.base); if (e.pila.length > 1) pilaV = e; vPieza = { arr: destinoVertical(-1), abj: destinoVertical(1) }; }
  else if (enCuadro()) { l = cuadros(); i = l.indexOf(actual); }
  const ver = l.length > 1 && i >= 0;
  btnAnt.classList.toggle("oculto", !ver); btnSig.classList.toggle("oculto", !ver);
  btnAnt.disabled = !ver || i === 0; btnSig.disabled = !ver || i === l.length - 1;
  // Arriba y abajo: entre cuadros, o entre las cajas de un montón; si no hay nada en esa dirección, la flecha sale apagada.
  const vert = (enCuadro() && l.length > 1) || !!pilaV || !!(vPieza && (vPieza.arr || vPieza.abj));
  btnArr.classList.toggle("oculto", !vert); btnAbj.classList.toggle("oculto", !vert);
  btnArr.classList.toggle("en-pila", !!vPieza); btnAbj.classList.toggle("en-pila", !!vPieza);
  if (vPieza) { btnArr.disabled = !vPieza.arr; btnAbj.disabled = !vPieza.abj; }
  else { btnArr.disabled = !vert || !cuadroVertical(-1); btnAbj.disabled = !vert || !cuadroVertical(1); }
  if (movilAbierto()) [btnAnt, btnSig, btnArr, btnAbj].forEach((b) => b.classList.add("oculto"));
}
function irVecino(paso) {
  if (formAbierto()) return;
  if (modo === "mueble" && esCuadro(actual)) return irCuadro(paso);
  if (modo !== "pieza" || !piezaSel) return;
  const { l, base } = enPila(), q = l[l.indexOf(base) + paso];
  irPiezaVecina(q);
}
function irPiezaVecina(q) {
  if (!q) return;
  // Se cambia de pieza sin abrir otro paso: «Volver» sigue llevando al mueble.
  ficha.classList.add("oculto");
  if (piezaSel.it.pc) { piezaSel.it.pc.sobre(null); lienzo.style.cursor = ""; }
  piezaSel = q;
  if (q.it.pc) tarjeta.classList.add("oculto");
  modo = "volando";
  const e = encuadrePieza(q);
  volar(e.pos, e.target, 650, () => { modo = "pieza"; textoAtras(); abrirFicha(q); flechas(); });
  flechas();
}
// Al cuadro de al lado sin pasar por la habitación: «Volver» sigue llevando a la habitación.
function irCuadro(paso) {
  vinoVertical = null;
  const l = cuadros();
  volarACuadro(l[l.indexOf(actual) + paso]);
}
// Arriba (dir -1) o abajo (dir 1) desde la pieza abierta: primero dentro de su montón; si no hay más cajas en esa
// dirección, al montón de la balda de arriba o de abajo que queda más alineado. Bajando se entra por la caja de
// arriba del montón (si hay dos) y subiendo por la de abajo; si es una sola, a esa.
function destinoVertical(dir) {
  if (!piezaSel || !actual) return null;
  const { l, base, pila, j } = enPila();
  if (j >= 0 && pila[j - dir]) return pila[j - dir];
  if (!base) return null;
  const derecha = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), actual.normal).normalize();
  const caja = (p) => { const c = new THREE.Box3(); for (const q of actual.piezas) if (q.it === p.it) c.expandByObject(q.obj); return c; };
  const c0 = caja(base), x0 = c0.getCenter(new THREE.Vector3()).dot(derecha);
  const cands = l.filter((b) => b !== base).map((b) => { const c = caja(b); return { b, dy: (c0.min.y - c.min.y) * dir, dx: Math.abs(c.getCenter(new THREE.Vector3()).dot(derecha) - x0) }; })
    .filter((c) => c.dy > 0.05);
  if (!cands.length) return null;
  const balda = Math.min(...cands.map((c) => c.dy));
  const mejor = cands.filter((c) => c.dy < balda + 0.05).sort((a, b) => a.dx - b.dx)[0].b;
  const p2 = mejor.pila && mejor.pila.length ? mejor.pila : [mejor];
  return dir > 0 ? p2[p2.length - 1] : p2[0];
}
function irVertical(dir) {
  if (formAbierto()) return;
  if (modo === "pieza" && piezaSel) { irPiezaVecina(destinoVertical(dir)); return; }
  if (modo !== "mueble") return;
  const m = cuadroVertical(dir);
  if (m) vinoVertical = { desde: actual, a: m, dir };
  volarACuadro(m);
}
function volarACuadro(m) {
  if (!m) return;
  tarjeta.classList.add("oculto");
  etiquetas.classList.add("oculto");
  actual = m;
  modo = "volando";
  const e = encuadre(zonaVista(m), m.normal, 1.12);
  volar(e.pos, e.target, 800, () => { modo = "mueble"; textoAtras(); resumen(m); flechas(); });
  flechas();
}
btnAnt.addEventListener("click", () => irVecino(-1));
btnSig.addEventListener("click", () => irVecino(1));
btnArr.addEventListener("click", () => irVertical(-1));
btnAbj.addEventListener("click", () => irVertical(1));
// Un paso atrás (lo llama el atrás del navegador).
function retroceder() {
  const nivel = pila.pop();
  if (nivel === "pieza") {
    cerrarBuscador(); cerrarAjustePull();
    ficha.classList.add("oculto");
    if (piezaSel && piezaSel.it.pc) { piezaSel.it.pc.sobre(null); lienzo.style.cursor = ""; }
    cerrarMovil();
    piezaSel = null;
    modo = "volando";
    flechas();
    textoAtras();
    volarA(vueltaMueble, 700, () => { modo = "mueble"; textoAtras(); resumen(actual); flechas(); });   // resumen: por si la pieza se ha vendido o borrado
  } else if (nivel === "mueble") {
    tarjeta.classList.add("oculto");
    etiquetas.classList.add("oculto");
    modo = "volando";
    actual = null;
    flechas();
    marcarVista(""); quitarPista(); textoAtras();
    volarA(vuelta, 1000, () => { modo = "dentro"; });
  }
}
// «Ver ficha» abre la ficha completa (verFicha, src/ficha.js).
ficha.addEventListener("click", (e) => {
  const a = e.target.closest(".f-ver");
  if (a && piezaSel) { e.preventDefault(); verFicha(piezaSel); }
});
// Ficha completa de la pieza (src/ficha.js): la pieza sale de la balda a su visor 3D, con su panel al lado. La
// habitación se queda desenfocada detrás y sin dibujarse. Es un paso más en el historial: el atrás la cierra.
function rectPantalla(obj) {
  const b = new THREE.Box3().setFromObject(obj);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    const v = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camara);
    const x = ((v.x + 1) / 2) * innerWidth, y = ((1 - v.y) / 2) * innerHeight;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// Se escribe en la base de datos solo con sesión y fuera del modo prueba (__labSinGuardar, en desarrollo).
const guardarDatos = () => !!DATOS && DATOS.origen === "sesion" && !(import.meta.env.DEV && window.__labSinGuardar);
// La ficha de cualquier pieza sin ir hasta ella (desde un aviso o una lista): se abre encima de lo que se esté viendo.
function fichaDe(it, textoCerrar = "Cerrar") {
  const q = MUEBLES.flatMap((m) => m.piezas).find((x) => x.it === it);
  if (q) verFicha(q, true, textoCerrar);
}
let saltarPop = false;   // el próximo «atrás» solo quita la ficha (abierta desde un aviso o una lista)
function verFicha(p, suelta = false, textoCerrar) {
  if (fichaAbierta()) return;
  document.body.classList.add("con-ficha");
  tonoPiezas(true); finas(null); rotulo.hidden = true;
  history.pushState({ hab: pila.length, ficha: true }, "");
  abrirFichaPieza({
    it: p.it, obj: p.obj, desde: rectPantalla(p.obj), D: DATOS,
    guardar: guardarDatos(),
    salir: () => history.back(), textoCerrar,
    alCerrar: () => document.body.classList.remove("con-ficha"),
    alCambiar: async (tipo) => {
      await remontar();
      avisoEbay();
      if (tipo === "editada") {
        // Las piezas se han vuelto a montar: la seleccionada es otro objeto (el mismo dato).
        const q = actual && actual.piezas.find((x) => x.it === p.it);
        if (q && piezaSel) { piezaSel = q; p = q; abrirFicha(q); }
      } else {
        // Vendida o borrada: fuera de la ficha y de la pieza, de vuelta al mueble (abierta suelta: solo se quita la ficha).
        if (suelta) { saltarPop = true; history.back(); } else history.go(-2);
      }
    },
  });
}
addEventListener("popstate", () => { if (alVolver) { const f = alVolver; alVolver = null; return f(); } if (saltarPop) { saltarPop = false; return; } if (fichaAbierta()) return cerrarFicha(); if (formAbierto()) { cerrarNuevoObjetivo(); cerrarNuevaPieza(); } if (pila.length && modo !== "volando") retroceder(); else if (pila.length) setTimeout(() => dispatchEvent(new PopStateEvent("popstate")), 300); });
addEventListener("keydown", (e) => {
  // Andar: W A S D (Q y E giran) y las flechas, paseando; desde un mueble, W A S D lo deja.
  if (!e.ctrlKey && !e.metaKey && !e.altKey && DATOS && !formAbierto() && !fichaAbierta() && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)
    && (modo === "dentro" ? /^(Key[WASDQE]|Arrow)/ : modo === "mueble" ? /^Key[WASDQE]$/ : /^$/).test(e.code)) { e.preventDefault(); if (!e.repeat || !teclas.size) aPasear(); teclas.add(e.code); return; }
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !formAbierto() && !fichaAbierta() && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return irVecino(e.key === "ArrowLeft" ? -1 : 1);
  if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !formAbierto() && !fichaAbierta() && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) { e.preventDefault(); return irVertical(e.key === "ArrowUp" ? -1 : 1); }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && enOrdenador() && (piezaSel.it.pc.solo ? piezaSel.it.pc.dtab === "tabla" : piezaSel.it.pc.tab === "coleccion") && !pcBuscando && !fichaAbierta() && !formAbierto()
    && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) { e.preventDefault(); abrirBuscador(piezaSel.it.pc, e.key); return; }
  if (e.key !== "Escape") return;
  if (fichaAbierta()) { history.back(); return; }
  if (formAbierto()) { cerrarNuevoObjetivo(); cerrarNuevaPieza(); return; }
  if (pila.length) history.back(); else if (DATOS && (modo === "dentro" || modo === "fuera")) irVista("Habitación");
});

// --- Carga ---------------------------------------------------------------------------------------------
{ const h = VISTAS["Habitación"].ver(); volar(h.pos, h.target, 0); }
const estado = $("estado");
montarCuarto(renderer, { ligero: LIGERO, progreso: (f) => { $("pct").textContent = Math.min(99, Math.round(f * 100)) + " %"; } }).then(({ grupo, raiz, desdeFuera: df }) => {
  desdeFuera = df;
  escena.add(grupo);
  RAIZ = raiz;
  ponerLed("#" + LED.color.getHexString(), false);
  carga.style.opacity = 0;
  $("fondo").style.display = "none";
  modo = "dentro";
  // Primero la habitación; después, la colección. Sin sesión, enseña su propia pantalla de acceso delante.
  acceso = iniciarAcceso({
    alEntrar: () => cargarColeccion(),
    alSalir: () => location.reload(),
    demo: import.meta.env.DEV ? () => cargarColeccion(true) : null,
  });
}).catch((err) => {
  carga.textContent = "No se ha podido cargar la habitación. Comprueba la conexión y recarga la página.";
  console.error(err);
});

addEventListener("resize", () => {
  medida();
  // Parado delante de algo, se vuelve a encuadrar (girar el móvil, cambiar el tamaño de la ventana).
  if (vuelo || !actual) return;
  if (modo === "mueble") { const e = vistaMueble(actual); volar(e.pos, e.target, 0); }
  else if (modo === "pieza" && piezaSel) { const e = encuadrePieza(piezaSel); volar(e.pos, e.target, 0); }
});

// Web instalable (vite-plugin-pwa): busca versión nueva al abrir y cada vez que vuelve a primer plano.
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const ver = () => reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && ver());
    setInterval(ver, 30 * 60 * 1000);
  },
});

// Para depurar desde la consola (solo en desarrollo).
if (import.meta.env.DEV) window.__lab = { FUERA, escena, camara, renderer, cam, irVista, objetivo, tocar, ponerLed, get muebles() { return MUEBLES; }, get actual() { return actual; }, get pila() { return pila; }, irMueble, irPieza, releerColeccion, foto3d, get datos() { return DATOS; }, repintarPantallas, ponerPieza, abrirNuevaPieza, verFicha, fichaDe, avisoEbay, get piezaSel() { return piezaSel; }, get modo() { return modo; } };

// --- Bucle ---------------------------------------------------------------------------------------------
let antes = performance.now();
renderer.setAnimationLoop((ahora) => {
  const dt = Math.min(0.05, Math.max(0, ahora - antes) / 1000);
  antes = ahora;
  if (modo === "cargando") return;
  if (LIGERO && movilAbierto()) return;   // móvil: con el ordenador a pantalla completa la habitación no se ve
  if (fichaAbierta()) return;   // con la ficha abierta la habitación se queda quieta y desenfocada detrás
  moverCamara(dt, performance.now());
  moverEtiquetas();
  if (!hayQueDibujar(ahora)) return;
  if (LIGERO) resolucion(ahora);
  ultimoDibujo = ahora;
  tonoPiezas(false); finas(camara);
  renderer.render(escena, camara);
});
// Se dibuja mientras algo se mueve (los vuelos de cámara, el puntero y lo que tarda en asentarse) y, quieta, solo
// dos veces por segundo (por si llega una imagen o un modelo que aún cargaba): así no gasta ni calienta.
let ultimoDibujo = 0, despierto = 0;
const camAntes = new THREE.Matrix4();
let camQuieta = 0;
function hayQueDibujar(ahora) {
  if (!camAntes.equals(camara.matrixWorld)) { camAntes.copy(camara.matrixWorld); despierto = ahora + 900; camQuieta = ahora; }
  return vuelo || ahora < despierto || ahora - ultimoDibujo > 500;
}
// Móvil: mientras la cámara se mueve se dibuja a resolución normal (1×), que es lo que da fluidez; en cuanto se
// para un momento, un fotograma nítido (hasta 1,5×).
const NITIDA = Math.min(devicePixelRatio, 1.5), MOVIENDO = Math.min(devicePixelRatio, 1);
function resolucion(ahora) {
  const r = modo === "fuera" && !dedos.size ? Math.min(NITIDA, 1.25) : vuelo || ahora - camQuieta < 180 ? MOVIENDO : NITIDA;
  if (renderer.getPixelRatio() !== r) renderer.setPixelRatio(r);
}
for (const ev of ["pointerdown", "pointermove", "pointerup", "wheel", "keydown", "resize"]) addEventListener(ev, () => { despierto = performance.now() + 900; }, { capture: true, passive: true });
