import { db, uid } from './db.js';
import * as R from './rules-ec.js';
import * as A from './analisis.js';
import { CATEGORIAS_GASTO, CATEGORIAS_INGRESO, cat, autoCategoria } from './categorias.js';
import { leerArchivo, hashMov } from './importadores.js';
import * as Drive from './drive.js';

const { fmt, pct } = A;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');

const S = { movs: [], metas: [], perfil: {}, catalogo: null, tasas: {}, mesSel: A.mesActual() };

const PERFIL_DEF = { nombre: '', provincia: 'Loja', region: 'sierra', sueldo: 0, otrosGravados: 0, fechaIngreso: '', cargas: 0, enfCatastrofica: false,
  d13Mensual: false, d14Mensual: false, fondosMensual: true, gastosProyectados: 0, utilidadesEstimadas: 0, ahorroActual: 0, cedula: '', driveClientId: '', driveFolder: null };

async function cargar() {
  S.movs = (await db.all('movimientos')).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado);
  S.metas = await db.all('metas');
  S.perfil = { ...PERFIL_DEF, ...(await db.getConfig('perfil', {})) };
  S.tasas = await db.getConfig('tasas', {});
}

// ---------------- Router ----------------
const RUTAS = { inicio: vInicio, movimientos: vMovimientos, analisis: vAnalisis, plan: vPlan, mas: vMas, rol: vRol, productos: vProductos, importar: vImportar, ajustes: vAjustes };
async function router() {
  const r = (location.hash.slice(1) || 'inicio').split('?')[0];
  if (!(await db.getConfig('onboarded', false)) && r !== 'ajustes') return vBienvenida();
  document.querySelectorAll('nav.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.r === r || (a.dataset.r === 'mas' && ['rol', 'productos', 'importar', 'ajustes'].includes(r))));
  $('.fab').hidden = !['inicio', 'movimientos'].includes(r);
  await (RUTAS[r] || vInicio)();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', router);

function header(titulo, sub = '') { return `<header class="top"><div><h1>${titulo}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div></header>`; }
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }

// ---------------- Bienvenida / onboarding ----------------
function vBienvenida() {
  $('.fab').hidden = true;
  view.innerHTML = `${header('Mis Finanzas EC')}
  <div class="card hero"><div class="big" style="font-size:24px">Tu CFO de bolsillo</div>
  <div class="muted">Registra, entiende y proyecta tu dinero con las reglas del SRI, el IESS y el Ministerio del Trabajo. Tus datos se quedan en este teléfono.</div></div>
  <div class="card"><h3>Empecemos con tu perfil</h3><p class="muted small">Con tu sueldo y ciudad calculo tu rol de pagos, impuestos, décimos y te recomiendo productos de tu zona.</p>
  ${formPerfil()}<button class="block" id="go" style="margin-top:16px">Comenzar</button></div>`;
  bindPerfil();
  $('#go').onclick = async () => { await guardarPerfil(); await db.setConfig('onboarded', true); location.hash = 'inicio'; router(); };
}

function formPerfil() {
  const p = S.perfil;
  return `<label>Nombre (opcional)</label><input id="p-nombre" value="${esc(p.nombre)}">
  <div class="grid2"><div><label>Provincia de residencia</label><select id="p-provincia">${R.PROVINCIAS.map((x) => `<option ${x === p.provincia ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
  <div><label>Régimen décimo cuarto</label><select id="p-region"><option value="sierra" ${p.region !== 'costa' ? 'selected' : ''}>Sierra / Amazonía</option><option value="costa" ${p.region === 'costa' ? 'selected' : ''}>Costa / Galápagos</option></select></div></div>
  <div class="grid2"><div><label>Sueldo bruto mensual (USD)</label><input id="p-sueldo" type="number" inputmode="decimal" value="${p.sueldo || ''}" placeholder="${R.SBU}"></div>
  <div><label>Fecha de ingreso al trabajo</label><input id="p-fechaIngreso" type="date" value="${p.fechaIngreso}"></div></div>
  <div class="grid2"><div><label>Cargas familiares</label><select id="p-cargas">${[0, 1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${+p.cargas === n ? 'selected' : ''}>${n === 5 ? '5 o más' : n}</option>`).join('')}</select></div>
  <div><label>Ahorro disponible hoy (USD)</label><input id="p-ahorroActual" type="number" inputmode="decimal" value="${p.ahorroActual || ''}"></div></div>
  <label>Cédula (para validar que tus facturas sean deducibles)</label><input id="p-cedula" inputmode="numeric" maxlength="13" value="${esc(p.cedula)}">
  <label class="check"><input type="checkbox" id="p-d13Mensual" ${p.d13Mensual ? 'checked' : ''}> Cobro el décimo tercero mensualizado</label>
  <label class="check"><input type="checkbox" id="p-d14Mensual" ${p.d14Mensual ? 'checked' : ''}> Cobro el décimo cuarto mensualizado</label>
  <label class="check"><input type="checkbox" id="p-fondosMensual" ${p.fondosMensual ? 'checked' : ''}> Recibo los fondos de reserva en el rol (no acumulados en el IESS)</label>`;
}
function bindPerfil() { $('#p-provincia').onchange = (e) => { $('#p-region').value = R.REGION_POR_PROVINCIA[e.target.value]; }; }
async function guardarPerfil() {
  const p = { ...S.perfil };
  for (const k of ['nombre', 'provincia', 'region', 'fechaIngreso', 'cedula']) { const el = $(`#p-${k}`); if (el) p[k] = el.value.trim(); }
  for (const k of ['sueldo', 'cargas', 'ahorroActual', 'otrosGravados', 'gastosProyectados', 'utilidadesEstimadas']) { const el = $(`#p-${k}`); if (el) p[k] = +el.value || 0; }
  for (const k of ['d13Mensual', 'd14Mensual', 'fondosMensual', 'enfCatastrofica']) { const el = $(`#p-${k}`); if (el) p[k] = el.checked; }
  S.perfil = p; await db.setConfig('perfil', p);
}

// ---------------- Inicio ----------------
async function vInicio() {
  const res = A.resumenMes(S.movs, A.mesActual());
  const pr = A.proyeccionMes(S.movs);
  const ins = A.insights(S.movs, S.perfil);
  const ded = A.deduciblesAnio(S.movs);
  const reb = R.rebajaGastosPersonales(ded.total, +S.perfil.cargas, S.perfil.enfCatastrofica);
  const proxEvento = proximoEvento();
  const hola = S.perfil.nombre ? `Hola, ${esc(S.perfil.nombre.split(' ')[0])}` : 'Hola';
  view.innerHTML = `${header(hola, new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long' }))}
  <div class="card hero">
    <div class="muted small">Disponible este mes</div>
    <div class="big num">${fmt(res.neto)}</div>
    <div class="grid2"><div class="kpi"><div class="muted tiny">Ingresos</div><div class="v num">${fmt(res.ingresos)}</div></div>
    <div class="kpi"><div class="muted tiny">Gastos</div><div class="v num">${fmt(res.gastos)}</div></div></div>
    <div class="muted small" style="margin-top:10px">Puedes gastar ~<b>${fmt(pr.disponibleDia)}</b> por día hasta fin de mes · Cierre proyectado: <b>${fmt(pr.saldoProy)}</b></div>
  </div>
  ${proxEvento ? `<div class="alert info"><b>${proxEvento.icono} ${esc(proxEvento.nombre)} · ${proxEvento.cuando}</b>${esc(proxEvento.nota)}</div>` : ''}
  <h2>Dónde gastas más</h2>
  <div class="card">${res.ranking.length ? res.ranking.slice(0, 5).map(catRow).join('') + `<a href="#analisis" class="small" style="color:var(--brand)">Ver análisis completo →</a>` : `<div class="empty">Aún no hay gastos este mes.<br>Toca <b>+</b> para registrar el primero.</div>`}</div>
  <h2>Recomendaciones</h2>
  ${ins.slice(0, 4).map((i) => `<div class="alert ${i.tipo}"><b>${esc(i.titulo)}</b>${esc(i.texto)}</div>`).join('')}
  <h2>Impuesto a la renta ${R.ANIO_FISCAL}</h2>
  <a class="card" href="#rol" style="display:block;color:inherit;text-decoration:none">
    <div class="row between small"><span>Gastos deducibles</span><span class="num"><b>${fmt(ded.total)}</b> / ${fmt(reb.topeGastos)}</span></div>
    <div class="bar" style="margin:8px 0"><span style="width:${Math.min(100, (ded.total / reb.topeGastos) * 100)}%"></span></div>
    <div class="muted small">Rebaja actual: <b>${fmt(reb.rebaja)}</b> de un máximo de ${fmt(reb.topeRebaja)} · Ver mi rol de pagos →</div>
  </a>`;
}
function catRow(r) { return `<div class="catrow"><div class="ic">${r.icono}</div><div><div class="row between small"><span>${esc(r.nombre)}</span><span class="num"><b>${fmt(r.total)}</b></span></div><div class="bar" style="margin-top:6px"><span style="width:${(r.pct * 100).toFixed(1)}%;background:${r.color}"></span></div></div><div class="tiny muted num">${pct(r.pct)}</div></div>`; }

function proximoEvento() {
  const hoy = new Date(); const evs = R.calendarioLaboral(S.perfil.region).map((e) => {
    let d = new Date(hoy.getFullYear(), e.mes - 1, e.dia || 28); if (d < hoy) d = new Date(hoy.getFullYear() + 1, e.mes - 1, e.dia || 28);
    return { ...e, d };
  }).sort((a, b) => a.d - b.d);
  const e = evs[0]; const dias = Math.ceil((e.d - hoy) / 864e5);
  if (dias > 45) return null;
  return { ...e, icono: '📅', cuando: e.dia ? `en ${dias} días` : `en ${e.d.toLocaleDateString('es-EC', { month: 'long' })}` };
}

// ---------------- Movimientos ----------------
async function vMovimientos() {
  const meses = [...new Set([A.mesActual(), ...S.movs.map((m) => A.mesKey(m.fecha))])].sort().reverse();
  const lista = S.movs.filter((m) => A.mesKey(m.fecha) === S.mesSel);
  const res = A.resumenMes(S.movs, S.mesSel);
  view.innerHTML = `${header('Movimientos')}
  <select id="mes">${meses.map((m) => `<option value="${m}" ${m === S.mesSel ? 'selected' : ''}>${nombreMes(m)}</option>`).join('')}</select>
  <div class="grid2" style="margin:12px 0"><div class="kpi"><div class="muted tiny">Ingresos</div><div class="v num pos">${fmt(res.ingresos)}</div></div><div class="kpi"><div class="muted tiny">Gastos</div><div class="v num neg">${fmt(res.gastos)}</div></div></div>
  <div class="card list">${lista.length ? lista.map(itemMov).join('') : '<div class="empty">Sin movimientos en este mes.</div>'}</div>`;
  $('#mes').onchange = (e) => { S.mesSel = e.target.value; vMovimientos(); };
  view.querySelectorAll('.item').forEach((el) => el.onclick = () => editarMov(S.movs.find((m) => m.id === el.dataset.id)));
}
function itemMov(m) {
  const c = cat(m.categoria);
  return `<div class="item" data-id="${m.id}"><div class="ic">${c.icono}</div><div style="min-width:0"><div class="t">${esc(m.descripcion || c.nombre)}</div>
  <div class="tiny muted">${new Date(m.fecha + 'T12:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'short' })} · ${esc(c.nombre)} ${m.sri ? '<span class="chip sri">SRI</span>' : ''}${m.origen !== 'manual' ? `<span class="chip">${m.origen.toUpperCase()}</span>` : ''}</div></div>
  <div class="num ${m.tipo === 'ingreso' ? 'pos' : ''}"><b>${m.tipo === 'ingreso' ? '+' : '-'}${fmt(m.monto)}</b></div></div>`;
}
const nombreMes = (m) => { const [y, mm] = m.split('-'); const s = new Date(+y, +mm - 1, 1).toLocaleDateString('es-EC', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };

function sheet(html) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`;
  bg.onclick = (e) => { if (e.target === bg) bg.remove(); };
  document.body.appendChild(bg); return bg;
}

function editarMov(mov) {
  const m = mov || { tipo: 'gasto', monto: '', fecha: A.hoyISO(), categoria: 'alimentacion', descripcion: '', sri: 'alimentacion', origen: 'manual' };
  let tipo = m.tipo, categoria = m.categoria;
  const sh = sheet(`<div class="seg" id="tipo"><button data-t="gasto">Gasto</button><button data-t="ingreso">Ingreso</button></div>
  <input class="amount num" id="monto" type="number" inputmode="decimal" step="0.01" placeholder="$0,00" value="${m.monto}" style="margin-top:14px">
  <label>Descripción</label><input id="desc" value="${esc(m.descripcion)}" placeholder="Ej. Supermaxi, arriendo, gasolina">
  <label>Categoría</label><div class="catpick" id="cats"></div>
  <div class="grid2"><div><label>Fecha</label><input id="fecha" type="date" value="${m.fecha}"></div>
  <div id="sriBox"><label>Gasto personal SRI</label><select id="sri"><option value="">No deducible</option>${Object.entries(R.CATEGORIAS_SRI).map(([k, v]) => `<option value="${k}" ${m.sri === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
  <p class="tiny muted" id="sriNote">Solo es deducible si tienes la factura electrónica a tu cédula.</p>
  <div class="row" style="margin-top:14px">${mov ? '<button class="sec danger" id="del" style="color:#fff">Eliminar</button>' : ''}<button class="block" id="save">Guardar</button></div>`);
  const pintar = () => {
    sh.querySelectorAll('#tipo button').forEach((b) => b.classList.toggle('on', b.dataset.t === tipo));
    const cats = tipo === 'gasto' ? CATEGORIAS_GASTO : CATEGORIAS_INGRESO;
    if (!cats.find((c) => c.id === categoria)) categoria = cats[0].id;
    $('#cats', sh).innerHTML = cats.map((c) => `<button data-c="${c.id}" class="${c.id === categoria ? 'on' : ''}"><span class="e">${c.icono}</span>${c.nombre}</button>`).join('');
    $('#cats', sh).querySelectorAll('button').forEach((b) => b.onclick = () => { categoria = b.dataset.c; $('#sri', sh).value = cat(categoria).sri || ''; pintar(); });
    $('#sriBox', sh).style.visibility = tipo === 'gasto' ? 'visible' : 'hidden';
    $('#sriNote', sh).style.display = tipo === 'gasto' ? '' : 'none';
  };
  sh.querySelectorAll('#tipo button').forEach((b) => b.onclick = () => { tipo = b.dataset.t; pintar(); });
  $('#desc', sh).onblur = (e) => { if (!mov && tipo === 'gasto' && e.target.value) { const c = autoCategoria(e.target.value); if (c !== 'otros') { categoria = c; $('#sri', sh).value = cat(c).sri || ''; pintar(); } } };
  pintar(); setTimeout(() => $('#monto', sh).focus(), 50);
  $('#save', sh).onclick = async () => {
    const monto = +$('#monto', sh).value; if (!(monto > 0)) return toast('Ingresa un monto válido');
    const nuevo = { ...m, id: m.id || uid(), creado: m.creado || Date.now(), tipo, monto, categoria, fecha: $('#fecha', sh).value, descripcion: $('#desc', sh).value.trim(), sri: tipo === 'gasto' ? ($('#sri', sh).value || null) : null };
    nuevo.hash = await hashMov(nuevo);
    await db.put('movimientos', nuevo); await cargar(); sh.remove(); toast('Guardado'); router();
  };
  if (mov) $('#del', sh).onclick = async () => { if (confirm('¿Eliminar este movimiento?')) { await db.del('movimientos', m.id); await cargar(); sh.remove(); router(); } };
}

// ---------------- Análisis ----------------
async function vAnalisis() {
  const m = S.mesSel; const a = A.resumenMes(S.movs, m), b = A.resumenMes(S.movs, A.mesAnterior(m));
  let acc = 0; const grad = a.ranking.map((r) => { const s = acc; acc += r.pct * 360; return `${r.color} ${s}deg ${acc}deg`; }).join(',');
  const rec = A.recurrentes(S.movs);
  const ultimos6 = []; let k = A.mesActual(); for (let i = 0; i < 6; i++) { ultimos6.unshift(A.resumenMes(S.movs, k)); k = A.mesAnterior(k); }
  const max = Math.max(1, ...ultimos6.flatMap((x) => [x.ingresos, x.gastos]));
  const ing = a.ingresos || 1;
  view.innerHTML = `${header('Análisis', nombreMes(m))}
  <div class="card"><div class="row" style="gap:18px">
    <div class="donut" style="background:${grad ? `conic-gradient(${grad})` : 'var(--surface-2)'}"><div class="c num">${fmt(a.gastos)}</div></div>
    <div class="legend">${a.ranking.slice(0, 6).map((r) => `<div><i style="background:${r.color}"></i>${esc(r.nombre)} <span class="muted">${pct(r.pct)}</span></div>`).join('') || '<span class="muted">Sin gastos</span>'}</div></div></div>
  <h2>Ranking por categoría</h2>
  <div class="card">${a.ranking.map((r) => { const antes = b.ranking.find((x) => x.id === r.id)?.total || 0; const d = antes ? r.total / antes - 1 : null;
    return catRow(r).replace('</div></div><div class="tiny', `</div>${d !== null ? `<div class="tiny ${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '▲' : '▼'} ${pct(Math.abs(d))} vs mes anterior</div>` : ''}</div><div class="tiny`); }).join('') || '<div class="empty">Sin datos</div>'}</div>
  <h2>Regla 50 / 30 / 20</h2>
  <div class="card">
    ${[['Necesidades', a.buckets.necesidad, 0.5], ['Deseos', a.buckets.deseo, 0.3], ['Ahorro y deudas', a.buckets.ahorro + Math.max(0, a.neto), 0.2]].map(([n, v, ref]) =>
      `<div style="margin-bottom:10px"><div class="row between small"><span>${n}</span><span class="num"><b>${pct(v / ing)}</b> <span class="muted">· meta ${pct(ref)}</span></span></div><div class="bar" style="margin-top:6px"><span style="width:${Math.min(100, (v / ing) * 100)}%;background:${(n === 'Ahorro y deudas' ? v / ing >= ref : v / ing <= ref) ? 'var(--brand)' : 'var(--warn)'}"></span></div></div>`).join('')}
    <p class="tiny muted">Necesidades: vivienda, supermercado, salud, educación, transporte. Deseos: restaurantes, ropa, entretenimiento, suscripciones.</p></div>
  <h2>Últimos 6 meses</h2>
  <div class="card"><svg class="chart" viewBox="0 0 320 140">${ultimos6.map((x, i) => { const X = 12 + i * 52, hI = (x.ingresos / max) * 100, hG = (x.gastos / max) * 100;
    return `<rect x="${X}" y="${110 - hI}" width="18" height="${hI}" rx="3" fill="var(--brand)"/><rect x="${X + 20}" y="${110 - hG}" width="18" height="${hG}" rx="3" fill="var(--danger)" opacity=".8"/><text x="${X + 19}" y="126" text-anchor="middle">${nombreMes(x.mes).slice(0, 3)}</text>`; }).join('')}</svg>
  <div class="legend row small"><span><i style="background:var(--brand)"></i>Ingresos</span><span><i style="background:var(--danger)"></i>Gastos</span></div></div>
  <h2>Pagos recurrentes</h2>
  <div class="card">${rec.length ? `<table>${rec.map((r) => `<tr><td>${cat(r.categoria).icono} ${esc(r.descripcion)}</td><td class="r num">${fmt(r.monto)}/mes</td></tr>`).join('')}<tr><th>Al año</th><th class="r num">${fmt(rec.reduce((s, r) => s + r.monto, 0) * 12)}</th></tr></table>` : '<div class="muted small">Necesito al menos 2 meses de datos para detectarlos.</div>'}</div>`;
}

// ---------------- Plan: proyecciones y metas ----------------
async function vPlan() {
  const p12 = A.proyeccion12(S.movs, S.perfil);
  const pr = A.proyeccionMes(S.movs);
  const excedente = p12.rol.neto - p12.gastoBase;
  const vals = p12.filas.map((f) => f.acumulado); const mn = Math.min(0, ...vals), mx = Math.max(1, ...vals);
  const y = (v) => 110 - ((v - mn) / (mx - mn || 1)) * 100;
  const pts = p12.filas.map((f, i) => `${20 + i * 26},${y(f.acumulado)}`).join(' ');
  view.innerHTML = `${header('Plan', 'Proyecciones y metas')}
  <div class="card"><h3>Cierre de este mes</h3>
    <div class="grid2"><div class="kpi"><div class="muted tiny">Gasto proyectado</div><div class="v num">${fmt(pr.gastoProy)}</div></div><div class="kpi"><div class="muted tiny">Saldo al cierre</div><div class="v num ${pr.saldoProy < 0 ? 'neg' : 'pos'}">${fmt(pr.saldoProy)}</div></div></div>
    <p class="tiny muted">Combina tu ritmo de gasto de este mes con tu promedio de los últimos 3 meses.</p></div>
  <div class="card"><h3>Próximos 12 meses</h3>
    ${!S.perfil.sueldo ? '<div class="alert alerta"><b>Falta tu sueldo</b>Configúralo en Más → Ajustes para proyectar.</div>' : ''}
    <svg class="chart" viewBox="0 0 320 135"><line x1="10" x2="310" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/><polyline points="${pts}" fill="none" stroke="var(--brand)" stroke-width="2.5"/>
    ${p12.filas.map((f, i) => `${f.extras.length ? `<circle cx="${20 + i * 26}" cy="${y(f.acumulado)}" r="4" fill="var(--warn)"/>` : ''}<text x="${20 + i * 26}" y="130" text-anchor="middle">${f.etiqueta.split(' ')[0].slice(0, 3)}</text>`).join('')}</svg>
    <p class="small">Ahorro acumulado proyectado en 12 meses: <b class="num">${fmt(p12.filas.at(-1).acumulado)}</b></p>
    <table><tr><th>Mes</th><th class="r">Ingreso neto</th><th class="r">Gasto</th><th class="r">Acumulado</th></tr>
    ${p12.filas.map((f) => `<tr><td>${f.etiqueta}${f.extras.length ? `<div class="tiny" style="color:var(--warn)">+ ${f.extras.join(', ')}</div>` : ''}</td><td class="r num">${fmt(f.ingreso)}</td><td class="r num">${fmt(f.gasto)}</td><td class="r num ${f.acumulado < 0 ? 'neg' : ''}">${fmt(f.acumulado)}</td></tr>`).join('')}</table>
    <p class="tiny muted">Supuestos: sueldo actual, gasto promedio de ${fmt(p12.gastoBase)}/mes, décimos según tu régimen (${S.perfil.region === 'costa' ? 'Costa' : 'Sierra/Amazonía'}), utilidades estimadas en abril. Ajusta en Ajustes.</p></div>
  <h2>Metas de ahorro</h2>
  ${S.metas.map((mt) => { const pl = A.planMeta(mt, excedente); return `<div class="card meta" data-id="${mt.id}"><div class="row between"><h3>${esc(mt.nombre)}</h3><span class="num small">${fmt(mt.ahorrado || 0)} / ${fmt(mt.monto)}</span></div>
    <div class="bar" style="margin:8px 0"><span style="width:${Math.min(100, pl.avance * 100)}%"></span></div>
    <div class="small">Aparta <b class="num">${fmt(pl.cuota)}</b> al mes durante ${pl.meses} meses. ${pl.viable ? '<span class="pos">✓ Cabe en tu excedente</span>' : `<span class="neg">Supera tu excedente (${fmt(excedente)})</span>`}</div></div>`; }).join('')}
  <button class="sec block" id="nuevaMeta">+ Nueva meta</button>`;
  $('#nuevaMeta').onclick = () => editarMeta();
  view.querySelectorAll('.meta').forEach((el) => el.onclick = () => editarMeta(S.metas.find((x) => x.id === el.dataset.id)));
}
function editarMeta(mt) {
  const m = mt || { nombre: '', monto: '', fecha: '', ahorrado: 0 };
  const sh = sheet(`<h3>${mt ? 'Editar meta' : 'Nueva meta'}</h3><label>¿Para qué ahorras?</label><input id="mn" value="${esc(m.nombre)}" placeholder="Fondo de emergencia, viaje, entrada de casa">
  <div class="grid2"><div><label>Monto objetivo</label><input id="mm" type="number" value="${m.monto}"></div><div><label>Fecha límite</label><input id="mf" type="date" value="${m.fecha}"></div></div>
  <label>Ya tengo ahorrado</label><input id="ma" type="number" value="${m.ahorrado || ''}">
  <div class="row" style="margin-top:14px">${mt ? '<button class="danger" id="del">Eliminar</button>' : ''}<button class="block" id="ok">Guardar</button></div>`);
  $('#ok', sh).onclick = async () => {
    const v = { id: m.id || uid(), nombre: $('#mn', sh).value.trim(), monto: +$('#mm', sh).value, fecha: $('#mf', sh).value, ahorrado: +$('#ma', sh).value || 0 };
    if (!v.nombre || !v.monto || !v.fecha) return toast('Completa nombre, monto y fecha');
    await db.put('metas', v); await cargar(); sh.remove(); router();
  };
  if (mt) $('#del', sh).onclick = async () => { await db.del('metas', m.id); await cargar(); sh.remove(); router(); };
}

// ---------------- Más ----------------
function vMas() {
  view.innerHTML = `${header('Más')}<div class="card menu">
  <a href="#rol"><span class="e">🧾</span><div><b>Mi rol de pagos e impuestos</b><div class="tiny muted">IESS, décimos, fondos de reserva, impuesto a la renta SRI</div></div></a>
  <a href="#productos"><span class="e">🏦</span><div><b>Productos recomendados</b><div class="tiny muted">Ahorro, plazo fijo, BIESS, seguros y fondos en ${esc(S.perfil.provincia)}</div></div></a>
  <a href="#importar"><span class="e">📂</span><div><b>Importar documentos</b><div class="tiny muted">Facturas SRI y estados de cuenta desde Google Drive o el teléfono</div></div></a>
  <a href="#ajustes"><span class="e">⚙️</span><div><b>Perfil y ajustes</b><div class="tiny muted">Sueldo, cargas, Drive, respaldo</div></div></a></div>
  <p class="tiny muted" style="text-align:center">Normativa cargada: ejercicio ${R.ANIO_FISCAL} · SBU ${fmt(R.SBU)} · Canasta enero ${fmt(R.CANASTA_ENERO)}</p>`;
}

// ---------------- Rol de pagos e impuestos ----------------
function vRol() {
  const p = S.perfil; const r = R.rolDePagos(p);
  const ded = A.deduciblesAnio(S.movs);
  const proyGP = p.gastosProyectados || 0;
  const real = R.rebajaGastosPersonales(ded.total, +p.cargas, p.enfCatastrofica);
  const cal = R.calendarioLaboral(p.region);
  view.innerHTML = `${header('Mi rol e impuestos', `Ejercicio ${R.ANIO_FISCAL}`)}
  <div class="card"><h3>Rol de pagos mensual estimado</h3><table>
    <tr><td>Sueldo bruto</td><td class="r num">${fmt(r.sueldo)}</td></tr>
    ${r.otros ? `<tr><td>Otros ingresos gravados</td><td class="r num">${fmt(r.otros)}</td></tr>` : ''}
    <tr><td>(-) Aporte personal IESS ${pct(R.IESS_PERSONAL)}</td><td class="r num neg">-${fmt(r.aporte)}</td></tr>
    <tr><td>(-) Retención impuesto a la renta</td><td class="r num neg">-${fmt(r.retencion)}</td></tr>
    ${p.d13Mensual ? `<tr><td>(+) Décimo tercero mensualizado</td><td class="r num pos">${fmt(r.d13)}</td></tr>` : ''}
    ${p.d14Mensual ? `<tr><td>(+) Décimo cuarto mensualizado</td><td class="r num pos">${fmt(r.d14)}</td></tr>` : ''}
    ${r.fondos && p.fondosMensual ? `<tr><td>(+) Fondos de reserva ${pct(R.FONDOS_RESERVA)}</td><td class="r num pos">${fmt(r.fondos)}</td></tr>` : ''}
    <tr><th>Líquido a recibir</th><th class="r num">${fmt(r.neto)}</th></tr></table>
    ${r.meses < 12 ? `<p class="tiny muted">Fondos de reserva: se pagan desde el mes 13 de trabajo (llevas ${r.meses}).</p>` : (!p.fondosMensual ? `<p class="tiny muted">Tus fondos de reserva (${fmt(r.fondos)}/mes) se acumulan en el IESS.</p>` : '')}
    <p class="tiny muted">Tu empleador aporta además ${pct(R.IESS_PATRONAL)} (${fmt(r.sueldo * R.IESS_PATRONAL)}) al IESS.</p></div>

  <div class="card"><h3>Impuesto a la renta anual</h3><table>
    <tr><td>Base imponible (sueldo − IESS) × 12</td><td class="r num">${fmt(r.baseAnual)}</td></tr>
    <tr><td>Tramo</td><td class="r">${r.tramo[3] ? `${pct(r.tramo[3])} sobre exceso de ${fmt(r.tramo[0])}` : 'Exento'}</td></tr>
    <tr><td>Impuesto causado</td><td class="r num">${fmt(r.irBruto)}</td></tr>
    <tr><td>(-) Rebaja por gastos personales proyectados</td><td class="r num pos">-${fmt(r.rebaja)}</td></tr>
    <tr><th>Impuesto a pagar</th><th class="r num">${fmt(r.irAnual)}</th></tr></table>
    <p class="tiny muted">Fracción básica exenta ${fmt(R.FRACCION_BASICA)}. Décimos y fondos de reserva no pagan impuesto a la renta.</p></div>

  <div class="card"><h3>Gastos personales deducibles</h3>
    <p class="small">Rebaja = 18% del menor entre tus gastos y <b>${real.canastas} canastas</b> (${fmt(real.topeGastos)}) por tener ${p.cargas} carga(s).</p>
    ${Object.entries(R.CATEGORIAS_SRI).map(([k, n]) => `<div class="row between small" style="padding:4px 0"><span>${n}</span><span class="num">${fmt(ded.porCat[k])}</span></div>`).join('')}
    <div class="bar" style="margin:10px 0"><span style="width:${Math.min(100, ded.total / real.topeGastos * 100)}%"></span></div>
    <div class="row between small"><b>Total con factura</b><b class="num">${fmt(ded.total)}</b></div>
    <div class="row between small"><span>Rebaja ganada hasta hoy</span><b class="num pos">${fmt(real.rebaja)}</b></div>
    <div class="alert info" style="margin-top:10px"><b>Proyección al empleador</b>Declaraste ${fmt(proyGP)} en tu formulario de proyección. ${ded.total > proyGP ? 'Ya los superaste: en junio puedes actualizar la proyección para retener menos.' : `Te faltan ${fmt(proyGP - ded.total)} en facturas para respaldarlo.`}</div>
    <label>Gastos personales que proyectaste al empleador (año)</label><input id="p-gastosProyectados" type="number" value="${proyGP || ''}">
    <label>Otros ingresos gravados mensuales (horas extra, comisiones)</label><input id="p-otrosGravados" type="number" value="${p.otrosGravados || ''}">
    <label>Utilidades estimadas (abril)</label><input id="p-utilidadesEstimadas" type="number" value="${p.utilidadesEstimadas || ''}">
    <label class="check"><input type="checkbox" id="p-enfCatastrofica" ${p.enfCatastrofica ? 'checked' : ''}> Tengo (o una carga tiene) enfermedad catastrófica, rara o huérfana</label>
    <button class="sec block" id="rec">Recalcular</button></div>

  <div class="card"><h3>Calendario laboral y tributario</h3><table>${cal.map((e) => `<tr><td><b>${e.nombre}</b><div class="tiny muted">${e.nota}</div></td><td class="r">${e.dia ? `${e.dia} ` : ''}${new Date(2026, e.mes - 1, 1).toLocaleDateString('es-EC', { month: 'short' })}</td></tr>`).join('')}</table>
  <p class="tiny muted">Décimo cuarto ${R.ANIO_FISCAL}: ${fmt(R.SBU)} (1 SBU). Décimo tercero estimado: ${fmt(r.d13 * 12)}. Vacaciones: 15 días pagados al año (+1 por año desde el 5.º).</p></div>`;
  $('#rec').onclick = async () => { await guardarPerfil(); toast('Actualizado'); vRol(); };
}

// ---------------- Productos ----------------
async function vProductos() {
  if (!S.catalogo) S.catalogo = await fetch('data/catalogo.json').then((r) => r.json());
  const cat2 = { ...S.catalogo, productos: S.catalogo.productos.map((p) => ({ ...p, tasa: S.tasas[p.id] ?? p.tasa })) };
  const { recs, excedente, metaEmergencia, provincia } = A.recomendar(cat2, S.perfil, S.movs);
  const etiqueta = { ahorro: 'Cuenta de ahorro', plazo_fijo: 'Plazo fijo', quirografario: 'Préstamo', seguro_vida: 'Seguro de vida', seguro_salud: 'Seguro de salud', fondo_inversion: 'Fondo de inversión' };
  view.innerHTML = `${header('Productos para ti', `Filtrados para ${esc(provincia)}`)}
  <div class="grid2" style="margin-bottom:12px"><div class="kpi"><div class="muted tiny">Excedente mensual</div><div class="v num ${excedente < 0 ? 'neg' : ''}">${fmt(excedente)}</div></div><div class="kpi"><div class="muted tiny">Fondo de emergencia ideal</div><div class="v num">${fmt(metaEmergencia)}</div></div></div>
  ${recs.map((r) => `<div class="card"><div class="alert ${r.prioridad === 1 ? 'alerta' : 'info'}" style="margin-bottom:6px"><b>${r.prioridad === 1 ? 'Prioridad alta' : r.prioridad === 2 ? 'Protección' : 'Crecimiento'}</b>${esc(r.motivo)}</div>
    ${r.productos.sort((a, b) => (b.tasa ?? -1) - (a.tasa ?? -1)).map((p) => `<div class="prod"><div class="row between"><b>${esc(p.entidad)}</b><span class="chip">${etiqueta[p.tipo]}</span></div>
      <div class="small">${esc(p.nombre)}${p.tasaTexto ? ` · ${esc(p.tasaTexto)}` : p.tasa != null ? ` · <b>${pct(p.tasa)}</b> (registrada por ti)` : ''}</div>
      <div class="tiny muted">${esc(p.tipoEntidad)} · Regula: ${esc(p.regulador)}${p.ventajas ? ` · ${esc(p.ventajas)}` : ''}${p.requisitos ? `<br>Requisitos: ${esc(p.requisitos)}` : ''}</div>
      <div class="row" style="margin-top:6px"><a class="small" style="color:var(--brand)" target="_blank" rel="noopener" href="${p.url || 'https://www.google.com/search?q=' + encodeURIComponent(p.entidad + ' ' + p.nombre + ' Ecuador tasa')}">Ver condiciones →</a>
      ${p.tasaTexto ? '' : `<button class="ghost small tasa" data-id="${p.id}">${p.tasa != null ? 'Editar tasa' : 'Anotar tasa vista'}</button>`}</div></div>`).join('')}</div>`).join('')}
  <p class="tiny muted">${esc(S.catalogo.aviso)} Actualizado: ${S.catalogo.actualizado}. Verifica la cobertura de tus depósitos en COSEDE.</p>`;
  view.querySelectorAll('.tasa').forEach((b) => b.onclick = async () => {
    const v = prompt('Tasa anual que te ofrecieron (%)', S.tasas[b.dataset.id] != null ? (S.tasas[b.dataset.id] * 100).toFixed(2) : '');
    if (v === null) return; if (v === '') delete S.tasas[b.dataset.id]; else S.tasas[b.dataset.id] = parseFloat(v.replace(',', '.')) / 100;
    await db.setConfig('tasas', S.tasas); vProductos();
  });
}

// ---------------- Importar (Drive y archivos locales) ----------------
let candidatos = [];
async function vImportar() {
  const p = S.perfil; const con = Drive.conectado();
  view.innerHTML = `${header('Importar documentos')}
  <div class="card"><h3>📂 Google Drive</h3>
    ${!p.driveClientId ? `<div class="alert alerta"><b>Falta configurar</b>Agrega tu Google Client ID en <a href="#ajustes">Ajustes</a>.</div>` : `
    <p class="small muted">${p.driveFolder ? `Carpeta: <b>${esc(p.driveFolder.name)}</b> (incluye subcarpetas)` : 'Elige la carpeta donde guardas facturas y estados de cuenta.'}</p>
    <div class="row">${con ? `<button class="sec" id="elegir">${p.driveFolder ? 'Cambiar carpeta' : 'Elegir carpeta'}</button>${p.driveFolder ? '<button id="sync">Sincronizar</button>' : ''}` : '<button class="block" id="conectar">Conectar Google Drive</button>'}</div>`}
    <p class="tiny muted">Acceso de solo lectura. El permiso dura ~1 hora y no se guarda.</p></div>
  <div class="card"><h3>📱 Desde este teléfono</h3><p class="small muted">Facturas XML del SRI, estados de cuenta PDF o CSV.</p>
    <input type="file" id="files" multiple accept=".xml,.pdf,.csv,.txt"></div>
  <div id="estado"></div><div id="preview"></div>`;
  $('#conectar')?.addEventListener('click', async () => { try { await Drive.conectar(p.driveClientId); vImportar(); } catch (e) { toast(e.message); } });
  $('#elegir')?.addEventListener('click', elegirCarpeta);
  $('#sync')?.addEventListener('click', sincronizar);
  $('#files').onchange = async (e) => {
    const files = [...e.target.files];
    await procesar(await Promise.all(files.map(async (f) => ({ id: `local:${f.name}:${f.size}`, name: f.name, buffer: await f.arrayBuffer() }))));
  };
}

async function elegirCarpeta() {
  const sh = sheet(`<h3>Elige tu carpeta de finanzas</h3><input id="q" placeholder="Buscar carpeta (ej. Finanzas)"><div class="list" id="res" style="margin-top:10px"><div class="spin"></div></div>`);
  const buscar = async () => {
    try { const fs = await Drive.buscarCarpetas($('#q', sh).value.trim());
      $('#res', sh).innerHTML = fs.map((f) => `<div class="item" data-id="${f.id}" data-n="${esc(f.name)}"><div class="ic">📁</div><div class="t">${esc(f.name)}</div><div></div></div>`).join('') || '<div class="muted small">Sin resultados</div>';
      $('#res', sh).querySelectorAll('.item').forEach((el) => el.onclick = async () => { S.perfil.driveFolder = { id: el.dataset.id, name: el.dataset.n }; await db.setConfig('perfil', S.perfil); sh.remove(); vImportar(); });
    } catch (e) { $('#res', sh).textContent = e.message; }
  };
  let t; $('#q', sh).oninput = () => { clearTimeout(t); t = setTimeout(buscar, 350); }; buscar();
}

async function sincronizar() {
  const est = $('#estado');
  try {
    est.innerHTML = '<div class="card small"><span class="spin"></span> Buscando documentos en Drive…</div>';
    const docs = await Drive.listarDocumentos(S.perfil.driveFolder.id);
    const ya = new Set((await db.all('importados')).map((x) => x.id + '@' + x.modifiedTime));
    const nuevos = docs.filter((d) => !ya.has(d.id + '@' + d.modifiedTime));
    est.innerHTML = `<div class="card small"><span class="spin"></span> ${nuevos.length} documento(s) nuevo(s) de ${docs.length}. Leyendo…</div>`;
    const arch = []; for (const d of nuevos) { try { arch.push({ id: d.id, name: d.name, ruta: d.ruta, modifiedTime: d.modifiedTime, buffer: await Drive.descargar(d.id) }); } catch (e) { console.warn(e); } }
    await procesar(arch);
  } catch (e) { est.innerHTML = `<div class="alert danger"><b>Error</b>${esc(e.message)}</div>`; }
}

async function procesar(archivos) {
  const est = $('#estado'); candidatos = []; const errores = [], leidos = [];
  const hashes = new Set(S.movs.map((m) => m.hash));
  for (const a of archivos) {
    try {
      let r;
      try { r = await leerArchivo({ nombre: a.name, buffer: a.buffer.slice(0), cedula: S.perfil.cedula }); }
      catch (e) { if (e.name === 'PasswordException') { const pw = prompt(`"${a.name}" tiene clave (suele ser tu cédula). Ingrésala:`); r = await leerArchivo({ nombre: a.name, buffer: a.buffer.slice(0), cedula: S.perfil.cedula, password: pw }); } else throw e; }
      for (const m of r.movimientos) { m.hash = await hashMov(m); m.duplicado = hashes.has(m.hash); m.archivo = a.name; m.sel = !m.duplicado && m.monto > 0; }
      candidatos.push(...r.movimientos); leidos.push({ ...a, tipo: r.tipo, n: r.movimientos.length });
    } catch (e) { errores.push(`${a.name}: ${e.message}`); }
  }
  est.innerHTML = `<div class="card small">${leidos.length} archivo(s) leído(s), ${candidatos.length} movimiento(s) encontrados.${errores.length ? `<div class="alert alerta" style="margin-top:8px"><b>No se pudieron leer</b>${errores.map(esc).join('<br>')}</div>` : ''}</div>`;
  S._leidos = leidos; pintarPreview();
}

function pintarPreview() {
  const pv = $('#preview'); if (!candidatos.length) { pv.innerHTML = ''; return; }
  pv.innerHTML = `<h2>Revisa antes de guardar</h2><div class="card list">${candidatos.map((m, i) => `<div class="item" style="grid-template-columns:24px 1fr auto"><input type="checkbox" data-i="${i}" ${m.sel ? 'checked' : ''}>
    <div style="min-width:0"><div class="t">${esc(m.descripcion)}</div><div class="tiny muted">${m.fecha} · <select data-c="${i}" style="padding:2px;width:auto;font-size:12px">${(m.tipo === 'gasto' ? CATEGORIAS_GASTO : CATEGORIAS_INGRESO).map((c) => `<option value="${c.id}" ${c.id === m.categoria ? 'selected' : ''}>${c.nombre}</option>`).join('')}</select>
    ${m.sri ? '<span class="chip sri">SRI</span>' : ''}${m.duplicado ? '<span class="chip">Ya registrado</span>' : ''}</div>${m.advertencia ? `<div class="tiny neg">${esc(m.advertencia)}</div>` : ''}</div>
    <div class="num ${m.tipo === 'ingreso' ? 'pos' : ''}"><b>${m.tipo === 'ingreso' ? '+' : '-'}${fmt(m.monto)}</b></div></div>`).join('')}</div>
    <button class="block" id="guardarImp">Guardar ${candidatos.filter((m) => m.sel).length} movimiento(s)</button>`;
  pv.querySelectorAll('[data-i]').forEach((c) => c.onchange = () => { candidatos[+c.dataset.i].sel = c.checked; pintarPreview(); });
  pv.querySelectorAll('[data-c]').forEach((s) => s.onchange = () => { const m = candidatos[+s.dataset.c]; m.categoria = s.value; if (m.origen === 'xml' && m.deducibleTuyo) m.sri = cat(s.value).sri || null; });
  $('#guardarImp').onclick = async () => {
    const sel = candidatos.filter((m) => m.sel).map(({ sel, duplicado, advertencia, deducibleTuyo, ...m }) => ({ ...m, sri: m.origen === 'xml' && deducibleTuyo === false ? null : m.sri, id: uid(), creado: Date.now() }));
    await db.putMany('movimientos', sel);
    await db.putMany('importados', (S._leidos || []).map((a) => ({ id: a.id, modifiedTime: a.modifiedTime || '', nombre: a.name, tipo: a.tipo, fecha: new Date().toISOString() })));
    await cargar(); candidatos = []; toast(`${sel.length} movimientos guardados`); location.hash = 'movimientos';
  };
}

// ---------------- Ajustes ----------------
async function vAjustes() {
  view.innerHTML = `${header('Perfil y ajustes')}
  <div class="card"><h3>Mi perfil</h3>${formPerfil()}<button class="block" id="gp" style="margin-top:14px">Guardar perfil</button></div>
  <div class="card"><h3>Google Drive</h3>
    <label>OAuth Client ID (tipo "Aplicación web")</label><input id="cid" value="${esc(S.perfil.driveClientId)}" placeholder="xxxxxxxx.apps.googleusercontent.com">
    <p class="tiny muted">Créalo gratis en Google Cloud Console → APIs y servicios → Credenciales. Autoriza el origen de esta app (${esc(location.origin)}). Guía en el README del proyecto.</p>
    <button class="sec block" id="gcid">Guardar Client ID</button></div>
  <div class="card"><h3>Respaldo</h3><p class="small muted">Tus datos solo viven en este teléfono. Exporta un respaldo y guárdalo en tu Drive.</p>
    <div class="row"><button class="sec" id="exp">Exportar</button><label class="btn sec" style="margin:0;color:var(--text)">Restaurar<input type="file" id="imp" accept=".json" hidden></label></div></div>
  <div class="card"><h3>Apariencia</h3><div class="seg" id="tema"><button data-t="">Automático</button><button data-t="light">Claro</button><button data-t="dark">Oscuro</button></div></div>
  <button class="danger block" id="wipe">Borrar todos mis datos</button>
  <p class="tiny muted" style="text-align:center;margin-top:16px">Mis Finanzas EC · MVP de uso personal. Los cálculos son referenciales y no reemplazan la asesoría de un contador ni la información oficial del SRI e IESS.</p>`;
  bindPerfil();
  $('#gp').onclick = async () => { await guardarPerfil(); await db.setConfig('onboarded', true); toast('Perfil guardado'); };
  $('#gcid').onclick = async () => { S.perfil.driveClientId = $('#cid').value.trim(); await db.setConfig('perfil', S.perfil); toast('Client ID guardado'); };
  $('#exp').onclick = async () => { const blob = new Blob([JSON.stringify(await db.exportAll(), null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `finanzas-ec-respaldo-${A.hoyISO()}.json`; a.click(); };
  $('#imp').onchange = async (e) => { try { await db.importAll(JSON.parse(await e.target.files[0].text())); await cargar(); toast('Respaldo restaurado'); router(); } catch (err) { toast(err.message); } };
  const tema = localStorage.getItem('tema') || '';
  view.querySelectorAll('#tema button').forEach((b) => { b.classList.toggle('on', b.dataset.t === tema); b.onclick = () => { try { localStorage.setItem('tema', b.dataset.t); } catch {} aplicarTema(); vAjustes(); }; });
  $('#wipe').onclick = async () => { if (confirm('Se borrarán todos tus movimientos, metas y perfil de este teléfono. ¿Continuar?')) { await db.wipe(); await cargar(); location.hash = ''; router(); } };
}

function aplicarTema() { let t = ''; try { t = localStorage.getItem('tema') || ''; } catch {} if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

// ---------------- Arranque ----------------
$('.fab').onclick = () => editarMov();
aplicarTema();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
cargar().then(router);
