/* Garage Barbería 2 - front. Habla con Apps Script (window.API_URL). Sin claves en el código. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var S = { token: null, user: null, schema: null, cache: {}, tab: 'Resumen', mes: new Date().toISOString().slice(0, 7), fotos: {} };
  var LABELS = { Resumen: 'Resumen', Ingresos: 'Ingresos', Gastos: 'Gastos y costos', Clientes: 'Clientes', Citas: 'Citas', Barberos: 'Barberos', Cortes: 'Cortes', Usuarios: 'Usuarios' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var money = function (n) { return '$' + Math.round(Number(n) || 0).toLocaleString('es-CO'); };
  function toast(m, bad) { var t = $('#toast'); t.textContent = m; t.className = 'toast' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast hidden'; }, 3500); }

  function api(action, p) {
    var body = Object.assign({ action: action, token: S.token }, p || {});
    return fetch(window.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) { if (j.code === 'NO_SESSION') { logoutLocal(); } var e = new Error(j.error || 'Error'); e.code = j.code; throw e; }
        return j.data;
      });
  }

  // ---------- Sesión ----------
  function saveSession() { localStorage.setItem('gb2', JSON.stringify({ t: S.token, u: S.user })); }
  function logoutLocal() { S.token = null; S.user = null; localStorage.removeItem('gb2'); show('login'); }
  function show(v) { $('#login').classList.toggle('hidden', v !== 'login'); $('#app').classList.toggle('hidden', v !== 'app'); }

  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); var b = $('#lBtn'); b.disabled = true; $('#lErr').textContent = '';
    fetch(window.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'login', usuario: $('#lUser').value, clave: $('#lPass').value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.ok) throw new Error(j.error);
        S.token = j.data.token; S.user = j.data.user; saveSession(); $('#lPass').value = ''; boot();
      })
      .catch(function (err) { $('#lErr').textContent = err.message || 'No se pudo conectar'; })
      .then(function () { b.disabled = false; });
  });
  $('#btnOut').onclick = function () { api('logout').catch(function () { }).then(logoutLocal); };
  $('#btnPass').onclick = function () { passModal(false); };

  function boot() {
    show('app'); $('#who').textContent = S.user.nombre + ' · ' + S.user.rol;
    api('schema').then(function (sc) {
      S.schema = sc; buildNav(); go(S.tab);
      if (S.user.debe_cambiar) passModal(true);
    }).catch(function (e) { toast(e.message, true); });
  }

  function buildNav() {
    var tabs = ['Resumen', 'Ingresos', 'Gastos', 'Clientes', 'Citas', 'Barberos', 'Cortes'];
    if (S.user.rol === 'admin') tabs.push('Usuarios');
    var n = $('#nav'); n.innerHTML = '';
    tabs.forEach(function (t) { var b = document.createElement('button'); b.textContent = LABELS[t]; b.dataset.t = t; b.onclick = function () { go(t); }; n.appendChild(b); });
  }
  function go(t) {
    S.tab = t;
    document.querySelectorAll('#nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
    var v = $('#view'); v.innerHTML = '<p class="empty">Cargando…</p>';
    var f = t === 'Resumen' ? vResumen : t === 'Cortes' ? vCortes : t === 'Usuarios' ? vUsuarios : function () { return vLista(t); };
    Promise.resolve(f()).catch(function (e) { v.innerHTML = '<p class="empty err">' + esc(e.message) + '</p>'; });
  }

  // ---------- Modal ----------
  function modal(html) { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; }
  $('#modal').addEventListener('mousedown', function (e) { if (e.target.id === 'modal' && !S.lockModal) closeModal(); });

  function passModal(forced) {
    S.lockModal = forced;
    modal('<h2>' + (forced ? 'Cambia tu contraseña' : 'Cambiar contraseña') + '</h2>' +
      (forced ? '<p class="muted">Es tu primer ingreso: define una contraseña personal (mínimo 8 caracteres, letras y números).</p>' : '') +
      '<label>Contraseña actual<input id="pA" type="password" autocomplete="current-password"></label>' +
      '<label>Nueva contraseña<input id="pN" type="password" autocomplete="new-password"></label>' +
      '<p class="err" id="pE"></p><div class="acts">' + (forced ? '' : '<button class="btn" id="pC">Cancelar</button>') + '<button class="btn primary" id="pOk">Guardar</button></div>');
    if (!forced) $('#pC').onclick = closeModal;
    $('#pOk').onclick = function () {
      api('cambiarClave', { actual: $('#pA').value, nueva: $('#pN').value }).then(function () {
        S.lockModal = false; S.user.debe_cambiar = false; saveSession(); closeModal(); toast('Contraseña actualizada');
      }).catch(function (e) { $('#pE').textContent = e.message; });
    };
  }

  // ---------- Referencias y fotos ----------
  function refName(ent, id) {
    var rows = S.cache[ent] || []; for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i].nombre;
    return id || '';
  }
  function loadRefs(names) {
    return Promise.all(names.map(function (n) { return api('list', { entity: n }).then(function (r) { S.cache[n] = r; }); }));
  }
  function fotoImg(id, cls) {
    if (!id) return '';
    var uid = 'f' + Math.random().toString(36).slice(2);
    setTimeout(function () {
      var el = document.getElementById(uid); if (!el) return;
      (S.fotos[id] ? Promise.resolve(S.fotos[id]) : api('foto', { id: id }).then(function (d) { return (S.fotos[id] = 'data:' + d.mime + ';base64,' + d.data); }))
        .then(function (src) { el.src = src; el.onclick = function () { modal('<img class="thumb lg" src="' + src + '"><div class="acts"><button class="btn" id="xz">Cerrar</button></div>'); $('#xz').onclick = closeModal; }; })
        .catch(function () { el.alt = 'sin foto'; });
    }, 0);
    return '<img id="' + uid + '" class="' + (cls || 'thumb') + '" alt="">';
  }
  function compress(file, max) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        res(c.toDataURL('image/jpeg', 0.8).split(',')[1]);
      };
      img.onerror = function () { rej(new Error('No se pudo leer la imagen')); }; img.src = url;
    });
  }

  // ---------- Lista + formulario genérico ----------
  var SHOW = {
    Barberos: ['foto', 'nombre', 'modalidad', 'valor', 'silla', 'estado'],
    Clientes: ['foto', 'nombre', 'telefono', 'barbero_id'],
    Citas: ['fecha', 'hora', 'cliente_id', 'barbero_id', 'servicio', 'valor', 'estado'],
    Ingresos: ['fecha', 'tipo', 'barbero_id', 'concepto', 'valor', 'metodo', 'comprobante'],
    Gastos: ['fecha', 'clase', 'categoria', 'concepto', 'valor', 'aprobacion', 'soporte']
  };
  var HEAD = { barbero_id: 'Barbero', cliente_id: 'Cliente', metodo: 'Método', telefono: 'Teléfono', aprobacion: 'Aprobación', foto: '', comprobante: 'Comp.', soporte: 'Soporte' };
  var hd = function (k) { return k in HEAD ? HEAD[k] : k.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }); };

  function cell(ent, r, k) {
    var def = S.schema.entities[ent].cols.filter(function (c) { return c.k === k; })[0], v = r[k];
    if (k === 'aprobacion') return '<span class="tag ' + (v === 'aprobado' ? 'ok' : v === 'pendiente' ? 'warn' : 'bad') + '">' + esc(v) + '</span>';
    if (def && def.t === 'foto') return fotoImg(v);
    if (def && def.t.indexOf('ref:') === 0) return esc(refName(def.t.slice(4), v));
    if (k === 'valor') return (ent === 'Barberos' && r.modalidad === 'porcentaje') ? esc(v) + ' %' : money(v);
    if (k === 'estado') return '<span class="tag ' + (v === 'activo' || v === 'atendida' ? 'ok' : v === 'inactivo' || v === 'cancelada' || v === 'no_asistio' ? 'bad' : '') + '">' + esc(v) + '</span>';
    return esc(v);
  }

  function vLista(ent) {
    var def = S.schema.entities[ent], canW = def.write.indexOf(S.user.rol) >= 0, hasDate = !!def.dateKey;
    var refs = [];
    def.cols.forEach(function (c) { if (c.t.indexOf('ref:') === 0) refs.push(c.t.slice(4)); });
    var q = hasDate ? { entity: ent, desde: S.mes + '-01', hasta: S.mes + '-31' } : { entity: ent };
    return Promise.all([loadRefs(refs), api('list', q)]).then(function (a) {
      var rows = a[1], cols = SHOW[ent], v = $('#view');
      var tot = hasDate && (ent === 'Ingresos' || ent === 'Gastos') ? rows.filter(function (r) { return ent === 'Ingresos' || r.aprobacion !== 'rechazado'; }).reduce(function (s, r) { return s + Number(r.valor || 0); }, 0) : null;
      v.innerHTML = '<div class="bar">' + (hasDate ? '<label>Mes<input type="month" id="fMes" value="' + S.mes + '"></label>' : '') +
        '<label style="flex:1;min-width:160px">Buscar<input id="fQ" placeholder="Escribe para filtrar…"></label><span class="sp"></span>' +
        (tot !== null ? '<div><div class="muted" style="font-size:12px">Total del mes</div><b>' + money(tot) + '</b></div>' : '') +
        (canW ? '<button class="btn primary" id="bNew">+ Nuevo</button>' : '') + '</div>' +
        '<div class="tblw"><table><thead><tr>' + cols.map(function (k) { return '<th>' + esc(hd(k)) + '</th>'; }).join('') + (ent === 'Gastos' ? '<th></th>' : '') + '</tr></thead><tbody id="tb"></tbody></table></div>' +
        (rows.length ? '' : '<p class="empty">Sin registros.</p>');
      var tb = $('#tb');
      rows.forEach(function (r) {
        var tr = document.createElement('tr'); tr.className = canW ? 'click' : ''; tr._t = JSON.stringify(r).toLowerCase() + cols.map(function (k) { return String(refName((def.cols.filter(function (c) { return c.k === k; })[0] || { t: '' }).t.slice(4), r[k])).toLowerCase(); }).join(' ');
        tr.innerHTML = cols.map(function (k) { return '<td>' + cell(ent, r, k) + '</td>'; }).join('') +
          (ent === 'Gastos' ? '<td>' + (r.aprobacion === 'pendiente' && (S.user.rol === 'admin' || S.user.rol === 'consulta') ? '<button class="btn ok sm" data-a="1">Aprobar</button> <button class="btn danger sm" data-a="0">Rechazar</button>' : '') + '</td>' : '');
        tr.addEventListener('click', function (e) {
          if (e.target.tagName === 'IMG') return;
          var a = e.target.dataset && e.target.dataset.a;
          if (a !== undefined) { e.stopPropagation(); api('aprobarGasto', { id: r.id, aprobar: a === '1' }).then(function () { toast(a === '1' ? 'Gasto aprobado' : 'Gasto rechazado'); go(ent); }).catch(function (er) { toast(er.message, true); }); return; }
          if (canW) form(ent, r, refs);
        });
        tb.appendChild(tr);
      });
      $('#fQ').oninput = function () { var t = this.value.toLowerCase(); Array.prototype.forEach.call(tb.children, function (tr) { tr.style.display = tr._t.indexOf(t) >= 0 ? '' : 'none'; }); };
      if (hasDate) $('#fMes').onchange = function () { if (this.value) { S.mes = this.value; go(ent); } };
      if (canW) $('#bNew').onclick = function () { form(ent, null, refs); };
    });
  }

  function form(ent, rec, refs) {
    var def = S.schema.entities[ent], d = rec || {}, today = new Date().toISOString().slice(0, 10);
    var html = '<h2>' + (rec ? 'Editar' : 'Nuevo') + ' · ' + esc(LABELS[ent]) + '</h2><div class="row2" id="fld">';
    def.cols.forEach(function (c) {
      var val = d[c.k] !== undefined ? d[c.k] : (c.t === 'date' && c.req ? today : '');
      var lab = esc(c.label || hd(c.k) || 'Foto') + (c.req ? ' *' : ''), inp;
      if (c.t === 'sel') inp = '<select data-k="' + c.k + '">' + (c.req ? '' : '<option value=""></option>') + c.o.map(function (o) { return '<option' + (o === val ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select>';
      else if (c.t.indexOf('ref:') === 0) inp = '<select data-k="' + c.k + '"><option value=""></option>' + (S.cache[c.t.slice(4)] || []).map(function (o) { return '<option value="' + esc(o.id) + '"' + (o.id === val ? ' selected' : '') + '>' + esc(o.nombre) + '</option>'; }).join('') + '</select>';
      else if (c.t === 'foto') inp = '<div><input type="file" accept="image/*" data-f="' + c.k + '"><input type="hidden" data-k="' + c.k + '" value="' + esc(val) + '"><div id="pv_' + c.k + '" style="margin-top:6px">' + fotoImg(val) + '</div></div>';
      else if (c.t === 'date') inp = '<input type="date" data-k="' + c.k + '" value="' + esc(val) + '">';
      else if (c.t === 'num') inp = '<input type="number" inputmode="decimal" step="any" min="0" data-k="' + c.k + '" value="' + esc(val) + '">';
      else inp = '<input data-k="' + c.k + '" value="' + esc(val) + '" maxlength="500">';
      html += '<label' + (c.t === 'foto' || c.k === 'notas' ? ' style="grid-column:1/-1"' : '') + '>' + lab + inp + '</label>';
    });
    html += '</div>';
    if (ent === 'Gastos') html += '<p class="muted" style="font-size:13px">Gastos de más de ' + money(S.schema.umbral) + ' (que no sean arriendo, servicios o trámites legales ni reparación urgente) quedan pendientes de aprobación, según la cláusula 4ª.</p>';
    html += '<p class="err" id="fE"></p><div class="acts">' + (rec && S.user.rol === 'admin' ? '<button class="btn danger" id="fDel">Anular</button>' : '') + '<button class="btn" id="fC">Cancelar</button><button class="btn primary" id="fS">Guardar</button></div>';
    modal(html);
    document.querySelectorAll('#fld input[data-f]').forEach(function (fi) {
      fi.onchange = function () {
        if (!fi.files[0]) return; var k = fi.dataset.f; $('#fE').textContent = 'Subiendo foto…';
        compress(fi.files[0], 1280).then(function (b64) { return api('subirFoto', { data: b64, mime: 'image/jpeg', etiqueta: ent + '_' + k }); })
          .then(function (r) { document.querySelector('[data-k="' + k + '"]').value = r.id; $('#pv_' + k).innerHTML = fotoImg(r.id); $('#fE').textContent = ''; })
          .catch(function (e) { $('#fE').textContent = e.message; });
      };
    });
    $('#fC').onclick = closeModal;
    if ($('#fDel')) $('#fDel').onclick = function () { if (confirm('¿Anular este registro? Quedará fuera de los totales.')) api('anular', { entity: ent, id: rec.id }).then(function () { closeModal(); toast('Registro anulado'); go(ent); }).catch(function (e) { $('#fE').textContent = e.message; }); };
    $('#fS').onclick = function () {
      var data = { id: rec ? rec.id : undefined }; document.querySelectorAll('#fld [data-k]').forEach(function (el) { data[el.dataset.k] = el.value; });
      var b = $('#fS'); b.disabled = true;
      api('save', { entity: ent, data: data }).then(function () { closeModal(); toast('Guardado'); go(ent); }).catch(function (e) { $('#fE').textContent = e.message; b.disabled = false; });
    };
  }

  // ---------- Resumen ----------
  function vResumen() {
    return api('resumen', { mes: S.mes }).then(function (r) {
      var v = $('#view'), mx = Math.max.apply(null, [1].concat(Object.keys(r.por_categoria).map(function (k) { return r.por_categoria[k]; })));
      var cls = r.utilidad >= 0 ? 'pos' : 'neg';
      v.innerHTML = '<div class="bar"><label>Mes<input type="month" id="rMes" value="' + r.mes + '"></label><span class="sp"></span>' +
        (S.user.rol === 'admin' ? '<button class="btn primary" id="rCerrar">Cerrar corte del mes</button>' : '') + '</div>' +
        '<div class="grid"><div class="card kpi"><div class="l">Ingresos</div><div class="n">' + money(r.ingresos) + '</div></div>' +
        '<div class="card kpi"><div class="l">Gastos y costos</div><div class="n">' + money(r.gastos) + '</div></div>' +
        '<div class="card kpi"><div class="l">Utilidad neta</div><div class="n ' + cls + '">' + money(r.utilidad) + '</div></div>' +
        '<div class="card kpi"><div class="l">Parte de cada socio (50%)</div><div class="n">' + (r.utilidad >= 0 ? money(r.parte_gestora) : '−' + money(r.faltante_por_socio) + ' <span class="muted" style="font-size:12px">(faltante por socio)</span>') + '</div></div></div>' +
        '<p class="muted">Corte debe presentarse a más tardar el <b>' + esc(r.fecha_limite_corte) + '</b> y la utilidad pagarse el <b>' + esc(r.fecha_limite_pago) + '</b>. <span style="font-size:12px">' + esc(r.nota) + '</span></p>' +
        (r.gastos_pendientes.length ? '<h3>Gastos pendientes de aprobación (' + r.gastos_pendientes.length + ')</h3><div class="tblw"><table><tbody>' + r.gastos_pendientes.map(function (g) { return '<tr><td>' + esc(g.fecha) + '</td><td>' + esc(g.concepto) + '</td><td>' + money(g.valor) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '') +
        '<h3>Canon de silla del mes</h3>' + (r.canon.length ? '<div class="tblw"><table><thead><tr><th>Barbero</th><th>Silla</th><th>Esperado</th><th>Pagado</th><th>Pendiente</th></tr></thead><tbody>' + r.canon.map(function (c) { return '<tr><td>' + esc(c.nombre) + '</td><td>' + esc(c.silla) + '</td><td>' + money(c.esperado) + '</td><td>' + money(c.pagado) + '</td><td>' + (c.pendiente ? '<span class="tag warn">' + money(c.pendiente) + '</span>' : '<span class="tag ok">al día</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted">No hay barberos activos con modalidad canon.</p>') +
        '<h3>Gastos por categoría</h3><div class="bars">' + (Object.keys(r.por_categoria).map(function (k) { return '<div class="b"><span>' + esc(k) + '</span><div class="t"><i style="width:' + Math.round(r.por_categoria[k] / mx * 100) + '%"></i></div><span>' + money(r.por_categoria[k]) + '</span></div>'; }).join('') || '<p class="muted">Sin gastos aprobados.</p>') + '</div>';
      $('#rMes').onchange = function () { if (this.value) { S.mes = this.value; go('Resumen'); } };
      if ($('#rCerrar')) $('#rCerrar').onclick = function () { if (confirm('¿Cerrar el corte de ' + r.mes + '? Quedará registrado con utilidad ' + money(r.utilidad) + '.')) api('cerrarCorte', { mes: r.mes }).then(function () { toast('Corte cerrado'); go('Cortes'); }).catch(function (e) { toast(e.message, true); }); };
    });
  }

  function vCortes() {
    return api('cortes').then(function (rows) {
      var v = $('#view'); rows.sort(function (a, b) { return String(b.mes).localeCompare(String(a.mes)); });
      v.innerHTML = '<h2>Cortes mensuales</h2><div class="tblw"><table><thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Utilidad</th><th>c/socio</th><th>Pagar antes de</th><th>Estado</th><th></th></tr></thead><tbody>' +
        rows.map(function (r) { return '<tr><td>' + esc(r.mes) + '</td><td>' + money(r.ingresos) + '</td><td>' + money(r.gastos) + '</td><td>' + money(r.utilidad) + '</td><td>' + (r.utilidad >= 0 ? money(r.parte_gestora) : '−' + money(r.faltante_por_socio)) + '</td><td>' + esc(r.fecha_limite_pago) + '</td><td><span class="tag ' + (r.estado === 'pagado' ? 'ok' : 'warn') + '">' + esc(r.estado) + (r.fecha_pago ? ' ' + esc(r.fecha_pago) : '') + '</span></td><td>' + (r.estado !== 'pagado' && S.user.rol === 'admin' ? '<button class="btn ok sm" data-m="' + esc(r.mes) + '">Marcar pagado</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' + (rows.length ? '' : '<p class="empty">Aún no hay cortes cerrados.</p>');
      v.querySelectorAll('[data-m]').forEach(function (b) { b.onclick = function () { api('pagarCorte', { mes: b.dataset.m }).then(function () { toast('Corte marcado como pagado'); go('Cortes'); }).catch(function (e) { toast(e.message, true); }); }; });
    });
  }

  // ---------- Usuarios (admin) ----------
  function vUsuarios() {
    return api('usuarios').then(function (rows) {
      var v = $('#view');
      v.innerHTML = '<div class="bar"><h2 style="margin:0">Usuarios</h2><span class="sp"></span><button class="btn primary" id="uNew">+ Nuevo usuario</button></div><div class="tblw"><table><thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Último ingreso</th><th>Estado</th><th></th></tr></thead><tbody>' +
        rows.map(function (u) { return '<tr><td>' + esc(u.usuario) + '</td><td>' + esc(u.nombre) + '</td><td>' + esc(u.rol) + '</td><td>' + esc(u.ultimo_login) + '</td><td><span class="tag ' + (u.activo === 'SI' ? 'ok' : 'bad') + '">' + (u.activo === 'SI' ? 'activo' : 'inactivo') + '</span></td><td><button class="btn sm" data-r="' + esc(u.usuario) + '">Restablecer clave</button> ' + (u.usuario !== S.user.usuario ? '<button class="btn sm ' + (u.activo === 'SI' ? 'danger' : 'ok') + '" data-s="' + esc(u.usuario) + '" data-v="' + (u.activo === 'SI' ? 0 : 1) + '">' + (u.activo === 'SI' ? 'Desactivar' : 'Activar') + '</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<p class="muted" style="margin-top:12px">Roles: <b>admin</b> (todo), <b>operador</b> (registra ingresos, gastos, clientes y citas), <b>consulta</b> (solo ve; puede aprobar gastos grandes — pensado para el partícipe).</p>';
      $('#uNew').onclick = function () {
        modal('<h2>Nuevo usuario</h2><label>Usuario<input id="nU" autocapitalize="none"></label><label>Nombre<input id="nN"></label><label>Rol<select id="nR"><option>operador</option><option>consulta</option><option>admin</option></select></label><label>Contraseña inicial<input id="nP" type="text" autocomplete="off"></label><p class="muted" style="font-size:13px">Tendrá que cambiarla en su primer ingreso.</p><p class="err" id="nE"></p><div class="acts"><button class="btn" id="nC">Cancelar</button><button class="btn primary" id="nS">Crear</button></div>');
        $('#nC').onclick = closeModal;
        $('#nS').onclick = function () { api('crearUsuario', { usuario: $('#nU').value, nombre: $('#nN').value, rol: $('#nR').value, clave: $('#nP').value }).then(function () { closeModal(); toast('Usuario creado'); go('Usuarios'); }).catch(function (e) { $('#nE').textContent = e.message; }); };
      };
      v.querySelectorAll('[data-r]').forEach(function (b) { b.onclick = function () {
        modal('<h2>Restablecer clave de ' + esc(b.dataset.r) + '</h2><label>Nueva contraseña temporal<input id="rP" type="text" autocomplete="off"></label><p class="err" id="rE"></p><div class="acts"><button class="btn" id="rC">Cancelar</button><button class="btn primary" id="rS">Guardar</button></div>');
        $('#rC').onclick = closeModal;
        $('#rS').onclick = function () { api('resetClave', { usuario: b.dataset.r, clave: $('#rP').value }).then(function () { closeModal(); toast('Clave restablecida'); }).catch(function (e) { $('#rE').textContent = e.message; }); };
      }; });
      v.querySelectorAll('[data-s]').forEach(function (b) { b.onclick = function () { api('estadoUsuario', { usuario: b.dataset.s, activo: b.dataset.v === '1' }).then(function () { go('Usuarios'); }).catch(function (e) { toast(e.message, true); }); }; });
    });
  }

  // ---------- Inicio ----------
  try { var s = JSON.parse(localStorage.getItem('gb2') || 'null'); if (s && s.t) { S.token = s.t; S.user = s.u; boot(); } else show('login'); } catch (e) { show('login'); }
})();
