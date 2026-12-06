// Descarga de la Tabla en Excel (.xlsx): una pestaña por producto, con lo mismo que su detalle en el monitor.
// El archivo se monta aquí a mano (un .xlsx es un zip de XML), sin librerías.
import { productosTabla, NOTA_VENTAS, CATN } from "./pantallas.js";

const xml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const colL = (i) => { let s = ""; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
// Día AAAA-MM-DD → número de fecha de Excel.
const serial = (d) => Math.round((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5);

// Estilos (xl/styles.xml): 0 normal, 1 negrita, 2 dólares, 3 fecha, 4 porcentaje, 5 enlace, 6 título, 7 cabecera de tabla, 8 nota.
const S = { n: 0, b: 1, usd: 2, fecha: 3, pct: 4, link: 5, titulo: 6, cab: 7, nota: 8 };
const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="d mmm yyyy"/></numFmts>
<fonts count="6"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font><font><b/><sz val="15"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF7F7F7F"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2A3963"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="4" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// Celdas: texto { t }, número { v, s }, fórmula de enlace { link, t }.
const txt = (t, s = S.n) => ({ t, s }), num = (v, s = S.n) => (v == null || isNaN(v) ? txt("—") : { v: +(+v).toFixed(4), s }), fecha = (d) => (d ? { v: serial(d), s: S.fecha } : txt("—"));
function hoja(filas, anchos) {
  const rows = filas.map((f, r) => `<row r="${r + 1}">${(f || []).map((c, i) => {
    if (c == null) return "";
    const ref = colL(i) + (r + 1), s = c.s ? ` s="${c.s}"` : "";
    if (c.link) return `<c r="${ref}" s="${S.link}" t="str"><f>${xml(`HYPERLINK("${c.link.replace(/"/g, '""')}","${String(c.t).replace(/"/g, '""')}")`)}</f><v>${xml(c.t)}</v></c>`;
    if (c.v != null) return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(c.t)}</t></is></c>`;
  }).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData></worksheet>`;
}

function filasProducto(p) {
  const f = [];
  f.push([txt(p.nombre, S.titulo)]);
  f.push([txt([CATN[p.cat], p.set].filter(Boolean).join(" · "), S.nota)]);
  f.push([]);
  f.push([txt("Tipo", S.b), txt(p.tipo)]);
  f.push([txt("Fecha de compra", S.b), fecha(p.compra), p.compraImportada ? txt("día en que se importó (no hay fecha de alta)", S.nota) : null]);
  f.push([txt("Cantidad", S.b), num(p.qty)]);
  f.push([txt(p.sobre ? "Coste estimado (unidad)" : "Pagado (unidad)", S.b), num(p.pagado, S.usd)]);
  if (p.qty > 1) f.push([txt(p.sobre ? "Coste estimado total" : "Pagado total", S.b), num(p.pagadoTotal, S.usd)]);
  f.push([txt("Valor hoy (unidad)", S.b), num(p.valor, S.usd)]);
  if (p.qty > 1) f.push([txt("Valor hoy total", S.b), num(p.valorTotal, S.usd)]);
  f.push([txt("Ganancia", S.b), num(p.gan, S.usd)]);
  f.push([txt("Ganancia %", S.b), num(p.ganPct, S.pct)]);
  if (p.ref) f.push([txt("Ficha en la guía", S.b), { link: p.ref, t: p.ref }]);
  f.push([]);
  f.push([txt("Últimas 10 ventas", S.titulo)]);
  f.push([txt(NOTA_VENTAS, S.nota)]);
  f.push([txt("Fecha", S.cab), txt("Título", S.cab), txt("Precio", S.cab), txt("Enlace", S.cab)]);
  if (!p.ventas.length) f.push([txt("Aún no hay ventas guardadas", S.nota)]);
  for (const s of p.ventas) f.push([fecha(s.d), txt(s.t || "—"), num(s.p, S.usd), s.u ? { link: s.u, t: "Ver en eBay" } : txt("—")]);
  f.push([]);
  f.push([txt("Precio por mes (últimos 12 meses)", S.titulo)]);
  f.push([txt("Guía: precio de PriceCharting a final de mes. Media y nº: de las ventas registradas ese mes.", S.nota)]);
  f.push([txt("Mes", S.cab), txt("Guía", S.cab), txt("Media de ventas", S.cab), txt("Nº de ventas", S.cab)]);
  for (const m of p.meses) f.push([txt(m.nombre[0].toUpperCase() + m.nombre.slice(1)), num(m.guia, S.usd), num(m.media, S.usd), num(m.n)]);
  return f;
}

// Nombre de pestaña: como mucho 31 caracteres, sin : \ / ? * [ ] y sin repetir.
function nombresHojas(l) {
  const usados = new Set();
  return l.map((p) => {
    let base = (p.nombre || "Producto").replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "") || "Producto", n = base.slice(0, 31).trim(), k = 2;
    while (usados.has(n.toLowerCase())) { const suf = ` (${k++})`; n = base.slice(0, 31 - suf.length).trim() + suf; }
    usados.add(n.toLowerCase());
    return n;
  });
}

// --- Zip sin comprimir (lo justo para un .xlsx) ---
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(archivos) {
  const enc = new TextEncoder(), partes = [], central = [];
  let pos = 0;
  for (const [nombre, texto] of archivos) {
    const n = enc.encode(nombre), d = enc.encode(texto), crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true);
    h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
    partes.push(new Uint8Array(h.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true); c.setUint32(42, pos, true);
    central.push(new Uint8Array(c.buffer), n);
    pos += 30 + n.length + d.length;
  }
  const tam = central.reduce((a, b) => a + b.length, 0), fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, tam, true); fin.setUint32(16, pos, true);
  return new Blob([...partes, ...central, new Uint8Array(fin.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

// Devuelve el .xlsx (Blob) con los productos marcados (claves de la Tabla), en el orden de la lista.
export function excelTabla(D, claves) {
  const l = productosTabla(D).filter((p) => claves.includes(p.k));
  if (!l.length) return null;
  const nombres = nombresHojas(l);
  const archivos = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${l.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nombres.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${l.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", ESTILOS],
    ...l.map((p, i) => [`xl/worksheets/sheet${i + 1}.xml`, hoja(filasProducto(p), [26, 62, 18, 16])]),
  ];
  return zip(archivos);
}
