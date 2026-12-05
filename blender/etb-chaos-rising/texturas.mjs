// Caras de la ETB Pokémon Center – Chaos Rising para el modelo de la ETB 30th (misma caja y mismas medidas:
// 19,1 × 16,5 × 8,9 cm). Cada cara sale de su foto (fotos/), enderezada con una homografía a partir de sus
// 4 esquinas, a los mismos tamaños y con la misma orientación que las texturas de blender/etb-30th.
// Uso: node blender/etb-chaos-rising/texturas.mjs  → blender/etb-chaos-rising/texturas/*.jpg
// Después, el modelo: docker run ... -e ETB=etb-chaos-rising mi-coleccion-blender -P blender/etb-30th/modelo.py
import sharp from 'sharp';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const fotos = path.join(dir, 'fotos');
const out = path.join(dir, 'texturas');
fs.mkdirSync(out, { recursive: true });

function homografia([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

// puntos: esquinas de la cara en la foto (arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda).
async function cara(foto, puntos, ancho, alto, nombre) {
  const { data, info } = await sharp(path.join(fotos, foto)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [a, b, c, d, e, f, g, h] = homografia(puntos);
  const C = info.channels, W = info.width, H = info.height, res = Buffer.alloc(ancho * alto * 3);
  for (let j = 0; j < alto; j++) for (let i = 0; i < ancho; i++) {
    const u = (i + 0.5) / ancho, v = (j + 0.5) / alto, w = g * u + h * v + 1;
    const x = Math.min(W - 1.001, Math.max(0, (a * u + b * v + c) / w)), y = Math.min(H - 1.001, Math.max(0, (d * u + e * v + f) / w));
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    for (let k = 0; k < 3; k++) {
      const p = (yy, xx) => data[(yy * W + xx) * C + k];
      res[(j * ancho + i) * 3 + k] = p(yi, xi) * (1 - fx) * (1 - fy) + p(yi, xi + 1) * fx * (1 - fy) + p(yi + 1, xi) * (1 - fx) * fy + p(yi + 1, xi + 1) * fx * fy;
    }
  }
  await sharp(res, { raw: { width: ancho, height: alto, channels: 3 } }).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(out, nombre));
  console.log('ok', nombre);
}

await cara('frente.png', [[7, 9], [554, 9], [554, 491], [7, 491]], 1158, 1000, 'frente.jpg');
await cara('trasera.png', [[0, 0], [523, 0], [523, 460], [0, 460]], 1024, 885, 'trasera.jpg');
// Tapa: abajo de la textura = borde delantero. Base: arriba de la textura = borde delantero.
await cara('arriba.png', [[0, 0], [611, 0], [611, 294], [0, 294]], 1024, 477, 'arriba.jpg');
await cara('abajo.png', [[0, 0], [561, 0], [561, 293], [0, 293]], 1024, 477, 'abajo.jpg');
// Laterales de pie (tapa arriba): el de la Poké Ball es el izquierdo (se ve a la izquierda del frente en la foto de la caja).
await cara('lado-izq.png', [[20, 12], [272, 12], [275, 470], [22, 470]], 477, 885, 'lado-izq.jpg');
await cara('lado-der.png', [[18, 20], [294, 20], [296, 482], [18, 482]], 477, 885, 'lado-der.jpg');
