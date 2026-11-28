/* Garage Barbería 2 · App de barberos (celular). Habla con la misma API de Apps Script. Sin claves en el código. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var KEY = 'gb2b';
  var S = { token: null, user: null, tab: 'turno', clientes: null, prefill: null };
  var SERV = [['Corte', 25000], ['Corte + barba', 40000], ['Barba', 20000], ['Degradado', 30000], ['Cejas', 8000], ['Corte niño', 20000], ['Otro', 0]];
  var METODOS = ['efectivo', 'nequi', 'daviplata', 'transferencia', 'tarjeta'];
  var CONSENT = 'Autorizo a GARAGE BARBERÍA 2 a tratar mis datos personales (nombre, cédula y teléfono), mi fotografía de ingreso y mi ubicación únicamente en el momento en que yo registro mi entrada y mi salida, con la finalidad de dejar constancia de mi presencia en el establecimiento y liquidar el canon o los servicios. No hay seguimiento continuo de mi ubicación. Conozco mis derechos a conocer, actualizar, rectificar y suprimir mis datos (Ley 1581 de 2012) y puedo ejercerlos ante la administración.';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var money = function (n) { return '$' + Math.round(Number(n) || 0).toLocaleString('es-CO'); };
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  var hoy = function () { return ymd(new Date()); };
  function plus(days) { return ymd(new Date(Date.now() + days * 864e5)); }
  function toast(m, bad) { var t = $('#toast'); t.textContent = m; t.className = 'toast' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast hidden'; }, 3000); }
  function vib() { try { navigator.vibrate && navigator.vibrate(30); } catch (e) { } }

  // ---------- API ----------
  function api(action, p) {
    var body = Object.assign({ action: action, token: S.token }, p || {});
    return fetch(window.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) { if (j.code === 'NO_SESSION') salirLocal(); var e = new Error(j.error || 'Error'); e.code = j.code; throw e; }
        return j.data;
      }, function () { throw new Error('Sin conexión. Revisa tu internet e intenta de nuevo.'); });
  }
  function apiBatch(calls) {
    return api('batch', { calls: calls }).then(function (rs) { return rs.map(function (r) { if (!r.ok) { var e = new Error(r.error); e.code = r.code; throw e; } return r.data; }); });
  }

  // ---------- Sesión ----------
  function guardar() { localStorage.setItem(KEY, JSON.stringify({ t: S.token, u: S.user })); }
  function salirLocal() { S.token = null; S.user = null; S.clientes = null; localStorage.removeItem(KEY); mostrar('login'); }
  function mostrar(v) { $('#login').classList.toggle('hidden', v !== 'login'); $('#app').classList.toggle('hidden', v !== 'app'); }

  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); var b = $('#lBtn'); b.disabled = true; $('#lErr').textContent = '';
    fetch(window.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'login', usuario: $('#lUser').value, clave: $('#lPass').value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error);
        if (j.data.user.rol !== 'barbero') { api2logout(j.data.token); throw new Error('Esta app es solo para barberos. El panel de gestión está en la otra página.'); }
        S.token = j.data.token; S.user = j.data.user; guardar(); $('#lPass').value = ''; boot();
      })
      .catch(function (err) { $('#lErr').textContent = err.message || 'No se pudo conectar'; })
      .then(function () { b.disabled = false; });
  });
  function api2logout(t) { fetch(window.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'logout', token: t }) }).catch(function () { }); }
  $('#btnOut').onclick = function () { if (confirm('¿Cerrar sesión?')) api('logout').catch(function () { }).then(salirLocal); };

  function boot() {
    mostrar('app');
    api('miPerfil').then(function (p) {
      S.perfil = p;
      if (!p.perfil_completo) return perfilForm(true);
      go(S.tab);
    }).catch(function (e) { toast(e.message, true); });
  }

  // ---------- Navegación ----------
  var TITULOS = { turno: 'Mi turno', servicio: 'Registrar servicio', citas: 'Citas', clientes: 'Clientes', perfil: 'Mi perfil' };
  document.querySelectorAll('#tabs button').forEach(function (b) { b.onclick = function () { go(b.dataset.t); }; });
  function go(t) {
    S.tab = t;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
    $('#hTitle').textContent = TITULOS[t]; $('#hSub').textContent = S.user.nombre;
    var v = $('#view'); v.innerHTML = '<p class="muted c">Cargando…</p>'; window.scrollTo(0, 0);
    var f = { turno: vTurno, servicio: vServicio, citas: vCitas, clientes: vClientes, perfil: vPerfil }[t];
    Promise.resolve(f()).catch(function (e) { v.innerHTML = '<div class="card"><p class="err">' + esc(e.message) + '</p><button class="btn" id="rt">Reintentar</button></div>'; $('#rt').onclick = function () { go(t); }; });
  }

  // ---------- Hoja inferior ----------
  function hoja(html) { $('#sheetBody').innerHTML = html; $('#sheet').classList.remove('hidden'); }
  function cerrar() { $('#sheet').classList.add('hidden'); $('#sheetBody').innerHTML = ''; S.lock = false; }
  $('#sheet').addEventListener('mousedown', function (e) { if (e.target.id === 'sheet' && !S.lock) cerrar(); });
  $('#sheet').addEventListener('touchstart', function (e) { if (e.target.id === 'sheet' && !S.lock) cerrar(); }, { passive: true });

  function chips(id, opts, sel) {
    return '<div class="chips" id="' + id + '">' + opts.map(function (o) { return '<button type="button" class="chip' + (o === sel ? ' on' : '') + '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') + '</div>';
  }
  function chipsOn(id, cb) {
    $('#' + id).addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      this.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('on'); }); b.classList.add('on'); vib(); if (cb) cb(b.dataset.v);
    });
  }
  function chipVal(id) { var b = $('#' + id + ' .chip.on'); return b ? b.dataset.v : ''; }

  function clientes(force) {
    if (S.clientes && !force) return Promise.resolve(S.clientes);
    return api('list', { entity: 'Clientes' }).then(function (r) { S.clientes = r.sort(function (a, b) { return String(a.nombre).localeCompare(String(b.nombre)); }); return S.clientes; });
  }
  function nomCliente(id) { var c = (S.clientes || []).filter(function (x) { return x.id === id; })[0]; return c ? c.nombre : ''; }

  // ---------- GPS / foto ----------
  function getPos() {
    return new Promise(function (res, rej) {
      if (!navigator.geolocation) return rej(new Error('Este celular no permite ubicación.'));
      navigator.geolocation.getCurrentPosition(function (p) { res({ lat: p.coords.latitude, lng: p.coords.longitude, prec: p.coords.accuracy }); }, function (e) {
        rej(new Error(e.code === 1 ? 'Permiso de ubicación denegado. Actívalo en los ajustes del navegador para poder registrar.' : 'No se pudo obtener tu ubicación. Activa el GPS e intenta de nuevo.'));
      }, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
    });
  }
  function comprimir(file, max) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.8).split(',')[1]);
      };
      img.onerror = function () { rej(new Error('No se pudo leer la foto')); }; img.src = url;
    });
  }

  // ---------- TURNO ----------
  function hm(t) { return String(t || '').slice(0, 5); }
  function fmtMin(m) { return m == null ? '—' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; }
  function vTurno() {
    return apiBatch([{ action: 'asistenciaList', desde: plus(-14), hasta: hoy() }, { action: 'list', entity: 'Ingresos', desde: hoy(), hasta: hoy() }]).then(function (a) {
      var r = a[0], ing = a[1], open = r.turno_abierto, total = ing.reduce(function (s, x) { return s + Number(x.valor || 0); }, 0);
      var abierto = open ? r.filas.filter(function (f) { return !f.hora_salida; })[0] : null;
      $('#view').innerHTML =
        '<div class="card hero"><div class="muted">Hola, ' + esc(S.user.nombre.split(' ')[0]) + '</div><h2><span class="dot' + (open ? ' on' : '') + '"></span>' + (open ? 'Turno en curso' : 'Sin turno abierto') + '</h2>' +
        '<p class="muted" style="margin:0 0 16px">' + (open && abierto ? 'Entraste a las ' + esc(hm(abierto.hora_entrada)) + '. Registra tu salida al terminar.' : 'Al registrar la entrada se toma tu foto y tu ubicación en ese momento. No hay seguimiento continuo.') + '</p>' +
        '<button class="btn big ' + (open ? 'out' : 'primary') + '" id="bTurno">' + (open ? 'Registrar salida' : 'Registrar entrada') + '</button></div>' +
        '<div class="kpis"><div class="kpi"><span>Servicios hoy</span><b>' + ing.length + '</b></div><div class="kpi"><span>Cobrado hoy</span><b>' + money(total) + '</b></div></div>' +
        '<button class="btn primary" id="bServ">✂ Registrar un servicio</button>' +
        '<div class="card"><b>Mis últimos turnos</b>' + (r.filas.length ? r.filas.slice(0, 8).map(function (f) {
          var bad = String(f.estado).indexOf('fuera') >= 0;
          return '<div class="row"><div>' + esc(f.fecha) + '<small>' + esc(hm(f.hora_entrada)) + ' → ' + (f.hora_salida ? esc(hm(f.hora_salida)) : 'en curso') + '</small></div><div class="r">' + fmtMin(f.minutos) + '<small><span class="tag ' + (bad ? 'bad' : f.estado === 'en_local' ? 'ok' : '') + '">' + esc(String(f.estado).replace(/_/g, ' ')) + '</span></small></div></div>';
        }).join('') : '<p class="muted">Aún no tienes turnos.</p>') + '</div>';
      $('#bTurno').onclick = function () { turnoSheet(open); };
      $('#bServ').onclick = function () { go('servicio'); };
    });
  }
  function turnoSheet(salida) {
    S.lock = true;
    hoja('<h2 style="margin:0">' + (salida ? 'Registrar salida' : 'Registrar entrada') + '</h2><p id="gS" class="muted">Obteniendo tu ubicación…</p>' +
      (salida ? '' : '<p class="muted">Cuando la ubicación esté lista, toma tu foto de ingreso.</p>') +
      '<input type="file" id="gF" accept="image/*" capture="user" class="hidden"><p class="err" id="gE"></p>' +
      '<button class="btn primary big" id="gP" disabled>' + (salida ? 'Confirmar salida' : '📸 Tomar foto y entrar') + '</button><button class="btn" id="gC">Cancelar</button>');
    var pos = null, busy = false; $('#gC').onclick = cerrar;
    getPos().then(function (p) { pos = p; $('#gS').textContent = 'Ubicación lista (±' + Math.round(p.prec) + ' m).'; $('#gP').disabled = false; })
      .catch(function (e) { $('#gS').textContent = ''; $('#gE').textContent = e.message; });
    function enviar(foto) {
      return api(salida ? 'checkOut' : 'checkIn', { lat: pos.lat, lng: pos.lng, prec: pos.prec, foto: foto }).then(function () { cerrar(); vib(); toast(salida ? 'Salida registrada ✔' : 'Entrada registrada ✔'); go('turno'); });
    }
    $('#gP').onclick = function () { if (salida) { $('#gP').disabled = true; enviar('').catch(function (e) { $('#gE').textContent = e.message; $('#gP').disabled = false; }); } else $('#gF').click(); };
    $('#gF').onchange = function () {
      var f = this.files[0]; if (!f || busy) return; busy = true; $('#gE').textContent = ''; $('#gS').textContent = 'Subiendo foto…'; $('#gP').disabled = true;
      comprimir(f, 1024).then(function (b64) { return api('subirFoto', { data: b64, mime: 'image/jpeg', etiqueta: 'entrada' }); })
        .then(function (r) { return enviar(r.id); })
        .catch(function (e) { busy = false; $('#gS').textContent = ''; $('#gE').textContent = e.message; $('#gP').disabled = false; });
    };
  }

  // ---------- SERVICIO ----------
  function vServicio() {
    var pf = S.prefill || {}; S.prefill = null;
    return Promise.all([clientes(), api('list', { entity: 'Ingresos', desde: hoy(), hasta: hoy() })]).then(function (a) {
      var cl = a[0], hechos = a[1];
      var sel = pf.servicio || 'Corte', precio = pf.valor != null ? pf.valor : (SERV.filter(function (s) { return s[0] === sel; })[0] || [0, 0])[1];
      $('#view').innerHTML =
        '<div class="card" style="display:grid;gap:14px"><label>¿Qué hiciste?</label>' + chips('cS', SERV.map(function (s) { return s[0]; }), sel) +
        '<label>Valor cobrado<input id="sV" class="big-in" inputmode="numeric" placeholder="0" value="' + (precio || '') + '"></label>' +
        '<label>Método de pago</label>' + chips('cM', METODOS, 'efectivo') +
        '<label>Cliente (opcional)<select id="sC"><option value="">— Sin cliente —</option>' + cl.map(function (c) { return '<option value="' + esc(c.id) + '"' + (pf.cliente_id === c.id ? ' selected' : '') + '>' + esc(c.nombre) + '</option>'; }).join('') + '</select></label>' +
        '<p class="err" id="sE"></p><button class="btn primary big" id="sOk">Guardar servicio</button></div>' +
        '<div class="card"><b>Registrados hoy (' + hechos.length + ')</b>' + (hechos.length ? hechos.map(function (x) {
          return '<div class="row"><div>' + esc(x.concepto) + '<small>' + esc(x.metodo) + (x.cliente_id ? ' · ' + esc(nomCliente(x.cliente_id)) : '') + '</small></div><div class="r"><b>' + money(x.valor) + '</b></div></div>';
        }).join('') : '<p class="muted">Aún no registras servicios hoy.</p>') + '</div>';
      chipsOn('cS', function (v) { var p = (SERV.filter(function (s) { return s[0] === v; })[0] || [0, 0])[1]; if (p) $('#sV').value = p; else { $('#sV').value = ''; $('#sV').focus(); } });
      chipsOn('cM');
      $('#sOk').onclick = function () {
        var val = Number(String($('#sV').value).replace(/[^0-9]/g, ''));
        if (!val) { $('#sE').textContent = 'Escribe el valor cobrado.'; return; }
        var b = $('#sOk'); b.disabled = true; $('#sE').textContent = '';
        api('save', { entity: 'Ingresos', data: { fecha: hoy(), tipo: 'servicio', concepto: chipVal('cS'), valor: val, metodo: chipVal('cM'), cliente_id: $('#sC').value } })
          .then(function () { vib(); toast('Servicio guardado ✔ ' + money(val)); go('servicio'); })
          .catch(function (e) { $('#sE').textContent = e.message; b.disabled = false; });
      };
    });
  }

  // ---------- CITAS ----------
  var EST = { programada: 'w', atendida: 'ok', cancelada: 'bad', no_asistio: 'bad' };
  function vCitas() {
    return Promise.all([clientes(), api('list', { entity: 'Citas', desde: plus(-1), hasta: plus(60) })]).then(function (a) {
      var rows = a[1].sort(function (x, y) { return (x.fecha + x.hora).localeCompare(y.fecha + y.hora); });
      var dias = {}; rows.forEach(function (r) { (dias[r.fecha] = dias[r.fecha] || []).push(r); });
      var h = '';
      Object.keys(dias).forEach(function (d) {
        h += '<div class="card"><b>' + (d === hoy() ? 'Hoy' : d === plus(1) ? 'Mañana' : esc(d)) + '</b>' + dias[d].map(function (c) {
          return '<div class="row" data-id="' + esc(c.id) + '" style="cursor:pointer"><div><b>' + esc(hm(c.hora)) + '</b> ' + esc(nomCliente(c.cliente_id) || 'Sin cliente') + '<small>' + esc(c.servicio) + (c.valor ? ' · ' + money(c.valor) : '') + '</small></div><span class="tag ' + (EST[c.estado] || '') + '">' + esc(String(c.estado).replace('_', ' ')) + '</span></div>';
        }).join('') + '</div>';
      });
      $('#view').innerHTML = (h || '<div class="card c muted">No tienes citas próximas.<br>Toca ＋ para agendar una.</div>') + '<button class="fab" id="fab">＋</button>';
      $('#fab').onclick = function () { citaForm(null); };
      document.querySelectorAll('.row[data-id]').forEach(function (el) { el.onclick = function () { citaForm(rows.filter(function (r) { return r.id === el.dataset.id; })[0]); }; });
      S.citasCache = rows;
    });
  }
  function citaForm(c, pre) {
    pre = pre || {}; var nuevo = !c; c = c || { fecha: pre.fecha || hoy(), hora: '', cliente_id: pre.cliente_id || '', servicio: 'Corte', valor: 25000, estado: 'programada', notas: '' };
    hoja('<h2 style="margin:0">' + (nuevo ? 'Nueva cita' : 'Cita') + '</h2>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label>Fecha<input type="date" id="cF" value="' + esc(c.fecha) + '"></label><label>Hora<input type="time" id="cH" value="' + esc(hm(c.hora)) + '"></label></div>' +
      '<label>Cliente<select id="cC"><option value="">— Selecciona —</option>' + (S.clientes || []).map(function (x) { return '<option value="' + esc(x.id) + '"' + (c.cliente_id === x.id ? ' selected' : '') + '>' + esc(x.nombre) + '</option>'; }).join('') + '</select></label>' +
      '<label>Servicio</label>' + chips('cSv', SERV.slice(0, 6).map(function (s) { return s[0]; }), c.servicio) +
      '<label>Valor<input id="cV" inputmode="numeric" value="' + esc(c.valor) + '"></label>' +
      (nuevo ? '' : '<label>Estado</label>' + chips('cE', ['programada', 'atendida', 'cancelada', 'no_asistio'], c.estado)) +
      '<p class="err" id="cEr"></p><button class="btn primary big" id="cOk">' + (nuevo ? 'Agendar' : 'Guardar') + '</button>' +
      (nuevo ? '' : '<button class="btn" id="cCobrar">💰 Atendida y cobrar</button>') + '<button class="btn" id="cX">Cerrar</button>');
    chipsOn('cSv', function (v) { var p = (SERV.filter(function (s) { return s[0] === v; })[0] || [0, 0])[1]; if (p) $('#cV').value = p; });
    if (!nuevo) chipsOn('cE');
    $('#cX').onclick = cerrar;
    function datos(estado) { return { fecha: $('#cF').value, hora: $('#cH').value, cliente_id: $('#cC').value, servicio: chipVal('cSv'), valor: Number($('#cV').value) || 0, estado: estado, notas: c.notas || '' }; }
    function guardar(estado, despues) {
      var d = datos(estado); if (!d.fecha || !d.hora || !d.cliente_id) { $('#cEr').textContent = 'Fecha, hora y cliente son obligatorios.'; return; }
      if (!nuevo) d.id = c.id;
      $('#cOk').disabled = true;
      api('save', { entity: 'Citas', data: d }).then(function () { cerrar(); vib(); toast(nuevo ? 'Cita agendada ✔' : 'Cita actualizada ✔'); despues ? despues(d) : go('citas'); })
        .catch(function (e) { $('#cEr').textContent = e.message; $('#cOk').disabled = false; });
    }
    $('#cOk').onclick = function () { guardar(nuevo ? 'programada' : chipVal('cE')); };
    if (!nuevo) $('#cCobrar').onclick = function () { guardar('atendida', function (d) { S.prefill = { servicio: d.servicio, valor: d.valor, cliente_id: d.cliente_id }; go('servicio'); }); };
  }

  // ---------- CLIENTES ----------
  function vClientes() {
    return clientes(true).then(function (cl) {
      $('#view').innerHTML = '<input class="search" id="q" type="search" placeholder="🔍 Buscar cliente…"><div class="card" id="lst"></div><button class="fab" id="fab">＋</button>';
      function pintar() {
        var q = $('#q').value.toLowerCase(), f = cl.filter(function (c) { return !q || (c.nombre + ' ' + c.telefono).toLowerCase().indexOf(q) >= 0; });
        $('#lst').innerHTML = f.length ? f.map(function (c) { return '<div class="row" data-id="' + esc(c.id) + '" style="cursor:pointer"><div><b>' + esc(c.nombre) + '</b><small>' + esc(c.telefono || 'sin teléfono') + '</small></div><span class="muted">›</span></div>'; }).join('') : '<p class="muted c">Sin clientes. Toca ＋ para agregar.</p>';
        document.querySelectorAll('#lst .row').forEach(function (el) { el.onclick = function () { clienteSheet(cl.filter(function (c) { return c.id === el.dataset.id; })[0]); }; });
      }
      $('#q').oninput = pintar; pintar();
      $('#fab').onclick = function () { clienteForm(); };
    });
  }
  function clienteSheet(c) {
    var tel = String(c.telefono || '').replace(/\D/g, ''), wa = tel.length === 10 ? '57' + tel : tel;
    hoja('<h2 style="margin:0">' + esc(c.nombre) + '</h2><p class="muted" style="margin:0">' + esc(c.telefono || 'sin teléfono') + (c.notas ? ' · ' + esc(c.notas) : '') + '</p>' +
      (tel ? '<a class="btn" style="text-align:center;text-decoration:none" href="tel:' + esc(tel) + '">📞 Llamar</a><a class="btn" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/' + esc(wa) + '">💬 WhatsApp</a>' : '') +
      '<button class="btn primary" id="kC">📅 Agendar cita</button><button class="btn primary" id="kS">✂ Registrar servicio</button><button class="btn" id="kX">Cerrar</button>');
    $('#kX').onclick = cerrar;
    $('#kC').onclick = function () { citaForm(null, { cliente_id: c.id }); };
    $('#kS').onclick = function () { cerrar(); S.prefill = { cliente_id: c.id }; go('servicio'); };
  }
  function clienteForm() {
    hoja('<h2 style="margin:0">Nuevo cliente</h2><label>Nombre<input id="nN" autocomplete="off" autocapitalize="words"></label><label>Teléfono / WhatsApp<input id="nT" inputmode="tel"></label><label>Notas (ej: degradado bajo)<input id="nO"></label>' +
      '<p class="err" id="nE"></p><button class="btn primary big" id="nOk">Guardar cliente</button><button class="btn" id="nX">Cancelar</button>');
    $('#nX').onclick = cerrar; setTimeout(function () { $('#nN').focus(); }, 100);
    $('#nOk').onclick = function () {
      var n = $('#nN').value.trim(); if (n.length < 2) { $('#nE').textContent = 'Escribe el nombre.'; return; }
      $('#nOk').disabled = true;
      api('save', { entity: 'Clientes', data: { nombre: n, telefono: $('#nT').value.replace(/[\s\-()]/g, ''), notas: $('#nO').value } })
        .then(function () { S.clientes = null; cerrar(); vib(); toast('Cliente guardado ✔'); go('clientes'); })
        .catch(function (e) { $('#nE').textContent = e.message; $('#nOk').disabled = false; });
    };
  }

  // ---------- PERFIL ----------
  function vPerfil() {
    return api('miPerfil').then(function (p) {
      S.perfil = p;
      $('#view').innerHTML = '<div class="card"><div class="row"><div><small>Nombre</small>' + esc(p.nombre) + '</div></div><div class="row"><div><small>Cédula</small>' + esc(p.documento) + '</div></div><div class="row"><div><small>Teléfono</small>' + esc(p.telefono) + '</div></div><div class="row"><div><small>Silla</small>' + esc(p.silla || '—') + '</div></div>' +
        '<p class="muted" style="font-size:12px">Consentimiento aceptado: ' + esc(p.consentimiento_en || '—') + '</p></div>' +
        '<button class="btn" id="pE">Editar mis datos</button><button class="btn" id="pC">Cambiar contraseña</button><button class="btn out" id="pO">Cerrar sesión</button>';
      $('#pE').onclick = function () { perfilForm(false); };
      $('#pC').onclick = claveForm;
      $('#pO').onclick = function () { $('#btnOut').click(); };
    });
  }
  function perfilForm(forced) {
    S.lock = forced;
    api('miPerfil').then(function (p) {
      hoja('<h2 style="margin:0">' + (forced ? 'Completa tu perfil' : 'Mis datos') + '</h2>' + (forced ? '<p class="muted" style="margin:0">Necesitamos tus datos para registrar tu turno.</p>' : '') +
        '<label>Nombre completo<input id="fN" value="' + esc(p.nombre === 'PRUEBA' ? '' : p.nombre) + '" autocomplete="name"></label>' +
        '<label>Cédula<input id="fD" inputmode="numeric" value="' + esc(p.documento) + '"></label><label>Teléfono<input id="fT" inputmode="tel" value="' + esc(p.telefono) + '" autocomplete="tel"></label>' +
        (p.perfil_completo ? '' : '<div class="legal">' + esc(CONSENT) + '</div><label class="chk"><input type="checkbox" id="fA"> Leí y acepto el tratamiento de mis datos, mi foto y mi ubicación al registrar entrada y salida.</label>') +
        '<p class="err" id="fE"></p><button class="btn primary big" id="fS">Guardar</button>' + (forced ? '' : '<button class="btn" id="fC">Cerrar</button>'));
      if (!forced) $('#fC').onclick = cerrar;
      $('#fS').onclick = function () {
        api('guardarPerfil', { nombre: $('#fN').value, documento: $('#fD').value, telefono: $('#fT').value, acepta: $('#fA') ? $('#fA').checked : true })
          .then(function () { S.lock = false; S.user.nombre = $('#fN').value.trim(); S.user.perfil_completo = true; guardar(); cerrar(); toast('Perfil guardado ✔'); go(S.tab); })
          .catch(function (e) { $('#fE').textContent = e.message; });
      };
    }).catch(function (e) { toast(e.message, true); });
  }
  function claveForm() {
    hoja('<h2 style="margin:0">Cambiar contraseña</h2><label>Actual<input id="kA" type="password" autocomplete="current-password"></label><label>Nueva (mín. 8, letras y números)<input id="kN" type="password" autocomplete="new-password"></label><p class="err" id="kE"></p><button class="btn primary big" id="kOk">Guardar</button><button class="btn" id="kX">Cancelar</button>');
    $('#kX').onclick = cerrar;
    $('#kOk').onclick = function () { api('cambiarClave', { actual: $('#kA').value, nueva: $('#kN').value }).then(function () { cerrar(); toast('Contraseña actualizada ✔'); }).catch(function (e) { $('#kE').textContent = e.message; }); };
  }

  // ---------- Inicio ----------
  try {
    var s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.t && s.u && s.u.rol === 'barbero') { S.token = s.t; S.user = s.u; boot(); } else mostrar('login');
  } catch (e) { mostrar('login'); }
})();
