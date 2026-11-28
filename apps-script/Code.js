/**
 * GARAGE BARBERIA 2 - API de gestion (Apps Script)
 * Hoja de datos:  SHEET_ID     Carpeta de fotos: FOLDER_ID
 * Front (GitHub Pages) -> POST JSON (text/plain) -> doPost
 * Seguridad: login usuario/clave (hash SHA-256 con sal), token de sesion, roles, auditoria.
 */
var SHEET_ID = '12KGo7a9Y9DeAohs2Z7_agxmQ0BzAnqqrAkR8teTKeYo';
var FOLDER_ID = '1pJlSJD8RpvGPdyaIvJ_yNNrSoT1MjYmI';
// Usuario inicial "admin": solo se guarda el hash (la clave esta en CREDENCIALES.txt local).
var SEED_ADMIN = { salt: 'fd60c93af6b187f6', hash: '0bb3c82fdacb10012d5b728b5a76c23d2c8935ef06f159857ec23b26a79e1ab9' };
var SESSION_HOURS = 12;
var UMBRAL_REVISION = 1000000; // Clausula 4a: gastos extraordinarios > $1.000.000 se revisan entre ambos
var ASIS = ['id', 'barbero_id', 'usuario', 'nombre', 'fecha', 'hora_entrada', 'lat_entrada', 'lng_entrada', 'prec_entrada_m', 'dist_local_m', 'foto_entrada', 'fecha_salida', 'hora_salida', 'lat_salida', 'lng_salida', 'prec_salida_m', 'foto_salida', 'estado', 'creado_en'];
var BARBERO_OK = ['me', 'logout', 'cambiarClave', 'schema', 'list', 'save', 'subirFoto', 'foto', 'miPerfil', 'guardarPerfil', 'checkIn', 'checkOut', 'asistenciaList', 'batch'];
var SIN_REVISION = ['arriendo', 'internet', 'camara_comercio', 'sayco_acinpro', 'sanidad_impuestos'];

// ---------- Esquema ----------
var ENT = {
  Barberos: { cols: [
    c('nombre', 'text', 1), c('documento', 'text'), c('telefono', 'text'),
    c('modalidad', 'sel', 0, ['canon', 'porcentaje']), c('valor', 'num', 0, null, 'Canon mensual ($) o % sobre servicios'),
    c('silla', 'text'), c('estado', 'sel', 0, ['activo', 'inactivo']), c('fecha_ingreso', 'date'),
    c('foto', 'foto'), c('notas', 'text')], write: ['admin'], noBarbero: true },
  Clientes: { cols: [
    c('nombre', 'text', 1), c('telefono', 'text'), c('email', 'text'), c('fecha_nacimiento', 'date'),
    c('barbero_id', 'ref:Barberos', 0, null, 'Barbero preferido'), c('foto', 'foto'), c('notas', 'text')], write: ['admin', 'operador', 'barbero'] },
  Citas: { cols: [
    c('fecha', 'date', 1), c('hora', 'text'), c('cliente_id', 'ref:Clientes'), c('barbero_id', 'ref:Barberos'),
    c('servicio', 'text'), c('valor', 'num'), c('estado', 'sel', 0, ['programada', 'atendida', 'cancelada', 'no_asistio']),
    c('notas', 'text')], write: ['admin', 'operador', 'barbero'], dateKey: 'fecha' },
  Ingresos: { cols: [
    c('fecha', 'date', 1), c('tipo', 'sel', 1, ['canon_silla', 'servicio', 'producto', 'otro']),
    c('barbero_id', 'ref:Barberos'), c('cliente_id', 'ref:Clientes'), c('concepto', 'text'), c('valor', 'num', 1),
    c('metodo', 'sel', 0, ['efectivo', 'transferencia', 'nequi', 'daviplata', 'tarjeta', 'otro']),
    c('comprobante', 'foto'), c('notas', 'text')], write: ['admin', 'operador', 'barbero'], dateKey: 'fecha' },
  Gastos: { cols: [
    c('fecha', 'date', 1), c('clase', 'sel', 1, ['gasto', 'costo']),
    c('categoria', 'sel', 1, ['arriendo', 'internet', 'camara_comercio', 'sayco_acinpro', 'sanidad_impuestos', 'aseo', 'insumos', 'mantenimiento', 'comisiones', 'otros']),
    c('concepto', 'text', 1), c('valor', 'num', 1), c('proveedor', 'text'), c('urgente', 'sel', 0, ['no', 'si'], 'Reparacion urgente'),
    c('soporte', 'foto'), c('notas', 'text')], extra: ['aprobacion', 'aprobado_por'], write: ['admin', 'operador'], noBarbero: true, dateKey: 'fecha' }
};
var SCHEMA_VER = 'v3'; // sube este valor si cambias columnas o hojas
var SYS = ['creado_por', 'creado_en', 'actualizado_en', 'anulado'];
function c(k, t, req, o, label) { return { k: k, t: t, req: req ? 1 : 0, o: o || null, label: label || null }; }
function headersOf(name) { var e = ENT[name]; return ['id'].concat(e.cols.map(function (x) { return x.k; }), e.extra || [], SYS); }

// ---------- Entrada HTTP ----------
function doGet() { return out({ ok: true, servicio: 'Garage Barberia 2 API' }); }

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'JSON invalido' }); }
  try {
    ensureSchema();
    var a = req.action;
    if (a === 'login') return out(login(req));
    if (a === 'pedirCodigo') return out({ ok: true, data: pedirCodigo(req) });
    if (a === 'verificarCodigo') return out(verificarCodigo(req));
    var u = session(req.token);
    var res = route(a, req, u);
    return out({ ok: true, data: res });
  } catch (err) {
    return out({ ok: false, error: String(err.message || err), code: err.code || '' });
  }
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail(msg, code) { var e = new Error(msg); e.code = code || ''; throw e; }

function route(a, req, u) {
  if (u.rol === 'barbero' && BARBERO_OK.indexOf(a) < 0) fail('No tienes permiso para esta accion', 'FORBIDDEN');
  switch (a) {
    case 'me': return pubUser(u);
    case 'logout': logout(req.token); return true;
    case 'cambiarClave': return cambiarClave(u, req);
    case 'schema': return schemaOut(u);
    case 'miPerfil': return miPerfil(u);
    case 'guardarPerfil': return guardarPerfil(u, req);
    case 'checkIn': return checkIn(u, req);
    case 'checkOut': return checkOut(u, req);
    case 'asistenciaList': return asistenciaList(u, req);
    case 'setLocal': need(u, ['admin']); return setLocal(u, req);
    case 'getLocal': need(u, ['admin', 'operador', 'consulta']); return localCfg();
    case 'list': return listEnt(req, u);
    case 'save': return saveEnt(req, u);
    case 'saveMany': return saveMany(req, u);
    case 'batch': return batch(req, u);
    case 'anular': need(u, ['admin']); return anular(req, u);
    case 'aprobarGasto': need(u, ['admin', 'consulta']); return aprobarGasto(req, u);
    case 'subirFoto': need(u, ['admin', 'operador', 'barbero']); return subirFoto(req, u);
    case 'foto': return getFoto(req.id, u);
    case 'resumen': return resumen(req.mes);
    case 'cerrarCorte': need(u, ['admin']); return cerrarCorte(req.mes, u);
    case 'pagarCorte': need(u, ['admin']); return pagarCorte(req.mes, u);
    case 'cortes': return readAll('Cortes');
    case 'usuarios': need(u, ['admin']); return usuariosList();
    case 'crearUsuario': need(u, ['admin']); return crearUsuario(req, u);
    case 'resetClave': need(u, ['admin']); return resetClave(req, u);
    case 'estadoUsuario': need(u, ['admin']); return estadoUsuario(req, u);
    default: fail('Accion desconocida: ' + a);
  }
}
// Varias consultas en una sola peticion (una sesion, un viaje de red)
function batch(req, u) {
  var calls = req.calls; if (!Array.isArray(calls) || calls.length > 12) fail('Lote invalido');
  return calls.map(function (c) {
    try {
      if (!c || c.action === 'batch' || c.action === 'login') fail('Accion no permitida en lote');
      return { ok: true, data: route(c.action, c, u) };
    } catch (err) { return { ok: false, error: String(err.message || err), code: err.code || '' }; }
  });
}
function need(u, roles) { if (roles.indexOf(u.rol) < 0) fail('No tienes permiso para esta accion', 'FORBIDDEN'); }

// ---------- Hojas ----------
var _ss;
function ss() { return _ss || (_ss = SpreadsheetApp.openById(SHEET_ID)); }
var _ensured = false;
function ensureSchema() {
  if (_ensured) return; _ensured = true;
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('schema') === SCHEMA_VER) return; // ya validado: evita recorrer 12 hojas en cada peticion
  var book = ss();
  var defs = {
    Usuarios: ['usuario', 'nombre', 'rol', 'salt', 'hash', 'activo', 'debe_cambiar', 'creado_en', 'ultimo_login', 'barbero_id', 'consentimiento_en'],
    Config: ['clave', 'valor'],
    Autorizados: ['correo', 'nombre', 'rol', 'activo'],
    Asistencia: ASIS,
    Sesiones: ['token_hash', 'usuario', 'expira'],
    Cortes: ['mes', 'ingresos', 'gastos', 'utilidad', 'parte_gestora', 'parte_participe', 'faltante_por_socio', 'fecha_limite_corte', 'fecha_limite_pago', 'estado', 'fecha_pago', 'cerrado_por'],
    Auditoria: ['fecha', 'usuario', 'accion', 'entidad', 'id', 'detalle']
  };
  Object.keys(ENT).forEach(function (n) { defs[n] = headersOf(n); });
  Object.keys(defs).forEach(function (n) {
    var sh = book.getSheetByName(n);
    if (!sh) sh = book.insertSheet(n);
    var h = defs[n];
    var cur = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
    if (cur.join('|') !== h.join('|')) {
      sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#1a1a1a').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
    // texto plano para fechas/telefonos/ids para que Sheets no los convierta
    if (ENT[n]) ENT[n].cols.forEach(function (col, i) {
      if (col.t === 'date' || col.t === 'text' || col.t === 'foto' || col.t.indexOf('ref') === 0) sh.getRange(2, i + 2, sh.getMaxRows() - 1, 1).setNumberFormat('@');
    });
  });
  var au = book.getSheetByName('Autorizados');
  if (au.getLastRow() < 2) {
    au.getRange(2, 1, 2, 4).setValues([['anzolaesneyder08@gmail.com', 'Esneyder Anzola', 'admin', 'SI'], ['esneyderanzola18@gmail.com', 'Esneyder Anzola', 'admin', 'SI']]);
  }
  var as = book.getSheetByName('Asistencia');
  [5, 6, 12, 13].forEach(function (i) { as.getRange(2, i, as.getMaxRows() - 1, 1).setNumberFormat('@'); });
  var us = book.getSheetByName('Usuarios');
  if (us.getLastRow() < 2) {
    us.appendRow(['admin', 'Administrador', 'admin', SEED_ADMIN.salt, SEED_ADMIN.hash, 'SI', 'SI', now(), '', '', '']);
  }
  var s1 = book.getSheetByName('Sheet1') || book.getSheetByName('Hoja 1') || book.getSheetByName('Hoja1');
  if (s1 && s1.getLastRow() === 0 && book.getSheets().length > 1) book.deleteSheet(s1);
  props.setProperty('schema', SCHEMA_VER);
}
function now() { return Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss'); }
function today() { return Utilities.formatDate(new Date(), 'America/Bogota', 'yyyy-MM-dd'); }
function normVal(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'America/Bogota', 'yyyy-MM-dd');
  return v;
}
function readAll(name) {
  var sh = ss().getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  var h = vals[0], res = [];
  for (var i = 1; i < vals.length; i++) {
    var o = {}; for (var j = 0; j < h.length; j++) o[h[j]] = normVal(vals[i][j]);
    o._row = i + 1;
    res.push(o);
  }
  return res;
}
function audit(u, accion, entidad, id, detalle) {
  ss().getSheetByName('Auditoria').appendRow([now(), u ? u.usuario : '-', accion, entidad || '', id || '', detalle || '']);
}

// ---------- Auth ----------
function hashPwd(pwd, salt) {
  var h = sha(salt + ':' + pwd);
  for (var i = 0; i < 1000; i++) h = sha(h + ':' + salt + ':' + pwd);
  return h;
}
function sha(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function pubUser(u) { return { usuario: u.usuario, nombre: u.nombre, rol: u.rol, debe_cambiar: u.debe_cambiar === 'SI', barbero_id: u.barbero_id || '', perfil_completo: !!u.consentimiento_en }; }

function login(req) {
  var user = String(req.usuario || '').trim().toLowerCase(), pwd = String(req.clave || '');
  var cache = CacheService.getScriptCache(), key = 'fail_' + user;
  if (parseInt(cache.get(key) || '0', 10) >= 5) fail('Demasiados intentos. Espera 15 minutos.', 'LOCKED');
  var row = readAll('Usuarios').filter(function (r) { return String(r.usuario).toLowerCase() === user; })[0];
  if (!row || row.activo !== 'SI' || hashPwd(pwd, String(row.salt)) !== row.hash) {
    cache.put(key, String(parseInt(cache.get(key) || '0', 10) + 1), 900);
    Utilities.sleep(600);
    audit(null, 'login_fallido', 'Usuarios', user, '');
    fail('Usuario o contraseña incorrectos', 'BAD_LOGIN');
  }
  cache.remove(key);
  return crearSesion(row);
}
function crearSesion(row) {
  var cache = CacheService.getScriptCache();
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  var exp = new Date().getTime() + SESSION_HOURS * 3600 * 1000;
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = ss().getSheetByName('Sesiones');
    sh.appendRow([sha(token), row.usuario, exp]);
    ss().getSheetByName('Usuarios').getRange(row._row, 9).setValue(now());
    purgeSessions(sh);
  } finally { lock.releaseLock(); }
  cache.put('s_' + sha(token), JSON.stringify({ usuario: row.usuario, exp: exp }), 3600);
  audit(row, 'login', 'Usuarios', row.usuario, '');
  return { ok: true, data: { token: token, user: pubUser(row) } };
}
// ---------- Ingreso con correo + codigo (hoja Autorizados) ----------
function autorizado(correo) {
  return readAll('Autorizados').filter(function (r) { return String(r.correo).trim().toLowerCase() === correo && String(r.activo).toUpperCase() === 'SI'; })[0];
}
function pedirCodigo(req) {
  var correo = String(req.correo || '').trim().toLowerCase();
  if (correo.length > 120 || !/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(correo)) fail('Escribe un correo valido');
  var cache = CacheService.getScriptCache(), nk = 'otpn_' + correo, n = parseInt(cache.get(nk) || '0', 10);
  if (n >= 4) fail('Demasiados codigos solicitados. Espera 10 minutos.', 'LOCKED');
  cache.put(nk, String(n + 1), 600);
  var a = autorizado(correo);
  if (a) {
    var codigo = ('000000' + (parseInt(sha(Utilities.getUuid()).slice(0, 8), 16) % 1000000)).slice(-6), salt = Utilities.getUuid().slice(0, 8);
    cache.put('otp_' + correo, JSON.stringify({ h: sha(salt + codigo), s: salt, t: 0 }), 600);
    MailApp.sendEmail({ to: correo, subject: 'Tu codigo de acceso - Garage Barberia 2', name: 'Garage Barberia 2',
      body: ['Tu codigo de acceso es: ' + codigo, '', 'Vence en 10 minutos. Si no lo pediste tu, ignora este mensaje.'].join(String.fromCharCode(10)) });
    audit(null, 'codigo_enviado', 'Autorizados', correo, '');
  } else audit(null, 'codigo_correo_no_autorizado', 'Autorizados', correo, '');
  return { enviado: true }; // misma respuesta exista o no el correo
}
function verificarCodigo(req) {
  var correo = String(req.correo || '').trim().toLowerCase(), cod = String(req.codigo || '').replace(/[^0-9]/g, '');
  var cache = CacheService.getScriptCache(), raw = cache.get('otp_' + correo);
  if (!raw) fail('Codigo vencido o no solicitado. Pide uno nuevo.', 'BAD_LOGIN');
  var o = JSON.parse(raw);
  if (o.t >= 5) { cache.remove('otp_' + correo); fail('Demasiados intentos. Pide un codigo nuevo.', 'LOCKED'); }
  if (sha(o.s + cod) !== o.h) { o.t++; cache.put('otp_' + correo, JSON.stringify(o), 600); Utilities.sleep(500); audit(null, 'codigo_incorrecto', 'Autorizados', correo, ''); fail('Codigo incorrecto', 'BAD_LOGIN'); }
  cache.remove('otp_' + correo);
  var a = autorizado(correo); if (!a) fail('Correo no autorizado', 'BAD_LOGIN');
  var rol = ['admin', 'operador', 'consulta'].indexOf(a.rol) >= 0 ? a.rol : 'consulta';
  var us = ss().getSheetByName('Usuarios'), row = readAll('Usuarios').filter(function (r) { return String(r.usuario).toLowerCase() === correo; })[0];
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (!row) us.appendRow([correo, a.nombre || correo, rol, 'correo', 'correo', 'SI', 'NO', now(), '', '', '']);
    else us.getRange(row._row, 2, 1, 5).setValues([[a.nombre || row.nombre, rol, 'correo', 'correo', 'SI']]);
  } finally { lock.releaseLock(); }
  row = readAll('Usuarios').filter(function (r) { return String(r.usuario).toLowerCase() === correo; })[0];
  dropUser(correo);
  return crearSesion(row);
}
function purgeSessions(sh) {
  var n = sh.getLastRow(); if (n < 2) return;
  var v = sh.getRange(2, 1, n - 1, 3).getValues(), t = new Date().getTime();
  for (var i = v.length - 1; i >= 0; i--) if (Number(v[i][2]) < t) sh.deleteRow(i + 2);
}
function session(token) {
  if (!token) fail('Sesion requerida', 'NO_SESSION');
  var th = sha(String(token)), cache = CacheService.getScriptCache(), s = cache.get('s_' + th), usuario, exp;
  if (s) { s = JSON.parse(s); usuario = s.usuario; exp = s.exp; }
  else {
    var r = readAll('Sesiones').filter(function (x) { return x.token_hash === th; })[0];
    if (!r) fail('Sesion invalida', 'NO_SESSION');
    usuario = r.usuario; exp = Number(r.expira);
    cache.put('s_' + th, JSON.stringify({ usuario: usuario, exp: exp }), 3600);
  }
  if (exp < new Date().getTime()) fail('Sesion expirada', 'NO_SESSION');
  var uc = cache.get('u_' + usuario), u;
  if (uc) u = JSON.parse(uc);
  else {
    u = readAll('Usuarios').filter(function (x) { return x.usuario === usuario; })[0];
    if (u && String(usuario).indexOf('@') > 0 && !autorizado(String(usuario).toLowerCase())) u.activo = 'NO'; // quitado de la hoja Autorizados
    if (u) cache.put('u_' + usuario, JSON.stringify(u), 300);
  }
  if (!u || u.activo !== 'SI') fail('Usuario inactivo', 'NO_SESSION');
  return u;
}
function dropUser(usuario) { CacheService.getScriptCache().remove('u_' + usuario); }
function logout(token) {
  var th = sha(String(token));
  CacheService.getScriptCache().remove('s_' + th);
  var r = readAll('Sesiones').filter(function (x) { return x.token_hash === th; })[0];
  if (r) ss().getSheetByName('Sesiones').deleteRow(r._row);
}
function checkPwd(p) {
  if (!p || p.length < 8) fail('La clave debe tener al menos 8 caracteres');
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) fail('La clave debe mezclar letras y numeros');
}
function cambiarClave(u, req) {
  if (hashPwd(String(req.actual || ''), String(u.salt)) !== u.hash) fail('La clave actual no coincide');
  checkPwd(req.nueva);
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var sh = ss().getSheetByName('Usuarios');
  sh.getRange(u._row, 4, 1, 4).setValues([[salt, hashPwd(req.nueva, salt), 'SI', 'NO']]);
  dropUser(u.usuario);
  audit(u, 'cambio_clave', 'Usuarios', u.usuario, '');
  return true;
}
function usuariosList() {
  return readAll('Usuarios').map(function (r) { return { usuario: r.usuario, nombre: r.nombre, rol: r.rol, activo: r.activo, ultimo_login: r.ultimo_login, barbero_id: r.barbero_id, perfil: r.consentimiento_en ? 'completo' : 'pendiente' }; });
}
function crearUsuario(req, u) {
  var user = String(req.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(user)) fail('Usuario: 3-30 caracteres (letras, numeros, . _ -)');
  if (['admin', 'operador', 'consulta', 'barbero'].indexOf(req.rol) < 0) fail('Rol invalido');
  var bid = '';
  if (req.rol === 'barbero') {
    bid = String(req.barbero_id || '');
    if (!readAll('Barberos').some(function (b) { return b.id === bid && b.anulado !== 'SI'; })) fail('Selecciona el barbero de la lista');
    if (readAll('Usuarios').some(function (r) { return r.barbero_id === bid; })) fail('Ese barbero ya tiene usuario');
  }
  checkPwd(req.clave);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (readAll('Usuarios').some(function (r) { return r.usuario === user; })) fail('Ese usuario ya existe');
    var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    ss().getSheetByName('Usuarios').appendRow([user, req.nombre || user, req.rol, salt, hashPwd(req.clave, salt), 'SI', 'SI', now(), '', bid, '']);
  } finally { lock.releaseLock(); }
  audit(u, 'crear_usuario', 'Usuarios', user, req.rol);
  return true;
}
function resetClave(req, u) {
  var t = readAll('Usuarios').filter(function (r) { return r.usuario === req.usuario; })[0];
  if (!t) fail('Usuario no existe');
  checkPwd(req.clave);
  var salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  ss().getSheetByName('Usuarios').getRange(t._row, 4, 1, 4).setValues([[salt, hashPwd(req.clave, salt), 'SI', 'SI']]);
  dropUser(t.usuario);
  audit(u, 'reset_clave', 'Usuarios', t.usuario, '');
  return true;
}
function estadoUsuario(req, u) {
  var t = readAll('Usuarios').filter(function (r) { return r.usuario === req.usuario; })[0];
  if (!t) fail('Usuario no existe');
  if (t.usuario === u.usuario) fail('No puedes desactivarte a ti mismo');
  ss().getSheetByName('Usuarios').getRange(t._row, 6).setValue(req.activo ? 'SI' : 'NO');
  dropUser(t.usuario);
  audit(u, req.activo ? 'activar_usuario' : 'desactivar_usuario', 'Usuarios', t.usuario, '');
  return true;
}

// ---------- CRUD generico ----------
function schemaOut(u) {
  var o = {};
  Object.keys(ENT).forEach(function (n) { if (u.rol === 'barbero' && ENT[n].noBarbero) return; o[n] = { cols: ENT[n].cols, write: ENT[n].write, dateKey: ENT[n].dateKey || null }; });
  return { entities: o, umbral: UMBRAL_REVISION };
}
function entOf(name) { if (!ENT[name]) fail('Entidad invalida'); return ENT[name]; }

function listEnt(req, u) {
  var e = entOf(req.entity), rows = readAll(req.entity).filter(function (r) { return r.anulado !== 'SI'; });
  if (u.rol === 'barbero') {
    if (e.noBarbero) fail('No tienes permiso para ver esto', 'FORBIDDEN');
    if (req.entity === 'Citas' || req.entity === 'Ingresos' || req.entity === 'Clientes') rows = rows.filter(function (r) { return r.barbero_id === u.barbero_id; });
  }
  if (e.dateKey && (req.desde || req.hasta)) rows = rows.filter(function (r) {
    var d = String(r[e.dateKey]); return (!req.desde || d >= req.desde) && (!req.hasta || d <= req.hasta);
  });
  rows.forEach(function (r) { delete r._row; });
  rows.sort(function (a, b) { return String(b[e.dateKey || 'creado_en']).localeCompare(String(a[e.dateKey || 'creado_en'])); });
  return rows;
}

function cleanValue(col, v) {
  if (v === undefined || v === null) v = '';
  if (col.t === 'num') {
    if (v === '') return '';
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    if (isNaN(n)) fail('Valor numerico invalido en ' + col.k);
    return n;
  }
  v = String(v).trim().slice(0, 500);
  if (col.t === 'date' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail('Fecha invalida en ' + col.k + ' (AAAA-MM-DD)');
  if (col.t === 'sel' && v && col.o.indexOf(v) < 0) fail('Opcion invalida en ' + col.k);
  if (/^[=+\-@]/.test(v) && col.t === 'text') v = "'" + v; // evita inyeccion de formulas
  return v;
}

function saveEnt(req, u) {
  var name = req.entity, e = entOf(name);
  need(u, e.write);
  var d = req.data || {};
  if (u.rol === 'barbero') d = barberoGuard(name, d, u);
  var sh = ss().getSheetByName(name), h = headersOf(name);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var rec = {};
    e.cols.forEach(function (col) {
      rec[col.k] = cleanValue(col, d[col.k]);
      if (col.req && rec[col.k] === '') fail('Falta el campo: ' + (col.label || col.k));
    });
    var id;
    if (d.id) {
      var old = readAll(name).filter(function (r) { return r.id === d.id; })[0];
      if (!old) fail('Registro no existe');
      if (old.anulado === 'SI') fail('Registro anulado');
      if (name === 'Gastos' && u.rol !== 'admin' && old.aprobacion === 'aprobado' && Number(old.valor) !== rec.valor) fail('Gasto ya aprobado: solo un admin puede cambiar el valor');
      if (u.rol === 'barbero' && name === 'Citas' && old.barbero_id !== u.barbero_id) fail('Esa cita no es tuya', 'FORBIDDEN');
      if (u.rol === 'barbero' && name === 'Clientes') rec.barbero_id = old.barbero_id;
      id = old.id;
      var row = h.map(function (k) { return k in rec ? rec[k] : old[k]; });
      if (name === 'Gastos') { applyGastoRule(rec, row, h, true, old); }
      row[h.indexOf('actualizado_en')] = now();
      sh.getRange(old._row, 1, 1, h.length).setValues([row]);
      audit(u, 'editar', name, id, '');
    } else {
      id = name.slice(0, 3).toUpperCase() + '-' + Utilities.getUuid().slice(0, 8);
      if (u.rol === 'barbero' && name === 'Clientes') rec.barbero_id = u.barbero_id;
      var row2 = h.map(function (k) { return k === 'id' ? id : (k in rec ? rec[k] : ''); });
      row2[h.indexOf('creado_por')] = u.usuario; row2[h.indexOf('creado_en')] = now(); row2[h.indexOf('actualizado_en')] = now();
      if (name === 'Gastos') applyGastoRule(rec, row2, h, false);
      sh.appendRow(row2);
      audit(u, 'crear', name, id, rec.valor !== undefined ? String(rec.valor) : '');
    }
    return { id: id };
  } finally { lock.releaseLock(); }
}
// Carga masiva (solo registros nuevos): una sola escritura a la hoja y un solo bloqueo
function saveMany(req, u) {
  var name = req.entity, e = entOf(name);
  need(u, e.write);
  var items = req.items; if (!Array.isArray(items) || !items.length || items.length > 200) fail('Lote invalido (1-200 registros)');
  var sh = ss().getSheetByName(name), h = headersOf(name), rows = [], ids = [], stamp = now();
  e.cols.forEach(function () { });
  items.forEach(function (d) {
    var rec = {};
    e.cols.forEach(function (col) {
      rec[col.k] = cleanValue(col, (d || {})[col.k]);
      if (col.req && rec[col.k] === '') fail('Falta el campo: ' + (col.label || col.k));
    });
    var id = name.slice(0, 3).toUpperCase() + '-' + Utilities.getUuid().slice(0, 8);
    var row = h.map(function (k) { return k === 'id' ? id : (k in rec ? rec[k] : ''); });
    row[h.indexOf('creado_por')] = u.usuario; row[h.indexOf('creado_en')] = stamp; row[h.indexOf('actualizado_en')] = stamp;
    if (name === 'Gastos') applyGastoRule(rec, row, h, false);
    rows.push(row); ids.push(id);
  });
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length).setValues(rows);
    audit(u, 'crear_masivo', name, ids[0], rows.length + ' registros');
  } finally { lock.releaseLock(); }
  return { ids: ids };
}
function applyGastoRule(rec, row, h, isEdit, old) {
  var i = h.indexOf('aprobacion'), j = h.indexOf('aprobado_por');
  var necesita = rec.clase === 'gasto' && rec.valor > UMBRAL_REVISION && rec.urgente !== 'si' && SIN_REVISION.indexOf(rec.categoria) < 0;
  if (isEdit && old.aprobacion === 'aprobado' && Number(old.valor) === rec.valor) return;
  row[i] = necesita ? 'pendiente' : 'aprobado';
  row[j] = necesita ? '' : 'auto';
}
function anular(req, u) {
  entOf(req.entity);
  var r = readAll(req.entity).filter(function (x) { return x.id === req.id; })[0];
  if (!r) fail('Registro no existe');
  var h = headersOf(req.entity);
  ss().getSheetByName(req.entity).getRange(r._row, h.indexOf('anulado') + 1).setValue('SI');
  audit(u, 'anular', req.entity, req.id, req.motivo || '');
  return true;
}
function aprobarGasto(req, u) {
  var r = readAll('Gastos').filter(function (x) { return x.id === req.id; })[0];
  if (!r) fail('Gasto no existe');
  var h = headersOf('Gastos');
  var est = req.aprobar ? 'aprobado' : 'rechazado';
  ss().getSheetByName('Gastos').getRange(r._row, h.indexOf('aprobacion') + 1, 1, 2).setValues([[est, u.usuario]]);
  audit(u, est, 'Gastos', req.id, '');
  return true;
}

// ---------- Fotos (Drive) ----------
function subirFoto(req, u) {
  var data = String(req.data || ''), mime = String(req.mime || 'image/jpeg');
  if (['image/jpeg', 'image/png', 'image/webp'].indexOf(mime) < 0) fail('Formato de imagen no permitido');
  if (data.length > 4 * 1024 * 1024) fail('Imagen demasiado grande');
  var ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
  var etiqueta = String(req.etiqueta || 'foto').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30);
  var blob = Utilities.newBlob(Utilities.base64Decode(data), mime, etiqueta + '_' + today() + '_' + Utilities.getUuid().slice(0, 6) + '.' + ext);
  var f = DriveApp.getFolderById(FOLDER_ID).createFile(blob);
  audit(u, 'subir_foto', 'Drive', f.getId(), f.getName());
  return { id: f.getId(), nombre: f.getName() };
}
function enCarpeta(id) {
  id = String(id || '');
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(id)) fail('Id de foto invalido');
  var f = DriveApp.getFileById(id), ok = false, it = f.getParents();
  while (it.hasNext()) if (it.next().getId() === FOLDER_ID) ok = true;
  if (!ok) fail('Archivo no autorizado', 'FORBIDDEN'); // solo archivos de la carpeta de la barberia
  return f;
}
function fotoPermitida(id, u) {
  if (u.rol !== 'barbero') return true;
  var own = readAll('Asistencia').some(function (a) { return a.barbero_id === u.barbero_id && (a.foto_entrada === id || a.foto_salida === id); });
  return own || readAll('Clientes').some(function (c) { return c.foto === id; }) || readAll('Ingresos').some(function (r) { return r.barbero_id === u.barbero_id && r.comprobante === id; });
}
function getFoto(id, u) {
  if (!fotoPermitida(String(id || ''), u)) fail('No tienes permiso para ver esa foto', 'FORBIDDEN');
  var f = enCarpeta(id);
  var b = f.getBlob();
  return { mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
}

// ---------- Resumen y cortes ----------
function bizDay(y, m, n) { // n-esimo dia habil (lun-vie) del mes m (1-12). No descuenta festivos.
  var d = new Date(y, m - 1, 1), c = 0;
  while (true) { var w = d.getDay(); if (w !== 0 && w !== 6) { c++; if (c === n) return d; } d.setDate(d.getDate() + 1); }
}
function addBiz(d, n) { var x = new Date(d.getTime()), c = 0; while (c < n) { x.setDate(x.getDate() + 1); var w = x.getDay(); if (w !== 0 && w !== 6) c++; } return x; }
function ymd(d) { return Utilities.formatDate(d, 'America/Bogota', 'yyyy-MM-dd'); }

// Participacion del proyecto (% de los ingresos). Se cambia con la fila PARTICIPACION_PCT de la hoja Config.
function pctPart() {
  var r = readAll('Config').filter(function (x) { return x.clave === 'PARTICIPACION_PCT'; })[0];
  var n = r ? Number(r.valor) : 5; return isNaN(n) ? 5 : n;
}
function resumen(mes) {
  mes = mes || today().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(mes)) fail('Mes invalido (AAAA-MM)');
  var ing = readAll('Ingresos').filter(function (r) { return r.anulado !== 'SI' && String(r.fecha).slice(0, 7) === mes; });
  var gas = readAll('Gastos').filter(function (r) { return r.anulado !== 'SI' && String(r.fecha).slice(0, 7) === mes; });
  var bars = readAll('Barberos').filter(function (r) { return r.anulado !== 'SI'; });
  var sum = function (a) { return a.reduce(function (s, r) { return s + (Number(r.valor) || 0); }, 0); };
  var gOk = gas.filter(function (r) { return r.aprobacion === 'aprobado'; });
  var gPend = gas.filter(function (r) { return r.aprobacion === 'pendiente'; });
  var porTipo = {}, porCat = {};
  ing.forEach(function (r) { porTipo[r.tipo] = (porTipo[r.tipo] || 0) + Number(r.valor); });
  gOk.forEach(function (r) { porCat[r.categoria] = (porCat[r.categoria] || 0) + Number(r.valor); });
  var totalIng = sum(ing), totalGas = sum(gOk), util = totalIng - totalGas;
  var canon = bars.filter(function (b) { return b.estado === 'activo' && b.modalidad === 'canon'; }).map(function (b) {
    var pagado = sum(ing.filter(function (r) { return r.tipo === 'canon_silla' && r.barbero_id === b.id; }));
    return { id: b.id, nombre: b.nombre, silla: b.silla, esperado: Number(b.valor) || 0, pagado: pagado, pendiente: Math.max(0, (Number(b.valor) || 0) - pagado) };
  });
  var porBarbero = {};
  ing.forEach(function (r) { if (r.barbero_id) porBarbero[r.barbero_id] = (porBarbero[r.barbero_id] || 0) + Number(r.valor); });
  var y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
  var limCorte = bizDay(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 5);
  var limPago = addBiz(limCorte, 5);
  return {
    mes: mes, ingresos: totalIng, gastos: totalGas, utilidad: util,
    participacion: { pct: pctPart(), base: 'ingresos', valor: Math.round(totalIng * pctPart() / 100) },
    parte_gestora: util > 0 ? util / 2 : 0, parte_participe: util > 0 ? util / 2 : 0,
    faltante_por_socio: util < 0 ? -util / 2 : 0,
    por_tipo: porTipo, por_categoria: porCat, canon: canon,
    por_barbero: bars.map(function (b) { return { id: b.id, nombre: b.nombre, total: porBarbero[b.id] || 0 }; }),
    gastos_pendientes: gPend.map(function (r) { return { id: r.id, fecha: r.fecha, concepto: r.concepto, valor: r.valor, categoria: r.categoria }; }),
    fecha_limite_corte: ymd(limCorte), fecha_limite_pago: ymd(limPago),
    nota: 'Dias habiles lun-vie, sin descontar festivos.'
  };
}
function cerrarCorte(mes, u) {
  var r = resumen(mes);
  if (r.gastos_pendientes.length) fail('Hay ' + r.gastos_pendientes.length + ' gasto(s) pendientes de aprobacion. Resuelvelos antes de cerrar.');
  var sh = ss().getSheetByName('Cortes');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (readAll('Cortes').some(function (x) { return x.mes === mes; })) fail('Ese corte ya fue cerrado');
    sh.appendRow([mes, r.ingresos, r.gastos, r.utilidad, r.parte_gestora, r.parte_participe, r.faltante_por_socio, r.fecha_limite_corte, r.fecha_limite_pago, 'pendiente_pago', '', u.usuario]);
  } finally { lock.releaseLock(); }
  audit(u, 'cerrar_corte', 'Cortes', mes, String(r.utilidad));
  return r;
}
function pagarCorte(mes, u) {
  var x = readAll('Cortes').filter(function (r) { return r.mes === mes; })[0];
  if (!x) fail('Corte no existe');
  ss().getSheetByName('Cortes').getRange(x._row, 10, 1, 2).setValues([['pagado', today()]]);
  audit(u, 'pagar_corte', 'Cortes', mes, '');
  return true;
}

// ---------- Barberos: perfil, restricciones y asistencia ----------
function barberoGuard(name, d, u) {
  if (!u.barbero_id) fail('Tu usuario no esta ligado a un barbero', 'FORBIDDEN');
  if (!u.consentimiento_en) fail('Completa tu perfil antes de continuar', 'PERFIL');
  d = JSON.parse(JSON.stringify(d));
  if (name === 'Citas') d.barbero_id = u.barbero_id;
  if (name === 'Ingresos') {
    if (d.id) fail('Un ingreso ya registrado solo lo corrige el administrador', 'FORBIDDEN');
    d.barbero_id = u.barbero_id; d.tipo = 'servicio';
  }
  return d;
}

function miBarbero(u) {
  var b = readAll('Barberos').filter(function (r) { return r.id === u.barbero_id && r.anulado !== 'SI'; })[0];
  if (!b) fail('Tu usuario no esta ligado a un barbero', 'FORBIDDEN');
  return b;
}
function miPerfil(u) {
  need(u, ['barbero']);
  var b = miBarbero(u);
  return { nombre: b.nombre, documento: b.documento, telefono: b.telefono, silla: b.silla, perfil_completo: !!u.consentimiento_en, consentimiento_en: u.consentimiento_en || '' };
}
function guardarPerfil(u, req) {
  need(u, ['barbero']);
  var b = miBarbero(u);
  var nombre = String(req.nombre || '').trim().slice(0, 80);
  var doc = String(req.documento || '').replace(/[\s.\-]/g, '');
  var tel = String(req.telefono || '').replace(/[\s\-()]/g, '');
  if (nombre.length < 3) fail('Escribe tu nombre completo');
  if (!/^\d{5,12}$/.test(doc)) fail('La cedula debe tener solo numeros (5 a 12 digitos)');
  if (!/^\+?\d{7,15}$/.test(tel)) fail('Telefono invalido');
  if (!u.consentimiento_en && req.acepta !== true) fail('Debes aceptar el tratamiento de datos para continuar');
  var h = headersOf('Barberos'), sh = ss().getSheetByName('Barberos');
  sh.getRange(b._row, h.indexOf('nombre') + 1).setValue(nombre);
  sh.getRange(b._row, h.indexOf('documento') + 1).setValue(doc);
  sh.getRange(b._row, h.indexOf('telefono') + 1).setValue(tel);
  sh.getRange(b._row, h.indexOf('actualizado_en') + 1).setValue(now());
  var us = ss().getSheetByName('Usuarios');
  us.getRange(u._row, 2).setValue(nombre);
  if (!u.consentimiento_en) us.getRange(u._row, 11).setValue(now());
  dropUser(u.usuario);
  audit(u, 'perfil', 'Barberos', b.id, u.consentimiento_en ? 'actualizado' : 'consentimiento aceptado');
  return true;
}

function localCfg() {
  var o = {}; readAll('Config').forEach(function (r) { o[r.clave] = r.valor; });
  return { lat: o.LOCAL_LAT === undefined || o.LOCAL_LAT === '' ? null : Number(o.LOCAL_LAT), lng: o.LOCAL_LNG === undefined || o.LOCAL_LNG === '' ? null : Number(o.LOCAL_LNG), radio: Number(o.RADIO_M) || 150 };
}
function setLocal(u, req) {
  if (req.limpiar) {
    var s0 = ss().getSheetByName('Config');
    readAll('Config').forEach(function (r) { if (r.clave === 'LOCAL_LAT' || r.clave === 'LOCAL_LNG') s0.getRange(r._row, 2).setValue(''); });
    audit(u, 'limpiar_local', 'Config', '', '');
    return localCfg();
  }
  var lat = Number(req.lat), lng = Number(req.lng), radio = Number(req.radio) || 150;
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail('Coordenadas invalidas');
  if (radio < 30 || radio > 1000) fail('El radio debe estar entre 30 y 1000 metros');
  var sh = ss().getSheetByName('Config'), rows = readAll('Config');
  [['LOCAL_LAT', lat], ['LOCAL_LNG', lng], ['RADIO_M', radio]].forEach(function (kv) {
    var r = rows.filter(function (x) { return x.clave === kv[0]; })[0];
    if (r) sh.getRange(r._row, 2).setValue(kv[1]); else sh.appendRow([kv[0], kv[1]]);
  });
  audit(u, 'fijar_local', 'Config', '', lat + ',' + lng + ' r=' + radio);
  return localCfg();
}
function distM(a, b, c, d) {
  var R = 6371000, rad = Math.PI / 180, dLat = (c - a) * rad, dLng = (d - b) * rad;
  var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)));
}
function gps(req) {
  var lat = Number(req.lat), lng = Number(req.lng);
  if (req.lat === undefined || req.lat === null || req.lat === '' || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail('Ubicacion requerida: activa el GPS y permite el acceso a la ubicacion', 'NO_GPS');
  return { lat: Math.round(lat * 100000) / 100000, lng: Math.round(lng * 100000) / 100000, prec: Math.round(Number(req.prec) || 0) };
}
function openShift(u) {
  return readAll('Asistencia').filter(function (r) { return r.usuario === u.usuario && !r.hora_salida; })[0];
}
function checkIn(u, req) {
  need(u, ['barbero']);
  var b = miBarbero(u);
  if (!u.consentimiento_en) fail('Completa tu perfil antes de continuar', 'PERFIL');
  if (b.estado === 'inactivo') fail('Tu ficha esta inactiva. Habla con el administrador.');
  var g = gps(req);
  if (!req.foto) fail('La foto de ingreso es obligatoria');
  enCarpeta(req.foto);
  var cfg = localCfg(), dist = cfg.lat === null ? '' : distM(g.lat, g.lng, cfg.lat, cfg.lng);
  var estado = dist === '' ? 'sin_referencia' : (dist <= cfg.radio ? 'en_local' : 'fuera_del_local');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var ab = openShift(u);
    if (ab) fail('Ya tienes un turno abierto desde ' + ab.fecha + ' ' + ab.hora_entrada + '. Registra la salida primero.');
    var id = 'ASI-' + Utilities.getUuid().slice(0, 8);
    ss().getSheetByName('Asistencia').appendRow([id, u.barbero_id, u.usuario, b.nombre, today(), Utilities.formatDate(new Date(), 'America/Bogota', 'HH:mm:ss'), g.lat, g.lng, g.prec, dist, req.foto, '', '', '', '', '', '', estado, now()]);
    audit(u, 'entrada', 'Asistencia', id, estado + (dist !== '' ? ' ' + dist + 'm' : ''));
    return { id: id, estado: estado, distancia_m: dist };
  } finally { lock.releaseLock(); }
}
function checkOut(u, req) {
  need(u, ['barbero']);
  var g = gps(req);
  if (req.foto) enCarpeta(req.foto);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var ab = openShift(u);
    if (!ab) fail('No tienes un turno abierto');
    var h = ASIS, cfg = localCfg(), est = ab.estado;
    if (cfg.lat !== null && distM(g.lat, g.lng, cfg.lat, cfg.lng) > cfg.radio) est += '+salida_fuera';
    var sh = ss().getSheetByName('Asistencia');
    var set = function (k, v) { sh.getRange(ab._row, h.indexOf(k) + 1).setValue(v); };
    set('fecha_salida', today()); set('hora_salida', Utilities.formatDate(new Date(), 'America/Bogota', 'HH:mm:ss'));
    set('lat_salida', g.lat); set('lng_salida', g.lng); set('prec_salida_m', g.prec); set('foto_salida', req.foto || ''); set('estado', est);
    audit(u, 'salida', 'Asistencia', ab.id, est);
    return { id: ab.id };
  } finally { lock.releaseLock(); }
}
function asistenciaList(u, req) {
  var rows = readAll('Asistencia');
  if (u.rol === 'barbero') rows = rows.filter(function (r) { return r.usuario === u.usuario; });
  var d1 = req.desde || '0000-00-00', d2 = req.hasta || '9999-99-99';
  rows = rows.filter(function (r) { return String(r.fecha) >= d1 && String(r.fecha) <= d2; });
  rows.forEach(function (r) {
    delete r._row;
    if (r.hora_salida && r.fecha_salida) {
      var a = new Date(r.fecha + 'T' + r.hora_entrada + '-05:00'), b = new Date(r.fecha_salida + 'T' + r.hora_salida + '-05:00');
      r.minutos = Math.max(0, Math.round((b - a) / 60000));
    } else r.minutos = null;
  });
  rows.sort(function (a, b) { return (String(b.fecha) + String(b.hora_entrada)).localeCompare(String(a.fecha) + String(a.hora_entrada)); });
  return { turno_abierto: u.rol === 'barbero' ? !!openShift(u) : null, filas: rows };
}

// Ejecutar UNA vez desde el editor para autorizar el envio de correos (permiso de Gmail/MailApp)
function autorizarCorreo() { Logger.log('Cuota diaria de correos disponible: ' + MailApp.getRemainingDailyQuota()); }
