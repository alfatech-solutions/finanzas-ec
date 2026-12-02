// Categorías: clasificación propia + mapeo a gasto personal SRI + bucket 50/30/20
export const CATEGORIAS_GASTO = [
  { id: 'alimentacion', nombre: 'Supermercado', icono: '🛒', sri: 'alimentacion', bucket: 'necesidad', color: '#2f9e6e' },
  { id: 'vivienda', nombre: 'Vivienda y servicios', icono: '🏠', sri: 'vivienda', bucket: 'necesidad', color: '#3b6fd8' },
  { id: 'salud', nombre: 'Salud', icono: '🩺', sri: 'salud', bucket: 'necesidad', color: '#d0453a' },
  { id: 'educacion', nombre: 'Educación', icono: '🎓', sri: 'educacion', bucket: 'necesidad', color: '#7a4fd0' },
  { id: 'transporte', nombre: 'Transporte', icono: '🚌', sri: null, bucket: 'necesidad', color: '#c9822b' },
  { id: 'vestimenta', nombre: 'Vestimenta', icono: '👕', sri: 'vestimenta', bucket: 'deseo', color: '#c24f8f' },
  { id: 'restaurantes', nombre: 'Restaurantes y café', icono: '🍽️', sri: null, bucket: 'deseo', color: '#e07a3f' },
  { id: 'entretenimiento', nombre: 'Entretenimiento', icono: '🎬', sri: null, bucket: 'deseo', color: '#8a63c9' },
  { id: 'suscripciones', nombre: 'Suscripciones', icono: '🔁', sri: null, bucket: 'deseo', color: '#4d8fb3' },
  { id: 'turismo', nombre: 'Turismo nacional', icono: '🧳', sri: 'turismo', bucket: 'deseo', color: '#1f9aa5' },
  { id: 'deudas', nombre: 'Deudas y tarjetas', icono: '💳', sri: null, bucket: 'ahorro', color: '#6b7280' },
  { id: 'ahorro', nombre: 'Ahorro e inversión', icono: '🐷', sri: null, bucket: 'ahorro', color: '#15803d' },
  { id: 'seguros', nombre: 'Seguros', icono: '🛡️', sri: null, bucket: 'necesidad', color: '#475569' },
  { id: 'mascotas', nombre: 'Mascotas', icono: '🐾', sri: null, bucket: 'deseo', color: '#a16207' },
  { id: 'otros', nombre: 'Otros', icono: '•', sri: null, bucket: 'deseo', color: '#9ca3af' },
];

export const CATEGORIAS_INGRESO = [
  { id: 'sueldo', nombre: 'Sueldo', icono: '💼', color: '#15803d' },
  { id: 'decimos', nombre: 'Décimos', icono: '🎁', color: '#2f9e6e' },
  { id: 'fondos_reserva', nombre: 'Fondos de reserva', icono: '🏦', color: '#3b6fd8' },
  { id: 'utilidades', nombre: 'Utilidades', icono: '📈', color: '#7a4fd0' },
  { id: 'otros_ingresos', nombre: 'Otros ingresos', icono: '➕', color: '#9ca3af' },
];

export const cat = (id) => CATEGORIAS_GASTO.find((c) => c.id === id) || CATEGORIAS_INGRESO.find((c) => c.id === id) || CATEGORIAS_GASTO.at(-1);

// Reglas de autoclasificación por palabras clave (descripción, razón social)
const REGLAS = [
  ['alimentacion', /supermaxi|megamaxi|mi comisariato|tia\b|almacenes tia|aki\b|gran aki|santa maria|coral|hipermarket|supermercado|minimarket|tienda|despensa|frutas|carnicer|panader/i],
  ['salud', /farmac|fybeca|sana sana|cruz azul|medicam|clinic|hospital|laborator|odont|dental|medic|optic|seguro medico/i],
  ['educacion', /colegio|escuela|universidad|utpl|unl\b|instituto|libreria|curso|matricula|pension escolar|udemy|coursera|platzi/i],
  ['vivienda', /arriendo|alquiler|cnel|empresa electrica|eersa|erssa|luz|agua|umapal|emaap|etapa|cnt|netlife|claro hogar|internet|condominio|alicuota|predial|gas\b/i],
  ['transporte', /gasolin|primax|petroecuador|terpel|combustible|taxi|uber|indriver|didi|bus|peaje|parqueader|matricula vehic|ant\b|mecanic|llanta/i],
  ['restaurantes', /restaur|cafe|cafeteria|kfc|mcdonald|burger|pizza|asadero|picanteria|heladeria|sweet|juan valdez|comida/i],
  ['suscripciones', /netflix|spotify|disney|hbo|max\b|prime video|amazon prime|youtube|apple\.com|icloud|google one|chatgpt|openai|claude|anthropic|microsoft 365|canva/i],
  ['entretenimiento', /cine|supercines|multicines|concierto|bar\b|discoteca|steam|playstation|xbox|juego/i],
  ['vestimenta', /de prati|etafashion|pycca|zara|bata\b|marathon|ropa|calzado|boutique|moda/i],
  ['turismo', /hotel|hostal|hosteria|agencia de viaje|tame|latam|avianca|equair|tur[ií]smo/i],
  ['deudas', /pago tarjeta|pago tc|tarjeta de credito|cuota prestamo|prestamo|credito|interes|diners|visa|mastercard|amex/i],
  ['seguros', /seguro|equinoccial|zurich|sucre|aseguradora|poliza/i],
  ['mascotas', /veterinar|mascota|pet\b|petshop/i],
];

export function autoCategoria(texto = '') {
  for (const [id, rx] of REGLAS) if (rx.test(texto)) return id;
  return 'otros';
}

export function autoCategoriaIngreso(texto = '') {
  if (/sueldo|nomina|n[oó]mina|rol de pago|remuneraci/i.test(texto)) return 'sueldo';
  if (/decimo|d[eé]cimo/i.test(texto)) return 'decimos';
  if (/fondos? de reserva|iess/i.test(texto)) return 'fondos_reserva';
  if (/utilidad/i.test(texto)) return 'utilidades';
  return 'otros_ingresos';
}
