// Caras de la booster box de Dragon Ball Super Card Game Masters «Chromatic Ascension» (B32) para la caja de
// blender/etb-30th/modelo.py, de pie con la portada al frente como las demás cajas de la vitrina.
// Medidas: 14,2 × 12,4 cm de portada (las de la caja según Asmodee) y 5 cm de grosor (proporción de las fotos).
// En la realidad la caja está tumbada con la portada arriba: el lado con la apertura es la base y el del texto legal
// queda arriba. Cada cara sale de su foto (fotos/), enderezada con una homografía a partir de sus 4 esquinas,
// en el orden en que deben quedar en la textura: arriba-izquierda, arriba-derecha, abajo-derecha, abajo-izquierda.
// Uso: node blender/booster-chromatic-ascension/texturas.mjs
// Después: docker run --rm -v "${PWD}:/work" -e ETB=booster-chromatic-ascension -e MEDIDAS=0.140,0.057,0.122 -e MATE=1 mi-coleccion-blender -P blender/etb-30th/modelo.py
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

// Las esquinas se miden a mano con la foto ampliada; se meten 2 px hacia dentro para que no entre ni un píxel del fondo.
const adentro = (pts, n = 2) => { const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4; return pts.map(([x, y]) => { const d = Math.hypot(cx - x, cy - y); return [x + (cx - x) / d * n, y + (cy - y) / d * n]; }); };

async function cara(foto, puntos, ancho, alto, nombre) {
  puntos = adentro(puntos);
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
  await sharp(res, { raw: { width: ancho, height: alto, channels: 3 } }).jpeg({ quality: 88, mozjpeg: true }).toFile(path.join(out, nombre));
  console.log('ok', nombre);
}

// Portada (frente) y fondo con las solapas grises (trasera, sin el canto negro que se ve alrededor en la foto).
await cara('frente.png', [[13, 11], [435, 8], [416, 346], [30, 346]], 1024, 894, 'frente.jpg');
await cara('trasera.png', [[33, 29], [475, 34], [459, 391], [47, 395]], 1024, 894, 'trasera.jpg');
// Canto de arriba (el del texto legal): girado 180° para que su borde delantero quede abajo de la textura.
await cara('abajo.png', [[531, 270], [53, 264], [38, 101], [548, 103]], 1024, 360, 'arriba.jpg');
// Base (la de la apertura): arriba de la textura = borde delantero.
await cara('arriba.png', [[26, 94], [576, 89], [559, 272], [48, 271]], 1024, 360, 'abajo.jpg');
// Laterales, de pie. lado-der.png es el lado izquierdo de la caja (el del «185 types») y lado-izq.png el derecho.
await cara('lado-der.png', [[49, 268], [35, 97], [476, 98], [468, 273]], 206, 512, 'lado-izq.jpg');
await cara('lado-izq.png', [[491, 108], [479, 284], [48, 290], [34, 115]], 206, 512, 'lado-der.jpg');
