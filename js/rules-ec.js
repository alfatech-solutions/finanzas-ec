// Parámetros normativos de Ecuador — ejercicio fiscal 2026.
// Fuente de verdad para todos los cálculos. Revisar cada enero (SRI, INEC, MDT, IESS).

export const ANIO_FISCAL = 2026;

// Ministerio del Trabajo — Salario Básico Unificado 2026
export const SBU = 482;

// SRI — Resolución NAC-DGERCGC25-00000043 (tabla IR personas naturales 2026)
// [desde, hasta, impuestoFraccionBasica, tarifaExcedente]
export const TABLA_IR = [
  [0, 12208, 0, 0],
  [12208, 15549, 0, 0.05],
  [15549, 20188, 167, 0.10],
  [20188, 26700, 631, 0.12],
  [26700, 35136, 1412, 0.15],
  [35136, 46575, 2678, 0.20],
  [46575, 62005, 4965, 0.25],
  [62005, 82679, 8823, 0.30],
  [82679, 109956, 15025, 0.35],
  [109956, Infinity, 24572, 0.37],
];
export const FRACCION_BASICA = 12208;

// Rebaja por gastos personales: 18% del menor entre gastos y N canastas (según cargas)
export const CANASTA_ENERO = 821.80; // INEC, canasta familiar básica enero 2026
export const REBAJA_TASA = 0.18;
export const CANASTAS_POR_CARGAS = { 0: 7, 1: 9, 2: 11, 3: 14, 4: 17, 5: 20 };
export const CANASTAS_ENF_CATASTROFICA = 100;

export const CATEGORIAS_SRI = {
  vivienda: 'Vivienda',
  alimentacion: 'Alimentación',
  educacion: 'Educación, arte y cultura',
  salud: 'Salud',
  vestimenta: 'Vestimenta',
  turismo: 'Turismo nacional',
};

// IESS — relación de dependencia (régimen general)
export const IESS_PERSONAL = 0.0945;
export const IESS_PATRONAL = 0.1215; // 11,15% + 0,5% IECE + 0,5% SECAP
export const FONDOS_RESERVA = 0.0833; // desde el mes 13 de trabajo

// BIESS — préstamo quirografario 2026
export const BIESS_QUIRO = { tasaMin: 0.065, tasaMax: 0.1299, tope: 80 * SBU, aportesMin: 12 };
// BCE — tasa referencial crédito de consumo (jun 2026)
export const TASA_REF_CONSUMO = 0.1677;

// Regiones para décimo cuarto sueldo
export const REGION_POR_PROVINCIA = {
  'Azuay': 'sierra', 'Bolívar': 'sierra', 'Cañar': 'sierra', 'Carchi': 'sierra', 'Chimborazo': 'sierra',
  'Cotopaxi': 'sierra', 'Imbabura': 'sierra', 'Loja': 'sierra', 'Pichincha': 'sierra', 'Tungurahua': 'sierra',
  'Santo Domingo de los Tsáchilas': 'costa',
  'El Oro': 'costa', 'Esmeraldas': 'costa', 'Guayas': 'costa', 'Los Ríos': 'costa', 'Manabí': 'costa', 'Santa Elena': 'costa',
  'Galápagos': 'costa',
  'Morona Santiago': 'sierra', 'Napo': 'sierra', 'Orellana': 'sierra', 'Pastaza': 'sierra', 'Sucumbíos': 'sierra', 'Zamora Chinchipe': 'sierra',
};
export const PROVINCIAS = Object.keys(REGION_POR_PROVINCIA).sort((a, b) => a.localeCompare(b, 'es'));

// Calendario laboral (mes 1-12, día límite de pago)
export function calendarioLaboral(region) {
  return [
    { clave: 'decimo14', nombre: 'Décimo cuarto sueldo', mes: region === 'costa' ? 3 : 8, dia: 15,
      nota: region === 'costa' ? 'Costa y Galápagos: período 1 mar – 28 feb' : 'Sierra y Amazonía: período 1 ago – 31 jul' },
    { clave: 'utilidades', nombre: 'Utilidades (15% de la empresa)', mes: 4, dia: 15, nota: 'Depende de las utilidades de tu empleador' },
    { clave: 'decimo13', nombre: 'Décimo tercer sueldo', mes: 12, dia: 24, nota: 'Período 1 dic – 30 nov: 1/12 de lo ganado' },
    { clave: 'anexoGP', nombre: 'Anexo de Gastos Personales (SRI)', mes: 2, dia: null, nota: 'Según noveno dígito de la cédula' },
    { clave: 'proyeccionGP', nombre: 'Proyección de gastos personales al empleador', mes: 1, dia: null, nota: 'Formulario SRI, se puede actualizar en junio' },
    { clave: 'declaracionIR', nombre: 'Declaración de Impuesto a la Renta', mes: 3, dia: null, nota: 'Si tus ingresos superan la fracción básica' },
  ];
}

// --- Cálculos ---
export function impuestoRenta(baseImponible) {
  const b = Math.max(0, baseImponible);
  const t = TABLA_IR.find(([d, h]) => b > d && b <= h) || TABLA_IR[0];
  if (b <= FRACCION_BASICA) return { impuesto: 0, tramo: TABLA_IR[0] };
  return { impuesto: t[2] + (b - t[0]) * t[3], tramo: t };
}

export function rebajaGastosPersonales(gastos, cargas = 0, enfCatastrofica = false) {
  const n = enfCatastrofica ? CANASTAS_ENF_CATASTROFICA : CANASTAS_POR_CARGAS[Math.min(5, Math.max(0, cargas))];
  const topeGastos = n * CANASTA_ENERO;
  return { topeGastos, topeRebaja: topeGastos * REBAJA_TASA, rebaja: Math.min(gastos, topeGastos) * REBAJA_TASA, canastas: n };
}

// Rol de pagos mensual estimado de un asalariado
export function rolDePagos(p) {
  const sueldo = +p.sueldo || 0;
  const otros = +p.otrosGravados || 0;
  const meses = mesesTrabajados(p.fechaIngreso);
  const aporte = (sueldo + otros) * IESS_PERSONAL;
  const fondos = meses >= 12 ? (sueldo + otros) * FONDOS_RESERVA : 0;
  const d13 = (sueldo + otros) / 12;
  const d14 = SBU / 12;
  const baseAnual = (sueldo + otros - aporte) * 12;
  const ir = impuestoRenta(baseAnual);
  const reb = rebajaGastosPersonales(+p.gastosProyectados || 0, +p.cargas || 0, !!p.enfCatastrofica);
  const irAnual = Math.max(0, ir.impuesto - reb.rebaja);
  const retencion = irAnual / 12;
  const neto = sueldo + otros - aporte - retencion
    + (p.d13Mensual ? d13 : 0) + (p.d14Mensual ? d14 : 0) + (p.fondosMensual ? fondos : 0);
  return { sueldo, otros, aporte, fondos, d13, d14, baseAnual, irBruto: ir.impuesto, rebaja: reb.rebaja, irAnual, retencion, neto, meses, tramo: ir.tramo, reb };
}

export function mesesTrabajados(fechaIngreso) {
  if (!fechaIngreso) return 0;
  const a = new Date(fechaIngreso), h = new Date();
  return Math.max(0, (h.getFullYear() - a.getFullYear()) * 12 + h.getMonth() - a.getMonth());
}
