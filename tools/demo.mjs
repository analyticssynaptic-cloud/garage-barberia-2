// Carga o limpia datos DEMO.  Uso: node tools/demo.mjs [limpiar]
import fs from 'fs';
const U = fs.readFileSync('apps-script-url.txt', 'utf8').trim();
const pwd = process.env.GB_PASS || fs.readFileSync('CREDENCIALES.txt', 'utf8').match(/Contrasena: (\S+)/)[1];
const call = async b => (await fetch(U, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(b) })).json();
const L = await call({ action: 'login', usuario: 'admin', clave: pwd });
if (!L.ok) { console.log('Login fallido:', L.error, '(si ya cambiaste la clave: GB_PASS=tuclave node tools/demo.mjs)'); process.exit(1); }
const A = L.data.token, ad = (a, p) => call({ action: a, token: A, ...p });
const par = async (items, fn, n = 4) => { const out = []; for (let i = 0; i < items.length; i += n) out.push(...await Promise.all(items.slice(i, i + n).map(fn))); return out; };

if (process.argv[2] === 'limpiar') {
  for (const ent of ['Ingresos', 'Gastos', 'Citas', 'Clientes', 'Barberos']) {
    const rows = (await ad('list', { entity: ent })).data.filter(r => String(r.notas).includes('DEMO'));
    await par(rows, r => ad('anular', { entity: ent, id: r.id, motivo: 'limpiar demo' }));
    console.log(ent, 'anulados', rows.length);
  }
  process.exit(0);
}

const N = 'DEMO';
const barberos = [
  ['Andrés Mejía', 'canon', 1650000, '1'], ['Camilo Rojas', 'canon', 1650000, '2'], ['Sebastián Ruiz', 'canon', 1650000, '3'],
  ['Jhon Pardo', 'canon', 1650000, '4'], ['Daniel Torres', 'porcentaje', 50, '5'], ['Kevin Cortés', 'porcentaje', 45, '6']];
const many = async (entity, items) => { const r = await ad('saveMany', { entity, items }); if (!r.ok) throw new Error(entity + ': ' + r.error); return r.data.ids; };
const bIds = await many('Barberos', barberos.map(b => ({ nombre: b[0], documento: String(1000000000 + Math.floor(Math.random() * 99999999)), telefono: '31' + Math.floor(10000000 + Math.random() * 89999999), modalidad: b[1], valor: b[2], silla: b[3], estado: 'activo', fecha_ingreso: '2026-11-24', notas: N })));
console.log('barberos', bIds.length);

const nombres = ['Carlos Gómez', 'Julián Herrera', 'Mateo Vargas', 'Santiago Ortiz', 'Felipe Castro', 'Nicolás Peña', 'David Ramírez', 'Esteban Silva', 'Alejandro Cruz', 'Tomás Navarro', 'Juan Pablo Díaz', 'Miguel Ángel Soto'];
const cIds = await many('Clientes', nombres.map((n, i) => ({ nombre: n, telefono: '3' + (100000000 + Math.floor(Math.random() * 99999999)), barbero_id: bIds[i % bIds.length], notas: N + (i % 3 === 0 ? ' · prefiere degradado' : '') })));
console.log('clientes', cIds.length);

const d = (day) => `2026-11-${String(day).padStart(2, '0')}`, pick = a => a[Math.floor(Math.random() * a.length)];
const metodos = ['efectivo', 'nequi', 'transferencia', 'daviplata', 'tarjeta'];
const ing = [];
// canon: los 4 de canon, el último con pago parcial (queda pendiente)
[0, 1, 2].forEach(i => ing.push({ fecha: d(25), tipo: 'canon_silla', barbero_id: bIds[i], concepto: 'Canon silla noviembre', valor: 1650000, metodo: pick(['transferencia', 'nequi']) }));
ing.push({ fecha: d(26), tipo: 'canon_silla', barbero_id: bIds[3], concepto: 'Canon silla (abono)', valor: 800000, metodo: 'efectivo' });
// servicios de los barberos por porcentaje (recibe la barbería su parte) y productos
const serv = [['Corte clásico', 25000], ['Corte + barba', 40000], ['Barba', 20000], ['Degradado', 30000], ['Cejas', 8000], ['Corte niño', 20000]];
for (let day = 24; day <= 28; day++) for (let k = 0; k < 4; k++) { const s = pick(serv); ing.push({ fecha: d(day), tipo: 'servicio', barbero_id: bIds[4 + (k % 2)], cliente_id: pick(cIds), concepto: s[0], valor: Math.round(s[1] * 0.5), metodo: pick(metodos) }); }
[['Cera para peinar', 28000], ['Aceite de barba', 35000], ['Shampoo', 22000], ['Gel', 15000]].forEach((p, i) => ing.push({ fecha: d(25 + i), tipo: 'producto', concepto: p[0], valor: p[1], metodo: pick(metodos) }));
await many('Ingresos', ing.map(x => ({ ...x, notas: N })));
console.log('ingresos', ing.length);

const gas = [
  { fecha: d(24), clase: 'gasto', categoria: 'arriendo', concepto: 'Canon arriendo locales (noviembre)', valor: 1800000, proveedor: 'Arrendador' },
  { fecha: d(24), clase: 'gasto', categoria: 'internet', concepto: 'Internet y telecomunicaciones', valor: 60000, proveedor: 'Claro' },
  { fecha: d(25), clase: 'gasto', categoria: 'camara_comercio', concepto: 'Renovación matrícula mercantil', valor: 420000, proveedor: 'Cámara de Comercio de Bogotá' },
  { fecha: d(25), clase: 'gasto', categoria: 'sayco_acinpro', concepto: 'Derechos de autor música ambiental', valor: 310000, proveedor: 'Sayco y Acinpro' },
  { fecha: d(26), clase: 'gasto', categoria: 'aseo', concepto: 'Lavado de toallas y lencería', valor: 95000, proveedor: 'Lavandería Express' },
  { fecha: d(26), clase: 'costo', categoria: 'insumos', concepto: 'Cuchillas, talco y desinfectante', valor: 180000, proveedor: 'Distribuidora Barber' },
  { fecha: d(27), clase: 'gasto', categoria: 'aseo', concepto: 'Insumos de limpieza', valor: 64000, proveedor: 'D1' },
  { fecha: d(27), clase: 'gasto', categoria: 'mantenimiento', concepto: 'Cambio de silla hidráulica (urgente)', valor: 1250000, proveedor: 'Taller Muebles', urgente: 'si' },
  { fecha: d(28), clase: 'gasto', categoria: 'mantenimiento', concepto: 'Remodelación fachada y aviso (por aprobar)', valor: 1500000, proveedor: 'Publicidad Norte' }
];
await many('Gastos', gas.map(x => ({ ...x, notas: N })));
console.log('gastos', gas.length);

const citas = [[28, '15:00', 0, 'Corte + barba', 40000, 'atendida'], [28, '16:30', 1, 'Degradado', 30000, 'programada'], [28, '17:00', 2, 'Corte clásico', 25000, 'programada'], [29, '10:00', 3, 'Barba', 20000, 'programada'], [29, '11:30', 4, 'Corte niño', 20000, 'programada'], [29, '15:00', 5, 'Degradado', 30000, 'programada'], [27, '14:00', 0, 'Corte clásico', 25000, 'no_asistio'], [27, '18:00', 1, 'Cejas', 8000, 'cancelada']];
await many('Citas', citas.map(c => ({ fecha: d(c[0]), hora: c[1], cliente_id: cIds[c[2]], barbero_id: bIds[c[2] % bIds.length], servicio: c[3], valor: c[4], estado: c[5], notas: N })));
console.log('citas', citas.length);
const r = (await ad('resumen', { mes: '2026-11' })).data;
console.log('RESUMEN', { ingresos: r.ingresos, gastos: r.gastos, utilidad: r.utilidad, pendientes: r.gastos_pendientes.length });
