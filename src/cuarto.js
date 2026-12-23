// El cuarto: la habitación con luz de atardecer (blender/prueba-rincon). El horneado guarda SOLO la luz, en tres
// direcciones, y aquí se combina con materiales con relieve y brillo (madera, ladrillo, lino, yeso). Los reflejos
// salen de una panorámica del propio cuarto. También: la luz LED de la vitrina y el tono de las piezas.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const RUTA = import.meta.env.BASE_URL + "habitacion/cuarto/", TOPE = 4;   // TOPE: luz máxima del mapa (raíz cuadrada)
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Material de Blender → texturas y ajustes. rug: multiplica la rugosidad; rel: fuerza del relieve; rep: repeticiones.
const ACABADO = {
  Roble: { t: "roble", rel: 0.9, rug: 0.95 }, Nogal: { t: "nogal", rel: 0.8, rug: 0.9 }, MaderaClara: { t: "nogal", rel: 0.8, rug: 0.9 },
  LadrilloN: { t: "ladrillo", rel: 1.15, rug: 1 }, YesoN: { n: "yeso", rel: 0.35 }, Techo: { n: "yeso", rel: 0.25 },
  Lino: { t: "lino", rel: 0.8, sinRug: true }, Tela: { n: "lino", rel: 0.8 }, Cojin: { n: "lino", rel: 0.8 },
  SillaTrasera: { n: "lino", rel: 0.45, rep: 9 }, SillaFrente: { n: "lino", rel: 0.45, rep: 9 }, SillaLado: { n: "lino", rel: 0.45, rep: 9 }, Magenta: { n: "lino", rel: 0.45, rep: 5 },
  Alfombra: { n: "lino", rel: 1.6, rep: 14 }, Tejido: { n: "lino", rel: 0.5 },
};
const CENTRO = v3(0.1, 1.25, -0.3);

// --- LED de la vitrina: su luz viene horneada aparte (luz-led-*). La cálida ya está en la luz general; para otro
// color se suma la diferencia: total + led × (color / cálida − 1). Los mapas solo se descargan si hacen falta.
const CALIDA = new THREE.Color("#ffc98a"), negro = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
negro.needsUpdate = true;
const LED = { f: { value: v3(0, 0, 0) }, t: [{ value: negro }, { value: negro }, { value: negro }], tiras: [], color: CALIDA.clone(), pedido: null };
export function ledCuarto(hex) {
  LED.color.set(hex);
  const c = LED.color, calida = LED.color.getHex() === CALIDA.getHex();
  const f = v3(c.r / CALIDA.r - 1, c.g / CALIDA.g - 1, c.b / CALIDA.b - 1);
  for (const m of LED.tiras) { if (calida) m.emissive.set(0xffa75c); else m.emissive.copy(c); }
  if (calida || !cargarTextura) { LED.f.value.set(0, 0, 0); return; }
  LED.pedido = LED.pedido || Promise.all([0, 1, 2].map((k) => cargarTextura("luz-led-" + k, { mosaico: false }))).then((l) => l.forEach((t, k) => { LED.t[k].value = t; }));
  LED.pedido.then(() => { if (LED.color.equals(c)) LED.f.value.copy(f); }).catch((e) => { console.error(e); LED.pedido = null; });
}

function conLuz(m, l, conLed) {
  m.lightMap = l[0]; m.lightMap.channel = 1; m.lightMapIntensity = Math.PI;
  m.onBeforeCompile = (s) => {
    s.uniforms.luz1 = { value: l[1] }; s.uniforms.luz2 = { value: l[2] }; s.uniforms.centro = { value: CENTRO };
    if (conLed) Object.assign(s.uniforms, { led0: LED.t[0], led1: LED.t[1], led2: LED.t[2], ledF: LED.f });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vMundo;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vMundo; uniform sampler2D luz1, luz2; uniform vec3 centro;
${conLed ? "uniform sampler2D led0, led1, led2; uniform vec3 ledF;" : ""}
vec3 enCaja(vec3 r) {
  vec3 a = (vec3(1.99, 2.69, 1.99) - vMundo) / r, b = (vec3(-1.99, 0.0, -1.99) - vMundo) / r, m = max(a, b);
  return normalize(vMundo + r * max(0.0, min(min(m.x, m.y), m.z)) - centro);
}`)
      .replace("#include <envmap_physical_pars_fragment>", THREE.ShaderChunk.envmap_physical_pars_fragment
        .replace("vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );", "vec4 envMapColor = textureCubeUV( envMap, envMapRotation * enCaja(reflectVec), roughness );"))
      .replace("#include <lights_fragment_maps>", `
  vec3 gN = inverseTransformDirection(nonPerturbedNormal, viewMatrix), pN = inverseTransformDirection(normal, viewMatrix);
  vec3 rf = abs(gN.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 tT = normalize(cross(rf, gN)), tB = cross(gN, tT), tn = vec3(dot(pN, tT), dot(pN, tB), dot(pN, gN));
  vec3 w = max(vec3(0.0), vec3(dot(tn, vec3(-0.40825, -0.70711, 0.57735)), dot(tn, vec3(-0.40825, 0.70711, 0.57735)), dot(tn, vec3(0.81650, 0.0, 0.57735))));
  w *= w; w /= max(1e-4, w.x + w.y + w.z);
  vec3 e0 = texture2D(lightMap, vLightMapUv).rgb, e1 = texture2D(luz1, vLightMapUv).rgb, e2 = texture2D(luz2, vLightMapUv).rgb;
  vec3 luzM = (e0 * e0 * w.x + e1 * e1 * w.y + e2 * e2 * w.z) * ${TOPE.toFixed(1)};
  ${conLed ? `vec3 d0 = texture2D(led0, vLightMapUv).rgb, d1 = texture2D(led1, vLightMapUv).rgb, d2 = texture2D(led2, vLightMapUv).rgb;
  luzM = max(vec3(0.0), luzM + (d0 * d0 * w.x + d1 * d1 * w.y + d2 * d2 * w.z) * ${TOPE.toFixed(1)} * ledF);` : ""}
  irradiance += luzM * lightMapIntensity;
  float tapa = clamp(dot(luzM, vec3(0.3, 0.6, 0.1)) * 3.5 + 0.12, 0.0, 1.0);
  radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * tapa;`);
  };
  m.customProgramCacheKey = () => (conLed ? "luz3led" : "luz3");
}

let cargarTextura = null;
// Carga el cuarto entero (modelo, luz y materiales) y lo devuelve listo para ver. En el móvil, texturas a la mitad.
export async function montarCuarto(renderer, { ligero = false, progreso = () => {} } = {}) {
  const lm = new THREE.LoadingManager(undefined, (_u, n, t) => progreso(n / t));
  const cargador = new THREE.TextureLoader(lm), hechas = new Map();
  const aniso = ligero ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : renderer.capabilities.getMaxAnisotropy();
  cargarTextura = (n, { color = false, mosaico = true, rep = 1 } = {}) => {
    const k = n + color + rep;
    if (!hechas.has(k)) hechas.set(k, cargador.loadAsync(RUTA + n + (ligero ? "-m" : "") + ".webp").then((t) => {
      t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = mosaico ? aniso : 4;
      if (mosaico) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep, rep);
      return t;
    }));
    return hechas.get(k);
  };
  const grupo = new THREE.Group(), pmrem = new THREE.PMREMGenerator(renderer);
  const [g, hdr, vista] = await Promise.all([new GLTFLoader(lm).loadAsync(RUTA + "cuarto.glb"), new HDRLoader(lm).loadAsync(RUTA + "entorno.hdr"), fuera(cargador, aniso)]);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const entorno = pmrem.fromEquirectangular(hdr).texture;
  hdr.dispose(); pmrem.dispose();
  const mallas = [];
  g.scene.traverse((o) => o.isMesh && mallas.push(o));
  await Promise.all(mallas.map(async (o) => {
    const zona = ["casa", "rincon", "resto", "silla", "alfombra"].find((n) => (o.name + " " + o.parent.name).toLowerCase().includes(n));
    const l = await Promise.all([0, 1, 2].map((k) => cargarTextura(`luz-${zona}-${k}`, { mosaico: false })));
    const nm = o.material.name.replace(/\.\d+$/, ""), a = ACABADO[nm] || {}, m = o.material = o.material.clone();
    m.envMap = entorno; m.envMapIntensity = 1;
    if (a.t) {
      m.map = await cargarTextura(a.t + "-color", { color: true }); m.color.set(0xffffff); m.metalness = 0;
      if (!a.sinRug) { m.roughnessMap = await cargarTextura(a.t + "-rug"); m.roughness = a.rug; }
    }
    if (a.t || a.n) { m.normalMap = await cargarTextura((a.t || a.n) + "-normal", { rep: a.rep || 1 }); m.normalScale.set(a.rel, -a.rel); }
    if (nm === "Globo" || nm === "Tira") { m.emissive.set(nm === "Globo" ? 0xffb877 : 0xffa75c); m.emissiveIntensity = nm === "Globo" ? 2.6 : 5; }
    if (nm === "Tira" && zona === "rincon") LED.tiras.push(m);
    conLuz(m, l, zona === "rincon");
  }));
  grupo.add(g.scene, vista);
  // Halos de las lámparas (un resplandor suave, sin postproceso).
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,190,120,.75)"); gr.addColorStop(0.25, "rgba(255,160,85,.26)"); gr.addColorStop(1, "rgba(255,140,60,0)");
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const halo = new THREE.CanvasTexture(c); halo.colorSpace = THREE.SRGBColorSpace;
  for (const [px, py, pz, t] of [[-1.52, 2.24, -1.76, 0.62], [-1.36, 2.03, -1.62, 0.52], [-1.83, 0.965, 0.265, 0.5]]) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, toneMapped: false }));
    s.position.set(px, py, pz); s.scale.setScalar(t); grupo.add(s);
  }
  const maqueta = await exterior();
  grupo.add(maqueta);
  const techo = mallas.filter((o) => o.material.name.startsWith("Techo"));
  // Las dos paredes del lado abierto van en la misma malla que la de la ventana: fuera se dibuja sin sus triángulos.
  const yeso = mallas.filter((o) => /^Casa/.test(o.name) && o.material.name.startsWith("YesoN")).map((o) => {
    const p = o.geometry.attributes.position, i = o.geometry.index, l = [];
    for (let k = 0; k < i.count; k += 3) { const t = [i.getX(k), i.getX(k + 1), i.getX(k + 2)]; if (!t.every((v) => p.getX(v) > 1.99) && !t.every((v) => p.getZ(v) > 1.99)) l.push(...t); }
    return [o.geometry, i, new THREE.BufferAttribute(new Uint32Array(l), 1)];
  });
  // Desde fuera se quitan el techo, esas paredes y la foto de la ventana (detrás está el fondo de la página).
  const desdeFuera = (si) => { vista.visible = !si; maqueta.visible = si; for (const o of techo) o.visible = !si; for (const [g3, todo, abierto] of yeso) g3.setIndex(si ? abierto : todo); };
  desdeFuera(false);
  return { grupo, raiz: g.scene, desdeFuera };
}
// Lo que solo se ve desde fuera: el canto de la pared de la ventana y el rótulo en el borde del suelo.
async function exterior() {
  const g = new THREE.Group(), yeso = new THREE.MeshBasicMaterial({ color: 0xb98d68, toneMapped: false });
  const placa = (w, h, m, x, y, z, rx, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.set(rx, ry, 0); g.add(p); };
  placa(0.2, 4.2, yeso, -2.1, 2.7, -0.1, -Math.PI / 2, 0);
  placa(0.2, 2.7, yeso, -2.1, 1.35, 2, 0, 0);
  try { await document.fonts.load("700 90px Figtree"); } catch {}
  const c = document.createElement("canvas"); c.width = 1536; c.height = 128;
  const x = c.getContext("2d");
  x.font = "700 90px Figtree, system-ui, sans-serif"; x.letterSpacing = "26px"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#ffe2bd";
  x.fillText("DIEGO’S LAB", c.width / 2 + 13, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
  placa(1.8, 0.15, m, -0.1, -0.1, 2.006, 0, 0);
  placa(1.8, 0.15, m, 2.006, -0.1, -0.1, 0, Math.PI / 2);
  return g;
}
// Lo que se ve por la ventana: la foto de la bahía de Miami (del usuario), al atardecer. El teñido se hace a mano
// (sin ctx.filter, que Safari no tiene).
async function fuera(cargador, aniso) {
  const im = (await cargador.loadAsync(import.meta.env.BASE_URL + "habitacion/fondos/miami-bahia.webp")).image;
  const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
  const x = c.getContext("2d", { willReadFrequently: true }), h = c.height;
  x.drawImage(im, 0, 0);
  tenir(x, c.width, h);
  const g = x.createLinearGradient(0, h * 0.12, 0, h);
  for (const [p, q] of [[0, "#6a5aa8"], [0.3, "#d98a9c"], [0.44, "#ffc08a"], [0.5, "#c98a80"], [1, "#4a4468"]]) g.addColorStop(p, q);
  x.globalCompositeOperation = "multiply"; x.fillStyle = g; x.fillRect(0, 0, c.width, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.x = 5; t.offset.x = -2;
  const p = new THREE.Mesh(new THREE.PlaneGeometry(120, 32), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  p.position.set(-13, 1.7, -0.5); p.rotation.y = Math.PI / 2;
  return p;
}
// saturate(1.25) brightness(.86) contrast(1.05) sepia(.25) hue-rotate(-12deg), como los filtros de CSS.
function tenir(x, w, h) {
  const por = (a, b) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j]));
  const L = [0.213, 0.715, 0.072], sat = (s) => [0, 1, 2].map((i) => L.map((l, j) => l * (1 - s) + (i === j ? s : 0)));
  const k = 0.75, sepia = [[0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k], [0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k], [0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k]];
  const a = (-12 * Math.PI) / 180, C = Math.cos(a), S = Math.sin(a);
  const giro = [[0.213 + C * 0.787 - S * 0.213, 0.715 - C * 0.715 - S * 0.715, 0.072 - C * 0.072 + S * 0.928], [0.213 - C * 0.213 + S * 0.143, 0.715 + C * 0.285 + S * 0.14, 0.072 - C * 0.072 - S * 0.283], [0.213 - C * 0.213 - S * 0.787, 0.715 - C * 0.715 + S * 0.715, 0.072 + C * 0.928 + S * 0.072]];
  const A = sat(1.25), B = por(giro, sepia), im = x.getImageData(0, 0, w, h), d = im.data, u = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const q = A.map((f) => u((u(f[0] * r + f[1] * g + f[2] * b) * 0.86 - 127.5) * 1.05 + 127.5));
    for (let j = 0; j < 3; j++) d[i + j] = B[j][0] * q[0] + B[j][1] * q[1] + B[j][2] * q[2];
  }
  x.putImageData(im, 0, 0);
}

// --- Piezas -------------------------------------------------------------------------------------------------
// No llevan la exposición del cuarto (las quemaba): la suya, con un toque cálido. BRILLO: reflejo del celofán.
const TONO = new THREE.Color(1, 1, 1), TONO_VITRINA = new THREE.Color(1, 1, 1), BRILLO = { value: 1 };
let FINAS = [];
export function vestirPiezas(piezas) {
  FINAS = [];
  igualarCartas(piezas);
  for (const p of piezas) p.obj.traverse((o) => {
    if (!o.isMesh) return;
    if (/^(Carril|Guia)/.test(o.name)) FINAS.push(o);
    const enVitrina = p.mueble === "vitrina";
    for (const m of [].concat(o.material)) {
      if (m.userData.tono) continue;
      m.userData.tono = true;
      const antes = m.onBeforeCompile, clave = m.customProgramCacheKey() + (enVitrina ? "caja" : "") + "tono";
      m.onBeforeCompile = (sh, re) => {
        antes.call(m, sh, re); sh.uniforms.tono = { value: enVitrina ? TONO_VITRINA : TONO }; sh.uniforms.brillo = BRILLO;
        if (enVitrina) sh.fragmentShader = sh.fragmentShader.replace("#include <lights_fragment_maps>",
          "#include <lights_fragment_maps>\n#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )\nradiance *= brillo;\n#ifdef USE_CLEARCOAT\nclearcoatRadiance *= brillo;\n#endif\n#endif");
        sh.fragmentShader = sh.fragmentShader.replace("void main() {", "uniform vec3 tono;\nuniform float brillo;\nvoid main() {").replace("#include <tonemapping_fragment>",
          "#if defined( TONE_MAPPING )\ngl_FragColor.rgb = NeutralToneMapping(gl_FragColor.rgb * tono / toneMappingExposure);\n#endif");
      };
      m.customProgramCacheKey = () => clave; m.needsUpdate = true;
    }
  });
}
// En la ficha (su propio visor) las piezas van con su color tal cual; en el cuarto, con el suyo.
export function tonoPiezas(enFicha) {
  BRILLO.value = enFicha ? 1 : 0.3;
  if (enFicha) { TONO.setRGB(1, 1, 1); TONO_VITRINA.setRGB(1, 1, 1); return; }
  TONO.setRGB(0.93, 0.9, 0.85); TONO_VITRINA.copy(TONO);
  // Con el LED de otro color, las cajas de la vitrina cogen un poco de él.
  if (LED.color.getHex() !== CALIDA.getHex()) TONO_VITRINA.multiply(new THREE.Color(0.8 + LED.color.r * 0.25, 0.8 + LED.color.g * 0.25, 0.8 + LED.color.b * 0.25));
}
// Cada cuadro agranda sus cartas hasta llenarlo (con dos, el doble de lo real): aquí todas a la escala del cuadro
// más lleno, con la misma separación y centradas en el suyo.
function igualarCartas(piezas) {
  const FONDO = -1.96, cuadros = new Map();              // plano del fondo del cuadro
  for (const p of piezas) if (/^marco_/.test(p.mueble)) cuadros.set(p.mueble, [...(cuadros.get(p.mueble) || []), p.obj]);
  const k = Math.min(...[...cuadros.values()].map((l) => l[0].scale.x));
  for (const l of cuadros.values()) {
    const f = k / l[0].scale.x, xs = l.map((o) => o.position.x), ys = l.map((o) => o.position.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    for (const o of l) { o.scale.setScalar(k); o.position.set(cx + (o.position.x - cx) * f, cy + (o.position.y - cy) * f, FONDO + (o.position.z - FONDO) * f); }
  }
}
// Las nervaduras de plástico del slab miden menos que un píxel de lejos y centellean: solo se pintan de cerca.
const _p = v3(0, 0, 0);
export function finas(camara) { for (const o of FINAS) o.visible = !camara || o.getWorldPosition(_p).distanceTo(camara.position) < 0.8; }
