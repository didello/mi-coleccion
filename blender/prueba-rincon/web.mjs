// Pasa a la web lo que sale del horneado (prueba/datos) y las texturas de los materiales: WebP en
// public/habitacion/cuarto/, a tamaño completo para el ordenador y a la mitad (-m) para el móvil.
// Uso: node blender/prueba-rincon/web.mjs
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const datos = path.join(raiz, "prueba/datos"), led = path.join(raiz, "prueba/datos-led"), tex = path.join(raiz, "blender/prueba-rincon/texturas"), out = path.join(raiz, "public/habitacion/cuarto");
fs.mkdirSync(out, { recursive: true });
const lista = [
  ...fs.readdirSync(datos).filter((f) => /^luz-.*\.png$/.test(f)).map((f) => [path.join(datos, f), { quality: 90 }]),
  ...(fs.existsSync(led) ? fs.readdirSync(led).filter((f) => /^luz-led-.*\.png$/.test(f)).map((f) => [path.join(led, f), { quality: 88 }]) : []),
  ...fs.readdirSync(tex).filter((f) => f.endsWith(".png")).map((f) => [path.join(tex, f), { quality: /normal/.test(f) ? 88 : 82 }]),
];
let total = 0, movil = 0;
await Promise.all(lista.map(async ([f, o]) => {
  const n = path.basename(f, ".png"), op = { ...o, smartSubsample: true, effort: 6 }, { width } = await sharp(f).metadata();
  const a = await sharp(f).webp(op).toFile(path.join(out, n + ".webp")); total += a.size;
  // En el móvil, la mitad (menos memoria); las pequeñas se quedan igual.
  const w = width > 512 ? width / 2 : width;
  const b = await sharp(f).resize(w).webp(op).toFile(path.join(out, n + "-m.webp")); movil += b.size;
}));
for (const f of ["rincon.glb", "entorno.hdr"]) { fs.copyFileSync(path.join(datos, f), path.join(out, f === "rincon.glb" ? "cuarto.glb" : f)); const s = fs.statSync(path.join(datos, f)).size; total += s; movil += s; }
console.log("ordenador", (total / 1e6).toFixed(1), "MB · móvil", (movil / 1e6).toFixed(1), "MB");
