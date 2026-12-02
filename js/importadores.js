// Lectores de documentos: factura electrónica SRI (XML), estados de cuenta (CSV y PDF).
// Devuelven movimientos "candidatos" que el usuario confirma antes de guardar.
import { autoCategoria, autoCategoriaIngreso, cat } from './categorias.js';

export async function hashMov(m) {
  const s = `${m.fecha}|${(+m.monto).toFixed(2)}|${(m.descripcion || '').toLowerCase().slice(0, 30)}`;
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

const ddmmyyyy = (s) => { const [d, m, y] = s.split(/[\/\-.]/); return `${y.length === 2 ? '20' + y : y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };
const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, jan: 1, apr: 4, aug: 8, dec: 12 };
const num = (s) => {
  s = String(s).replace(/[^\d,.\-]/g, '');
  if (/,\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  return parseFloat(s);
};

// ---------- Factura electrónica SRI ----------
export function leerXmlSRI(texto, cedula) {
  let doc = new DOMParser().parseFromString(texto, 'application/xml');
  const comp = doc.querySelector('comprobante');
  if (comp) doc = new DOMParser().parseFromString(comp.textContent.trim(), 'application/xml');
  const fac = doc.querySelector('factura, notaCredito');
  if (!fac) throw new Error('No es una factura electrónica del SRI');
  const g = (sel) => fac.querySelector(sel)?.textContent?.trim() || '';
  const razon = g('infoTributaria > nombreComercial') || g('infoTributaria > razonSocial');
  const detalles = [...fac.querySelectorAll('detalle > descripcion')].map((d) => d.textContent.trim()).slice(0, 4).join(', ');
  const total = num(g('infoFactura > importeTotal') || g('infoNotaCredito > valorModificacion'));
  const comprador = g('identificacionComprador');
  const categoria = autoCategoria(`${razon} ${detalles}`);
  const esNC = fac.tagName === 'notaCredito';
  return [{
    tipo: esNC ? 'ingreso' : 'gasto', monto: total, fecha: ddmmyyyy(g('fechaEmision')),
    descripcion: razon, detalle: detalles, categoria: esNC ? 'otros_ingresos' : categoria,
    sri: esNC ? null : cat(categoria).sri, ruc: g('infoTributaria > ruc'), origen: 'xml',
    advertencia: cedula && comprador && comprador !== cedula ? `La factura está a nombre de ${comprador}, no a tu cédula: no es deducible para ti.` : null,
    deducibleTuyo: !cedula || comprador === cedula,
  }];
}

// ---------- CSV de estado de cuenta ----------
export function leerCSV(texto) {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim());
  const sep = [';', ',', '\t'].sort((a, b) => lineas[0].split(b).length - lineas[0].split(a).length)[0];
  const filas = lineas.map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()));
  let hi = filas.findIndex((f) => f.some((c) => /fecha/i.test(c)));
  const head = (hi >= 0 ? filas[hi] : []).map((h) => h.toLowerCase());
  const col = (rx) => head.findIndex((h) => rx.test(h));
  const cF = col(/fecha/), cD = col(/descrip|concepto|detalle|referencia/), cM = col(/^monto|^valor|importe/),
    cDeb = col(/d[eé]bito|cargo|retiro|egreso/), cCre = col(/cr[eé]dito|abono|dep[oó]sito|ingreso/);
  const out = [];
  for (const f of filas.slice(hi + 1)) {
    const fechaTxt = f[cF >= 0 ? cF : 0]; const fecha = parseFecha(fechaTxt); if (!fecha) continue;
    let monto, tipo;
    if (cDeb >= 0 || cCre >= 0) {
      const d = num(f[cDeb] || 0), c = num(f[cCre] || 0);
      if (d) { monto = Math.abs(d); tipo = 'gasto'; } else if (c) { monto = Math.abs(c); tipo = 'ingreso'; } else continue;
    } else {
      const v = num(f[cM >= 0 ? cM : f.length - 1]); if (!v) continue;
      monto = Math.abs(v); tipo = v < 0 ? 'gasto' : 'ingreso';
    }
    const descripcion = f[cD >= 0 ? cD : 1] || 'Movimiento';
    out.push(candidato({ fecha, monto, tipo, descripcion, origen: 'csv' }));
  }
  return out;
}

// ---------- PDF de estado de cuenta (tarjeta / ahorros) ----------
let pdfjs;
async function cargarPdfJs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import('../vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  return pdfjs;
}

export async function leerPDF(arrayBuffer, password) {
  const lib = await cargarPdfJs();
  const pdf = await lib.getDocument({ data: arrayBuffer, password }).promise;
  const lineas = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const porY = {};
    for (const it of tc.items) { const y = Math.round(it.transform[5]); (porY[y] ||= []).push(it); }
    Object.keys(porY).sort((a, b) => b - a).forEach((y) => lineas.push(porY[y].sort((a, b) => a.transform[4] - b.transform[4]).map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim()));
  }
  const texto = lineas.join('\n');
  const esTarjeta = /tarjeta|consumos|cupo|pago m[ií]nimo/i.test(texto);
  const out = [];
  const rx = /^(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\/\- ](?:ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*[\/\- ]?\d{0,4})\s+(.+?)\s+(-?\$?\s?[\d.,]+\d{2})(?:\s+(-?\$?\s?[\d.,]+\d{2}))?(?:\s+(-?\$?\s?[\d.,]+\d{2}))?$/i;
  for (const l of lineas) {
    const m = l.match(rx); if (!m) continue;
    const fecha = parseFecha(m[1]); if (!fecha) continue;
    const desc = m[2].replace(/\s{2,}/g, ' ');
    if (/saldo anterior|saldo inicial|saldo final|total/i.test(desc)) continue;
    const valores = [m[3], m[4], m[5]].filter(Boolean).map(num);
    // Formato con columnas débito/crédito/saldo: el último es saldo
    let v = valores.length >= 3 ? (valores[0] || -valores[1]) : valores[0];
    if (valores.length === 2 && !esTarjeta) v = valores[0];
    let tipo = esTarjeta ? (/pago|abono|nota de cr[eé]dito|reverso/i.test(desc) ? 'ingreso' : 'gasto')
      : (/dep[oó]sito|transferencia recibida|acreditaci|sueldo|n[oó]mina|abono|inter[eé]s ganado/i.test(desc) || v < 0 ? 'ingreso' : 'gasto');
    if (esTarjeta && tipo === 'ingreso') continue; // pagos a la tarjeta ya figuran como egreso en la cuenta de ahorros
    out.push(candidato({ fecha, monto: Math.abs(v), tipo, descripcion: desc, origen: 'pdf' }));
  }
  return { movimientos: out, esTarjeta, lineas: lineas.length };
}

function candidato(m) {
  const categoria = m.tipo === 'gasto' ? autoCategoria(m.descripcion) : autoCategoriaIngreso(m.descripcion);
  // Pagos con tarjeta no son deducibles automáticamente: el SRI exige la factura electrónica.
  return { ...m, categoria, sri: null };
}

function parseFecha(t = '') {
  t = t.trim().toLowerCase();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/); if (m) return ddmmyyyy(`${m[1]}/${m[2]}/${m[3]}`);
  m = t.match(/^(\d{1,2})[\/\- ]([a-z]{3})[a-z]*[\/\- ]?(\d{2,4})?/);
  if (m && MESES[m[2]]) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : new Date().getFullYear(); return `${y}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}

export async function leerArchivo({ nombre, buffer, cedula, password }) {
  const ext = nombre.split('.').pop().toLowerCase();
  if (ext === 'xml') return { movimientos: leerXmlSRI(new TextDecoder().decode(buffer), cedula), tipo: 'Factura SRI' };
  if (ext === 'csv' || ext === 'txt') return { movimientos: leerCSV(new TextDecoder().decode(buffer)), tipo: 'Estado de cuenta CSV' };
  if (ext === 'pdf') { const r = await leerPDF(buffer, password); return { movimientos: r.movimientos, tipo: r.esTarjeta ? 'Estado de tarjeta (PDF)' : 'Estado de cuenta (PDF)' }; }
  throw new Error(`Formato .${ext} no soportado (usa XML, PDF o CSV)`);
}
