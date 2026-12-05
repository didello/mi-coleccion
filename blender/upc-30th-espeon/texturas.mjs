// Texturas del modelo 3D de la Ultra-Premium Collection 30th Celebration (Espeon / Day), sacadas de las fotos de la caja.
// Cada cara se endereza con una homografía a partir de sus 4 esquinas en la foto.
// Uso: node blender/upc-30th-espeon/texturas.mjs
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const fotos = path.join(dir, 'fotos');
const out = path.join(dir, 'texturas');
fs.mkdirSync(out, { recursive: true });

// Homografía del cuadrado unidad a 4 puntos (TL, TR, BR, BL).
function homografia([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

// puntos: esquinas de la cara en la foto, en el orden en que deben quedar en la textura:
// arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda.
async function cara(foto, puntos, ancho, alto, nombre) {
  const { data, info } = await sharp(path.join(fotos, foto)).raw().toBuffer({ resolveWithObject: true });
  const [a, b, c, d, e, f, g, h] = homografia(puntos);
  const C = info.channels, W = info.width, H = info.height;
  const res = Buffer.alloc(ancho * alto * 3);
  for (let j = 0; j < alto; j++) {
    for (let i = 0; i < ancho; i++) {
      const u = (i + 0.5) / ancho, v = (j + 0.5) / alto;
      const w = g * u + h * v + 1;
      const x = Math.min(W - 1.001, Math.max(0, (a * u + b * v + c) / w));
      const y = Math.min(H - 1.001, Math.max(0, (d * u + e * v + f) / w));
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      for (let k = 0; k < 3; k++) {
        const p = (yy, xx) => data[(yy * W + xx) * C + k];
        res[(j * ancho + i) * 3 + k] = p(yi, xi) * (1 - fx) * (1 - fy) + p(yi, xi + 1) * fx * (1 - fy) +
          p(yi + 1, xi) * (1 - fx) * fy + p(yi + 1, xi + 1) * fx * fy;
      }
    }
  }
  await sharp(res, { raw: { width: ancho, height: alto, channels: 3 } })
    .jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(out, nombre));
  console.log('ok', nombre);
}

// La caja de pie, con la tapa mirando al frente. Proporciones ~ 40 × 23,2 × 8,2 cm.
// La caja de pie, con la tapa mirando al frente: mismas medidas y orientación de caras que la UPC 30th (Umbreon).
await cara('frente.png', [[3, 10], [533, 8], [530, 316], [6, 317]], 1600, 928, 'frente.jpg');
await cara('trasera.png', [[2, 4], [547, 6], [541, 318], [13, 321]], 1024, 594, 'trasera.jpg');
// Canto de arriba: en la foto, el borde delantero queda a la izquierda (se gira para que quede abajo).
await cara('arriba.png', [[222, 2], [214, 548], [4, 548], [2, 4]], 1024, 210, 'arriba.jpg');
// Canto de abajo: la foto va girada al revés (el borde delantero queda arriba en la textura).
await cara('abajo.png', [[1, 551], [1, 1], [144, 1], [144, 551]], 1024, 210, 'abajo.jpg');
// Laterales, de pie como en la foto.
await cara('lado-izq.png', [[28, 10], [212, 10], [212, 462], [28, 462]], 210, 594, 'lado-izq.jpg');
await cara('lado-der.png', [[12, 15], [205, 15], [205, 478], [12, 478]], 210, 594, 'lado-der.jpg');
