// Modelo 3D de la Ultra-Premium Collection 30th Celebration (Espeon / Day): la misma caja que la de Umbreon
// (public/modelos/upc-30th.glb: medidas, materiales y barniz), con las caras de esta, sacadas de sus fotos.
// Sin Blender: copia el .glb de Umbreon y cambia sus seis imágenes por las de texturas/.
//   node blender/upc-30th-espeon/texturas.mjs     (solo si cambian las fotos o los recortes)
//   node blender/upc-30th-espeon/hacer-glb.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.join(aqui, "..", "..");
const glb = fs.readFileSync(path.join(raiz, "public/modelos/upc-30th.glb"));
const jl = glb.readUInt32LE(12), json = JSON.parse(glb.slice(20, 20 + jl).toString("utf8"));
const bin = glb.slice(20 + jl + 8);
// Nuevas vistas: las mismas que antes salvo las de las imágenes, que se cambian por los .jpg de esta caja.
const nuevas = new Map(json.images.map((im) => [im.bufferView, fs.readFileSync(path.join(aqui, "texturas", im.name + ".jpg"))]));
const partes = []; let largo = 0;
json.bufferViews = json.bufferViews.map((v, i) => {
  const datos = nuevas.get(i) || bin.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
  const pad = (4 - (largo % 4)) % 4; if (pad) { partes.push(Buffer.alloc(pad)); largo += pad; }
  const nv = { ...v, byteOffset: largo, byteLength: datos.length };
  partes.push(datos); largo += datos.length;
  return nv;
});
let b = Buffer.concat(partes); b = Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
json.buffers = [{ byteLength: b.length }];
json.asset = { ...json.asset, generator: "mi-coleccion/upc-30th-espeon/hacer-glb.mjs" };
if (json.nodes) json.nodes.forEach((n) => { if (/UPC30/i.test(n.name || "")) n.name = "UPC30thCelebrationEspeon"; });
let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]);
const cab = Buffer.alloc(12); cab.writeUInt32LE(0x46546c67, 0); cab.writeUInt32LE(2, 4); cab.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
const ch = (n, t) => { const x = Buffer.alloc(8); x.writeUInt32LE(n, 0); x.writeUInt32LE(t, 4); return x; };
const sal = path.join(raiz, "public/modelos/upc-30th-espeon.glb");
fs.writeFileSync(sal, Buffer.concat([cab, ch(j.length, 0x4e4f534a), j, ch(b.length, 0x004e4942), b]));
console.log(sal, fs.statSync(sal).size, "bytes");
