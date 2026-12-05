// Texturas de la habitación a partir de las fotos de fotos/:
//   - alfombra.png: la alfombra de cartucho de Game Boy (Pokémon Rojo), enderezada con una homografía
//     desde sus cuatro esquinas en la foto (la de arriba a la derecha es la del rectángulo completo,
//     sin la muesca del cartucho; la muesca la recorta la malla).
//   - gengar.png: la trasera del respaldo de la silla (Secretlab, edición Gengar).
//
//   node blender/habitacion/texturas.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import sharp from "sharp";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SAL = path.join(AQUI, "texturas");
fs.mkdirSync(SAL, { recursive: true });

// Homografía que lleva el cuadrado unidad (0,0),(1,0),(1,1),(0,1) a los puntos q0..q3.
function homografia([q0, q1, q2, q3]) {
  const [x0, y0] = q0, [x1, y1] = q1, [x2, y2] = q2, [x3, y3] = q3;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  return (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
}

async function enderezar(ent, esquinas, ancho, alto, sal) {
  const { data, info } = await sharp(ent).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const H = homografia(esquinas);
  const out = Buffer.alloc(ancho * alto * 3);
  const px = (x, y, c) => data[(Math.min(info.height - 1, Math.max(0, y)) * info.width + Math.min(info.width - 1, Math.max(0, x))) * 3 + c];
  for (let j = 0; j < alto; j++) {
    for (let i = 0; i < ancho; i++) {
      const [x, y] = H((i + 0.5) / ancho, (j + 0.5) / alto);
      const x0 = Math.floor(x - 0.5), y0 = Math.floor(y - 0.5), fx = x - 0.5 - x0, fy = y - 0.5 - y0;
      for (let c = 0; c < 3; c++) {
        const v = px(x0, y0, c) * (1 - fx) * (1 - fy) + px(x0 + 1, y0, c) * fx * (1 - fy)
          + px(x0, y0 + 1, c) * (1 - fx) * fy + px(x0 + 1, y0 + 1, c) * fx * fy;
        out[(j * ancho + i) * 3 + c] = Math.round(v);
      }
    }
  }
  await sharp(out, { raw: { width: ancho, height: alto, channels: 3 } }).modulate({ saturation: 1.05 }).png().toFile(sal);
  console.log("ok", path.basename(sal));
}

// Esquinas exactas de la alfombra: se separa el rojo del suelo, se cogen los píxeles del borde de cada
// lado (solo el tramo central, lejos de las esquinas redondeadas y de la muesca), se ajusta una recta a
// cada lado y las esquinas son sus cortes. «aprox» son esquinas a ojo para saber qué borde es cuál.
async function esquinasAlfombra(ent, aprox, tramos) {
  const { data, info } = await sharp(ent).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const rojo = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const k = (y * W + x) * 3, r = data[k], g = data[k + 1], b = data[k + 2];
    return r > 80 && r > 1.6 * g && r > 1.4 * b;
  };
  const rectas = aprox.map((p, k) => {
    const q = aprox[(k + 1) % 4], dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
    const pts = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!rojo(x, y) || (rojo(x - 1, y) && rojo(x + 1, y) && rojo(x, y - 1) && rojo(x, y + 1))) continue;
      const t = ((x - p[0]) * dx + (y - p[1]) * dy) / (L * L), d = ((x - p[0]) * dy - (y - p[1]) * dx) / L;
      if (Math.abs(d) < 12 && t > tramos[k][0] && t < tramos[k][1]) pts.push([x + 0.5, y + 0.5]);
    }
    // Recta por mínimos cuadrados totales: punto medio y dirección principal.
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let sxx = 0, sxy = 0, syy = 0;
    for (const [x, y] of pts) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); syy += (y - my) ** 2; }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { p: [mx, my], d: [Math.cos(ang), Math.sin(ang)], n: pts.length };
  });
  const corte = (a, b) => {
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / den;
    return [a.p[0] + t * a.d[0], a.p[1] + t * a.d[1]];
  };
  // Esquina k = corte del lado anterior (k-1) con el lado k.
  const esq = [0, 1, 2, 3].map((k) => corte(rectas[(k + 3) % 4], rectas[k]));
  console.log("alfombra: bordes", rectas.map((r) => r.n).join("/"), "esquinas", esq.map((e) => e.map((v) => v.toFixed(1)).join(",")).join("  "));
  return esq;
}

// Alfombra: arriba-izquierda, arriba-derecha (rectángulo completo), abajo-derecha, abajo-izquierda.
// Proporción de un cartucho de Game Boy (57 × 65 mm). Lados: arriba (sin el tramo de la muesca),
// derecha, abajo e izquierda (la foto corta la esquina de abajo a la izquierda).
const esqAlfombra = await esquinasAlfombra(path.join(AQUI, "fotos", "alfombra.png"),
  [[147, 43], [359, 97], [332, 354], [2, 242]], [[0.12, 0.8], [0.15, 0.88], [0.12, 0.85], [0.15, 0.85]]);
await enderezar(path.join(AQUI, "fotos", "alfombra.png"), esqAlfombra, 528, 600, path.join(SAL, "alfombra.png"));
// Las esquinas de la alfombra son redondeadas y la malla no: lo que asoma del suelo junto al borde se
// pinta del rojo del canto.
{
  const f = path.join(SAL, "alfombra.png");
  const { data, info } = await sharp(f).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, m = Math.round(0.06 * W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x > m && x < W - m && y > m && y < H - m) continue;
    const k = (y * W + x) * 3, r = data[k], g = data[k + 1], b = data[k + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) < 70 && r > 110) { data[k] = 196; data[k + 1] = 18; data[k + 2] = 24; }
  }
  await sharp(data, { raw: info }).png().toFile(f + ".tmp");
  fs.renameSync(f + ".tmp", f);
}

// --- Silla Secretlab (edición Gengar), de las fotos de producto silla-*.png -------------------------
// Relieve de la alfombra (como las de Lolefica: pelo tallado a distintas alturas). El rojo vivo queda
// arriba, el rojo oscuro (cabecera, estrías, marco, flecha) tallado y la carátula a media altura.
{
  const { data, info } = await sharp(path.join(SAL, "alfombra.png")).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, out = Buffer.alloc(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = (j * W + i) * info.channels, r = data[k], g = data[k + 1], b = data[k + 2];
      const u = i / W, v = j / H;
      const ventana = u > 0.18 && u < 0.78 && v > 0.3 && v < 0.87;
      let h;
      if (ventana) h = 0.6;
      else if (Math.abs(r - g) < 30 && Math.abs(g - b) < 30 && r > 110) h = 0.75;   // barras grises
      else if (r > 150 && g < 100) h = 1.0;                                         // rojo vivo
      else if (r > g * 1.4) h = 0.3;                                                // rojo oscuro: tallado
      else h = 0.6;
      out[j * W + i] = Math.round(h * 255);
    }
  }
  await sharp(out, { raw: { width: W, height: H, channels: 1 } }).blur(1.6).resize(176, 200).png()
    .toFile(path.join(SAL, "alfombra-relieve.png"));
  console.log("ok alfombra-relieve.png");
}

// Trasera y frente del respaldo: enderezadas desde las vistas de 3/4. Lo que asoma del fondo blanco
// por las esquinas redondeadas se pinta del negro de la tela.
async function sinFondo(archivo) {
  const { data, info } = await sharp(archivo).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i] > 200 && data[i + 1] > 200 && data[i + 2] > 200) { data[i] = 16; data[i + 1] = 14; data[i + 2] = 20; }
  }
  await sharp(data, { raw: info }).png().toFile(archivo);
}
// Trasera del respaldo, de la foto casi de frente (silla-trasera-recta.png), ajustada fila a fila al
// contorno del respaldo 3D: en cada altura, el ancho de la silla en la foto se estira al ancho del
// respaldo a esa altura. La textura usa la misma UV que modelo.py da a la trasera:
// u = (WR - y) / (2·WR), v = z / HR, con y el lado del respaldo (vista desde atrás, u crece a la derecha).
{
  // Contorno del respaldo de modelo.py (PERFIL: altura, media anchura) y medidas en metros.
  const PERFIL = [[0.0, 0.25], [0.12, 0.245], [0.25, 0.24], [0.42, 0.268], [0.54, 0.28], [0.6, 0.262], [0.65, 0.2],
    [0.7, 0.172], [0.78, 0.165], [0.83, 0.15], [0.85, 0.12]];
  const HR = 0.85, WR = 0.28;
  // Silueta del respaldo en la foto: [y, x izquierda, x derecha]. Abajo (y = 455) es h = 0; arriba (y = 22), h = HR.
  const SIL = [[22, 135, 300], [40, 124, 308], [60, 118, 312], [100, 113, 318], [120, 105, 322], [140, 88, 330],
    [160, 74, 337], [200, 68, 340], [300, 64, 343], [400, 70, 342], [455, 82, 330]];
  const Y0 = 455, Y1 = 22;
  const interp = (tabla, x, col) => {
    if (x <= tabla[0][0]) return tabla[0][col];
    for (let k = 1; k < tabla.length; k++) if (x <= tabla[k][0]) {
      const [a, b] = [tabla[k - 1], tabla[k]], t = (x - a[0]) / (b[0] - a[0]);
      return a[col] + t * (b[col] - a[col]);
    }
    return tabla[tabla.length - 1][col];
  };
  const { data, info } = await sharp(path.join(AQUI, "fotos", "silla-trasera-recta.png")).removeAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  const px = (x, y, c) => data[(Math.min(info.height - 1, Math.max(0, y)) * info.width + Math.min(info.width - 1, Math.max(0, x))) * 3 + c];
  const W = 512, H = 776, out = Buffer.alloc(W * H * 3);
  for (let j = 0; j < H; j++) {
    const h = (1 - (j + 0.5) / H) * HR, hw = interp(PERFIL, h, 1);
    const yf = Y0 + (Y1 - Y0) * (h / HR), L = interp(SIL, yf, 1), R = interp(SIL, yf, 2);
    for (let i = 0; i < W; i++) {
      const lado = WR - ((i + 0.5) / W) * 2 * WR;          // y del respaldo (+ a la izquierda vista desde atrás)
      // Fuera del contorno se estira el borde (el margen del mapa y el bisel lo usan).
      const t = Math.min(1, Math.max(0, (hw - lado) / (2 * hw)));
      const x = L + t * (R - L), x0 = Math.floor(x - 0.5), y0 = Math.floor(yf - 0.5), fx = x - 0.5 - x0, fy = yf - 0.5 - y0;
      for (let c = 0; c < 3; c++) {
        out[(j * W + i) * 3 + c] = Math.round(px(x0, y0, c) * (1 - fx) * (1 - fy) + px(x0 + 1, y0, c) * fx * (1 - fy)
          + px(x0, y0 + 1, c) * (1 - fx) * fy + px(x0 + 1, y0 + 1, c) * fx * fy);
      }
    }
  }
  await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toFile(path.join(SAL, "silla-trasera.png"));
  console.log("ok silla-trasera.png (foto recta, ajustada al contorno)");
}
await enderezar(path.join(AQUI, "fotos", "silla-frente.png"),
  [[298, 26], [452, 12], [428, 402], [294, 404]], 340, 512, path.join(SAL, "silla-frente.png"));
await sinFondo(path.join(SAL, "silla-frente.png"));
// Tela de los laterales (morada con el dibujo) y de las alas del asiento (magenta).
await sharp(path.join(AQUI, "fotos", "silla-lado.png")).extract({ left: 118, top: 150, width: 32, height: 170 })
  .resize(128, 512, { kernel: "lanczos3" }).png().toFile(path.join(SAL, "silla-lado.png"));
await sharp(path.join(AQUI, "fotos", "silla-frente.png")).extract({ left: 284, top: 415, width: 40, height: 45 })
  .resize(128, 128, { kernel: "lanczos3" }).png().toFile(path.join(SAL, "silla-magenta.png"));
console.log("ok silla");
