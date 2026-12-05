// Genera public/modelos/lamina-chicago.glb: la lámina de MinaLima (Harry Potter Chicago, 30,5 × 40,6 cm, papel de
// 2 mm) con su cara y su trasera (fotos del usuario enderezadas: public/modelos/lamina-chicago-*.jpg), cantos de
// papel y la funda de plástico por las dos caras. Sin Blender: escribe el .glb a mano.
//   node blender/lamina-chicago/hacer-glb.mjs
import fs from "node:fs";
const W = 0.305, H = 0.406, T = 0.001, F = 0.0016, FW = W + 0.012, FH = H + 0.012;
const dir = "public/modelos/";
const frente = fs.readFileSync(dir + "lamina-chicago-frente.jpg"), trasera = fs.readFileSync(dir + "lamina-chicago-trasera.jpg");

// Cuadrado: 4 esquinas en orden antihorario visto desde fuera, normal y uvs.
const quad = (p, n, uv = [[0, 1], [1, 1], [1, 0], [0, 0]]) => ({ p, n, uv });
const prims = {
  Frente: [quad([[-W / 2, -H / 2, T], [W / 2, -H / 2, T], [W / 2, H / 2, T], [-W / 2, H / 2, T]], [0, 0, 1])],
  Trasera: [quad([[W / 2, -H / 2, -T], [-W / 2, -H / 2, -T], [-W / 2, H / 2, -T], [W / 2, H / 2, -T]], [0, 0, -1])],
  Canto: [
    quad([[W / 2, -H / 2, T], [W / 2, -H / 2, -T], [W / 2, H / 2, -T], [W / 2, H / 2, T]], [1, 0, 0]),
    quad([[-W / 2, -H / 2, -T], [-W / 2, -H / 2, T], [-W / 2, H / 2, T], [-W / 2, H / 2, -T]], [-1, 0, 0]),
    quad([[-W / 2, H / 2, T], [W / 2, H / 2, T], [W / 2, H / 2, -T], [-W / 2, H / 2, -T]], [0, 1, 0]),
    quad([[-W / 2, -H / 2, -T], [W / 2, -H / 2, -T], [W / 2, -H / 2, T], [-W / 2, -H / 2, T]], [0, -1, 0]),
  ],
  Funda: [
    quad([[-FW / 2, -FH / 2, F], [FW / 2, -FH / 2, F], [FW / 2, FH / 2, F], [-FW / 2, FH / 2, F]], [0, 0, 1]),
    quad([[FW / 2, -FH / 2, -F], [-FW / 2, -FH / 2, -F], [-FW / 2, FH / 2, -F], [FW / 2, FH / 2, -F]], [0, 0, -1]),
  ],
};
const materiales = {
  Frente: { name: "Frente", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.6 } },
  Trasera: { name: "Trasera", pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0, roughnessFactor: 0.7 } },
  Canto: { name: "Canto", pbrMetallicRoughness: { baseColorFactor: [0.86, 0.82, 0.74, 1], metallicFactor: 0, roughnessFactor: 0.85 } },
  Funda: { name: "Funda", alphaMode: "BLEND", doubleSided: false, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.07], metallicFactor: 0, roughnessFactor: 0.12 } },
};

const partes = [], vistas = [], accesos = [], primitivas = [], mats = [];
let largo = 0;
function trozo(buf, target) {
  const pad = (4 - (largo % 4)) % 4; if (pad) { partes.push(Buffer.alloc(pad)); largo += pad; }
  vistas.push({ buffer: 0, byteOffset: largo, byteLength: buf.length, ...(target ? { target } : {}) });
  partes.push(buf); largo += buf.length;
  return vistas.length - 1;
}
for (const [nombre, qs] of Object.entries(prims)) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const q of qs) {
    const b = pos.length / 3;
    q.p.forEach((v, i) => { pos.push(...v); nor.push(...q.n); uv.push(...q.uv[i]); });
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const f32 = (a) => Buffer.from(new Float32Array(a).buffer), u16 = Buffer.from(new Uint16Array(idx).buffer);
  const min = [0, 1, 2].map((k) => Math.min(...pos.filter((_, i) => i % 3 === k))), max = [0, 1, 2].map((k) => Math.max(...pos.filter((_, i) => i % 3 === k)));
  const a = accesos.length;
  accesos.push({ bufferView: trozo(f32(pos), 34962), componentType: 5126, count: pos.length / 3, type: "VEC3", min, max });
  accesos.push({ bufferView: trozo(f32(nor), 34962), componentType: 5126, count: nor.length / 3, type: "VEC3" });
  accesos.push({ bufferView: trozo(f32(uv), 34962), componentType: 5126, count: uv.length / 2, type: "VEC2" });
  accesos.push({ bufferView: trozo(u16, 34963), componentType: 5123, count: idx.length, type: "SCALAR" });
  mats.push(materiales[nombre]);
  primitivas.push({ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: mats.length - 1 });
}
const img0 = trozo(frente), img1 = trozo(trasera);
const gltf = {
  asset: { version: "2.0", generator: "mi-coleccion/hacer-glb.mjs" },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: "Lamina", mesh: 0 }],
  meshes: [{ name: "Lamina", primitives: primitivas }], materials: mats,
  textures: [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }],
  images: [{ bufferView: img0, mimeType: "image/jpeg" }, { bufferView: img1, mimeType: "image/jpeg" }],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
  accessors: accesos, bufferViews: vistas, buffers: [{ byteLength: 0 }],
};
let bin = Buffer.concat(partes); const bp = (4 - (bin.length % 4)) % 4; bin = Buffer.concat([bin, Buffer.alloc(bp)]);
gltf.buffers[0].byteLength = bin.length;
let json = Buffer.from(JSON.stringify(gltf)); const jp = (4 - (json.length % 4)) % 4; json = Buffer.concat([json, Buffer.alloc(jp, 0x20)]);
const cab = Buffer.alloc(12); cab.writeUInt32LE(0x46546c67, 0); cab.writeUInt32LE(2, 4); cab.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const ch = (len, tipo) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(tipo, 4); return b; };
fs.writeFileSync(dir + "lamina-chicago.glb", Buffer.concat([cab, ch(json.length, 0x4e4f534a), json, ch(bin.length, 0x004e4942), bin]));
console.log("lamina-chicago.glb", 12 + 16 + json.length + bin.length, "bytes");
