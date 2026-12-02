// Motor de análisis: dónde gasto más, alertas, proyecciones y recomendaciones.
import { CATEGORIAS_GASTO, cat } from './categorias.js';
import * as R from './rules-ec.js';

export const mesKey = (f) => f.slice(0, 7);
export const hoyISO = () => new Date().toISOString().slice(0, 10);
export const mesActual = () => hoyISO().slice(0, 7);
export function mesAnterior(m) { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
const diasMes = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm, 0).getDate(); };

export function resumenMes(movs, mes) {
  const delMes = movs.filter((m) => mesKey(m.fecha) === mes);
  const ingresos = sum(delMes.filter((m) => m.tipo === 'ingreso'));
  const gastos = sum(delMes.filter((m) => m.tipo === 'gasto'));
  const porCat = {};
  for (const m of delMes.filter((x) => x.tipo === 'gasto')) porCat[m.categoria] = (porCat[m.categoria] || 0) + m.monto;
  const ranking = Object.entries(porCat).map(([id, total]) => ({ id, total, pct: gastos ? total / gastos : 0, ...cat(id) }))
    .sort((a, b) => b.total - a.total);
  const buckets = { necesidad: 0, deseo: 0, ahorro: 0 };
  for (const r of ranking) buckets[r.bucket || 'deseo'] += r.total;
  return { mes, ingresos, gastos, neto: ingresos - gastos, ranking, buckets, n: delMes.length, tasaAhorro: ingresos ? (ingresos - gastos) / ingresos : 0 };
}

const sum = (arr) => arr.reduce((a, m) => a + (+m.monto || 0), 0);

export function promedioGastoMensual(movs, meses = 3) {
  const m = mesActual(); const keys = []; let k = m;
  for (let i = 0; i < meses; i++) { k = mesAnterior(k); keys.push(k); }
  const tot = keys.map((x) => sum(movs.filter((v) => v.tipo === 'gasto' && mesKey(v.fecha) === x)));
  const conDatos = tot.filter((t) => t > 0);
  return conDatos.length ? conDatos.reduce((a, b) => a + b, 0) / conDatos.length : 0;
}

// Alertas automáticas (insights)
export function insights(movs, perfil) {
  const out = [];
  const m = mesActual(), prev = mesAnterior(m);
  const a = resumenMes(movs, m), b = resumenMes(movs, prev);
  if (!a.n) return [{ tipo: 'info', titulo: 'Empieza registrando', texto: 'Registra tus gastos o importa tus facturas desde Drive para ver tu análisis.' }];

  if (a.ranking[0]) out.push({ tipo: 'info', titulo: `Tu mayor gasto: ${a.ranking[0].nombre}`, texto: `${fmt(a.ranking[0].total)} (${pct(a.ranking[0].pct)} de lo que gastaste este mes).` });

  // Variación vs mes anterior (proyectada a fin de mes)
  const avance = new Date().getDate() / diasMes(m);
  for (const r of a.ranking) {
    const antes = b.ranking.find((x) => x.id === r.id)?.total || 0;
    const proy = r.total / Math.max(avance, 0.1);
    if (antes > 20 && proy > antes * 1.25) out.push({ tipo: 'alerta', titulo: `${r.nombre} va en aumento`, texto: `A este ritmo cerrarías en ${fmt(proy)}, ${pct(proy / antes - 1)} más que el mes pasado.` });
  }

  // Gastos hormiga: muchos gastos pequeños
  const peq = movs.filter((x) => x.tipo === 'gasto' && mesKey(x.fecha) === m && x.monto <= 5);
  if (peq.length >= 8) out.push({ tipo: 'alerta', titulo: 'Gastos hormiga detectados', texto: `${peq.length} compras de $5 o menos suman ${fmt(sum(peq))} este mes. Al año serían ~${fmt(sum(peq) * 12)}.` });

  // Suscripciones / recurrentes
  const rec = recurrentes(movs);
  if (rec.length) out.push({ tipo: 'info', titulo: `${rec.length} pagos recurrentes`, texto: `Suman ${fmt(rec.reduce((s, r) => s + r.monto, 0))}/mes: ${rec.slice(0, 3).map((r) => r.descripcion).join(', ')}${rec.length > 3 ? '…' : ''}. ¿Los usas todos?` });

  // Regla 50/30/20
  if (a.ingresos > 0) {
    const des = a.buckets.deseo / a.ingresos;
    if (des > 0.30) out.push({ tipo: 'alerta', titulo: 'Gastos de estilo de vida altos', texto: `Los "deseos" son ${pct(des)} de tus ingresos; la referencia sana es 30%.` });
    if (a.tasaAhorro < 0.10) out.push({ tipo: 'alerta', titulo: 'Tasa de ahorro baja', texto: `Estás ahorrando ${pct(Math.max(0, a.tasaAhorro))} de tus ingresos. Meta sugerida: 20%.` });
    else if (a.tasaAhorro >= 0.2) out.push({ tipo: 'ok', titulo: 'Buen ritmo de ahorro', texto: `Ahorras ${pct(a.tasaAhorro)} de tus ingresos este mes. ¡Sigue así!` });
  }

  // SRI: deducibles
  const sri = deduciblesAnio(movs);
  const reb = R.rebajaGastosPersonales(sri.total, +perfil.cargas || 0, !!perfil.enfCatastrofica);
  if (sri.total < reb.topeGastos) out.push({ tipo: 'info', titulo: 'Facturas con tu cédula = menos impuesto', texto: `Llevas ${fmt(sri.total)} en gastos deducibles; el tope es ${fmt(reb.topeGastos)}. Pide factura con tu cédula en supermercado, farmacia y colegio.` });
  return out;
}

export function recurrentes(movs) {
  const grupos = {};
  for (const m of movs.filter((x) => x.tipo === 'gasto')) {
    const k = (m.descripcion || '').toLowerCase().replace(/[0-9#*\-_.]/g, '').trim().slice(0, 18);
    if (!k) continue;
    (grupos[k] ||= []).push(m);
  }
  const out = [];
  for (const arr of Object.values(grupos)) {
    const meses = new Set(arr.map((x) => mesKey(x.fecha)));
    if (meses.size >= 2) {
      const montos = arr.map((x) => x.monto); const prom = montos.reduce((a, b) => a + b, 0) / montos.length;
      if (montos.every((v) => Math.abs(v - prom) / prom < 0.15)) out.push({ descripcion: arr[0].descripcion, monto: prom, categoria: arr[0].categoria });
    }
  }
  return out.sort((a, b) => b.monto - a.monto);
}

export function deduciblesAnio(movs, anio = new Date().getFullYear()) {
  const porCat = Object.fromEntries(Object.keys(R.CATEGORIAS_SRI).map((k) => [k, 0]));
  for (const m of movs) if (m.tipo === 'gasto' && m.sri && m.fecha.startsWith(String(anio))) porCat[m.sri] = (porCat[m.sri] || 0) + m.monto;
  return { porCat, total: Object.values(porCat).reduce((a, b) => a + b, 0) };
}

// Proyección de saldo al cierre del mes
export function proyeccionMes(movs) {
  const m = mesActual(); const a = resumenMes(movs, m);
  const dia = new Date().getDate(), dm = diasMes(m);
  const ritmo = a.gastos / dia;
  const prom = promedioGastoMensual(movs);
  // Al inicio del mes pesa más el promedio histórico; al final, el ritmo real
  const w = dia / dm;
  const gastoProy = Math.max(a.gastos, prom ? (w * ritmo * dm + (1 - w) * prom) : ritmo * dm);
  return { ingresos: a.ingresos, gastosHoy: a.gastos, gastoProy, saldoProy: a.ingresos - gastoProy, disponibleDia: Math.max(0, (a.ingresos - a.gastos) / Math.max(1, dm - dia + 1)) };
}

// Flujo proyectado de los próximos 12 meses (con décimos, fondos y utilidades)
export function proyeccion12(movs, perfil) {
  const rol = R.rolDePagos(perfil);
  const region = perfil.region || 'sierra';
  const gastoBase = promedioGastoMensual(movs, 3) || resumenMes(movs, mesActual()).gastos || 0;
  const now = new Date(); let acumulado = +perfil.ahorroActual || 0;
  const filas = [];
  for (let i = 1; i <= 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1); const mes = d.getMonth() + 1;
    let ingreso = rol.sueldo + rol.otros - rol.aporte - rol.retencion;
    const extras = [];
    if (perfil.d13Mensual) ingreso += rol.d13; else if (mes === 12) { ingreso += rol.d13 * 12; extras.push('Décimo tercero'); }
    if (perfil.d14Mensual) ingreso += rol.d14; else if (mes === (region === 'costa' ? 3 : 8)) { ingreso += R.SBU; extras.push('Décimo cuarto'); }
    if (rol.fondos) { if (perfil.fondosMensual) ingreso += rol.fondos; }
    if (mes === 4 && +perfil.utilidadesEstimadas) { ingreso += +perfil.utilidadesEstimadas; extras.push('Utilidades'); }
    const gasto = gastoBase;
    acumulado += ingreso - gasto;
    filas.push({ etiqueta: d.toLocaleDateString('es-EC', { month: 'short', year: '2-digit' }), ingreso, gasto, neto: ingreso - gasto, acumulado, extras });
  }
  return { filas, gastoBase, rol };
}

export function planMeta(meta, excedenteMensual) {
  const faltante = Math.max(0, meta.monto - (meta.ahorrado || 0));
  const meses = Math.max(1, Math.round((new Date(meta.fecha) - new Date()) / (30.44 * 864e5)));
  const cuota = faltante / meses;
  return { faltante, meses, cuota, viable: cuota <= Math.max(0, excedenteMensual), avance: meta.monto ? (meta.ahorrado || 0) / meta.monto : 0 };
}

// Recomendaciones de productos según perfil y comportamiento
export function recomendar(catalogo, perfil, movs) {
  const prov = perfil.provincia || 'Loja';
  const disponibles = catalogo.productos.filter((p) => p.cobertura.includes('nacional') || p.cobertura.includes(prov));
  const gastoMes = promedioGastoMensual(movs) || resumenMes(movs, mesActual()).gastos;
  const ahorro = +perfil.ahorroActual || 0;
  const rol = R.rolDePagos(perfil);
  const excedente = rol.neto - gastoMes;
  const deudaTC = movs.filter((m) => m.categoria === 'deudas' && mesKey(m.fecha) >= mesAnterior(mesAnterior(mesActual()))).length > 0;
  const saludMes = resumenMes(movs, mesActual()).ranking.find((r) => r.id === 'salud')?.total || 0;
  const metaEmergencia = gastoMes * 3;
  const recs = [];
  const add = (prioridad, motivo, tipos, extra = {}) => {
    const prods = disponibles.filter((p) => tipos.includes(p.tipo));
    if (prods.length) recs.push({ prioridad, motivo, productos: prods, ...extra });
  };
  if (ahorro < metaEmergencia) add(1, `Fondo de emergencia: te faltan ${fmt(metaEmergencia - ahorro)} para cubrir 3 meses de gastos. Prioriza liquidez en una cuenta de ahorro.`, ['ahorro']);
  if (deudaTC && rol.meses >= R.BIESS_QUIRO.aportesMin) add(1, `Pagas deudas de consumo. Un quirografario BIESS (${pct(R.BIESS_QUIRO.tasaMin)}–${pct(R.BIESS_QUIRO.tasaMax)}) cuesta menos que la tasa referencial de consumo (${pct(R.TASA_REF_CONSUMO)}). Úsalo solo para consolidar, no para gastar más.`, ['quirografario']);
  if ((+perfil.cargas || 0) > 0) add(2, `Tienes ${perfil.cargas} carga(s) familiar(es): un seguro de vida protege sus ingresos si faltas.`, ['seguro_vida']);
  if (saludMes > 60 || (+perfil.cargas || 0) > 1) add(2, 'Tu gasto en salud o tu familia justifican evaluar un seguro de salud privado como complemento del IESS.', ['seguro_salud']);
  if (ahorro >= metaEmergencia && excedente > 0) add(3, `Tu emergencia está cubierta y te sobran ~${fmt(excedente)}/mes. Pon a trabajar el excedente a plazo.`, ['plazo_fijo']);
  if (ahorro >= metaEmergencia * 1.5 && excedente > 100) add(3, 'Con ahorro estable puedes diversificar en fondos de inversión regulados por la Superintendencia de Compañías.', ['fondo_inversion']);
  if (!recs.length) add(3, 'Opciones disponibles en tu provincia para empezar a ahorrar.', ['ahorro', 'plazo_fijo']);
  return { recs: recs.sort((a, b) => a.prioridad - b.prioridad), excedente, metaEmergencia, provincia: prov };
}

export const fmt = (n) => (n < 0 ? '-' : '') + '$' + Math.abs(n || 0).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (n) => ((n || 0) * 100).toLocaleString('es-EC', { maximumFractionDigits: 2 }) + '%';
