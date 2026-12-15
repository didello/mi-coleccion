// Mi Colección: la habitación 3D. Es la web entera (index.html): la colección vive en sus muebles y los dos
// monitores del escritorio hacen de ordenador (Resumen, Colección, Evolución, Ventas y Objetivos).
// De lejos se ve como un bloque que da vueltas completas despacio; la pared que queda entre la cámara y la
// habitación se vuelve de cristal para que siempre se vea lo de dentro. Al tocarlo, la cámara entra por
// el lado más cercano y dentro se puede girar de esquina a esquina (~90°) y acercar. La habitación (blender/habitacion/modelo.py) trae la luz
// horneada en un material sin iluminación, así que aquí no hay luces: solo una textura.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { abrirMovil, cerrarMovil, repintarMovil, movilAbierto, esMovil } from "./pantallas-movil.js";
import { leerColeccion, montarColeccion, cajaVacio, miniatura, guardarObjetivo, guardarPieza, destino, gemela, huecoEn, cambioDeHueco, guardarHuecos, cambiarPieza, guardarMeta, quitarDoc, ponerDoc } from "./coleccion.js";
import { montarPantallas, repintarPantallas, ebayUrl, refUrl } from "./pantallas.js";
import { excelTabla } from "./excel.js";
import { iniciarAcceso } from "./acceso.js";
import { registerSW } from "virtual:pwa-register";
import { abrirFichaPieza, fichaAbierta, cerrarFicha } from "./ficha.js";

const MODELO = import.meta.env.BASE_URL + "habitacion/habitacion.glb";
const CENTRO = new THREE.Vector3(0, 0.95, 0);
const RADIO = 3.0;                       // radio aproximado de la habitación (m)
const AZ_MIN = 0.06, AZ_MAX = Math.PI / 2 - 0.06;   // de la pared de ladrillo a la de la ventana
const POLAR_LEJOS = 0.98, POLAR_CERCA = 1.0;

// En el móvil (pantalla táctil o estrecha) se dibuja más ligero: menos resolución, sin las luces puntuales de la
// vitrina (apenas se notan) y solo cuando algo cambia. En el ordenador, todo igual que siempre.
const LIGERO = matchMedia("(pointer: coarse)").matches || matchMedia("(max-width: 700px)").matches;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, LIGERO ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
// La habitación ya trae su tono horneado (sus materiales no pasan por el tone mapping); las piezas, sí.
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.appendChild(renderer.domElement);

const escena = new THREE.Scene();
const camara = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 200);
const controles = new OrbitControls(camara, renderer.domElement);
controles.enabled = false;
controles.enablePan = false;
controles.enableDamping = true;
controles.dampingFactor = 0.08;
controles.rotateSpeed = 0.6;
controles.minAzimuthAngle = AZ_MIN;
controles.maxAzimuthAngle = AZ_MAX;
controles.minPolarAngle = 0.55;
controles.maxPolarAngle = 1.32;
controles.target.copy(CENTRO);

const $ = (id) => document.getElementById(id);
const aviso = $("aviso"), salir = $("salir"), carga = $("carga");

// Distancia para que una esfera de radio r ocupe la fracción f de la pantalla (lo más estrecho manda).
function distanciaPara(r, f) {
  const vfov = THREE.MathUtils.degToRad(camara.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camara.aspect);
  return r / Math.sin(Math.min(vfov, hfov) / 2) / f;
}
// En vertical (móvil) manda el ancho y la habitación se quedaba pequeña: ocupa más.
const lejos = () => distanciaPara(RADIO, camara.aspect < 1 ? 0.64 : 0.42);
const cerca = () => distanciaPara(RADIO, 0.95);
controles.minDistance = distanciaPara(RADIO, 2.6);

// --- Cámara en coordenadas esféricas alrededor del centro ------------------------------------------
const esf = new THREE.Spherical(lejos(), POLAR_LEJOS, Math.PI / 4);
function colocar() {
  camara.position.setFromSpherical(esf).add(CENTRO);
  camara.lookAt(CENTRO);
}

// Paredes que se vuelven de cristal: normal hacia dentro de la habitación (coordenadas de three).
const PAREDES = [
  { prefijo: "ParedLadrillo", normal: new THREE.Vector3(0, 0, 1), mallas: [], canto: null },
  { prefijo: "ParedVentana", normal: new THREE.Vector3(1, 0, 0), mallas: [], canto: null },
];
const OPACIDAD_CRISTAL = 0.1;
const _dir = new THREE.Vector3();
// La silla está delante de la vitrina y del escritorio: mientras se miran, se vuelve translúcida.
let silla = null;
function actualizarSilla(dt) {
  if (!silla) return;
  const obj = (modo === "mueble" || modo === "pieza" || modo === "volando") && actual && actual.id === "escritorio" ? 0 : actual && actual.id === "vitrina" ? 0.12 : 1;
  const m = silla.material;
  m.opacity += (obj - m.opacity) * (1 - Math.exp(-dt * 8));
  const tr = m.opacity < 0.995;
  if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
  m.depthWrite = !tr;
  silla.visible = m.opacity > 0.02;
}
// Tiras LED de la vitrina: su luz viene horneada aparte, en blanco (habitacion-vitrina-led.png, misma UV que
// el mapa de la vitrina), y aquí se suma teñida del color elegido: vitrina = base + led × color. A las piezas
// (que sí se iluminan) les llega con una luz puntual por balda del mismo color. El color se guarda en el navegador.
const LED_COLORES = [
  ["Cálida", "#ffc98a"], ["Blanca", "#ffffff"], ["Rosa", "#ff5fa8"], ["Morada", "#9a6bff"],
  ["Azul", "#4fa3ff"], ["Cian", "#3ff0e0"], ["Verde", "#57e37a"], ["Roja", "#ff4848"], ["Apagadas", "#000000"],
];
const LED = { color: new THREE.Color(localStorage.getItem("hab-led") || LED_COLORES[0][1]), uniforms: null, luces: [] };
// Una luz por balda (Blender: vitrina de x -1.15 a -0.25, frente en y = 1.58; baldas en z). Coordenadas de three.
for (const [z0, z1] of [[0.1, 0.52], [0.532, 0.98], [0.992, 1.44], [1.452, 1.91]]) {
  const l = new THREE.PointLight(0xffffff, 0, 0.9, 2);
  l.position.set(-0.7, z1 - 0.06, -1.62);
  LED.luces.push(l);
}
function ponerLed(hex, guardar = true) {
  LED.color.set(hex);
  if (guardar) localStorage.setItem("hab-led", "#" + LED.color.getHexString());
  if (LED.uniforms) LED.uniforms.ledColor.value.copy(LED.color);
  for (const l of LED.luces) { l.color.copy(LED.color); l.intensity = hex === "#000000" ? 0 : 0.06; l.visible = !LIGERO && hex !== "#000000"; }
}
function prepararVitrina(malla) {
  const t = new THREE.TextureLoader().load(import.meta.env.BASE_URL + "habitacion/habitacion-vitrina-led.png");
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  const m = malla.material;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.ledMap = { value: t };
    sh.uniforms.ledColor = { value: LED.color.clone() };
    LED.uniforms = sh.uniforms;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D ledMap;\nuniform vec3 ledColor;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb += texture2D(ledMap, vMapUv).rgb * ledColor;");
  };
  m.needsUpdate = true;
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

// «Diego’s Lab» serigrafiado por fuera de cada pared de cristal: solo se ve cuando la pared se vuelve
// transparente (al mirar la habitación por ese lado), como un rótulo esmerilado en el vidrio.
async function serigrafia(p, caja) {
  try { await document.fonts.load("700 160px Figtree"); await document.fonts.load("400 60px Figtree"); } catch {}
  const W = 2048, H = 640, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
  // Halo oscuro muy suave detrás de las letras: así el rótulo se lee también sobre el interior claro.
  g.shadowColor = "rgba(10,8,30,.55)"; g.shadowBlur = 26;
  // Rótulo: nombre grande y espaciado, filetes a los lados y una línea pequeña debajo.
  g.font = "700 200px Figtree, system-ui, sans-serif";
  g.letterSpacing = "38px";
  const texto = "DIEGO’S LAB";
  g.fillText(texto, W / 2 + 19, H * 0.42);
  const ancho = g.measureText(texto).width;
  g.lineWidth = 5;
  for (const lado of [-1, 1]) { g.beginPath(); g.moveTo(W / 2 + lado * (ancho / 2 + 50), H * 0.42); g.lineTo(W / 2 + lado * (ancho / 2 + 200), H * 0.42); g.stroke(); }
  g.font = "500 64px Figtree, system-ui, sans-serif";
  g.letterSpacing = "26px";
  g.fillText("COLLECTION · MIAMI", W / 2 + 13, H * 0.74);
  g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.3, H * 0.6); g.lineTo(W * 0.7, H * 0.6); g.stroke();
  // Grano de esmerilado: el blanco no es liso, como el vidrio al chorro de arena.
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 3; i < d.length; i += 4) if (d[i]) d[i] = d[i] * (0.72 + Math.random() * 0.28);
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // Sobre la cara exterior de la pared (la normal de PAREDES apunta hacia dentro), mirando hacia fuera.
  const t = caja.getSize(new THREE.Vector3()), cen = caja.getCenter(new THREE.Vector3());
  const largo = Math.abs(p.normal.x) > 0.5 ? t.z : t.x, grosor = Math.abs(p.normal.x) > 0.5 ? t.x : t.z;
  const w = largo * 0.78, h = (w * H) / W;
  const placa = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  placa.position.copy(cen).addScaledVector(p.normal, -(grosor / 2 + 0.004));
  placa.position.y = caja.min.y + t.y * 0.6;
  placa.rotation.y = Math.atan2(-p.normal.x, -p.normal.z);
  placa.renderOrder = 2;
  placa.visible = false;
  escena.add(placa);
  p.rotulo = placa;
}
function actualizarParedes(dt) {
  _dir.copy(camara.position).sub(CENTRO).setY(0).normalize();
  // Mirando un mueble o una pieza, las paredes son siempre opacas (la cámara puede quedar del otro lado del centro).
  const opacas = modo === "volando" || modo === "mueble" || modo === "pieza";
  for (const p of PAREDES) {
    // 1 si la cámara está del lado de dentro de la pared; 0 si la pared se interpone.
    const obj = opacas ? 1 : THREE.MathUtils.smoothstep(_dir.dot(p.normal), -0.05, 0.25);
    p.t = p.t == null ? obj : p.t + (obj - p.t) * (1 - Math.exp(-dt * 10));
    const t = p.t;
    const op = OPACIDAD_CRISTAL + (1 - OPACIDAD_CRISTAL) * t;
    for (const m of p.mallas) {
      const mat = m.material;
      mat.opacity = op;
      const cristal = op < 0.999;
      if (mat.transparent !== cristal) { mat.transparent = cristal; mat.needsUpdate = true; }
      mat.depthWrite = !cristal;
      mat.side = cristal ? THREE.DoubleSide : THREE.FrontSide;
    }
    if (p.canto) { p.canto.material.opacity = 0.55 * (1 - t); p.canto.visible = t < 0.999; }
    if (p.rotulo) { p.rotulo.material.opacity = 0.95 * (1 - t); p.rotulo.visible = t < 0.999; }
  }
}

let modo = "cargando";          // cargando | lejos | entrando | dentro | saliendo
let anim = null;                 // { desde, hasta, t0, dur, fin }
let reloj = 0;

function animar(hasta, dur, fin) {
  const v = new THREE.Vector3().copy(camara.position).sub(controles.target);
  const desde = new THREE.Spherical().setFromVector3(v);
  desde.theta = cercano(desde.theta, hasta.theta);   // por el camino corto
  anim = { desde, hasta, t0: performance.now(), dur, fin, tDesde: controles.target.clone() };
}
const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Ángulo equivalente a a más cercano a ref (para girar siempre por el camino corto).
const cercano = (a, ref) => a + Math.round((ref - a) / (2 * Math.PI)) * 2 * Math.PI;

function entrar() {
  modo = "entrando";
  renderer.domElement.style.cursor = "";
  abrir("dentro");
  aviso.classList.add("oculto");
  // Entra por el punto del margen de esquina a esquina más cercano a donde esté la cámara.
  const centro = (AZ_MIN + AZ_MAX) / 2;
  const rel = cercano(esf.theta, centro) - centro;
  const az = centro + THREE.MathUtils.clamp(rel, -(AZ_MAX - AZ_MIN) / 2 + 0.15, (AZ_MAX - AZ_MIN) / 2 - 0.15);
  esf.theta = cercano(esf.theta, az);
  camara.position.setFromSpherical(esf).add(CENTRO);
  animar(new THREE.Spherical(cerca(), POLAR_CERCA, az), 1600, () => {
    modo = "dentro";
    controles.maxDistance = lejos() * 0.8;
    controles.enabled = true;
    salir.classList.remove("oculto");
    textoAtras();
  });
}

function alejar() {
  modo = "saliendo";
  controles.enabled = false;
  salir.classList.add("oculto");
  animar(new THREE.Spherical(lejos(), POLAR_LEJOS, esf.theta), 1300, () => {
    modo = "lejos";
    reloj = 0; Object.assign(GIRO, { phi: POLAR_LEJOS, vTheta: 0, vPhi: 0, auto: 1, pausa: 0 });
    aviso.classList.remove("oculto");
  });
}
salir.addEventListener("click", () => history.back());

// --- Tocar el bloque (sin arrastrar) para entrar -----------------------------------------------------
const rayo = new THREE.Raycaster();
let pulsado = null;
const enOrdenador = () => modo === "pieza" && piezaSel && piezaSel.it.pc;
// Vista de lejos: arrastrar gira la habitación a mano (con inercia); al soltarla, a los pocos segundos vuelve a
// girar sola, poco a poco. Tocar sin arrastrar sigue entrando.
const GIRO = { arrastre: null, vTheta: 0, vPhi: 0, phi: POLAR_LEJOS, pausa: 0, auto: 1 };
// --- Mover cajas en la vitrina: pulsar una y arrastrarla a otro hueco (las demás se recolocan al soltar) ---
let MOVER = null;   // { p, x, y, activo, objs: [{ o, p0 }], plano, punto0, s0, clave, destino }
const marcaHueco = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.16, depthWrite: false }));
marcaHueco.visible = false; marcaHueco.renderOrder = 9;
escena.add(marcaHueco);
const _pm = new THREE.Vector3();
function puntoEnPlano(x, y, plano) {
  rayo.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camara);
  return rayo.ray.intersectPlane(plano, new THREE.Vector3());
}
function empezarMover() {
  const m = MOVER, s0 = m.p.obj.userData.hueco;
  m.activo = true; m.s0 = s0; m.clave = m.p.obj.userData.clave;
  m.objs = actual.piezas.filter((q) => q.obj.userData.hueco === s0).map((q) => ({ o: q.obj, p0: q.obj.position.clone() }));
  const c = new THREE.Box3(); m.objs.forEach(({ o }) => c.expandByObject(o));
  m.plano = new THREE.Plane(new THREE.Vector3(0, 0, 1), -c.getCenter(_pm).z);
  m.punto0 = puntoEnPlano(m.x, m.y, m.plano);
  etiquetas.classList.add("oculto");
  renderer.domElement.style.cursor = "grabbing";
}
function moverA(x, y) {
  const m = MOVER, q = m.punto0 && puntoEnPlano(x, y, m.plano);
  if (!q) return;
  const d = q.clone().sub(m.punto0);
  m.objs.forEach(({ o, p0 }) => o.position.set(p0.x + d.x, p0.y + d.y, p0.z + 0.04));
  const h = huecoEn(q);
  m.destino = h ? h.s : null;
  marcaHueco.visible = !!h && h.s !== m.s0;
  if (h) { h.caja.getCenter(marcaHueco.position); h.caja.getSize(marcaHueco.scale); }
  despierto = performance.now() + 900;
}
async function soltarMover() {
  const m = MOVER; MOVER = null; marcaHueco.visible = false;
  renderer.domElement.style.cursor = "";
  const cambios = m.destino != null ? cambioDeHueco(m.clave, m.destino) : [];
  if (!cambios.length) { m.objs.forEach(({ o, p0 }) => o.position.copy(p0)); etiquetas.classList.remove("oculto"); despierto = performance.now() + 900; return; }
  try { await guardarHuecos(cambios, DATOS.origen === "sesion" && !(import.meta.env.DEV && window.__labSinGuardar)); }
  catch (err) { console.error(err); $("estado").textContent = "No se pudo guardar el cambio de hueco"; }
  await remontar();
}

renderer.domElement.addEventListener("pointerdown", (e) => {
  pulsado = { x: e.clientX, y: e.clientY };
  if (modo === "mueble" && actual && actual.id === "vitrina" && e.isPrimary) {
    const p = piezaEn(e.clientX, e.clientY);
    if (p && p.obj.userData.hueco != null) { MOVER = { p, x: e.clientX, y: e.clientY, activo: false }; renderer.domElement.setPointerCapture(e.pointerId); }
  }
  if (modo === "lejos" && e.isPrimary) {
    GIRO.arrastre = { x: e.clientX, y: e.clientY, t: performance.now() };
    GIRO.vTheta = GIRO.vPhi = 0;
    renderer.domElement.setPointerCapture(e.pointerId);
    renderer.domElement.style.cursor = "grabbing";
  }
  // En el ordenador, una pestaña se puede arrastrar para cambiarla de orden.
  if (enOrdenador() && piezaSel.it.pc.agarrar(uvPantalla(e.clientX, e.clientY))) renderer.domElement.setPointerCapture(e.pointerId);
});
function soltarGiro() {
  if (!GIRO.arrastre) return;
  if (performance.now() - GIRO.arrastre.t > 90) GIRO.vTheta = GIRO.vPhi = 0;   // se paró antes de soltar: sin inercia
  GIRO.arrastre = null;
  GIRO.pausa = performance.now() + 3500;
  renderer.domElement.style.cursor = modo === "lejos" ? "grab" : "";
}
renderer.domElement.addEventListener("pointercancel", () => { soltarGiro(); if (MOVER && MOVER.activo) { MOVER.destino = null; soltarMover(); } MOVER = null; });
renderer.domElement.addEventListener("pointerup", (e) => {
  soltarGiro();
  if (MOVER) { const m = MOVER; if (m.activo) { pulsado = null; return soltarMover(); } MOVER = null; }
  if (enOrdenador() && piezaSel.it.pc.soltar()) { pulsado = null; return; }
  // Deslizar a los lados viendo una pieza: a la de al lado (hacia la izquierda, la siguiente).
  if (pulsado && (modo === "pieza" || (modo === "mueble" && esCuadro(actual)))) {
    const dx = e.clientX - pulsado.x, dy = e.clientY - pulsado.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { pulsado = null; return irVecino(dx < 0 ? 1 : -1); }
    // En los cuadros, deslizar hacia arriba lleva al de abajo y hacia abajo al de arriba (como pasar página en vertical).
    if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.5) { pulsado = null; return irVertical(dy < 0 ? 1 : -1); }
  }
  if (!pulsado || Math.hypot(e.clientX - pulsado.x, e.clientY - pulsado.y) > 8) return;
  pulsado = null;
  if (modo === "dentro") return irMueble(muebleEn(e.clientX, e.clientY));
  if (modo === "mueble") { const p = piezaEn(e.clientX, e.clientY); if (p) irPieza(p); return; }
  if (modo === "pieza" && piezaSel && piezaSel.it.pc) return tocarPantalla(e.clientX, e.clientY);
  if (modo === "pieza") return history.back();   // tocar fuera de la tarjeta la cierra
  if (modo !== "lejos") return;
  const p = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  rayo.setFromCamera(p, camara);
  if (rayo.intersectObjects(escena.children, true).length) entrar();
});
renderer.domElement.addEventListener("pointermove", (e) => {
  if (MOVER) {
    if (!MOVER.activo && Math.hypot(e.clientX - MOVER.x, e.clientY - MOVER.y) > 10) empezarMover();
    if (MOVER.activo) { moverA(e.clientX, e.clientY); return; }
  }
  if (GIRO.arrastre && modo === "lejos") {
    const a = GIRO.arrastre, ahora = performance.now(), dt = Math.max(1, ahora - a.t);
    const k = (2.4 * Math.PI) / Math.max(innerWidth, 600);   // ~ media vuelta por pantalla de ancho
    const dTh = -(e.clientX - a.x) * k, dPh = -(e.clientY - a.y) * k * 0.6;
    esf.theta += dTh;
    GIRO.phi = THREE.MathUtils.clamp(GIRO.phi + dPh, 0.6, 1.3);
    // Velocidad suavizada y con tope (un tirón rápido no la pone a dar vueltas sin fin).
    const lim = (v, m) => THREE.MathUtils.clamp(v, -m, m);
    GIRO.vTheta = lim(GIRO.vTheta * 0.5 + (dTh / Math.max(dt, 16)) * 500, 4);
    GIRO.vPhi = lim(GIRO.vPhi * 0.5 + (dPh / Math.max(dt, 16)) * 500, 1.2);
    a.x = e.clientX; a.y = e.clientY; a.t = ahora;
    GIRO.auto = 0;
    return;
  }
  if (modo === "lejos" && e.pointerType === "mouse" && !e.buttons) renderer.domElement.style.cursor = "grab";
  if (enOrdenador() && piezaSel.it.pc.arrastre) { piezaSel.it.pc.arrastrar(uvPantalla(e.clientX, e.clientY)); renderer.domElement.style.cursor = "grabbing"; return; }
  if (e.pointerType !== "mouse" || e.buttons) return;
  if (modo === "dentro") resaltar(muebleEn(e.clientX, e.clientY));
  else if (modo === "mueble") renderer.domElement.style.cursor = piezaEn(e.clientX, e.clientY) ? "pointer" : "";
  else if (modo === "pieza" && piezaSel && piezaSel.it.pc) renderer.domElement.style.cursor = piezaSel.it.pc.sobre(uvPantalla(e.clientX, e.clientY)) ? "pointer" : "";
});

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
let vuelta = null;         // cámara a la que volver al salir del mueble: { pos, target }
let vueltaMueble = null;   // cámara del mueble, para volver desde la pieza
let vuelo = null;          // { p0, p1, q0, q1, t0, dur, fin }
const mirada = new THREE.Vector3().copy(CENTRO);   // a dónde mira la cámara fuera de los controles

function volar(pos, target, dur, fin) {
  vuelo = { p0: camara.position.clone(), p1: pos.clone(), q0: mirada.clone(), q1: target.clone(), t0: performance.now(), dur, fin };
}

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

// Contorno que resalta el mueble bajo el puntero.
const resalte = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.9, depthTest: false }));
resalte.visible = false;
resalte.renderOrder = 10;
escena.add(resalte);
function resaltar(m) {
  resalte.visible = !!m;
  renderer.domElement.style.cursor = m ? "pointer" : "";
  if (!m) return;
  m.caja.getCenter(resalte.position);
  m.caja.getSize(resalte.scale);
}
// Cuánto recorre el rayo dentro de la caja: si solo la roza (un mueble del fondo que asoma por el borde), en el
// móvil no cuenta, y gana el que esté más cerca del dedo.
function cuerda(r, b) {
  let t0 = -Infinity, t1 = Infinity;
  for (const k of ["x", "y", "z"]) { const a = (b.min[k] - r.origin[k]) / r.direction[k], c = (b.max[k] - r.origin[k]) / r.direction[k]; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); }
  return t1 - t0;
}
function muebleEn(x, y) {
  rayo.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camara);
  let mejor = null, dm = Infinity;
  const p = new THREE.Vector3();
  for (const m of MUEBLES) if (rayo.ray.intersectBox(m.caja, p)) { if (esMovil() && cuerda(rayo.ray, m.caja) < 0.06) continue; const d = p.distanceTo(rayo.ray.origin); if (d < dm) { dm = d; mejor = m; } }
  // Con el dedo, los muebles pequeños (los cuadros) cuestan de acertar: vale tocar cerca de su contorno.
  if (!mejor && esMovil()) {
    let dmin = 36;
    for (const m of MUEBLES) {
      const b = m.caja, q = [];
      for (const cx of [b.min.x, b.max.x]) for (const cy of [b.min.y, b.max.y]) for (const cz of [b.min.z, b.max.z]) q.push(new THREE.Vector3(cx, cy, cz).project(camara));
      if (q.some((v) => v.z > 1)) continue;
      const sx = q.map((v) => ((v.x + 1) / 2) * innerWidth), sy = q.map((v) => ((1 - v.y) / 2) * innerHeight);
      const dx = Math.max(Math.min(...sx) - x, 0, x - Math.max(...sx)), dy = Math.max(Math.min(...sy) - y, 0, y - Math.max(...sy));
      const d = Math.hypot(dx, dy);
      if (d < dmin) { dmin = d; mejor = m; }
    }
  }
  return mejor;
}
function piezaEn(x, y) {
  if (!actual) return null;
  rayo.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camara);
  const hit = rayo.intersectObjects(actual.piezas.map((p) => p.obj), true)[0];
  if (!hit) return null;
  let o = hit.object;
  while (o && !o.userData.pieza) o = o.parent;
  return o ? actual.piezas.find((p) => p.obj === o) : null;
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
        aligerar(res.grupo);
        DATOS = D; grupoCol = res.grupo; PIEZAS3D = res.piezas;
        prepararMuebles(RAIZ, res.piezas, cajaVacio, montarPantallas(escena, D, JSON.parse(sessionStorage.getItem("hab-pc") || "{}"), miniaturaPieza));
        avisoEbay();
        costesSobre();
        estado.textContent = (D.origen === "sesion" ? "Tu colección" : "Copia de prueba") + " · " + D.items.length + " piezas";
        $("salirCuenta").hidden = D.origen !== "sesion";
        $("exportar").hidden = false;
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
  aligerar(res.grupo);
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
const libre = () => !fichaAbierta() && !formAbierto() && !anim && (["lejos", "dentro", "mueble"].includes(modo) || (modo === "pieza" && piezaSel && piezaSel.it.pc));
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
  salir.textContent = modo === "pieza" && piezaSel && piezaSel.it.pc ? "← Volver al escritorio" : modo === "pieza" ? "← Volver al mueble" : modo === "mueble" ? "← Volver a la habitación" : "← Alejar";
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
function irMueble(m, historia = true, dur = 1200) {
  if (!m || modo !== "dentro") return;
  resaltar(null);
  actual = m;
  vuelta = { pos: camara.position.clone(), target: controles.target.clone() };
  mirada.copy(controles.target);
  controles.enabled = false;
  modo = "volando";
  const e = encuadre(zonaVista(m), m.normal, 1.12);
  volar(e.pos, e.target, dur, () => { modo = "mueble"; textoAtras(); resumen(m); flechas(); });
  abrir("mueble", historia);
}
// Cámara para ver una pieza de cerca: todas sus unidades (las dos ETB apiladas, por ejemplo) o, si es un
// monitor, su pantalla de frente.
function encuadrePieza(p) {
  const caja = new THREE.Box3();
  actual.piezas.filter((q) => q.it === p.it).forEach((q) => caja.expandByObject(q.obj));
  const e = p.it.pc ? encuadrePantalla(p.obj) : encuadre(caja, actual.normal, 1.7);
  // La tarjeta tapa la parte de abajo de la pantalla: la pieza sube a la parte de arriba.
  const vis = 2 * e.pos.distanceTo(e.target) * Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2);
  const baja = p.it.pc ? 0 : vis * 0.16;
  e.pos.y -= baja; e.target.y -= baja;
  return e;
}
function irPieza(p, historia = true, dur = 800) {
  piezaSel = p;
  vueltaMueble = { pos: camara.position.clone(), target: mirada.clone() };
  modo = "volando";
  etiquetas.classList.add("oculto");
  if (p.it.pc || esMovil()) tarjeta.classList.add("oculto");   // en el ordenador, solo la pantalla; en el móvil, la pieza sin tapar
  const e = encuadrePieza(p);
  volar(e.pos, e.target, dur, () => { modo = "pieza"; textoAtras(); abrirFicha(p); flechas(); });
  abrir("pieza", historia);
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
  if (piezaSel.it.pc) { piezaSel.it.pc.sobre(null); renderer.domElement.style.cursor = ""; }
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
    if (piezaSel && piezaSel.it.pc) { piezaSel.it.pc.sobre(null); renderer.domElement.style.cursor = ""; }
    if (piezaSel && (piezaSel.it.pc || esMovil())) resumen(actual);
    cerrarMovil();
    piezaSel = null;
    modo = "volando";
    flechas();
    volar(vueltaMueble.pos, vueltaMueble.target, 700, () => { modo = "mueble"; textoAtras(); resumen(actual); flechas(); });   // resumen: por si la pieza se ha vendido o borrado
  } else if (nivel === "mueble") {
    tarjeta.classList.add("oculto");
    etiquetas.classList.add("oculto");
    modo = "volando";
    actual = null;
    flechas();
    volar(vuelta.pos, vuelta.target, 1000, () => {
      actual = null;
      modo = "dentro";
      controles.target.copy(vuelta.target);
      controles.enabled = true;
      textoAtras();
    });
  } else if (nivel === "dentro") {
    alejar();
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
addEventListener("popstate", () => { if (saltarPop) { saltarPop = false; return; } if (fichaAbierta()) return cerrarFicha(); if (formAbierto()) { cerrarNuevoObjetivo(); cerrarNuevaPieza(); } if (pila.length && modo !== "volando" && !anim) retroceder(); else if (pila.length) setTimeout(() => dispatchEvent(new PopStateEvent("popstate")), 300); });
addEventListener("keydown", (e) => {
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !formAbierto() && !fichaAbierta() && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return irVecino(e.key === "ArrowLeft" ? -1 : 1);
  if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !formAbierto() && !fichaAbierta() && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) { e.preventDefault(); return irVertical(e.key === "ArrowUp" ? -1 : 1); }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && enOrdenador() && (piezaSel.it.pc.solo ? piezaSel.it.pc.dtab === "tabla" : piezaSel.it.pc.tab === "coleccion") && !pcBuscando && !fichaAbierta() && !formAbierto()
    && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) { e.preventDefault(); abrirBuscador(piezaSel.it.pc, e.key); return; }
  if (e.key !== "Escape") return;
  if (fichaAbierta()) { history.back(); return; }
  if (formAbierto()) { cerrarNuevoObjetivo(); cerrarNuevaPieza(); return; }
  if (pila.length) history.back();
});

// --- Carga ---------------------------------------------------------------------------------------------
new GLTFLoader().load(MODELO, (gltf) => {
  const raiz = gltf.scene;
  raiz.traverse((o) => {
    if (o.isMesh && o.material.map) o.material.map.anisotropy = LIGERO ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : renderer.capabilities.getMaxAnisotropy();
    if (o.isMesh) o.material.toneMapped = false;
    if (o.name === "VitrinaCristal") o.material.depthWrite = false;
    if (o.isMesh && o.name.startsWith("Silla")) silla = o;
    if (o.isMesh && o.name === "Vitrina") prepararVitrina(o);
    if (o.isMesh) {
      // La ventana (su «cielo») se funde con la pared de la ventana.
      const p = PAREDES.find((p) => o.name.startsWith(p.prefijo)) || (o.name.startsWith("Cielo") ? PAREDES[1] : null);
      if (p) { o.material = o.material.clone(); p.mallas.push(o); }
    }
  });
  escena.add(raiz);
  // Ventana «real»: sin el panel de cielo liso del modelo, por el cristal se ve el fondo de verdad (el atardecer
  // de Miami que rodea la habitación).
  { const cielo = raiz.getObjectByName("Cielo"); if (cielo) cielo.visible = false; }
  for (const l of LED.luces) escena.add(l);
  ponerLed("#" + LED.color.getHexString(), false);
  // Canto de cada pared de cristal: el contorno de su caja, que solo se ve cuando la pared se funde.
  for (const p of PAREDES) {
    if (!p.mallas.length) continue;
    const caja = new THREE.Box3();
    for (const m of p.mallas.filter((m) => !m.name.startsWith("Cielo"))) caja.expandByObject(m);
    const t = new THREE.Vector3(), c = new THREE.Vector3();
    caja.getSize(t); caja.getCenter(c);
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(t.x, t.y, t.z));
    p.canto = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0, depthWrite: false }));
    p.canto.position.copy(c);
    escena.add(p.canto);
    serigrafia(p, caja);
  }
  carga.style.opacity = 0;
  modo = "lejos";
  aviso.classList.remove("oculto");
  // Primero la habitación; después, la colección.
  const estado = $("estado");
  RAIZ = raiz;
  // Sin sesión, la habitación enseña su propia pantalla de acceso (gira detrás); al entrar, carga la colección.
  acceso = iniciarAcceso({
    alEntrar: () => cargarColeccion(),
    alSalir: () => location.reload(),
    demo: import.meta.env.DEV ? () => cargarColeccion(true) : null,
  });
}, (ev) => {
  // GitHub Pages lo manda comprimido: el total es el tamaño comprimido y lo descargado ya descomprimido, así que
  // puede pasar de 100. Se queda en 99 % hasta que acaba de cargar.
  if (ev.total) $("pct").textContent = Math.min(99, Math.round((ev.loaded / ev.total) * 100)) + " %";
}, (err) => {
  carga.textContent = "No se ha podido cargar la habitación";
  console.error(err);
});

addEventListener("resize", () => {
  camara.aspect = innerWidth / innerHeight;
  camara.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  controles.minDistance = distanciaPara(RADIO, 2.6);
  if (modo === "lejos") esf.radius = lejos();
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
if (import.meta.env.DEV) window.__lab = { escena, camara, renderer, controles, esf, entrar, get muebles() { return MUEBLES; }, muebleEn, irMueble, irPieza, releerColeccion, foto3d, get datos() { return DATOS; }, repintarPantallas, ponerPieza, abrirNuevaPieza, verFicha, fichaDe, avisoEbay, get piezaSel() { return piezaSel; }, get modo() { return modo; }, set modo(v) { modo = v; } };

// --- Bucle ---------------------------------------------------------------------------------------------
let antes = performance.now();
renderer.setAnimationLoop((ahora) => {
  const dt = Math.min(0.05, (ahora - antes) / 1000);
  antes = ahora;
  if (LIGERO && movilAbierto()) return;   // móvil: con el ordenador a pantalla completa la habitación no se ve
  if (fichaAbierta()) return;   // con la ficha abierta la habitación se queda quieta y desenfocada detrás
  if (modo === "lejos" || modo === "cargando") {
    // Vuelta completa y lenta (una cada ~36 s), con un leve cabeceo. Si la has girado tú: sigue con la inercia
    // del dedo, se frena, y pasados unos segundos la vuelta sola arranca de nuevo poco a poco.
    if (!GIRO.arrastre) {
      const fr = Math.exp(-dt * 3.5);
      esf.theta += GIRO.vTheta * dt; GIRO.phi = THREE.MathUtils.clamp(GIRO.phi + GIRO.vPhi * dt, 0.6, 1.3);
      GIRO.vTheta *= fr; GIRO.vPhi *= fr;
      if (ahora > GIRO.pausa) GIRO.auto = Math.min(1, GIRO.auto + dt / 2.5);
      // El cabeceo vuelve a la altura de siempre muy despacio.
      if (GIRO.auto > 0) GIRO.phi += (POLAR_LEJOS - GIRO.phi) * (1 - Math.exp(-dt * 0.6 * GIRO.auto));
    }
    reloj += dt * GIRO.auto;
    esf.radius = lejos();
    esf.theta += dt * (2 * Math.PI / 36) * GIRO.auto;
    esf.phi = GIRO.phi + 0.04 * Math.sin(reloj * 0.5);
    colocar();
  } else if (vuelo) {
    const t = Math.min(1, (ahora - vuelo.t0) / vuelo.dur), k = suave(t);
    camara.position.lerpVectors(vuelo.p0, vuelo.p1, k);
    mirada.lerpVectors(vuelo.q0, vuelo.q1, k);
    camara.lookAt(mirada);
    if (t >= 1) { const fin = vuelo.fin; vuelo = null; fin && fin(); }
  } else if (anim) {
    const t = Math.min(1, (ahora - anim.t0) / anim.dur);
    const k = suave(t);
    esf.radius = THREE.MathUtils.lerp(anim.desde.radius, anim.hasta.radius, k);
    esf.phi = THREE.MathUtils.lerp(anim.desde.phi, anim.hasta.phi, k);
    esf.theta = THREE.MathUtils.lerp(anim.desde.theta, anim.hasta.theta, k);
    controles.target.lerpVectors(anim.tDesde, CENTRO, k);
    colocar();
    if (t >= 1) { const fin = anim.fin; anim = null; fin && fin(); }
  } else if (modo === "dentro") {
    controles.update();
  }
  actualizarParedes(dt);
  actualizarSilla(dt);
  moverEtiquetas();
  if (LIGERO && !hayQueDibujar(ahora)) return;
  if (LIGERO) resolucion(ahora);
  ultimoDibujo = ahora;
  renderer.render(escena, camara);
});
// Móvil: se dibuja mientras algo se mueve (la vuelta del principio, los vuelos de cámara, el dedo y lo que tarda
// en asentarse) y, quieta, solo dos veces por segundo (por si llega una imagen o un modelo que aún cargaba).
let ultimoDibujo = 0, despierto = 0;
const camAntes = new THREE.Matrix4();
let camQuieta = 0;
function hayQueDibujar(ahora) {
  if (!camAntes.equals(camara.matrixWorld)) { camAntes.copy(camara.matrixWorld); despierto = ahora + 900; camQuieta = ahora; }
  return modo === "lejos" || modo === "cargando" || modo === "entrando" || modo === "saliendo" || vuelo || anim || ahora < despierto || ahora - ultimoDibujo > 500;
}
// Móvil: mientras la cámara se mueve (zoom, giro, vuelos entre piezas) se dibuja a resolución normal (1×), que es
// lo que da fluidez; en cuanto se para un momento, un fotograma nítido (hasta 1,5×).
const NITIDA = Math.min(devicePixelRatio, 1.5), MOVIENDO = Math.min(devicePixelRatio, 1);
function resolucion(ahora) {
  const moviendo = vuelo || anim || (modo === "dentro" && ahora - camQuieta < 180);   // la vuelta lenta del principio, nítida
  const r = moviendo ? MOVIENDO : NITIDA;
  if (renderer.getPixelRatio() !== r) renderer.setPixelRatio(r);
}
if (LIGERO) for (const ev of ["pointerdown", "pointermove", "pointerup", "wheel", "keydown", "resize"]) addEventListener(ev, () => { despierto = performance.now() + 900; }, { capture: true, passive: true });
