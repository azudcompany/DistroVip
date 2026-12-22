/* Panel de gestión de DISTROVIP.
   Maqueta: usa la base que corre adentro del navegador (motor/), con datos de muestra.
   Roles: admin ve todo; pedidos ve solo la lista de pedidos de su sucursal y cambia estados. */
(async function(){
  const A = window.DVAuth, I = window.PI || {}, LOGO = window.PLOGO || '';
  const $ = (s, r=document) => r.querySelector(s);
  const app = $('#admin');

  /* ---------- Formatos ---------- */
  const ARS = new Intl.NumberFormat('es-AR', { style:'currency', currency:'ARS', maximumFractionDigits:0 });
  const money = n => ARS.format(Math.round(+n || 0)).replace(/\s/g, ' ');
  const num = n => (Math.round((+n || 0) * 100) / 100).toLocaleString('es-AR');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const sod = (d=new Date()) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
  const isToday = iso => sod(new Date(iso)).getTime() === sod().getTime();
  const hhmm = iso => new Date(iso).toLocaleTimeString('es-AR', { hour:'2-digit', minute:'2-digit', hour12:false });
  const dshort = iso => new Date(iso).toLocaleDateString('es-AR', { day:'numeric', month:'short' }).replace('.', '');
  const when = iso => isToday(iso) ? `Hoy, ${hhmm(iso)}` : `${dshort(iso)}, ${hhmm(iso)}`;
  const dlong = d => d.toLocaleDateString('es-AR', { weekday:'long', day:'numeric', month:'long' });
  const ymd = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
  const UNID = { kg:['kg','kg'], unidad:['unidad','unidades'], bandeja:['bandeja','bandejas'], cajon:['caja','cajas'], bolsa:['bolsa','bolsas'] };
  const qty = (q, u) => `${num(q)} ${(UNID[u] || [u, u])[+q === 1 ? 0 : 1]}`;
  const ST = {
    pendiente:   { label:'Pendiente', next:'preparacion', nextLabel:'Empezar preparación' },
    preparacion: { label:'En preparación', next:'listo', nextLabel:'Marcar como listo', prev:'pendiente' },
    listo:       { label:'Listo', next:'entregado', nextLabel:'Marcar como entregado', prev:'preparacion' },
    entregado:   { label:'Entregado' },
    cancelado:   { label:'Cancelado' },
    retenido:    { label:'Retenido' },
  };
  const ACTIVOS = ['pendiente', 'preparacion', 'listo'];
  const stBadge = s => `<span class="st st-${s}">${esc((ST[s] || {label:s}).label)}</span>`;
  const ERR = {
    falta_precio:'Falta el precio: poné el total cotizado o el precio de cada producto.',
    sin_items:'Agregá al menos un producto.', cantidad_invalida:'Revisá las cantidades.',
    cliente_inexistente:'Elegí un cliente.', no_se_puede_modificar:'Ese pedido ya no se puede modificar.', venta_pago_mixto:'Esta venta se cobró con dos medios (parte y parte): para cambiarla, eliminala y cargala de nuevo.', pedido_inexistente:'No se encontró el pedido.', falta_motivo:'Escribí el motivo.', no_esta_retenido:'Ese pedido ya no está retenido.',
    ya_tiene_saldo_inicial:'Este cliente ya tiene saldo inicial cargado.', importe_invalido:'Revisá el importe.',
    dia_cerrado:'Ese día ya cerró: para cambiarlo hay que desbloquear con el PIN de los dueños.',
    es_de_pedido:'Eso viene de un pedido: se corrige desde el pedido (Modificar entrega).', movimiento_inexistente:'Ese movimiento ya no existe.', sentido_invalido:'Elegí si el ajuste es a favor o en contra del cliente.',
  };
  const errText = e => {
    if (!e) return 'No se pudo completar.';
    if (typeof e === 'string') return ERR[e] || e;
    const m = e.message || e.error_description || e.error || '';
    if (/failed to fetch|network/i.test(m)) return 'Sin conexión con el servidor. Revisá internet.';
    if (/duplicate key.*whatsapp/i.test(m)) return 'Ya hay un cliente con ese WhatsApp.';
    return ERR[m] || m || 'No se pudo completar.';
  };

  /* ---------- Sesión ---------- */
  const ses = await A.requirePanel();
  if (!ses) return;
    const sb = A.client, MOTOR = window.DVMotor;
  const ROL = ses.profile.role, ADMIN = ROL === 'admin';
  const ME = ses.profile.full_name || ses.user.usuario;

  /* ---------- Estado ---------- */
  const ui = {
    sec: ADMIN ? 'resumen' : 'pedidos', overlay: null, busy: false,
    f: { estado:'activos', rango:'7', q:'' }, fc: { q:'' }, fpr: { q:'', rubro:'', cambios:{} }, desp: null, finf: ymd(new Date()), fstock: ymd(new Date()), fcaja: ymd(new Date()), fpagos: ymd(new Date()), cajaForm: null, cajaAnular: null,
    cobro: { lineas: [], cliente: '', comprador: '', medio: 'efectivo', paga: '', q: '', ultimo: null },
  };
  const D = { pedidos:[], clientes:[], saldos:{}, stock:[], stockDia:[], productos:[], config:null, numeros:[], perfiles:[], informe:null, pin:null, pinRegistro:[] };

  /* ---------- Datos ---------- */
  async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
  /* Descarga del informe del día, la planilla diaria, las planillas de transferencias, cheques y retenciones, o la caja */
  async function descargarPDF(el, tipo) {
    return busy(el, async () => {
      if (!window.InformePDF) throw new Error('No se pudo cargar el generador del PDF. Recargá la página.');
      const enInforme = ui.sec === 'informe' && D.informe;
      const enPagos = (ui.sec === 'transf' || ui.sec === 'cheques' || ui.sec === 'echeqs') && D.pagosDia;
      if (tipo !== 'stock' && !(tipo === 'caja' && D.caja) && !enPagos && !D.informe) throw new Error('El informe todavía se está cargando.');
      const fecha = tipo === 'stock' ? ui.fstock : enPagos ? D.pagosDia.fecha : tipo === 'caja' && !enInforme ? D.caja.fecha : D.informe.fecha;
      const opt = { R: enPagos ? { fecha, pagos: D.pagosDia.pagos, peds: [], items: [], dia: [] } : D.informe, estados: ST, quien: ME, logo: window.DV_LOGO.claro, tipo };
      if (tipo === 'caja') opt.R = { fecha, caja: enInforme ? D.informe.caja : D.caja, peds: [], items: [], pagos: [], dia: [] };
      if (tipo === 'stock') opt.R = { fecha: ui.fstock, stock: (D.stockAl || []).map(s => ({ ...s, descripcion: D.productos.find(x => x.id === s.producto_id)?.descripcion || '' })), peds: [], items: [], pagos: [], dia: [] };
      const blob = tipo === 'planilla' ? await InformePDF.planilla(opt) : await InformePDF.generar(opt);
      const nombre = { informe: 'Informe DISTROVIP', planilla: 'Planilla diaria DISTROVIP', transferencias: 'Transferencias y depositos DISTROVIP', cheques: 'Cheques DISTROVIP', echeqs: 'E-cheqs DISTROVIP', retenciones: 'Retenciones DISTROVIP', stock: 'Stock DISTROVIP', caja: 'Caja en efectivo DISTROVIP' }[tipo];
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `${nombre} ${fecha}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast(`${nombre.replace(' DISTROVIP', '')} descargado en PDF`);
    });
  }
  async function rpc(fn, args) { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; }

  /* ---------- Sucursales ---------- */
  const SUCS = [['godoy-cruz', 'Godoy Cruz', 'Rodríguez Peña 1264, Godoy Cruz'], ['las-heras', 'Las Heras', 'Julio A. Roca 2100, Las Heras'], ['maipu', 'Maipú', 'Rodríguez Peña 4904, Maipú']];
  const sucDe = id => { const s = SUCS.find(x => x[0] === id); return s ? { id, nombre: s[1], dir: s[2] } : { id: 'todas', nombre: 'Las tres sucursales', dir: 'Godoy Cruz · Las Heras · Maipú' }; };
  const SUC = () => MOTOR.sucursal, sucNom = () => sucDe(SUC()).nombre;
  function barraSuc() {
    const fija = ses.profile.suc, global = ['clientes', 'precios', 'config'].includes(ui.sec);
    return `<div class="dv-barra">${fija ? `<span class="dv-suc-fija">Sucursal <b>${esc(sucNom())}</b></span>` : global ? '<span class="dv-suc-fija">Igual para las tres sucursales</span>'
      : `<div class="dv-suc" role="group" aria-label="Sucursal">${[['todas', 'Las tres'], ...SUCS].map(([v, l]) => `<button data-act="suc" data-v="${v}" aria-pressed="${SUC() === v}">${l}</button>`).join('')}</div>`}
      <span class="dv-muestra">Maqueta con datos de muestra</span></div>`;
  }
  /* Con "Las tres" se mira todo junto; para cargar algo hay que decir en qué local pasó */
  const pideSuc = que => { if (SUC() !== 'todas') return false; ui.sucPara = que; renderSuc(); return true; };
  function renderSuc() {
    let box = document.getElementById('suc-capa');
    if (!box) { box = document.createElement('div'); box.id = 'suc-capa'; document.body.appendChild(box); }
    box.innerHTML = !ui.sucPara ? '' : `<div class="scrim" data-act="suc-cancelar"></div><div class="modal pin-modal" role="dialog" aria-modal="true" aria-label="Elegí la sucursal">
      <span class="eyebrow">Sucursal</span><h2>¿En qué local?</h2><div class="dv-elegir">${SUCS.map(([v, l, d]) => `<button class="btn" data-act="suc-elegir" data-v="${v}"><b>${l}</b><small>${esc(d)}</small></button>`).join('')}</div>
      <div class="row"><button class="btn" data-act="suc-cancelar">Cancelar</button></div></div>`;
  }
  async function cambiarSuc(v) {
    MOTOR.sucursal = v; try { sessionStorage.setItem('dv-panel:suc', v); } catch (e) {}
    ui.overlay = null; ui.cajaForm = null; Object.assign(ui.cobro, { lineas: [], paga: '', ultimo: null });
    D.informe = D.pagosDia = D.caja = null; D.stockAl = null; await refrescar();
  }

  async function cargarPedidos() {
    const desde = new Date(sod()); desde.setDate(desde.getDate() - (ui.f.rango === 'todos' ? 3650 : (+ui.f.rango - 1)));
    D.pedidos = await q(sb.from('v_pedidos').select('*')
      .or(`estado.in.(pendiente,preparacion,listo,retenido),created_at.gte.${desde.toISOString()}`)
      .order('created_at', { ascending:false }).limit(800));
    D.pedidos.forEach(o => { o.detalle = String(o.detalle || '').replace(/(\d)\.(\d)/g, '$1,$2'); });
  }
  async function cargarClientes() {
    /* En Clientes y saldos: el cuadro de control del día y, si se eligió un día anterior, los saldos a ese día */
    const enSaldos = ADMIN && ui.sec === 'clientes', hoy = ymd(new Date()), f = ui.fc.fecha && ui.fc.fecha < hoy ? ui.fc.fecha : hoy;
    const [cs, ss, sd, ctl] = await Promise.all([
      q(sb.from('clientes').select('*').order('negocio')),
      ADMIN ? q(sb.from('v_saldos').select('*')) : Promise.resolve([]),
      enSaldos && f < hoy ? rpc('saldos_al', { p_fecha: f }) : Promise.resolve(null),
      enSaldos ? rpc('control_cuenta_corriente', { p_fecha: f }).catch(e => { console.warn('control', e); return null; }) : Promise.resolve(D.controlCC || null),
    ]);
    D.clientes = cs; D.saldos = Object.fromEntries(ss.map(s => [s.cliente_id, s]));
    if (enSaldos) { D.saldosDia = sd ? { fecha: f, s: Object.fromEntries(sd.map(s => [s.cliente_id, +s.saldo || 0])) } : null; D.controlCC = ctl; }
  }
  async function cargarStock() {
    const [st, dia, pr, al] = await Promise.all([
      q(sb.from('v_stock').select('*').order('nombre')),
      q(sb.from('v_stock_dia').select('*').eq('fecha', ymd(new Date()))),
      q(sb.from('productos').select('*, equivalencias(unidad, equivale)').order('nombre')),
      rpc('stock_al', { p_fecha: ui.fstock }),
    ]);
    D.stock = st; D.stockDia = dia; D.productos = pr; D.stockAl = al || [];
  }
  async function cargarConfig() {
    const [cfg, nums, perf] = await Promise.all([
      q(sb.from('configuracion').select('*').single()),
      q(sb.from('numeros_autorizados').select('*').order('created_at')),
      q(sb.from('profiles').select('*').order('created_at')),
    ]);
    D.config = cfg; D.numeros = nums; D.perfiles = perf;
    try { D.pinRegistro = await q(sb.from('pin_registro').select('*').order('created_at', { ascending:false }).limit(10)); } catch (e) { D.pinRegistro = []; }
    await cargarPin();
  }

  /* ---------- Días cerrados: lo de días anteriores (stock, caja y pedidos) es de solo lectura; la cuenta corriente se corrige sin PIN.
     Con el PIN de los dueños se desbloquea 15 minutos para este usuario. La base también lo controla. ---------- */
  async function cargarPin() {
    try {
      const p = await rpc('pin_estado');
      D.pin = { creado: !!p.creado, hasta: p.hasta ? Date.parse(p.hasta) : 0 };
    } catch (e) { console.warn('[pin]', e); D.pin = D.pin || { creado:false, hasta:0 }; }
  }
  const pinAbierto = () => !!(D.pin && D.pin.hasta > Date.now());
  const hoyY = () => ymd(new Date());
  const diaCerrado = f => !!f && f < hoyY() && !pinAbierto();
  const diaDe = iso => ymd(new Date(iso));
  const fCorta = f => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday:'long', day:'numeric', month:'long' });
  const IC_LOCK = '<svg class="lock-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
  const IC_LOCK_OPEN = '<svg class="lock-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7"/></svg>';
  /* Aviso de "día cerrado" para una sección (stock, caja) */
  function avisoDia(f, sujeto) {
    if (!diaCerrado(f)) return '';
    return `<div class="dia-aviso">${IC_LOCK}<span><b>Día cerrado.</b> ${esc(sujeto)} del ${esc(fCorta(f))} es solo lectura. Para corregir algo, un dueño lo desbloquea con el PIN.</span><button class="btn sm" data-act="pin-abrir">Desbloquear con PIN</button></div>`;
  }
  const pinPill = () => pinAbierto() ? `<div class="pin-pill" role="status">${IC_LOCK_OPEN}<span>Días anteriores <b>desbloqueados</b> hasta las ${hhmm(new Date(D.pin.hasta).toISOString())}</span><button class="btn sm" data-act="pin-bloquear">Bloquear ahora</button></div>` : '';
  async function pedirPin(motivo) {
    await cargarPin();
    if (pinAbierto()) { render(); toast('Ya está desbloqueado: repetí lo que querías hacer.'); return; }
    ui.pinCapa = { motivo }; renderPin();
  }
  function renderPin() {
    let box = document.getElementById('pin-capa');
    if (!box) { box = document.createElement('div'); box.id = 'pin-capa'; document.body.appendChild(box); }
    const P = ui.pinCapa;
    if (!P) { box.innerHTML = ''; return; }
    const sinPin = D.pin && !D.pin.creado;
    box.innerHTML = `<div class="scrim" data-act="pin-cancelar"></div><div class="modal pin-modal" role="dialog" aria-modal="true" aria-label="Desbloquear con PIN">
      <span class="eyebrow">${IC_LOCK} Días anteriores</span><h2>${sinPin ? 'Todavía no hay PIN' : 'Desbloquear con PIN'}</h2>
      ${sinPin ? `<p style="margin:0">Lo de días anteriores es solo lectura y todavía no se creó el PIN de los dueños. ${ADMIN ? 'Crealo en Configuración → PIN de los dueños.' : 'Pedile a un administrador que lo cree en Configuración.'}</p>`
        : `<p class="muted" style="margin:0">${esc(P.motivo || 'Lo de días anteriores es solo lectura.')} Con el PIN de los dueños queda desbloqueado 15 minutos en este usuario.</p>
        <form id="pin-form" onsubmit="return false"><div class="fld"><label for="pin-in">PIN</label><input id="pin-in" class="pin-in" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="8"></div></form>
        ${P.error ? `<div class="err-box">${esc(P.error)}</div>` : ''}`}
      <div class="row"><button class="btn" data-act="pin-cancelar">Cancelar</button>${sinPin ? (ADMIN ? '<button class="btn pri" data-act="pin-ir-config">Ir a Configuración</button>' : '') : '<button class="btn pri" data-act="pin-ok">Desbloquear</button>'}</div></div>`;
    setTimeout(() => $('#pin-in')?.focus(), 30);
  }
  setInterval(() => {
    if (D.pin && D.pin.hasta && D.pin.hasta <= Date.now()) { D.pin.hasta = 0; render(); toast('Los días anteriores se volvieron a bloquear.'); }
  }, 15000);
  async function cargarInforme() {
    const f = ui.finf, d0 = new Date(f + 'T00:00:00'), d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
    const [items, dia, pagos, peds, clis, stk, caja] = await Promise.all([
      q(sb.from('v_informe_items').select('*').eq('fecha', f).order('codigo')),
      q(sb.from('v_stock_dia').select('*').eq('fecha', f).order('nombre')),
      q(sb.from('cuenta_corriente').select('*, clientes(negocio)').eq('tipo', 'pago')
        .gte('created_at', d0.toISOString()).lt('created_at', d1.toISOString()).order('created_at')),
      q(sb.from('v_pedidos').select('*').gte('created_at', d0.toISOString()).lt('created_at', d1.toISOString()).order('created_at')),
      q(sb.from('clientes').select('id, negocio, condicion, plazo_dias')),
      q(sb.from('v_stock').select('*')),
      rpc('caja_dia', { p_fecha: f }),
    ]);
    peds.forEach(o => { o.detalle = String(o.detalle || '').replace(/(\d)\.(\d)/g, '$1,$2'); });
    D.informe = { fecha:f, items, dia, pagos, peds, clientes:clis, stock:stk, caja };
  }
  /* Transferencias, depósitos, cheques y e-cheqs del día (secciones propias, sin tener que bajar el PDF) */
  async function cargarPagosDia() {
    const f = ui.fpagos, d0 = new Date(f + 'T00:00:00'), d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
    const [pagos, rech] = await Promise.all([
      q(sb.from('cuenta_corriente').select('*, clientes(negocio)').eq('tipo', 'pago').gte('created_at', d0.toISOString()).lt('created_at', d1.toISOString()).order('created_at')),
      q(sb.from('cuenta_corriente').select('*, clientes(negocio)').eq('tipo', 'anulacion').ilike('nota', 'cheque rechazado%').gte('created_at', d0.toISOString()).lt('created_at', d1.toISOString()).order('created_at')),
    ]);
    D.pagosDia = { fecha: f, pagos, rech };
  }
  /* Caja en efectivo del día (en el informe para administradores; sección propia para el resto del equipo) */
  async function cargarCaja() { D.caja = await rpc('caja_dia', { p_fecha: ui.fcaja }); }
  async function recargarCaja() {
    if (ui.sec === 'informe' && D.informe) D.informe.caja = await rpc('caja_dia', { p_fecha: D.informe.fecha });
    else await cargarCaja();
    render();
  }
  async function cargarSeccion() {
    const s = ui.sec;
    if (s === 'resumen') { [, , , D.sucs] = await Promise.all([cargarPedidos(), cargarClientes(), cargarStock(), rpc('resumen_sucursales')]); }
    else if (s === 'precios') await cargarPrecios();
    else if (s === 'desposte') await Promise.all([cargarStock(), cargarDespostes()]);
    else if (s === 'pedidos') await cargarPedidos();
    else if (s === 'clientes') await cargarClientes();
    else if (s === 'stock') await cargarStock();
    else if (s === 'informe') await cargarInforme();
    else if (s === 'caja' && ADMIN) await Promise.all([cargarCaja(), D.clientes.length ? null : cargarClientes()]);
    else if ((s === 'transf' || s === 'cheques' || s === 'echeqs') && ADMIN) await cargarPagosDia();
    else if (s === 'cobro') await cargarCobro();
    else if (s === 'config') await cargarConfig();
  }
  async function refrescar(silencioso) {
    try { await cargarSeccion(); render(); }
    catch (e) { console.error(e); if (!silencioso) toast(errText(e), 'warn'); }
  }

  /* ---------- Toasts ---------- */
  function toast(msg, kind='ok') {
    const t = document.createElement('div'); t.className = 'toast ' + (kind === 'warn' ? 'warn' : '');
    t.innerHTML = `${kind === 'warn' ? (I.warn || '') : (I.ok || '')}<span>${esc(msg)}</span>`;
    const box = $('#toasts'); box.appendChild(t); while (box.children.length > 3) box.firstElementChild.remove();
    const life = kind === 'warn' ? 6000 : 3200; t.style.setProperty('--life', life + 'ms');
    setTimeout(() => t.remove(), life);
  }

  /* ---------- Vistas ---------- */
  const IC_CUCHI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5.5h15.5c1.4 0 2.5 1.1 2.5 2.5v5.5H9.5C5.900 13.500 3 10.600 3 7z"/><path d="M14 13.500V20h4v-6.500"/><path d="M17.500 9h.01"/></svg>';
  const NAV = ADMIN ? [
    ['Operación', [['resumen','Inicio',I.home], ['pedidos','Pedidos',I.orders], ['informe','Informe del día',I.list], ['cobro','Caja de cobro',I.cart], ['caja','Caja del día',I.store], ['transf','Transferencias',I.in], ['cheques','Cheques',I.list], ['echeqs','E-cheqs',I.list]]],
    ['Mercadería', [['stock','Stock',I.stock], ['desposte','Desposte',IC_CUCHI], ['precios','Lista de precios',I.tag]]],
    ['Clientes', [['clientes','Clientes y saldos',I.users]]],
    ['Ajustes', [['config','Configuración',I.adj]]],
  ] : [['Operación', [['pedidos','Pedidos',I.orders]]]];   // el perfil "pedidos" no ve la caja ni precios

  const head = (eyebrow, h1, p, actions='') => `<div class="main-head"><div><div class="mh-top"><span class="eyebrow">${esc(eyebrow)}</span></div><h1>${esc(h1)}</h1>${p ? `<p>${esc(p)}</p>` : ''}</div>${actions ? `<div class="mh-actions">${actions}</div>` : ''}</div>`;
  const empty = (t, s, ic=I.inbox) => `<div class="panel"><div class="empty">${ic || ''}<b>${esc(t)}</b><span>${esc(s)}</span></div></div>`;

  /* ---------- Las tres sucursales de un vistazo (Inicio, mirando "Las tres") ---------- */
  function sucsHTML() {
    const L = D.sucs || [];
    if (!ADMIN || SUC() !== 'todas' || !L.length) return '';
    const max = Math.max(...L.map(s => +s.ventas), 1);
    return `<div class="dv-sucs">${L.map(s => `<button class="kpi dv-sucu" data-act="suc" data-v="${s.id}"><span class="eyebrow">${esc(s.nombre)}</span><span class="v">${money(s.ventas)}</span>
      <span class="dv-bar"><i style="width:${(+s.ventas / max * 100).toFixed(1)}%"></i></span>
      <span class="s">${num(s.tickets)} ventas · ${num(s.kilos)} kg hoy</span><span class="s">Últimos 7 días: ${money(s.semana)}</span>
      <span class="s">${+s.bajos ? `<b class="money-neg">${num(s.bajos)} ${+s.bajos === 1 ? 'producto' : 'productos'} para reponer</b>` : 'Stock al día'}</span></button>`).join('')}</div>`;
  }

  /* ---------- Lista de precios: mostrador y mayorista, la misma en los tres locales ---------- */
  const RUBROS = ['Vacuno', 'Cerdo', 'Pollo', 'Embutidos', 'Fiambres', 'Quesos', 'Congelados', 'Almacén', 'Otros'];
  const rubros = () => RUBROS.filter(x => D.productos.some(p => p.activo && p.rubro === x));
  const prodDe = id => D.productos.find(p => p.id === id);
  const redondo = n => Math.round(n * 1000) / 1000;
  const pasoDe = l => l.unidad === 'kg' ? 0.1 : 1;
  function ponerPrecios() {
    const vv = clienteVarios(), may = ui.cobro.cliente && vv && ui.cobro.cliente !== vv.id;
    D.precios = Object.fromEntries(D.productos.filter(p => +p.precio > 0).map(p => [p.id, { precio: +(may ? p.precio_mayor || p.precio : p.precio) }]));
  }
  async function cargarPrecios() {
    const [pr, h] = await Promise.all([q(sb.from('productos').select('*').eq('activo', true).order('nombre')),
      q(sb.from('precios_historial').select('*, productos(nombre)').order('created_at', { ascending:false }).limit(12))]);
    D.listaPrecios = pr; D.histPrecios = h;
  }
  const cambiosPrecio = () => Object.keys(ui.fpr.cambios).length;
  function filasPrecios() {
    const f = ui.fpr, qs = normP(f.q);
    const L = (D.listaPrecios || []).filter(p => (!f.rubro || p.rubro === f.rubro) && (!qs || normP(p.nombre).includes(qs))).sort((a, b) => RUBROS.indexOf(a.rubro) - RUBROS.indexOf(b.rubro) || a.nombre.localeCompare(b.nombre, 'es'));
    if (!L.length) return '<tr><td colspan="4" class="muted">No hay productos con este filtro.</td></tr>';
    return L.map(p => {
      const c = f.cambios[p.id] || {}, uno = (k, t) => `<input type="number" min="0" step="10" inputmode="numeric" class="dv-precio${c[k] != null ? ' cambio' : ''}" data-precio="${k}" data-id="${p.id}" value="${esc(c[k] ?? +p[k])}" aria-label="Precio ${t} de ${esc(p.nombre)}">`;
      return `<tr><td class="who"><b>${esc(p.nombre)}</b><small>${esc(p.rubro)}</small></td><td>${p.unidad_base === 'kg' ? 'por kg' : 'por ' + esc((UNID[p.unidad_base] || [p.unidad_base])[0])}</td>
        <td class="r" data-l="Mostrador">${uno('precio', 'de mostrador')}</td><td class="r" data-l="Mayorista">${uno('precio_mayor', 'mayorista')}</td></tr>`; }).join('');
  }
  function cambioPrecio(el) {
    const p = (D.listaPrecios || []).find(x => x.id === el.dataset.id), k = el.dataset.precio, C = ui.fpr.cambios; if (!p) return;
    const v = el.value === '' ? null : +el.value, c = C[p.id] || {};
    if (v === null || v === +p[k]) delete c[k]; else c[k] = v;
    if (Object.keys(c).length) C[p.id] = c; else delete C[p.id];
    el.classList.toggle('cambio', c[k] != null); pieprecios();
  }
  function pieprecios() { const b = $('#pr-pie'), n = cambiosPrecio(); if (b) { b.hidden = !n; const t = b.querySelector('b'); if (t) t.textContent = n === 1 ? '1 producto con precio nuevo' : `${n} productos con precio nuevo`; } }
  function vPrecios() {
    const f = ui.fpr, n = cambiosPrecio();
    return head('Mercadería', 'Lista de precios', 'La usan la Caja de cobro y los pedidos. Los clientes registrados pagan el precio mayorista.',
        `<div class="dv-ajuste"><label for="pr-pct">Ajustar todo lo que se ve</label><input id="pr-pct" type="number" step="0.5" placeholder="%" inputmode="decimal"><button class="btn" data-act="precio-pct">Aplicar</button></div>`) + `
      <div class="filters" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><div class="search" style="flex:1;min-width:200px">${I.search || ''}<input placeholder="Buscar producto" value="${esc(f.q)}" data-in="pr-q"></div></div>
      <div class="pos-rubros" role="group" aria-label="Rubros">${['', ...RUBROS.filter(x => (D.listaPrecios || []).some(p => p.rubro === x))].map(x => `<button type="button" data-act="precio-rubro" data-v="${esc(x)}" aria-pressed="${f.rubro === x}">${x || 'Todos'}</button>`).join('')}</div>
      <div class="tbl-wrap"><table class="tbl dv-tprecios"><thead><tr><th>Producto</th><th>Se vende</th><th class="r">Mostrador ($)</th><th class="r">Mayorista ($)</th></tr></thead><tbody id="pr-filas">${D.listaPrecios ? filasPrecios() : '<tr><td>Cargando…</td></tr>'}</tbody></table></div>
      <div class="dv-pie" id="pr-pie" ${n ? '' : 'hidden'}><b>${n === 1 ? '1 producto con precio nuevo' : `${n} productos con precio nuevo`}</b><span><button class="btn" data-act="precio-descartar">Descartar</button><button class="btn pri" data-act="precio-guardar">Guardar precios</button></span></div>
      <div class="sec-card"><h3>Últimos cambios</h3>${(D.histPrecios || []).length ? `<ul class="cobros">${D.histPrecios.map(h => `<li><span><b>${esc(h.productos?.nombre || '')}</b><small>${h.lista === 'mayorista' ? 'Mayorista' : 'Mostrador'} · ${when(h.created_at)}${h.quien ? ' · ' + esc(h.quien) : ''}</small></span><span class="mono">${h.antes ? money(h.antes) + ' → ' : ''}<b>${money(h.ahora)}</b></span></li>`).join('')}</ul>` : '<p class="muted">Todavía no hay cambios.</p>'}</div>`;
  }

  /* ---------- Desposte: cuánto rinde cada media res y a cuánto queda el kilo ---------- */
  async function cargarDespostes() { D.despostes = await q(sb.from('despostes').select('*').order('created_at', { ascending:false }).limit(40)); }
  /* Rendimiento habitual de cada corte, sacado de los despostes ya cargados */
  function rendimiento() {
    const t = {}; let kg = 0;
    (D.despostes || []).forEach(d => { kg += +d.kg_entrada; d.detalle.forEach(x => { t[x.producto_id] = (t[x.producto_id] || 0) + +x.kg; }); });
    return kg ? Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / kg])) : {};
  }
  const pct = n => (Math.round(n * 1000) / 10).toLocaleString('es-AR') + ' %';
  function desposteCuentas(o) {
    const kg = +o.kg || 0, costo = +o.costo || 0, cortes = Object.entries(o.cortes || {}).filter(([, v]) => +v > 0);
    const sale = cortes.reduce((t, [, v]) => t + +v, 0), venta = cortes.reduce((t, [id, v]) => t + +v * (+prodDe(id)?.precio || 0), 0), gasto = kg * costo;
    return { kg, sale, venta, gasto, merma: kg ? kg - sale : 0, real: sale ? gasto / sale : 0 };
  }
  function desposteRes() {
    const c = desposteCuentas(ui.desp), ok = c.kg && c.sale;
    return [['Rinde', ok ? pct(c.sale / c.kg) : '—', ok ? `${num(c.sale)} kg de cortes` : 'Kilos que se venden'], ['Merma', ok ? num(c.merma) + ' kg' : '—', c.merma < 0 ? 'Hay más cortes que carne' : 'Hueso, grasa y recorte'],
      ['Costo real por kg', ok && c.gasto ? money(c.real) : '—', 'Lo pagado sobre lo que se vende'], ['Venta a mostrador', ok ? money(c.venta) : '—', ok && c.gasto ? `Deja ${money(c.venta - c.gasto)} sobre la compra` : 'Con la lista de precios']]
      .map(([t, v, s], i) => `<div class="kpi"><span class="eyebrow">${t}</span><span class="v${i === 1 && c.merma < 0 ? ' money-neg' : ''}">${v}</span><span class="s">${s}</span></div>`).join('');
  }
  function desposteCalc(el) {
    const o = ui.desp; if (!o) return;
    if (el.dataset.desp === 'corte') o.cortes[el.dataset.id] = el.value; else o[el.dataset.desp] = el.value;
    const b = $('#desp-res'); if (b) b.innerHTML = desposteRes();
  }
  function vDesposte() {
    const L = D.despostes || [], o = ui.desp, cortes = D.productos.filter(p => p.activo && p.rubro === 'Vacuno' && !/picada especial|milanesa/i.test(p.nombre));
    const cab = head('Mercadería', 'Desposte', 'Entra la media res, se cargan los cortes que salieron y queda el rinde, la merma y el costo real del kilo.',
      o ? '' : `<button class="btn pri" data-act="desp-nuevo">${I.plus || ''}Cargar desposte</button>`);
    const form = !o ? '' : `<form class="sec-card dv-desp" id="desp-form" onsubmit="return false"><div class="caja-h"><h3>Nuevo desposte en ${esc(sucNom())}</h3><button type="button" class="btn sm" data-act="desp-habitual">Completar con el rinde habitual</button></div>
      <div class="grid4"><div class="fld"><label for="ds-p">Pieza</label><select id="ds-p" data-desp="pieza">${['Media res', '2 medias reses', 'Rueda', 'Cuarto delantero', 'Cuarto trasero'].map(x => `<option ${o.pieza === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="fld"><label for="ds-f">Frigorífico</label><input id="ds-f" data-desp="prov" value="${esc(o.prov)}" placeholder="Quién la trajo"></div>
        <div class="fld"><label for="ds-k">Kilos que entraron</label><input id="ds-k" type="number" min="0" step="any" inputmode="decimal" data-desp="kg" value="${esc(o.kg)}"></div>
        <div class="fld"><label for="ds-c">Costo por kg ($)</label><input id="ds-c" type="number" min="0" step="10" inputmode="numeric" data-desp="costo" value="${esc(o.costo)}"></div></div>
      <span class="eyebrow">Kilos que salieron de cada corte</span>
      <div class="dv-cortes">${cortes.map(p => `<label><span>${esc(p.nombre)}</span><input type="number" min="0" step="any" inputmode="decimal" data-desp="corte" data-id="${p.id}" value="${esc(o.cortes[p.id] ?? '')}" placeholder="0"></label>`).join('')}</div>
      <div class="kpis" id="desp-res">${desposteRes()}</div>
      <div class="row"><button type="button" class="btn" data-act="desp-cancelar">Cancelar</button><button class="btn pri" data-act="desp-guardar">Guardar y sumar al stock</button></div></form>`;
    const T = L.reduce((t, d) => { t.e += +d.kg_entrada; t.s += +d.kg_cortes; t.g += d.kg_entrada * d.costo_kg; return t; }, { e: 0, s: 0, g: 0 });
    return cab + form + (L.length ? `<div class="kpis"><div class="kpi"><span class="eyebrow">Carne despostada</span><span class="v">${num(Math.round(T.e))} kg</span><span class="s">${L.length} ${L.length === 1 ? 'desposte' : 'despostes'} · ${esc(sucNom())}</span></div>
        <div class="kpi"><span class="eyebrow">Rinde promedio</span><span class="v">${pct(T.s / T.e)}</span><span class="s">${num(Math.round(T.s))} kg vendibles</span></div>
        <div class="kpi"><span class="eyebrow">Costo pagado</span><span class="v">${money(T.g / T.e)}</span><span class="s">por kg en gancho</span></div>
        <div class="kpi"><span class="eyebrow">Costo real</span><span class="v">${money(T.g / T.s)}</span><span class="s">por kg vendible</span></div></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pieza</th><th>Cuándo</th><th>Sucursal</th><th class="r">Entró</th><th class="r">Cortes</th><th class="r">Rinde</th><th class="r">Costo real / kg</th></tr></thead><tbody>${L.map(d => `<tr><td class="who"><b>${esc(d.pieza)}</b><small>${esc(d.proveedor || 'Sin frigorífico')}</small></td>
        <td class="tab">${when(d.created_at)}</td><td>${esc(sucDe(d.suc).nombre)}</td><td class="r mono">${num(d.kg_entrada)} kg</td><td class="r mono">${num(d.kg_cortes)} kg</td><td class="r mono">${pct(d.kg_cortes / d.kg_entrada)}</td><td class="r mono"><b>${money(d.kg_entrada * d.costo_kg / d.kg_cortes)}</b></td></tr>`).join('')}</tbody></table></div>`
      : empty('Todavía no hay despostes', 'Cargá el primero con "Cargar desposte".', I.box));
  }
  function vResumen() {
    const hoy = D.pedidos.filter(o => isToday(o.created_at) && o.estado !== 'cancelado');
    const total = hoy.reduce((s, o) => s + +o.total, 0);
    const cuenta = s => D.pedidos.filter(o => o.estado === s).length;
    const entregadosHoy = D.pedidos.filter(o => o.estado === 'entregado' && o.entregado_at && isToday(o.entregado_at)).length;
    const ret = cuenta('retenido');
    const activos = new Set(D.clientes.filter(c => c.activo).map(c => c.id));   // los desactivados no cuentan
    const venc = Object.values(D.saldos).filter(s => activos.has(s.cliente_id) && +s.vencido > 0);
    const alertas = D.stock.filter(s => s.nivel !== 'ok');
    const pipe = [['pendiente', cuenta('pendiente'), 'ahora'], ['preparacion', cuenta('preparacion'), 'ahora'], ['listo', cuenta('listo'), 'ahora'], ['entregado', entregadosHoy, 'hoy']];
    const pipeTot = pipe.reduce((s, p) => s + p[1], 0) || 1;
    const recientes = [...D.pedidos.filter(o => ACTIVOS.includes(o.estado) || o.estado === 'retenido'), ...D.pedidos.filter(o => o.estado === 'entregado' && !o.es_varios)].slice(0, 7);
    return head(dlong(new Date()), 'Resumen del día', sucNom() + ': lo que se vendió hoy y qué falta preparar.',
        `<button class="btn" data-act="sec" data-v="informe">${I.list || ''}Informe del día</button>${ADMIN ? `<button class="btn pri" data-act="nuevo-pedido">${I.plus || ''}Cargar pedido</button>` : ''}`) + `
      <div class="kpis">
        <div class="kpi"><span class="eyebrow">Ventas de hoy</span><span class="v">${hoy.length}</span><span class="s">${hoy.filter(o => o.es_varios).length} en el mostrador, ${hoy.filter(o => !o.es_varios).length} de mayoristas</span></div>
        <div class="kpi"><span class="eyebrow">Vendido hoy</span><span class="v">${money(total)}</span><span class="s">Promedio ${money(hoy.length ? total / hoy.length : 0)}</span></div>
        <div class="kpi"><span class="eyebrow">Retenidos por crédito</span><span class="v" style="color:${ret ? 'var(--danger)' : 'inherit'}">${ret}</span><span class="s">Esperan autorización</span></div>
        <div class="kpi"><span class="eyebrow">Clientes con vencido</span><span class="v" style="color:${venc.length ? 'var(--st-pend)' : 'inherit'}">${venc.length}</span><span class="s">${money(venc.reduce((s, x) => s + +x.vencido, 0))} vencidos</span></div>
      </div>
      ${sucsHTML()}
      <div class="pipeline">${pipe.map(([s, n, l]) => `<button class="pipe" data-act="filtro-estado" data-v="${s}"><div class="top">${stBadge(s)}<span class="lbl">${l}</span></div><span class="n">${n}</span><div class="bar"><i style="width:${n / pipeTot * 100}%"></i></div></button>`).join('')}</div>
      <div class="dv-dos">
        <div class="sec-card"><h3>Pedidos de clientes</h3>${recientes.length ? `<div class="tbl-wrap"><table class="tbl"><tbody>${recientes.map(filaPedido).join('')}</tbody></table></div>` : '<p class="muted">Todavía no hay pedidos.</p>'}</div>
        <div class="sec-card"><h3>Alertas de stock</h3>${alertas.length ? `<div class="tbl-wrap"><table class="tbl"><tbody>${alertas.slice(0, 8).map(s => `<tr><td class="who"><b>${esc(s.nombre)}</b><small>${s.nivel === 'agotado' ? 'Agotado' : 'Bajo el mínimo'}</small></td><td class="r mono">${qty(s.stock, s.unidad_base)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin alertas.</p>'}</div>
      </div>`;
  }

  /* "Ventas varias" es un cliente más (gente que no está registrada): va primero en la lista y es de contado */
  const clienteVarios = () => D.clientes.find(c => c.es_varios);
  const registrados = activos => D.clientes.filter(c => !c.es_varios && (activos == null || !!c.activo === activos));
  const clientesLista = activos => D.clientes.filter(c => activos == null || !!c.activo === activos).sort((a, b) => (b.es_varios ? 1 : 0) - (a.es_varios ? 1 : 0));
  const nomPedido = o => o.es_varios ? 'Venta varia' + (o.comprador ? ' · ' + o.comprador : '') : o.negocio;

  function filaPedido(o) {
    return `<tr class="click" data-act="abrir-pedido" data-id="${o.id}" tabindex="0">
      <td style="width:100px"><span class="oid">${esc(o.codigo)}</span></td>
      <td class="who"><b>${esc(nomPedido(o))}</b><small>${esc(o.detalle || '')}</small></td>
      <td class="tab" style="width:110px">${when(o.created_at)}</td>
      ${ADMIN ? `<td class="r mono" style="width:120px">${money(o.total)}</td>` : ''}
      <td style="width:170px">${stBadge(o.estado)}</td></tr>`;
  }

  function vPedidos() {
    const f = ui.f, qs = f.q.trim().toLowerCase();
    let list = D.pedidos.filter(o => f.estado === 'activos' ? ACTIVOS.includes(o.estado) || o.estado === 'retenido'
      : f.estado === 'todos' ? true : o.estado === f.estado);
    if (qs) list = list.filter(o => (o.codigo + ' ' + nomPedido(o) + ' ' + (o.contacto || '') + ' ' + (o.detalle || '')).toLowerCase().includes(qs));
    const opts = [['activos','En curso'], ['pendiente','Pendientes'], ['preparacion','En preparación'], ['listo','Listos'], ['retenido','Retenidos'], ['entregado','Entregados'], ['cancelado','Cancelados'], ['todos','Todos']];
    return head('Operación', 'Pedidos', ADMIN ? 'Los de mayoristas y clientes, de que se cargan hasta que se entregan.' : 'Cambiá el estado a medida que se preparan y entregan.',
        ADMIN ? `<button class="btn pri" data-act="nuevo-pedido">${I.plus || ''}Cargar pedido</button>` : '') + `
      <div class="filters" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <div class="search" style="flex:1;min-width:200px">${I.search || ''}<input id="f-q" placeholder="Buscar por cliente, código o producto" value="${esc(f.q)}" data-in="f-q"></div>
        <select class="sel" data-in="f-estado">${opts.map(([v, l]) => `<option value="${v}" ${f.estado === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select class="sel" data-in="f-rango">${[['1','Hoy'], ['7','Últimos 7 días'], ['30','Últimos 30 días'], ['todos','Todo']].map(([v, l]) => `<option value="${v}" ${f.rango === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      ${(() => {
        /* Las ventas varias quedan cobradas y entregadas al cargarlas: en "En curso" no aparecen, así que se avisa dónde están */
        const n = f.estado === 'activos' ? D.pedidos.filter(o => o.es_varios && o.estado === 'entregado' && isToday(o.created_at)).length : 0;
        return n ? `<p class="muted" style="margin:-4px 0 12px;font-size:13.5px">Hoy hay ${n} ${n === 1 ? 'venta varia' : 'ventas varias'}: quedan entregadas apenas se cargan. <button class="link" data-act="ver-varias">Verlas o modificarlas</button></p>` : '';
      })()}
      ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Código</th><th>Cliente</th><th>Cuándo</th>${ADMIN ? '<th class="r">Total</th>' : ''}<th>Estado</th></tr></thead><tbody>${list.map(filaPedido).join('')}</tbody></table></div>`
        : empty('No hay pedidos con este filtro', 'Cambiá el estado o el período.', I.orders)}`;
  }

  /* Excel (.xlsx) armado acá mismo, sin librerías: una hoja, números con formato de pesos y fechas reales */
  function xlsxBlob(filas, anchos, hoja, colsPesos) {
    const xe = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    const col = n => { let r = ''; n++; while (n) { const m = (n - 1) % 26; r = String.fromCharCode(65 + m) + r; n = Math.floor((n - 1) / 26); } return r; };
    const celdas = filas.map((fila, r) => `<row r="${r + 1}">` + fila.map((x, k) => {
      const ref = col(k) + (r + 1), o = x && typeof x === 'object' && !(x instanceof Date) ? x : { v: x }, v = o.v;
      if (v === null || v === undefined || v === '') return '';
      if (v instanceof Date) return `<c r="${ref}" s="1"><v>${v.getTime() / 864e5 + 25569}</v></c>`;
      if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${o.b ? 4 : colsPesos.includes(k) ? 2 : 0}"><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"${o.b ? ' s="3"' : ''}><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
    }).join('') + '</row>').join('');
    const archivos = {
      '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xe(hoja.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;$&quot;#,##0.00;-&quot;$&quot;#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs></styleSheet>',
      'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${anchos.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${celdas}</sheetData></worksheet>`,
    };
    // ZIP sin compresión (método 0) con CRC32
    const enc = new TextEncoder(), T = xlsxBlob.crc || (xlsxBlob.crc = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }));
    const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    const partes = [], central = []; let off = 0;
    const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
    for (const [nombre, txt] of Object.entries(archivos)) {
      const nb = enc.encode(nombre), d = enc.encode(txt), cr = crc32(d);
      const loc = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(cr), ...u32(d.length), ...u32(d.length), ...u16(nb.length), ...u16(0), ...nb]);
      partes.push(loc, d);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(cr), ...u32(d.length), ...u32(d.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...nb]));
      off += loc.length + d.length;
    }
    const tamC = central.reduce((t, x) => t + x.length, 0), n = central.length;
    const fin = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(n), ...u16(n), ...u32(tamC), ...u32(off), ...u16(0)]);
    return new Blob([...partes, ...central, fin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  /* Cuadro de control del día, como en el Excel de los dueños: inicio + venta − cobranza ± ajustes = cierre, y si da igual al listado */
  function controlCCHTML(k, inact) {
    if (!k) return '';
    const dmy = f => new Date(f + 'T12:00:00').toLocaleDateString('es-AR');
    const ayer = ymd(new Date(new Date(k.fecha + 'T12:00:00').getTime() - 864e5));
    const dif = +k.diferencia || 0;
    const filas = [
      [`Saldo al inicio <small>cierre del ${dmy(ayer)}</small>`, money(k.inicio)],
      ['+ Venta en cuenta corriente', money(k.venta)],
      ['− Cobranza en cuenta corriente', money(k.cobranza)],
      ...(+k.anulaciones ? [['± Anulaciones', money(k.anulaciones), 'anulaciones']] : []),
      ...(+k.ajustes ? [['± Ajustes', money(k.ajustes), 'ajustes']] : []),
    ];
    const lupa = t => `<button class="cc-lupa" data-act="cc-ver" data-tipo="${t}" data-fecha="${k.fecha}" title="Ver cuáles son" aria-label="Ver el detalle"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>`;
    const det = t => { const x = D.ccDet; if (!x || x.tipo !== t || x.fecha !== k.fecha) return '';
      if (!x.rows) return '<div class="cc-det"><p class="muted">Cargando…</p></div>';
      if (!x.rows.length) return '<div class="cc-det"><p class="muted">No hay movimientos de ese tipo ese día.</p></div>';
      const quien = m => m.origen === 'agente' ? 'WhatsApp' + (m.cargado_por_tel ? ' · ' + m.cargado_por_tel : '') : (D.perfiles || []).find(p => p.id === m.hecho_por)?.full_name || (m.origen === 'sistema' ? 'Sistema' : 'Panel');
      const tipoTxt = m => m.tipo === 'saldo_inicial' ? (+m.importe < 0 ? 'Saldo inicial a favor' : 'Saldo inicial') : m.tipo === 'ajuste' ? 'Ajuste a favor' : /^ajuste/i.test(m.nota || '') ? 'Ajuste en contra' : /^cheque rechazado/i.test(m.nota || '') ? 'Cheque rechazado' : 'Anulación';
      const signo = m => m.tipo === 'ajuste' ? -Math.abs(+m.importe) : +m.importe;
      return `<div class="cc-det"><ul class="cc-det-l">${x.rows.map(m => `<li><span><button class="lnk" data-act="abrir-cliente" data-id="${m.cliente_id}"><b>${esc(m.clientes?.negocio || '')}</b></button><small>${tipoTxt(m)} · ${hhmm(m.created_at)} · ${esc(quien(m))}${m.nota && !/^saldo al empezar/i.test(m.nota) ? ' · ' + esc(m.nota) : ''}</small></span><b class="mono">${signo(m) < 0 ? '− ' : '+ '}${money(Math.abs(signo(m)))}</b></li>`).join('')}</ul><p class="muted" style="font-size:12px;margin:6px 0 0">Tocá el nombre para abrir la cuenta del cliente. «+» suma a lo que deben, «−» resta.</p></div>`; };
    return `<section class="cc-control" aria-label="Control del día">
      <div class="cc-control-h"><b>Control del ${dmy(k.fecha)}</b><small>El cierre del día anterior es el inicio de este día. No incluye Ventas varias (es de contado).</small></div>
      <div class="cc-filas">${filas.map(([l, v, t]) => `<div class="cc-fila"><span>${l}${t ? ' ' + lupa(t) : ''}</span><b class="mono">${v}</b></div>${t ? det(t) : ''}`).join('')}
        <div class="cc-fila tot"><span>= Saldo al cierre del ${dmy(k.fecha)}</span><b class="mono">${money(k.final)}</b></div>
        <div class="cc-fila"><span>Listado de saldos <small>lo que suman los clientes${Math.abs(inact || 0) >= 1 ? ` (incluye ${money(inact)} de clientes desactivados)` : ''}</small></span><b class="mono">${money(k.listado)}</b></div></div>
      ${Math.abs(dif) < 1 ? `<p class="cc-ok">✓ Cierra: el saldo al cierre da igual que el listado.</p>`
        : `<p class="cc-mal">⚠️ No cierra por <b>${money(dif)}</b>. Se cambió algo de un día anterior o hay un error en una carga o una cobranza: conviene revisarlo.</p>`}
    </section>`;
  }

  function vClientes() {
    const qs = ui.fc.q.trim().toLowerCase();
    const inactivos = clientesLista(false);
    let list = clientesLista(true);
    if (qs) list = list.filter(c => (c.negocio + ' ' + c.contacto + ' ' + (c.whatsapp || '') + ' ' + (c.alias || []).join(' ')).toLowerCase().includes(qs));
    // Un día anterior: solo los saldos de ese día (estadística), sin cuentas corrientes ni descargas
    const hoy = ymd(new Date()), sd = ui.fc.fecha && ui.fc.fecha < hoy && D.saldosDia && D.saldosDia.fecha === ui.fc.fecha ? D.saldosDia : null;
    if (sd) {
      list = list.filter(c => !c.created_at || ymd(c.created_at) <= sd.fecha);
      const tS = list.reduce((t, c) => t + (c.es_varios ? 0 : sd.s[c.id] || 0), 0), fd = new Date(sd.fecha + 'T12:00:00').toLocaleDateString('es-AR');
      return head('Clientes', 'Clientes y saldos', `Saldos al cierre del ${fd}. Es solo para consultar.`,
          `<button class="btn pri" data-act="fc-hoy">Volver a hoy</button>`) + `
        <div class="filters" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px"><div class="search" style="flex:1;min-width:200px">${I.search || ''}<input placeholder="Buscar cliente" value="${esc(ui.fc.q)}" data-in="fc-q"></div>
          <div class="fld fc-fecha"><label for="fc-fecha">Saldos al</label><input id="fc-fecha" type="date" class="sel" value="${esc(sd.fecha)}" max="${hoy}" data-in="fc-fecha"></div></div>
        <div class="dia-aviso">${IC_LOCK}<span><b>${esc(fCorta(sd.fecha))}.</b> Saldo de cada cliente al terminar ese día. Es una estadística: no se abren las cuentas corrientes ni se descarga nada.</span></div>
        ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Cliente</th><th>WhatsApp</th><th class="r">Saldo al ${fd}</th></tr></thead><tbody>${list.map(c =>
          `<tr><td class="who"><b>${esc(c.negocio)}</b><small>${c.es_varios ? 'Gente que no es cliente registrado · de contado' : esc(c.contacto || '')}</small></td>
            <td class="mono">${esc(c.whatsapp || '—')}</td><td class="r mono">${money(sd.s[c.id] || 0)}</td></tr>`).join('')}</tbody>
          <tfoot><tr class="tot"><td class="who"><b>Total</b><small>${list.length} ${list.length === 1 ? 'cliente' : 'clientes'}</small></td><td></td><td class="r mono"><b>${money(tS)}</b></td></tr></tfoot></table></div>`
          : empty('No hay clientes con este filtro', 'Cambiá la búsqueda.', I.users)}
        ${controlCCHTML(D.controlCC, inactivos.reduce((t, c) => t + (c.es_varios ? 0 : sd.s[c.id] || 0), 0))}`;
    }
    const tot = list.reduce((t, c) => { if (c.es_varios) return t; const s = D.saldos[c.id] || {}; t.saldo += +s.saldo || 0; t.vencido += +s.vencido || 0; return t; }, { saldo:0, vencido:0 });
    return head('Clientes', 'Clientes y saldos', 'Cada cliente con su WhatsApp, saldo y vencido. Con el ojito ves su cuenta corriente.',
        `<button class="btn" data-act="pdf-resumen">${I.in || ''}Descargar PDF</button><button class="btn pri" data-act="nuevo-cliente">${I.plus || ''}Nuevo cliente</button>`) + `
      <div class="filters" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px"><div class="search" style="flex:1;min-width:200px">${I.search || ''}<input placeholder="Buscar cliente" value="${esc(ui.fc.q)}" data-in="fc-q"></div>
        <div class="fld fc-fecha"><label for="fc-fecha">Saldos al</label><input id="fc-fecha" type="date" class="sel" value="${hoy}" max="${hoy}" data-in="fc-fecha"></div></div>
      ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Cliente</th><th>WhatsApp</th><th class="r">Saldo</th><th class="r">Vencido</th><th class="r"><span class="sr">Ver</span></th></tr></thead><tbody>${list.map(c => {
        const s = D.saldos[c.id] || {};
        return `<tr><td class="who"><b>${esc(c.negocio)}</b><small>${c.es_varios ? 'Gente que no es cliente registrado · de contado' : esc(c.contacto || '')}${c.activo ? '' : ' · inactivo'}</small></td>
          <td class="mono">${esc(c.whatsapp || '—')}</td><td class="r mono">${money(s.saldo)}</td>
          <td class="r mono ${+s.vencido > 0 ? 'money-neg' : ''}">${money(s.vencido)}</td>
          <td class="r"><button class="icon-btn ver-prod" data-act="abrir-cliente" data-id="${c.id}" aria-label="Ver ficha de ${esc(c.negocio)}" title="Ver ficha y cuenta corriente"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></td></tr>`;
      }).join('')}</tbody><tfoot><tr class="tot"><td class="who"><b>Total</b><small>${list.length} ${list.length === 1 ? 'cliente' : 'clientes'}</small></td><td></td><td class="r mono"><b>${money(tot.saldo)}</b></td><td class="r mono ${tot.vencido > 0 ? 'money-neg' : ''}"><b>${money(tot.vencido)}</b></td><td></td></tr></tfoot></table></div>` : empty('Todavía no hay clientes', 'Cargá el primero con "Nuevo cliente".', I.users)}
      ${controlCCHTML(D.controlCC, inactivos.reduce((t, c) => t + (c.es_varios ? 0 : +(D.saldos[c.id] || {}).saldo || 0), 0))}
      ${inactivos.length ? `<details class="inactivos"><summary>Clientes desactivados (${inactivos.length})</summary><p class="muted">No aparecen en la lista.</p>
        <ul>${inactivos.map(c => `<li><span>${esc(c.negocio)}<small>${esc(c.contacto || '')}${+(D.saldos[c.id] || {}).saldo ? ' · saldo ' + money(D.saldos[c.id].saldo) : ''}</small></span><button class="btn" data-act="activar-cliente" data-id="${c.id}">Activar</button></li>`).join('')}</ul></details>` : ''}`;
  }

  const enUnidad = u => 'en ' + ((UNID[u] || [u, u])[1]);
  /* Productos desactivados: no salen en la tabla, pero se pueden volver a activar (o se activan solos al cargarles stock) */
  function inactivosHTML() {
    const ina = (D.productos || []).filter(p => !p.activo);
    if (!ina.length) return '';
    return `<details class="inactivos"><summary>Productos desactivados (${ina.length})</summary><p class="muted">No aparecen en la tabla. Se activan solos cuando les cargás stock, o con el botón.</p>
      <ul>${ina.map(p => `<li><span>${esc(p.nombre)}<small>${esc(enUnidad(p.unidad_base))}</small></span><button class="btn" data-act="activar-producto" data-id="${p.id}">Activar</button></li>`).join('')}</ul></details>`;
  }
  const descProd = s => { const p = D.productos.find(x => x.id === s.producto_id); return [p?.descripcion, (UNID[s.unidad_base] || [s.unidad_base, s.unidad_base])[1]].filter(Boolean).join(' · '); };
  function vStock() {
    const hoy = ui.fstock === ymd(new Date()), cerr = diaCerrado(ui.fstock);
    const fechaTxt = new Date(ui.fstock + 'T12:00:00').toLocaleDateString('es-AR', { weekday:'long', day:'numeric', month:'long' });
    const filas = D.stockAl || [], conAj = filas.some(s => +s.ajustes), conPl = filas.some(s => +s.ventas_local), conFa = filas.some(s => +s.faltantes);
    const nivel = n => n === 'ok' ? '<span class="muted">OK</span>' : n === 'bajo' ? '<span style="color:var(--st-pend)">Bajo</span>' : '<span class="money-neg">Agotado</span>';
    return head('Mercadería', 'Stock', hoy ? 'Los cortes y fiambres se llevan por kilo; congelados y almacén, por unidad. Con el ojito de cada producto corregís los números del día.' : `Cómo quedó el stock al cierre del ${fechaTxt}. Con el ojito se corrige (pide el PIN de los dueños).`,
        cerr ? '' : `<button class="btn" data-act="carga" data-v="conteo">${I.adj || ''}Conteo</button><button class="btn" data-act="carga" data-v="merma">${I.out || ''}Merma</button><button class="btn" data-act="carga" data-v="venta_local">${I.store || ''}Ventas por planilla</button><button class="btn pri" data-act="carga" data-v="ingreso">${I.in || ''}Ingreso</button>`) + avisoDia(ui.fstock, 'El stock') +
      `<div class="stock-dia"><div class="fld"><label for="fstock">Ver el stock del día</label><input id="fstock" type="date" class="sel" value="${esc(ui.fstock)}" max="${ymd(new Date())}" data-in="fstock"></div>
        ${hoy ? '' : `<button class="btn" data-act="stock-hoy">Volver a hoy</button>`}
        <button class="btn" data-act="pdf-stock">${I.in || ''}Descargar PDF</button></div>` +
      (filas.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Producto</th><th class="r" title="Cómo quedó al cierre del día anterior">Inicio</th><th class="r">Entró</th><th class="r">Ventas</th>${conPl ? '<th class="r">Planilla</th>' : ''}<th class="r">Mermas</th>${conFa ? '<th class="r" title="Mercadería faltante cargada a la cuenta de alguien">Faltantes</th>' : ''}${conAj ? '<th class="r" title="Lo que cambió por un conteo">Conteo</th>' : ''}<th class="r">${hoy ? 'Final' : 'Final del día'}</th><th>Nivel</th><th class="r"><span class="sr">Ver</span></th></tr></thead><tbody>${filas.map(s => `<tr><td class="who"><b>${esc(s.nombre)}</b><small>${esc(descProd(s))}</small></td>
          <td class="r mono">${num(s.inicio)}</td><td class="r mono">${num(s.ingresos)}</td><td class="r mono">${num(s.ventas_whatsapp)}</td>
          ${conPl ? `<td class="r mono">${num(s.ventas_local)}</td>` : ''}<td class="r mono">${num(s.mermas)}</td>${conFa ? `<td class="r mono">${num(s.faltantes || 0)}</td>` : ''}${conAj ? `<td class="r mono">${+s.ajustes ? (+s.ajustes > 0 ? '+' : '−') + num(Math.abs(s.ajustes)) : '0'}</td>` : ''}<td class="r mono"><b>${num(s.stock)}</b></td><td>${nivel(s.nivel)}</td><td class="r"><button class="icon-btn ver-prod" data-act="abrir-producto" data-id="${s.producto_id}" aria-label="Ver y editar ${esc(s.nombre)}" title="Ver y editar el producto"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></td></tr>`).join('')}</tbody></table></div><p class="muted" style="font-size:13px;margin-top:8px">Inicio = cómo quedó al cierre del día anterior. Final = inicio + entró − ventas − planilla − mermas − faltantes${conAj ? ' ± conteo' : ''}; es el inicio del día siguiente. Los faltantes se cargan desde la cuenta corriente de quien los debe. Las ventas del local entran al cierre del día; hasta entonces el final de hoy es aproximado.</p>${inactivosHTML()}`
        : empty('Todavía no hay productos', 'Se crean solos con el primer ingreso o pedido.', I.box));
  }

  function vInforme() {
    const R = D.informe;
    if (!R) return head('Operación', 'Informe del día', '') + '<div class="boot">Cargando…</div>';
    const vivos = R.peds.filter(p => p.estado !== 'cancelado');
    const tot = vivos.reduce((s, p) => s + +p.total, 0), cobr = R.pagos.reduce((s, p) => s + +p.importe, 0);
    const porProd = {};
    R.items.filter(i => i.estado !== 'cancelado').forEach(i => { const k = i.producto + '|' + i.unidad_base; porProd[k] = (porProd[k] || 0) + +i.cantidad_stock; });
    return head('Operación', 'Informe del día', 'Pedidos, mercadería y cobros, listo para descargar en PDF.',
        `<input type="date" class="sel" value="${esc(ui.finf)}" data-in="finf"><button class="btn pri" data-act="pdf">${I.in || ''}Informe PDF</button><button class="btn" data-act="pdf-planilla">${I.in || ''}Planilla diaria</button><button class="btn" data-act="pdf-transf">${I.in || ''}Transferencias y depósitos</button><button class="btn" data-act="pdf-cheques">${I.in || ''}Cheques</button><button class="btn" data-act="pdf-echeqs">${I.in || ''}E-cheqs</button><button class="btn" data-act="pdf-reten">${I.in || ''}Retenciones</button><button class="btn" data-act="pdf-caja">${I.in || ''}Caja en efectivo</button>`) + `
      <div class="kpis">
        <div class="kpi"><span class="eyebrow">Pedidos</span><span class="v">${vivos.length}</span><span class="s">${R.peds.length - vivos.length} cancelados</span></div>
        <div class="kpi"><span class="eyebrow">Cotizado</span><span class="v">${money(tot)}</span><span class="s">Suma de los pedidos del día</span></div>
        <div class="kpi"><span class="eyebrow">Cobrado</span><span class="v">${money(cobr)}</span><span class="s">${R.pagos.length} pagos registrados</span></div>
        <div class="kpi"><span class="eyebrow">Productos movidos</span><span class="v">${Object.keys(porProd).length}</span><span class="s">Ventas y pedidos</span></div>
      </div>
      <div class="sec-card" style="margin-top:14px"><h3>Pedidos</h3>${R.peds.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Código</th><th>Cliente</th><th>Detalle</th><th class="r">Total</th><th>Estado</th></tr></thead><tbody>${R.peds.map(p => `<tr><td class="oid">${esc(p.codigo)}</td><td>${esc(p.negocio)}</td><td><small>${esc(p.detalle || '')}</small></td><td class="r mono">${money(p.total)}</td><td>${stBadge(p.estado)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin pedidos ese día.</p>'}</div>
      <div class="grid2 inf-grid" style="margin-top:14px">
        <div class="sec-card"><h3>Mercadería del día</h3>${R.dia.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Producto</th><th class="r">Entró</th><th class="r">Ventas</th><th class="r">Planilla</th><th class="r">Merma</th></tr></thead><tbody>${R.dia.map(d => `<tr><td>${esc(d.nombre)} <small class="muted">${esc(d.unidad_base)}</small></td><td class="r mono">${num(d.ingresos)}</td><td class="r mono">${num(d.ventas_whatsapp)}</td><td class="r mono">${num(d.ventas_local)}</td><td class="r mono">${num(d.mermas)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin movimientos.</p>'}</div>
        <div class="sec-card"><h3>Cobros</h3>${R.pagos.length ? `<ul class="cobros">${R.pagos.map(p => { const banco = (/banco:\s*([^·\n]+)/i.exec(p.nota || '') || [])[1], rec = (/banco receptor:\s*([^·\n]+)/i.exec(p.nota || '') || [])[1]; return `<li><span><b>${esc(p.clientes?.negocio || '')}</b><small>${esc([p.medio, banco && banco.trim() + (rec ? ' → ' + rec.trim() : ''), hhmm(p.created_at)].filter(Boolean).join(' · '))}</small>${p.comprobante ? btnComp(p.comprobante) : ''}</span><span class="mono">${money(p.importe)}</span></li>`; }).join('')}<li class="tot"><span><b>Total cobrado</b></span><span class="mono"><b>${money(R.pagos.reduce((t, p) => t + +p.importe, 0))}</b></span></li></ul>` : '<p class="muted">Sin cobros.</p>'}</div>
      </div>
      <div style="margin-top:14px">${cajaHTML(R.caja)}</div>`;
  }

  const RUBROS_GASTO = ['Limpieza', 'Bolsas y descartables', 'Combustible', 'Flete', 'Mantenimiento', 'Adelanto a empleados', 'Almuerzo', 'Librería', 'Otros'];
  const RUBROS_INGRESO = ['Venta en el local', 'Otro ingreso'];
  function cajaHTML(K) {
    if (!K) return '<div class="sec-card caja"><h3>Caja en efectivo</h3><p class="muted">Cargando…</p></div>';
    const cerr = diaCerrado(K.fecha), movs = K.movimientos || [], f = cerr ? null : ui.cajaForm;
    let acum = 0;
    const filas = movs.map(m => {
      if (!m.anulado) acum += (m.tipo === 'ingreso' ? 1 : -1) * +m.importe;
      const anular = m.origen === 'manual' && !m.anulado && !cerr ? (ui.cajaAnular === m.id
        ? `<button class="btn sm peligro" data-act="caja-anular" data-id="${m.id}">¿Anular?</button>`
        : `<button class="link" data-act="caja-anular-preguntar" data-id="${m.id}" style="color:var(--danger)">Anular</button>`) : '';
      return `<tr class="${m.anulado ? 'caja-anulado' : ''}"><td class="tab" style="width:62px">${hhmm(m.created_at)}</td>
        <td class="who"><b>${esc(m.concepto || (m.tipo === 'gasto' ? 'Gasto' : 'Ingreso'))}</b><small>${esc([m.categoria, m.quien].filter(Boolean).join(' · '))}${m.anulado ? ' · anulado' : ''}</small></td>
        <td class="r mono caja-in">${m.tipo === 'ingreso' ? money(m.importe) : ''}</td><td class="r mono caja-out">${m.tipo === 'gasto' ? '− ' + money(m.importe) : ''}</td>
        <td class="r mono"><b>${m.anulado ? '' : money(acum)}</b></td><td class="r" style="width:84px">${anular}</td></tr>`;
    }).join('');
    let form = '';
    if (f === 'cobro') {
      const cls = registrados(true).slice().sort((a, b) => a.negocio.localeCompare(b.negocio, 'es'));
      form = `<form class="caja-form" id="caja-form" onsubmit="return false">
        <span class="eyebrow">Cobro en efectivo de un cliente</span>
        <p class="muted" style="margin:0;font-size:13px">Se descuenta de la cuenta corriente del cliente y entra en esta caja. Se carga una sola vez.</p>
        <div class="caja-form-g">
          <div class="fld"><label for="caja-imp">Importe ($)</label><input id="caja-imp" name="importe" type="number" min="0" step="1" inputmode="numeric" required></div>
          <div class="fld"><label for="caja-cli">Cliente</label><select id="caja-cli" name="cliente"><option value="">Elegí el cliente…</option>${cls.map(c => `<option value="${c.id}">${esc(c.negocio)}</option>`).join('')}</select></div>
          <div class="fld"><label for="caja-con">Detalle</label><input id="caja-con" name="concepto" placeholder="Opcional. Ej.: trajo la plata Juan"></div>
        </div>
        <div class="row"><button type="button" class="btn" data-act="caja-cancelar">Cancelar</button><button class="btn pri" data-act="caja-guardar">Guardar cobro</button></div>
      </form>`;
    } else if (f) {
      const rubros = f === 'gasto' ? RUBROS_GASTO : RUBROS_INGRESO;
      form = `<form class="caja-form" id="caja-form" onsubmit="return false">
        <span class="eyebrow">${f === 'gasto' ? 'Nuevo gasto (sale plata de la caja)' : 'Nuevo ingreso en efectivo'}</span>
        <div class="caja-form-g">
          <div class="fld"><label for="caja-imp">Importe ($)</label><input id="caja-imp" name="importe" type="number" min="0" step="1" inputmode="numeric" required></div>
          <div class="fld"><label for="caja-rubro">${f === 'gasto' ? 'Rubro' : 'Tipo'}</label><select id="caja-rubro" name="categoria">${rubros.map(r => `<option>${r}</option>`).join('')}</select></div>
          <div class="fld"><label for="caja-con">Detalle</label><input id="caja-con" name="concepto" placeholder="${f === 'gasto' ? 'Ej.: bolsas de vacío, afilado de cuchillas' : 'Ej.: venta de grasa y huesos'}"></div>
        </div>
        <div class="row"><button type="button" class="btn" data-act="caja-cancelar">Cancelar</button><button class="btn pri" data-act="caja-guardar">Guardar ${f === 'gasto' ? 'gasto' : 'ingreso'}</button></div>
      </form>`;
    }
    return `<div class="sec-card caja">
      <div class="caja-h"><h3>Caja en efectivo</h3><div class="caja-acc">
        ${cerr ? '' : `<button class="btn" data-act="caja-nuevo" data-v="cobro">${I.users || I.plus || ''}Cobro de cliente</button>
        <button class="btn" data-act="caja-nuevo" data-v="ingreso">${I.plus || ''}Venta u otro ingreso</button>
        <button class="btn" data-act="caja-nuevo" data-v="gasto">${I.out || I.plus || ''}Gasto</button>`}
        <button class="btn" data-act="pdf-caja">${I.in || ''}PDF</button></div></div>
      ${avisoDia(K.fecha, 'La caja')}
      <div class="caja-res">
        <div><span class="eyebrow">Saldo inicial</span><b class="mono">${money(0)}</b></div>
        <div><span class="eyebrow">Entró en efectivo</span><b class="mono caja-in">${money(K.ingresos)}</b></div>
        <div><span class="eyebrow">Salidas</span><b class="mono caja-out">${+K.gastos ? '− ' : ''}${money(K.gastos)}</b></div>
        <div class="caja-saldo"><span class="eyebrow">Saldo en efectivo</span><b class="mono">${money(K.saldo)}</b></div>
      </div>
      ${form}
      ${movs.length ? `<div class="tbl-wrap"><table class="tbl caja-tbl"><thead><tr><th>Hora</th><th>Detalle</th><th class="r">Ingreso</th><th class="r">Salida</th><th class="r">Saldo</th><th></th></tr></thead><tbody>${filas}</tbody></table></div>`
        : '<p class="muted" style="margin:0">Todavía no hay movimientos en la caja de este día.</p>'}
    </div>`;
  }
  function vCaja() {
    const ayuda = `<div class="caja-ayuda">
      <b>Qué se carga acá</b> (la caja arranca todos los días en $0):
      <ul><li><b>Cobro de cliente:</b> un cliente paga en efectivo en el local. Va a la caja y a su cuenta corriente al mismo tiempo.</li>
      <li><b>Venta u otro ingreso:</b> una venta en efectivo que no pasó por la Caja de cobro, o plata que entra por otra cosa.</li>
      <li><b>Gasto:</b> limpieza, bolsas, combustible, adelanto a un empleado…</li></ul>
      Al final del día, el <b>saldo en efectivo</b> es lo que tiene que haber en la caja.</div>`;
    return head('Operación', 'Caja del día', 'La planilla de caja de cada local: cobros en efectivo, ventas y gastos del día.',
      `<input type="date" class="sel" value="${esc(ui.fcaja)}" max="${ymd(new Date())}" data-in="fcaja">`) + ayuda + cajaHTML(D.caja);
  }

  /* ---------- Transferencias y cheques del día ---------- */
  const notaDe = (p, re) => { const m = re.exec(p.nota || ''); return m ? m[1].trim() : ''; };
  const medioN = p => String(p.medio || '').toLowerCase().replace(/[^a-z]/g, '');
  const fechaCobro = p => { let m = /cobro:\s*(\d{4})-(\d{2})-(\d{2})/i.exec(p.nota || ''); if (m) return `${m[3]}/${m[2]}/${m[1]}`; m = /fecha:\s*([\d\/]+)/i.exec(p.nota || ''); return m ? m[1] : ''; };
  const numCheque = p => notaDe(p, /(?:e-?cheq|cheque)\s*n\.?\s*º?\s*([\w-]+)/i) || notaDe(p, /op:\s*([^·\n]+)/i);
  function vPagos(tipo) {
    const P = D.pagosDia && D.pagosDia.fecha === ui.fpagos ? D.pagosDia : null, transf = tipo === 'transf', ech = tipo === 'echeqs';
    const acciones = `<input type="date" class="sel" value="${esc(ui.fpagos)}" max="${ymd(new Date())}" data-in="fpagos">` +
      (transf ? `<button class="btn" data-act="pdf-transf">${I.in || ''}Descargar PDF</button>`
        : `<button class="btn" data-act="${ech ? 'pdf-echeqs' : 'pdf-cheques'}">${I.in || ''}Descargar PDF</button>`);
    const cab = head('Operación', transf ? 'Transferencias y depósitos' : ech ? 'E-cheqs' : 'Cheques',
      transf ? 'Los cobros por transferencia o depósito del día, con el banco desde donde pagó y dónde entró la plata.'
        : ech ? 'Los e-cheqs (cheques electrónicos) que entraron ese día, ordenados por fecha de cobro.' : 'Los cheques de papel que entraron ese día, con su número, banco y fecha de cobro.', acciones);
    if (!P) return cab + '<div class="panel"><p class="muted" style="padding:16px">Cargando…</p></div>';
    const aIso = t => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(t || ''); return m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '9999'; };
    const L = P.pagos.filter(p => transf ? (medioN(p).startsWith('transf') || medioN(p).startsWith('dep')) : ech ? medioN(p).startsWith('echeq') : medioN(p).startsWith('cheq'));
    if (ech) L.sort((a, b) => aIso(fechaCobro(a)).localeCompare(aIso(fechaCobro(b))));
    const tot = L.reduce((t, p) => t + +p.importe, 0);
    const kpis = `<div class="kpis" style="grid-template-columns:repeat(2,1fr)"><div class="kpi"><span class="eyebrow">${transf ? 'Cobrado' : ech ? 'En e-cheqs' : 'En cheques'}</span><span class="v" style="font-size:22px">${money(tot)}</span></div><div class="kpi"><span class="eyebrow">Cantidad</span><span class="v" style="font-size:22px">${L.length}</span></div></div>`;
    const comp = p => p.comprobante ? btnComp(p.comprobante) : '';
    const tabla = !L.length ? `<div class="panel"><p class="muted" style="padding:16px">${transf ? 'Sin transferencias ni depósitos ese día.' : ech ? 'Sin e-cheqs ese día.' : 'Sin cheques ese día.'}</p></div>`
      : transf ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Cliente</th><th>Tipo</th><th>Hora</th><th>Banco emisor</th><th>Banco receptor</th><th>Operación</th><th class="r">Importe</th></tr></thead><tbody>${L.map(p => `<tr><td class="who"><b>${esc(p.clientes?.negocio || '')}</b>${comp(p)}</td><td>${medioN(p).startsWith('dep') ? 'Depósito' : 'Transferencia'}</td><td class="mono">${hhmm(p.created_at)}</td><td>${esc(notaDe(p, /banco:\s*([^·\n]+)/i) || '—')}</td><td>${esc(notaDe(p, /banco receptor:\s*([^·\n]+)/i) || '—')}</td><td class="mono">${esc(notaDe(p, /op:\s*([^·\n]+)/i) || '—')}</td><td class="r mono">${money(p.importe)}</td></tr>`).join('')}</tbody><tfoot><tr><td><b>Total</b></td><td></td><td></td><td></td><td></td><td></td><td class="r mono"><b>${money(tot)}</b></td></tr></tfoot></table></div>`
      : `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Cliente</th><th>N.º</th><th>Banco</th><th>Fecha de cobro</th><th class="r">Importe</th></tr></thead><tbody>${L.map(p => `<tr><td class="who"><b>${esc(p.clientes?.negocio || '')}</b>${comp(p)}</td><td class="mono">${esc(numCheque(p) || '—')}</td><td>${esc(notaDe(p, /banco:\s*([^·\n]+)/i) || '—')}</td><td class="mono">${esc(fechaCobro(p) || '—')}</td><td class="r mono">${money(p.importe)}</td></tr>`).join('')}</tbody><tfoot><tr><td><b>Total</b></td><td></td><td></td><td></td><td class="r mono"><b>${money(tot)}</b></td></tr></tfoot></table></div>`;
    const R = transf ? [] : P.rech.filter(p => ech ? medioN(p).startsWith('echeq') : !medioN(p).startsWith('echeq'));
    const rech = transf ? '' : `<div class="sec-card" style="margin-top:16px"><h3>${ech ? 'E-cheqs rechazados ese día' : 'Cheques rechazados ese día'}</h3>${R.length ? `<ul class="cobros">${R.map(p => `<li><span><b>${esc(p.clientes?.negocio || '')}</b><small>${esc(String(p.nota || '').replace(/^cheque rechazado\s*·?\s*/i, '') || p.medio || '')}</small></span><span class="mono">+ ${money(p.importe)}</span></li>`).join('')}</ul><p class="muted" style="font-size:13px">Vuelven a sumar a lo que debe cada cliente.</p>` : '<p class="muted">Ninguno.</p>'}</div>`;
    return cab + kpis + tabla + rech;
  }

  /* ---------- Caja de cobro: venta de mostrador, se cobra en el momento ---------- */
  const MEDIOS_COBRO = [['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['otro', 'Otro']];
  const BILLETES = [1000, 2000, 10000, 20000];
  const cobroTotal = () => ui.cobro.lineas.reduce((t, l) => t + (+l.cantidad || 0) * (+l.precio || 0), 0);
  const unTxt = (u, n) => (UNID[u] || [u, u])[+n === 1 ? 0 : 1];
  const leerPref = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v === '1'; } catch (e) { return d; } };
  const guardarPref = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) {} };
  function cobroTiles() {
    const qs = ui.cobro.q.trim().toLowerCase(), C = ui.cobro;
    const prods = (D.stock || []).filter(p => qs ? normP(p.nombre).includes(normP(qs)) : !C.rubro || prodDe(p.producto_id)?.rubro === C.rubro);
    return prods.length ? prods.map(p => {
      const pr = (D.precios || {})[p.producto_id], en = C.lineas.find(l => l.producto_id === p.producto_id);
      return `<button type="button" class="pos-tile ${en ? 'on' : ''} ${+p.stock <= 0 ? 'sin-stock' : ''}" data-act="cobro-add" data-id="${p.producto_id}">
        <b>${esc(p.nombre)}</b><small>${+p.stock <= 0 ? 'Sin stock' : num(p.stock) + ' ' + esc(unTxt(p.unidad_base, 2))}</small>
        <span class="mono">${pr ? money(pr.precio) + (p.unidad_base === 'kg' ? ' <i>/ kg</i>' : '') : 'sin precio'}</span>${en ? `<i class="pos-cant">${num(en.cantidad)}</i>` : ''}</button>`;
    }).join('') : '<p class="muted">No hay productos con ese nombre.</p>';
  }
  function vCobro() {
    const C = ui.cobro, vv = clienteVarios();
    if (SUC() === 'todas') return head('Operación', 'Caja de cobro', 'Cada local tiene su caja. Elegí en cuál estás cobrando.') + `<div class="dv-elegir grande">${SUCS.map(([v, l, d]) => `<button class="btn" data-act="suc" data-v="${v}"><b>${l}</b><small>${esc(d)}</small></button>`).join('')}</div>`;
    if (!C.cliente && vv) C.cliente = vv.id;
    if (C.auto == null) C.auto = leerPref('dv-ticket-auto', false);
    const esVaria = vv && C.cliente === vv.id, tot = cobroTotal();
    const art = C.lineas.length, kgs = C.lineas.filter(l => l.unidad === 'kg').reduce((t, l) => t + (+l.cantidad || 0), 0);
    const vuelto = C.medio === 'efectivo' && +C.paga ? +C.paga - tot : null;
    const ahora = new Date();
    const lineas = C.lineas.map((l, i) => `<div class="pos-line">
        <div class="pos-line-n"><b>${esc(l.nombre)}</b><b class="mono pos-sub" data-sub="${i}">${money((+l.cantidad || 0) * (+l.precio || 0))}</b></div>
        <div class="pos-line-g">
          <div class="pos-step"><button type="button" data-act="cobro-menos" data-i="${i}" aria-label="Menos">−</button>
            <input type="number" min="0" step="any" inputmode="decimal" value="${esc(l.cantidad)}" data-cobro="cant" data-i="${i}" aria-label="Cantidad de ${esc(l.nombre)}">
            <button type="button" data-act="cobro-mas" data-i="${i}" aria-label="Más">+</button></div>
          <span class="pos-u">${esc(unTxt(l.unidad, l.cantidad))} × $</span>
          <input type="number" min="0" step="1" inputmode="numeric" value="${esc(l.precio ?? '')}" placeholder="precio" data-cobro="precio" data-i="${i}" aria-label="Precio de ${esc(l.nombre)}" class="pos-precio">
          <button class="pos-x" data-act="cobro-quitar" data-i="${i}" aria-label="Quitar ${esc(l.nombre)}">×</button>
        </div></div>`).join('');
    const U = C.ultimo;
    const hoy = D.cobrosHoy || [], hoyTot = hoy.reduce((t, x) => t + +x.total, 0), hoyEf = hoy.filter(x => x.cobro_caja === 'efectivo').reduce((t, x) => t + +x.total, 0);
    return head('Operación', 'Caja de cobro', 'Venta de mostrador: tocá el corte, poné el peso y cobrá. Baja el stock y entra en la caja del local.',
        `<div class="pos-turno"><span class="pos-led"></span><span>${esc(sucNom())}</span><b class="mono">${hoy.length} ${hoy.length === 1 ? 'ticket' : 'tickets'} · ${money(hoyTot)}</b></div>`) + `
      <div class="pos">
        <div class="sec-card pos-prod">
          <div class="search">${I.search || ''}<input id="cobro-q" placeholder="Buscar producto (Enter suma el primero)" value="${esc(C.q)}" data-in="cobro-q" autocomplete="off"></div>
          <div class="pos-rubros" role="group" aria-label="Rubros">${['', ...rubros()].map(x => `<button type="button" data-act="cobro-rubro" data-v="${esc(x)}" aria-pressed="${(C.rubro || '') === x}">${x || 'Todos'}</button>`).join('')}</div>
          <div class="pos-grid" id="pos-grid">${cobroTiles()}</div>
        </div>
        <div class="pos-reg">
          <div class="pos-lcd" aria-live="polite">
            <div class="lcd-top"><span>${art ? num(art) + (art === 1 ? ' producto' : ' productos') + (kgs ? ' · ' + num(kgs) + ' kg' : '') : 'Caja lista'}</span><span id="lcd-vuelto">${vuelto != null && vuelto >= 0 && tot ? 'Vuelto ' + money(vuelto) : C.medio === 'efectivo' ? '' : esc(C.medio)}</span></div>
            <div class="lcd-total"><span>Total</span><b id="cobro-total">${money(tot)}</b></div>
          </div>
          ${U ? `<div class="pos-ok"><div><b>✓ Cobrado ${esc(U.codigo)} · ${money(U.total)}</b><span>${esc(U.medio)}${U.vuelto != null && U.vuelto > 0 ? ' · vuelto ' + money(U.vuelto) : ''}</span></div>
            <button class="btn" data-act="cobro-imprimir">🖨 Imprimir ticket</button></div>` : ''}
          <div class="pos-paper">
            <div class="paper-h"><img src="${window.DV_LOGO.oscuro}" alt="DISTROVIP"><span>Caja de cobro · ${ahora.toLocaleDateString('es-AR')} ${hhmm(ahora.toISOString())}</span></div>
            ${C.lineas.length ? `<div class="pos-lines">${lineas}</div><button class="link pos-vaciar" data-act="cobro-limpiar">Vaciar ticket</button>` : '<p class="paper-vacio">Tocá los productos para sumarlos al ticket.</p>'}
          </div>
          <div class="sec-card pos-pay">
            <div class="grid2"><div class="fld"><label for="cobro-cli">Cliente</label><select id="cobro-cli" data-act-change="cobro-cli">${vv ? `<option value="${vv.id}" ${esVaria ? 'selected' : ''}>Ventas varias (no registrado)</option>` : ''}<optgroup label="Clientes">${registrados(true).map(c => `<option value="${c.id}" ${C.cliente === c.id ? 'selected' : ''}>${esc(c.negocio)}</option>`).join('')}</optgroup></select></div>
              ${esVaria ? `<div class="fld"><label for="cobro-comp">Quién compra <span class="muted">(opcional)</span></label><input id="cobro-comp" value="${esc(C.comprador)}" data-cobro="comprador" placeholder="Nombre"></div>` : '<div></div>'}</div>
            <div class="seg pos-medio" role="group" aria-label="Cómo paga">${MEDIOS_COBRO.map(([v, l]) => `<button type="button" data-act="cobro-medio" data-v="${v}" aria-pressed="${C.medio === v}">${l}</button>`).join('')}</div>
            ${C.medio === 'efectivo' ? `<div class="pos-cash">
              <div class="fld"><label for="cobro-paga">Paga con ($)</label><input id="cobro-paga" type="number" min="0" step="100" inputmode="numeric" value="${esc(C.paga)}" data-cobro="paga" placeholder="0"></div>
              <div class="pos-billetes"><button type="button" data-act="cobro-exacto">Justo</button>${BILLETES.map(b => `<button type="button" data-act="cobro-billete" data-v="${b}">+ ${money(b)}</button>`).join('')}<button type="button" class="borrar" data-act="cobro-paga-borrar" aria-label="Borrar lo que paga">⌫</button></div>
            </div>` : ''}
            <label class="chk pos-auto"><input type="checkbox" data-act="cobro-auto" ${C.auto ? 'checked' : ''}> Imprimir el ticket al cobrar</label>
            <button class="btn pos-cobrar" data-act="cobro-cobrar" ${C.lineas.length ? '' : 'disabled'}><span>Cobrar</span><b id="cobro-btn-tot">${money(tot)}</b><kbd>Ctrl + Enter</kbd></button>
          </div>
        </div>
      </div>
      <div class="sec-card pos-hoy"><div class="pos-h"><h3>Cobros de hoy</h3><span class="muted">${money(hoyEf)} en efectivo</span></div>
        ${hoy.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Hora</th><th>Ticket</th><th>Cliente</th><th>Pago</th><th class="r">Total</th><th></th></tr></thead><tbody>${hoy.map(x => `<tr><td class="tab">${hhmm(x.created_at)}</td><td class="oid">${esc(x.codigo)}</td>
          <td>${esc(x.clientes?.es_varios ? 'Ventas varias' + (x.comprador ? ' · ' + x.comprador : '') : (x.clientes?.negocio || ''))}</td><td>${esc(x.cobro_caja)}</td><td class="r mono">${money(x.total)}</td>
          <td class="r" style="white-space:nowrap"><button class="link" data-act="abrir-pedido" data-id="${x.id}">Modificar</button> · <button class="link" data-act="cobro-reimprimir" data-id="${x.id}">Imprimir</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin:0">Todavía no se cobró nada hoy en la caja.</p>'}
      </div>`;
  }
  /* Cambios en el ticket sin redibujar todo (para no perder el foco al escribir) */
  function cobroActualizar() {
    const C = ui.cobro, tot = cobroTotal();
    C.lineas.forEach((l, i) => { const e = document.querySelector(`[data-sub="${i}"]`); if (e) e.textContent = money((+l.cantidad || 0) * (+l.precio || 0)); });
    const t = $('#cobro-total'); if (t) t.textContent = money(tot);
    const b = $('#cobro-btn-tot'); if (b) b.textContent = money(tot);
    const v = $('#lcd-vuelto'); if (v && C.medio === 'efectivo') v.textContent = +C.paga && tot && +C.paga >= tot ? 'Vuelto ' + money(+C.paga - tot) : +C.paga && tot ? 'Faltan ' + money(tot - +C.paga) : '';
  }
  async function cargarCobro() {
    const desde = sod();
    const [, , hoy] = await Promise.all([cargarStock(), cargarClientes(),
      q(sb.from('pedidos').select('id, codigo, total, cobro_caja, comprador, created_at, clientes(negocio, es_varios)').not('cobro_caja', 'is', null)
        .neq('estado', 'cancelado').gte('created_at', desde.toISOString()).order('created_at', { ascending:false }).limit(200))]);
    ponerPrecios(); D.cobrosHoy = hoy || [];
  }
  /* Ticket para el cliente (papel de 80 mm) */
  function imprimirTicket(t) {
    const L = t.lineas.map(l => `<tr><td colspan="2">${esc(l.nombre)}</td></tr><tr><td class="d">${num(l.cantidad)} ${esc(unTxt(l.unidad, l.cantidad))} x ${money(l.precio)}</td><td class="r">${money(l.cantidad * l.precio)}</td></tr>`).join('');
    const logo = window.DV_LOGO.oscuro;
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ticket ${esc(t.codigo)}</title><style>
      @page{size:80mm auto;margin:3mm}*{box-sizing:border-box}body{margin:0 auto;width:72mm;font:12px/1.35 "Courier New",Courier,monospace;color:#000}
      img{display:block;width:44mm;margin:2mm auto 1mm}.c{text-align:center}.r{text-align:right;white-space:nowrap}.d{padding-left:2mm}
      hr{border:0;border-top:1px dashed #000;margin:5px 0}table{width:100%;border-collapse:collapse}td{padding:1px 0;vertical-align:top}
      .tot td{font-size:16px;font-weight:700;padding:3px 0}.chico{font-size:10.5px}</style></head><body>
      <img src="${logo}" alt="DISTROVIP"><div class="c chico">${esc(sucDe(t.suc).dir)}<br>WhatsApp 261 568-8705</div><hr>
      <table><tr><td>Ticket ${esc(t.codigo)}</td><td class="r">${esc(t.fecha)}</td></tr><tr><td colspan="2">Cliente: ${esc(t.cliente)}</td></tr></table><hr>
      <table>${L}</table><hr>
      <table><tr class="tot"><td>TOTAL</td><td class="r">${money(t.total)}</td></tr>
        <tr><td>Pago</td><td class="r">${esc(t.medio)}</td></tr>
        ${t.paga ? `<tr><td>Paga con</td><td class="r">${money(t.paga)}</td></tr><tr><td>Vuelto</td><td class="r">${money(Math.max(t.paga - t.total, 0))}</td></tr>` : ''}</table><hr>
      <div class="c">¡Gracias por su compra!</div><div class="c chico">Comprobante no válido como factura</div></body></html>`;
    document.querySelector('#ticket-frame')?.remove();
    const f = document.createElement('iframe');
    f.id = 'ticket-frame'; f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('No se pudo abrir la impresión.', 'warn'); } }, 300);
    f.srcdoc = html; document.body.appendChild(f);
  }
  const nombreCliente = (cliId, comprador) => { const c = D.clientes.find(x => x.id === cliId); return c?.es_varios ? (comprador || 'Consumidor final') : (c?.negocio || ''); };

  function vConfig() {
    const c = D.config || {};
    const est = c.avisos_estados || [];
    return head('Ajustes', 'Configuración', 'Recordatorios de saldo, avisos, usuarios del panel y PIN.') + `
      <div class="grid2">
        <form class="sec-card" id="cfg-form"><h3>Recordatorios de saldo</h3>
          <label class="chk"><input type="checkbox" name="recordatorios_activos" ${c.recordatorios_activos ? 'checked' : ''}> Mandar recordatorios a los clientes</label>
          <div class="grid2"><div class="fld"><label>Cada cuántos días</label><select name="recordatorios_cada_dias">${[1,2,3,7].map(n => `<option value="${n}" ${+c.recordatorios_cada_dias === n ? 'selected' : ''}>${n === 1 ? 'Todos los días' : 'Cada ' + n + ' días'}</option>`).join('')}</select></div>
          <div class="fld"><label>Saldo mínimo para avisar ($)</label><input name="recordatorios_saldo_minimo" type="number" min="0" step="1000" value="${esc(c.recordatorios_saldo_minimo || 0)}"></div></div>
          <label class="chk"><input type="checkbox" name="recordatorios_solo_vencidos" ${c.recordatorios_solo_vencidos ? 'checked' : ''}> Solo a clientes con saldo vencido</label>
          <h3 style="margin-top:6px">Avisos del pedido al cliente</h3>
          ${['preparacion','listo','entregado'].map(s => `<label class="chk"><input type="checkbox" name="aviso_${s}" ${est.includes(s) ? 'checked' : ''}> Cuando pasa a "${ST[s].label}"</label>`).join('')}
          <div class="fld"><label>WhatsApp de atención de la empresa</label><input name="whatsapp_atencion" value="${esc(c.whatsapp_atencion || '')}" placeholder="261 555-1234"></div>
          <p class="muted" style="font-size:13px;margin:0">En esta maqueta no se manda ningún mensaje: es para ver cómo se configura.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn pri" data-act="cfg-guardar">Guardar</button>
            <button type="button" class="btn" data-act="rec-ahora">Enviar recordatorios ahora</button></div>
        </form>
        <div style="display:flex;flex-direction:column;gap:14px">
          <div class="sec-card"><h3>Datos de la maqueta</h3><p class="muted" style="margin:0;font-size:13.5px">Ventas, clientes y precios son inventados. Lo que cargues queda guardado en esta computadora, en este navegador. El PIN de muestra es <b>1234</b>.</p><div><button type="button" class="btn" data-act="reiniciar-datos">Volver a los datos de muestra</button></div></div>
          <div class="sec-card"><h3>Usuarios del panel</h3>
            <div class="tbl-wrap"><table class="tbl"><tbody>${D.perfiles.map(p => `<tr><td class="who"><b>${esc(p.full_name || '(sin nombre)')}</b><small>${p.id === ses.user.id ? 'Vos' : esc(p.suc ? sucDe(p.suc).nombre : '')}</small></td>
              <td><select class="sel" data-act-change="rol" data-id="${p.id}" ${p.id === ses.user.id ? 'disabled' : ''}>${[['admin','Administrador'], ['pedidos','Pedidos'], ['sin_acceso','Sin acceso']].map(([v, l]) => `<option value="${v}" ${p.role === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
            <p class="muted" style="font-size:13px;margin:0">Administrador ve todo. Pedidos ve solo los pedidos de su sucursal, sin precios. Los usuarios reales se crean cuando el panel se conecte.</p>
          </div>
          ${pinCard()}
        </div>
      </div>`;
  }

  function pinCard() {
    const P = D.pin || {}, R = D.pinRegistro || [];
    const campo = (id, name, label, ac) => `<div class="fld"><label for="${id}">${label}</label><input id="${id}" name="${name}" class="pin-in" type="password" inputmode="numeric" maxlength="8" autocomplete="${ac}"></div>`;
    return `<form class="sec-card" id="pin-def" onsubmit="return false"><h3>${IC_LOCK} PIN de los dueños</h3>
      <p class="muted" style="margin:0;font-size:13px">Lo de días anteriores (stock, caja y pedidos) queda de solo lectura. Con este PIN se desbloquea 15 minutos para corregir algo. La cuenta corriente se puede corregir sin PIN. Los pedidos de días anteriores que siguen en curso se pueden pasar a listo o entregado sin PIN.</p>
      ${P.creado ? campo('pin-act', 'actual', 'PIN actual', 'current-password') : '<div class="note-box">Todavía no hay PIN. Crealo acá: lo tienen que saber solo los dueños.</div>'}
      <div class="grid2">${campo('pin-n1', 'nuevo', (P.creado ? 'PIN nuevo' : 'PIN') + ' (4 a 8 números)', 'new-password')}${campo('pin-n2', 'repetir', 'Repetilo', 'new-password')}</div>
      <div><button class="btn pri" data-act="pin-definir">${P.creado ? 'Cambiar PIN' : 'Crear PIN'}</button></div>
      ${R.length ? `<details class="pin-reg"><summary>Últimos usos del PIN</summary><ul>${R.map(x => `<li><span>${esc(x.accion)}<small>${esc(x.quien || '')}</small></span><time>${when(x.created_at)}</time></li>`).join('')}</ul></details>` : ''}
    </form>`;
  }

  /* ---------- Overlays ---------- */
  function drawer(label, h, b, f='') {
    return `<div class="scrim" data-act="cerrar"></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="${esc(label)}">
      <div class="drawer-h">${h}<button class="icon-btn x" data-act="cerrar" aria-label="Cerrar">${I.x || '×'}</button></div>
      <div class="drawer-b">${b}</div>${f ? `<div class="drawer-f">${f}</div>` : ''}</aside>`;
  }
  function modal(label, eyebrow, h2, body, actions) {
    return `<div class="scrim" data-act="cerrar"></div><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(label)}" style="width:min(640px,calc(100% - 32px))">
      <span class="eyebrow">${esc(eyebrow)}</span><h2>${esc(h2)}</h2>${body}<div class="row">${actions}</div></div>`;
  }

  function ovPedido(ov) {
    const o = ov.data; if (!o) return drawer('Pedido', '<div><h2>Cargando…</h2></div>', '');
    const c = o.clientes || {}, st = ST[o.estado] || {};
    // PIN solo para lo que ya cerró (entregado o cancelado): un pedido sin entregar de otro día se cambia sin PIN
    const lock = diaDe(o.created_at) < hoyY() && ['entregado', 'cancelado'].includes(o.estado) && !pinAbierto();
    const lockNota = txt => `<div class="dia-aviso">${IC_LOCK}<span><b>Pedido de un día anterior.</b> ${txt}</span><button class="btn sm" data-act="pin-abrir">Desbloquear con PIN</button></div>`;
    const items = (o.pedido_items || []).map(i => `<tr><td>${esc(i.productos?.nombre || '')}</td><td class="r">${qty(i.cantidad, i.unidad)}</td>${ADMIN ? `<td class="r">${i.precio_unitario != null ? money(i.precio_unitario) : '—'}</td><td class="r">${i.subtotal != null ? money(i.subtotal) : '—'}</td>` : ''}</tr>`).join('');
    const hist = [...(o.pedido_historial || [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(h => `<li><span>${esc((ST[h.estado_nuevo] || {label:h.estado_nuevo}).label)}${h.nota ? `<small>${esc(h.nota)}</small>` : ''}</span><time>${when(h.created_at)}</time></li>`).join('');
    let pie = '';
    if (o.estado === 'retenido') {
      pie = ADMIN ? `<div class="hold-box"><b class="badge-ret">Retenido por crédito</b><p style="margin:6px 0">${esc(o.motivo_retencion || '')}</p>
        <div style="display:flex;gap:8px;margin-top:8px"><button class="btn pri" style="flex:1" data-act="autorizar" data-id="${o.id}">Autorizar pedido</button><button class="btn" data-act="estado" data-id="${o.id}" data-v="cancelado">Rechazar</button></div></div>`
        : `<p class="muted">Retenido por crédito: lo decide un administrador.</p>`;
    } else if (st.next || st.prev) {
      pie = `<div style="display:flex;gap:8px">${st.prev && !lock ? `<button class="btn" style="height:44px" data-act="estado" data-id="${o.id}" data-v="${st.prev}">${I.back || ''}Volver</button>` : ''}${st.next ? `<button class="btn pri" style="flex:1;height:44px" data-act="estado" data-id="${o.id}" data-v="${st.next}">${esc(st.nextLabel)}</button>` : ''}</div>
        ${lock ? lockNota(st.next ? `Se puede pasar a ${esc((ST[st.next] || {}).label || st.next).toLowerCase()}, pero para ${ADMIN ? 'modificarlo, cancelarlo o volverlo atrás' : 'volverlo atrás'} hace falta el PIN de los dueños.` : 'Para cambiarlo hace falta el PIN de los dueños.') : ''}
        ${ADMIN && ACTIVOS.includes(o.estado) && !lock ? `<button class="btn" data-act="ped-editar" data-id="${o.id}">${I.adj || ''}Modificar pedido</button>` : ''}
        ${ADMIN && ACTIVOS.includes(o.estado) && !lock ? (ov.cancelar ? `<div class="cancel-row"><span style="flex:1">¿Cancelar ${esc(o.codigo)}? La mercadería vuelve al stock.</span><button class="btn sm" data-act="cancelar-no">No</button><button class="btn sm" style="background:var(--danger-strong);border-color:var(--danger-strong);color:#fff" data-act="estado" data-id="${o.id}" data-v="cancelado">Sí, cancelar</button></div>` : `<button class="link" style="color:var(--danger);align-self:flex-start" data-act="cancelar-preguntar">Cancelar pedido</button>`) : ''}`;
    } else if (o.estado === 'entregado' && ADMIN && lock) {
      pie = `<span class="btn" style="cursor:default">${esc(st.label)}</span>${lockNota('Para modificar la entrega o eliminarlo hace falta el PIN de los dueños.')}`;
    } else if (o.estado === 'entregado' && ADMIN) {
      pie = `<div class="pie-entregado"><span class="btn" style="cursor:default">${esc(st.label)}</span>
          <button class="btn pri" data-act="ped-editar" data-id="${o.id}">${I.adj || ''}Modificar entrega</button></div>
        ${ov.eliminar ? `<div class="cancel-row"><span style="flex:1">¿Eliminar ${esc(o.codigo)}? La mercadería vuelve al stock y el pedido sale de la cuenta corriente de ${esc(c.es_varios ? 'Ventas varias' : (c.negocio || 'el cliente'))}.</span><button class="btn sm" data-act="eliminar-no">No</button><button class="btn sm" style="background:var(--danger-strong);border-color:var(--danger-strong);color:#fff" data-act="eliminar-si" data-id="${o.id}">Sí, eliminar</button></div>`
          : `<button class="link" style="color:var(--danger);align-self:flex-start" data-act="eliminar-preguntar">Eliminar pedido (lo devolvieron)</button>`}`;
    } else pie = `<span class="btn" style="cursor:default">${esc(st.label || o.estado)}</span>`;
    return drawer('Pedido ' + o.codigo,
      `<div><span class="oid">${esc(o.codigo)}</span><h2>${esc(c.es_varios ? 'Venta varia' : (c.negocio || ''))}</h2><span class="muted" style="font-size:13.5px">${when(o.created_at)} · ${o.suc ? sucDe(o.suc).nombre : 'cargado en el panel'}</span></div>`,
      `<div style="display:flex;justify-content:space-between;align-items:center"><span class="eyebrow">Estado</span>${stBadge(o.estado)}</div>
       <dl class="kv">${c.es_varios ? `<dt>Comprador</dt><dd>${esc(o.comprador || 'Sin nombre')}</dd><dt>Pago</dt><dd>De contado, al entregar</dd>` : `<dt>Contacto</dt><dd>${esc(c.contacto || '—')}</dd><dt>WhatsApp</dt><dd class="mono">${esc(c.whatsapp || '—')}</dd><dt>Dirección</dt><dd>${esc(c.direccion || '—')}</dd>`}<dt>Entrega</dt><dd>${o.entrega === 'retiro' ? 'Retira' : 'Envío'}</dd>${o.autorizado_por ? `<dt>Autorizó</dt><dd>${esc(o.autorizado_por)}: ${esc(o.autorizado_motivo || '')}</dd>` : ''}</dl>
       ${o.notas ? `<div class="note-box"><b>Notas:</b> ${esc(o.notas)}</div>` : ''}
       <div><span class="eyebrow">Productos</span><table class="items-tbl"><thead><tr><th>Producto</th><th class="r">Cantidad</th>${ADMIN ? '<th class="r">Precio</th><th class="r">Subtotal</th>' : ''}</tr></thead><tbody>${items}</tbody>${ADMIN ? `<tfoot><tr><td colspan="3">Total cotizado</td><td class="r">${money(o.total)}</td></tr></tfoot>` : ''}</table></div>
       ${o.mensaje_original && ADMIN ? `<div class="note-box"><b>Lo que dijo el dueño:</b> ${esc(o.mensaje_original)}</div>` : ''}
       <div><span class="eyebrow">Movimientos</span><ul class="hist" style="margin-top:8px">${hist}</ul></div>`,
      pie);
  }

  /* Busca un producto por nombre u otro nombre (sin mayúsculas ni acentos) */
  const normP = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const buscarProd = n => { const k = normP(n); return k ? D.productos.find(p => normP(p.nombre) === k || (p.alias || []).some(a => normP(a) === k)) : null; };
  /* En stock se carga solo producto y cantidad: la unidad es la del producto. Solo se elige para un producto nuevo. */
  function lineasHTML(lineas, conPrecio, stock) {
    return `<div class="lines" id="lineas">${lineas.map((l, i) => { const pr = stock && buscarProd(l.producto), u = pr ? pr.unidad_base : l.unidad; return `<div class="line${stock ? ' line-stock' : ''}" data-i="${i}">
      <div class="fld"><label>Producto</label><input list="dl-prod" data-k="producto" data-in="${stock ? 'linea-prod' : 'linea-ped'}" value="${esc(l.producto || '')}" placeholder="Asado"></div>
      <div class="fld"><label>Cantidad</label><input type="number" min="0" step="any" data-k="cantidad" value="${esc(l.cantidad ?? '')}"></div>
      <div class="fld"><label>${stock ? (pr ? 'Se cuenta en' : 'Producto nuevo, en') : 'Unidad'}</label><select data-k="unidad" ${pr ? 'disabled' : ''}>${Object.keys(UNID).map(u2 => `<option value="${u2}" ${u === u2 ? 'selected' : ''}>${UNID[u2][stock ? 1 : 0]}</option>`).join('')}</select></div>
      ${conPrecio ? `<div class="fld"><label>Precio x unidad</label><input type="number" min="0" step="1" data-k="precio" value="${esc(l.precio ?? '')}" placeholder="opcional"></div>` : '<div></div>'}
      <button class="icon-btn" data-act="linea-quitar" data-i="${i}" aria-label="Quitar">${I.trash || '×'}</button></div>`; }).join('')}</div>
      <datalist id="dl-prod">${D.productos.map(p => `<option value="${esc(p.nombre)}">`).join('')}</datalist>
      <button class="link" data-act="linea-agregar" style="align-self:flex-start">${I.plus || ''} Agregar producto</button>`;
  }
  function leerLineas() {
    return [...document.querySelectorAll('#lineas .line')].map(r => {
      const g = k => r.querySelector(`[data-k="${k}"]`)?.value?.trim() ?? '';
      const o = { producto:g('producto'), cantidad:g('cantidad') === '' ? null : +g('cantidad'), unidad:g('unidad') || 'kg' };
      const p = g('precio'); if (p !== '') o.precio = +p;
      return o;
    });
  }
  function equivHTML(det) {
    return `<div class="adv"><b>Falta saber cuánto trae cada unidad:</b>${det.map((d, i) => `<div class="grid2" style="margin-top:6px;align-items:end"><span>1 ${esc(UNID[d.unidad]?.[0] || d.unidad)} de ${esc(d.producto)} =</span><div class="fld" style="margin:0"><input type="number" min="0" step="any" data-eq="${i}" placeholder="${esc(UNID[d.unidad_base]?.[1] || d.unidad_base)}"></div></div>
      <button type="button" class="link" data-act="manejar-en" data-i="${i}" style="margin-top:4px">O manejar ${esc(d.producto)} en ${esc(UNID[d.unidad]?.[1] || d.unidad)} (sin convertir)</button>`).join('')}</div>`;
  }

  const MEDIOS_VARIA = [['efectivo','Efectivo'], ['transferencia','Transferencia'], ['cheque','Cheque'], ['e-cheq','E-cheq'], ['otro','Otro']];
  const esVariaNp = d => !!d.cliente && d.cliente === clienteVarios()?.id;
  function ovNuevoPedido(ov) {
    const d = ov.data, vv = clienteVarios();
    const body = `<form class="form" id="np-form" onsubmit="return false">
      <div class="fld"><label>Cliente</label><select id="np-cli" data-act-change="np-cli"><option value="">Elegí un cliente…</option>${vv ? `<option value="${vv.id}" ${d.cliente === vv.id ? 'selected' : ''}>Ventas varias (gente que no es cliente registrado)</option>` : ''}<optgroup label="Clientes">${registrados(true).map(c => `<option value="${c.id}" ${d.cliente === c.id ? 'selected' : ''}>${esc(c.negocio)}${c.contacto ? ' · ' + esc(c.contacto) : ''}</option>`).join('')}</optgroup></select></div>
      <div class="fld np-comp" ${vv && d.cliente === vv.id ? '' : 'hidden'}><label for="np-comprador">Quién compra <span class="muted">(opcional)</span></label><input id="np-comprador" value="${esc(d.comprador || '')}" placeholder="Nombre de la persona"></div>
      ${lineasHTML(d.lineas, true)}
      <div class="grid2"><div class="fld"><label>Total cotizado ($)</label><input id="np-total" type="number" min="0" step="1" value="${esc(d.total ?? '')}" placeholder="Si no, suma los precios"></div>
      <div class="fld np-entrega" ${esVariaNp(d) ? 'hidden' : ''}><label>Entrega</label><select id="np-entrega"><option value="envio">Envío</option><option value="retiro" ${d.entrega === 'retiro' ? 'selected' : ''}>Retira</option></select></div>
      <div class="fld np-varia" ${esVariaNp(d) ? '' : 'hidden'}><label for="np-medio">Forma de pago</label><select id="np-medio" data-act-change="np-medio">${MEDIOS_VARIA.map(([v, l]) => `<option value="${v}" ${(d.medio || 'efectivo') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      <div class="fld np-varia np-arch" ${esVariaNp(d) && (d.medio || 'efectivo') !== 'efectivo' ? '' : 'hidden'}>
        <label for="np-archivo">Comprobante <span class="muted">(foto o PDF${(d.medio || 'efectivo') === 'transferencia' ? ', obligatorio en transferencias' : ''})</span></label>
        ${d.archivo ? `<div class="np-archivo-ok">📎 ${esc(d.archivo.name)} <span class="muted">· ${Math.max(1, Math.round(d.archivo.size / 1024))} KB</span> <button type="button" class="link" data-act="np-archivo-quitar">Cambiar</button></div>`
          : `<input id="np-archivo" type="file" accept="image/*,application/pdf" data-act-change="np-archivo">`}
      </div>
      <p class="muted np-varia" style="margin:0;font-size:13px" ${esVariaNp(d) ? '' : 'hidden'}>La venta varia queda cobrada y entregada. Si es en efectivo entra a la Caja del día.</p>
      <div class="fld"><label>Notas</label><input id="np-notas" value="${esc(d.notas || '')}"></div>
      ${d.equiv ? equivHTML(d.equiv) : ''}
      ${d.rev ? resumenRev(d.rev) : ''}
      ${d.error ? `<div class="err-box">${esc(d.error)}</div>` : ''}
    </form>`;
    const act = d.rev ? `<button class="btn" data-act="np-editar">Corregir</button><button class="btn pri" data-act="np-confirmar">${d.rev.cliente?.es_varios ? 'Cobrar venta' : d.rev.retenido ? 'Cargar como retenido' : 'Confirmar pedido'}</button>`
      : `<button class="btn" data-act="cerrar">Cancelar</button><button class="btn pri" data-act="np-revisar">Revisar</button>`;
    return modal('Cargar pedido', 'Pedido cotizado', 'Cargar pedido', body, act);
  }
  /* Modificar un pedido ya cargado (también entregado): ajusta stock y cuenta corriente con la diferencia */
  function ovEditarPedido(ov) {
    const d = ov.data, o = d.pedido, entregado = o.estado === 'entregado';
    const body = `<form class="form" id="ed-form" onsubmit="return false">
      <p class="muted" style="margin:0">${esc(o.clientes?.es_varios ? 'Ventas varias' + (o.comprador ? ' · ' + o.comprador : '') : (o.clientes?.negocio || ''))} · total actual ${money(o.total)}</p>
      ${lineasHTML(d.lineas, true)}
      <div class="fld"><label>Total ($)</label><input id="ed-total" type="number" min="0" step="1" value="${esc(d.total ?? '')}" placeholder="Si no, suma los precios"></div>
      <div class="note-box">${entregado ? 'Al guardar se ajusta el stock (solo la diferencia) y la cuenta corriente del cliente con el total nuevo.' : 'Al guardar se ajusta el stock con la diferencia.'}</div>
      ${d.equiv ? equivHTML(d.equiv) : ''}
      ${d.error ? `<div class="err-box">${esc(d.error)}</div>` : ''}
    </form>`;
    return modal('Modificar ' + o.codigo, o.codigo, entregado ? 'Modificar entrega' : 'Modificar pedido', body,
      `<button class="btn" data-act="ped-volver" data-id="${o.id}">Volver</button><button class="btn pri" data-act="ped-guardar">Guardar cambios</button>`);
  }
  function resumenRev(r) {
    const adv = (r.advertencias || []).map(a => a.tipo === 'stock_bajo' ? `Stock: quedan ${num(a.stock)} ${a.unidad} de ${a.producto} y el pedido lleva ${num(a.pedido)}.`
      : a.tipo === 'total_distinto' ? `El total dicho (${money(a.total_dicho)}) no coincide con la suma de precios (${money(a.suma_items)}).` : '').filter(Boolean);
    if (r.cliente.es_varios) {
      const d = ui.overlay?.data || {}, medio = d.medio || 'efectivo';
      const pago = medio === 'efectivo' ? 'Cobrada en <b>efectivo</b>: entra a la Caja del día.'
        : `Cobrada por <b>${esc(medio)}</b>${d.archivo ? ` · comprobante: ${esc(d.archivo.name)}` : ''}.`;
      return `<div class="note-box"><b>Venta varia${d.comprador ? ' · ' + esc(d.comprador) : ''} · ${money(r.total)}</b><br>${pago} Queda entregada.</div>${adv.map(a => `<div class="adv">${esc(a)}</div>`).join('')}`;
    }
    return `<div class="note-box"><b>${esc(r.cliente.negocio)} · ${money(r.total)}</b><br>Saldo ${money(r.saldo)} · vencido ${money(r.vencido)} · sin entregar ${money(r.comprometido)}${r.condicion === 'cc' ? ` · límite ${money(r.limite)}` : ' · contado'}</div>
      ${r.retenido ? `<div class="err-box">${esc(r.motivo)} Va a quedar retenido hasta que se autorice.</div>` : ''}
      ${adv.map(a => `<div class="adv">${esc(a)}</div>`).join('')}`;
  }

  function ovCliente(ov) {
    const c = ov.data || {}, s = D.saldos[c.id] || {}, nuevo = !c.id;
    const mov = ov.mov || [];
    const tieneInicial = mov.some(m => m.tipo === 'saldo_inicial');
    const TIPO = { saldo_inicial:'Saldo inicial', cargo:'Pedido entregado', pago:'Pago', anulacion:'Anulación', ajuste:'Ajuste' };
    const form = `<form class="form" id="cli-form" onsubmit="return false">
      <div class="grid2"><div class="fld"><label>Negocio</label><input name="negocio" value="${esc(c.negocio || '')}" required></div><div class="fld"><label>Contacto</label><input name="contacto" value="${esc(c.contacto || '')}"></div></div>
      <div class="grid2"><div class="fld"><label>WhatsApp</label><input name="whatsapp" value="${esc(c.whatsapp || '')}" placeholder="261 555-1234"></div><div class="fld"><label>Dirección</label><input name="direccion" value="${esc(c.direccion || '')}"></div></div>
      ${c.es_varios ? `<div class="note-box">Acá van las ventas a gente que no es cliente registrado. Es de contado: cada venta se cobra sola al entregarla, así que no genera deuda. Al cargar el pedido podés anotar quién compró.</div>
      <input type="hidden" name="condicion" value="contado"><input type="hidden" name="activo" value="on">` : `<div class="grid3"><div class="fld"><label>Condición</label><select name="condicion"><option value="cc">Cuenta corriente</option><option value="contado" ${c.condicion === 'contado' ? 'selected' : ''}>Contado</option></select></div>
        <div class="fld"><label>Plazo (días)</label><input name="plazo_dias" type="number" min="0" value="${esc(c.plazo_dias ?? 15)}"></div>
        <div class="fld"><label>Límite de crédito ($)</label><input name="limite_credito" type="number" min="0" step="1000" value="${esc(c.limite_credito ?? 0)}"></div></div>`}
      <div class="fld"><label>Otros nombres (separados por comas)</label><input name="alias" value="${esc((c.alias || []).join(', '))}" placeholder="lo de Juan, Don Juan"></div>
      ${nuevo ? `<div class="grid3"><div class="fld"><label>Saldo al empezar</label><select name="saldo_signo"><option value="debe">Nos debe</option><option value="favor">A favor del cliente</option></select></div><div class="fld"><label>Importe ($)</label><input name="saldo_inicial" type="number" min="0" step="1" placeholder="0"></div><div class="fld"><label>Vence el <small>(si debe)</small></label><input name="saldo_vence" type="date" value="${ymd(new Date())}"></div></div>` : ''}
      <label class="chk"><input type="checkbox" name="acepta_whatsapp" ${c.acepta_whatsapp !== false ? 'checked' : ''}> Aceptó recibir avisos por WhatsApp</label>
      <label class="chk"><input type="checkbox" name="recibe_recordatorios" ${c.recibe_recordatorios !== false ? 'checked' : ''}> Recibe recordatorios de saldo</label>
      ${!nuevo && !c.es_varios ? `<label class="chk"><input type="checkbox" name="activo" ${c.activo !== false ? 'checked' : ''}> Cliente activo</label>` : ''}
      ${ov.error ? `<div class="err-box">${esc(ov.error)}</div>` : ''}
      <div><button class="btn pri" data-act="cli-guardar">${nuevo ? 'Crear cliente' : 'Guardar cambios'}</button></div></form>
      ${!nuevo && !c.es_varios && ADMIN ? cliBorrar(ov, c) : ''}`;
    const cuenta = nuevo ? '' : `
      <div class="kpis" style="grid-template-columns:repeat(2,1fr)"><div class="kpi"><span class="eyebrow">Saldo</span><span class="v" style="font-size:22px">${money(s.saldo)}</span></div><div class="kpi"><span class="eyebrow">Vencido</span><span class="v ${+s.vencido > 0 ? 'money-neg' : ''}" style="font-size:22px">${money(s.vencido)}</span></div></div>
      <form class="sec-card" id="pago-form" onsubmit="return false"><h3>Registrar pago</h3><div class="grid3"><div class="fld"><label>Importe ($)</label><input name="importe" type="number" min="0" step="1"></div><div class="fld"><label>Medio</label><select name="medio"><option>efectivo</option><option>transferencia</option><option value="deposito">depósito</option><option>cheque</option><option value="e-cheq">e-cheq</option><option value="retención">retención (ganancias)</option><option>otro</option><optgroup label="Suman a la cuenta"><option value="__gasto">gastos (suma)</option><option value="__rechazado">cheque rechazado (suma)</option></optgroup></select></div><div class="fld"><label>Banco emisor</label><input name="banco" placeholder="Desde dónde pagó"></div></div><div class="grid3"><div class="fld"><label>Banco receptor</label><input name="receptor" placeholder="Transferencia: dónde entró"></div><div class="fld"><label>N.º de cheque o e-cheq</label><input name="numero" placeholder="Solo cheque o e-cheq"></div><div class="fld"><label>Fecha de cobro</label><input name="cobro" type="date"></div></div><div class="fld"><label>Detalle <small>(gastos o cheque rechazado)</small></label><input name="detalle" placeholder="Ej.: flete, gastos bancarios, motivo del rechazo"></div><p class="muted" style="margin:0;font-size:13px">Gastos y cheque rechazado <b>suman</b> a lo que debe; los demás medios son pagos y restan.</p><div><button class="btn pri" data-act="pago" data-id="${c.id}">Registrar</button></div></form>
      ${!tieneInicial && !c.es_varios ? `<form class="sec-card" id="ini-form" onsubmit="return false"><h3>Saldo inicial</h3><p class="muted" style="margin:0;font-size:13px">Lo que debía (o tenía a favor) al empezar con el sistema. Se carga una sola vez.</p><div class="grid3"><div class="fld"><label>Saldo</label><select name="signo"><option value="debe">Nos debe</option><option value="favor">A favor del cliente</option></select></div><div class="fld"><label>Importe ($)</label><input name="importe" type="number" min="0" step="1"></div><div class="fld"><label>Vence el <small>(si debe)</small></label><input name="vence" type="date" value="${ymd(new Date(Date.now() + (+c.plazo_dias || 0) * 864e5))}"></div></div><button class="btn" data-act="saldo-inicial" data-id="${c.id}">Cargar saldo inicial</button></form>` : ''}
      <div class="cta-det"><div class="cta-h"><span class="eyebrow">Cuenta corriente detallada</span>${mov.length ? `<span class="cta-bajar"><button class="btn pri" data-act="pdf-cuenta" data-id="${c.id}">${I.in || ''}Descargar en PDF</button><button class="btn" data-act="xls-cuenta" data-id="${c.id}">${I.in || ''}Descargar en Excel</button></span>` : ''}</div>
        ${ov.cargando ? '<p class="muted">Cargando movimientos…</p>' : mov.length ? `<div class="cta-wrap"><table class="cta-tbl"><thead><tr><th>Fecha</th><th>Detalle</th><th class="r">Importe</th><th class="r">Saldo</th></tr></thead><tbody>${filasCuenta(mov, ov.items || []).map(f => `<tr class="${f.pago ? 'es-pago' : ''}"><td class="mono">${esc(f.fecha.replace(/\/\d{4}$/, ''))}<span class="yy">/${esc(f.fecha.slice(-2))}</span></td><td><b>${esc(f.producto)}</b> ${esc(f.variedad)}${f.banco ? ` <small>${esc(f.banco)}</small>` : ''}${f.comprobante ? btnComp(f.comprobante) : ''}${f.cantidad != null ? `<small>${num(f.cantidad)}${f.precio != null ? ' × ' + money(f.precio) : ''}</small>` : ''}</td><td class="r mono">${f.pago ? `<span class="cta-pago">− ${money(f.pago)}</span>` : money(f.total)}</td><td class="r mono"><b>${money(f.saldo)}</b></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin movimientos.</p>'}</div>
      ${ADMIN && !c.es_varios ? faltanteHTML(ov, c) + ccEditor(ov, c, mov) : ''}`;
    return drawer(nuevo ? 'Nuevo cliente' : c.negocio, `<div><span class="eyebrow">${nuevo ? 'Nuevo cliente' : 'Cliente'}</span><h2>${esc(nuevo ? 'Nuevo cliente' : c.negocio)}</h2></div>`, cuenta + form);
  }

  /* Mercadería faltante (faltó algo en el inventario y se le cobra a alguien): suma a su cuenta y descuenta el stock */
  function faltanteHTML(ov, c) {
    if (!ov.faltAbierto) return `<div style="margin-bottom:8px"><button class="btn" data-act="falt-abrir">${I.plus || ''}Agregar mercadería faltante</button></div>`;
    const prods = (D.productos || []).filter(p => p.activo !== false);
    return `<form class="sec-card" id="falt-form" onsubmit="return false"><h3>Mercadería faltante</h3>
      <p class="muted" style="margin:0;font-size:13px">Suma a la cuenta de ${esc(c.negocio)} y se descuenta del stock (columna Faltantes). No cuenta como venta.</p>
      ${prods.length ? `<div class="grid3"><div class="fld"><label>Producto</label><select name="producto"><option value="">Elegí…</option>${prods.map(p => `<option value="${p.id}">${esc(p.nombre)} (${esc((UNID[p.unidad_base] || [p.unidad_base, p.unidad_base])[1])})</option>`).join('')}</select></div><div class="fld"><label>Cantidad</label><input name="cantidad" type="number" min="0" step="any" placeholder="1"></div><div class="fld"><label>Precio por unidad ($)</label><input name="precio" type="number" min="0" step="1"></div></div>
      <div class="fld"><label>Detalle <small>(opcional)</small></label><input name="detalle" placeholder="Ej.: faltó en el inventario del sábado"></div>
      <div class="row"><button class="btn" data-act="falt-abrir">Cancelar</button><button class="btn pri" data-act="falt-guardar" data-id="${c.id}">Cargar faltante</button></div>` : '<p class="muted">Cargando productos…</p>'}</form>`;
  }

  /* Corregir la cuenta corriente a mano: pasar un pago a otro cliente, cambiar importe o medio, eliminar,
     o hacer un ajuste (merma, descuento, algo que faltó cobrar). Lo que viene de un pedido se corrige desde el pedido. */
  const MEDIOS_PAGO = ['efectivo', 'transferencia', 'deposito', 'cheque', 'e-cheq', 'retención', 'otro'];
  function ccEditor(ov, c, mov) {
    if (!ov.ccAbierto) return `<div><button class="btn" data-act="cc-abrir">${I.adj || ''}Corregir cuenta corriente</button></div>`;
    const fch = d => new Date(d).toLocaleDateString('es-AR', { day:'2-digit', month:'2-digit', year:'2-digit' });
    const nombre = m => m.tipo === 'pago' ? 'Pago' + (m.medio ? ' · ' + m.medio : '')
      : m.tipo === 'ajuste' ? 'Ajuste a favor' : m.tipo === 'anulacion' ? (/^ajuste/i.test(m.nota || '') ? 'Ajuste en contra' : /^cheque rechazado/i.test(m.nota || '') ? 'Cheque rechazado' : 'Anulación')
      : m.tipo === 'saldo_inicial' ? 'Saldo inicial' : m.pedido_id ? 'Pedido entregado' : /^faltante/i.test(m.nota || '') ? 'Faltante de mercadería' : /^gasto/i.test(m.nota || '') ? 'Gasto' : 'Cargo';
    const signo = m => ['pago', 'ajuste'].includes(m.tipo) ? '− ' : '';
    const otros = registrados().filter(x => x.id !== c.id).sort((a, b) => a.negocio.localeCompare(b.negocio, 'es'));
    const E = ov.cc || {};
    const opForm = m => {
      if (E.id !== m.id) return '';
      const motivo = `<div class="fld"><label for="cc-motivo">Motivo</label><input id="cc-motivo" placeholder="Ej.: se cargó en el cliente equivocado"></div>`;
      const pie = (txt, peligro) => `<div class="cc-op-btns"><button class="btn sm" data-act="cc-op-no">Cancelar</button><button class="btn sm ${peligro ? 'peligro' : 'pri'}" data-act="cc-guardar">${txt}</button></div>`;
      if (E.modo === 'mover') return `<div class="cc-op"><div class="fld"><label for="cc-dest">Pasar a</label><select id="cc-dest"><option value="">Elegí el cliente correcto…</option>${otros.map(x => `<option value="${x.id}">${esc(x.negocio)}${x.activo === false ? ' (desactivado)' : ''}</option>`).join('')}</select></div>${motivo}${pie('Pasar a este cliente')}</div>`;
      if (E.modo === 'eliminar') return `<div class="cc-op"><p style="margin:0">¿Eliminar este movimiento de ${money(m.importe)}? El saldo de ${esc(c.negocio)} se recalcula.</p>${motivo}${pie('Sí, eliminar', true)}</div>`;
      return `<div class="cc-op"><div class="grid2"><div class="fld"><label for="cc-imp">Importe ($)</label><input id="cc-imp" type="number" min="0" step="1" value="${esc(+m.importe)}" ${m.pedido_id ? 'disabled' : ''}></div>
        ${m.tipo === 'pago' ? `<div class="fld"><label for="cc-medio">Medio</label><select id="cc-medio">${[...new Set([...MEDIOS_PAGO, m.medio].filter(Boolean))].map(x => `<option ${x === m.medio ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>` : ''}</div>
        ${motivo}${pie('Guardar cambio')}</div>`;
    };
    const cerrado = m => diaDe(m.created_at) < hoyY() && !pinAbierto();
    const hayCerrados = mov.some(cerrado);
    const filas = [...mov].reverse().map(m => {
      const acc = cerrado(m)
        ? `${m.pedido_id ? `<button class="link" data-act="abrir-pedido" data-id="${m.pedido_id}">Ver pedido</button>` : ''}<span class="cc-lock">${IC_LOCK}Día cerrado</span>`
        : m.pedido_id
        ? `<button class="link" data-act="abrir-pedido" data-id="${m.pedido_id}">Ver pedido</button>${m.tipo === 'pago' ? `<button class="link" data-act="cc-op" data-v="editar" data-id="${m.id}">Cambiar medio</button>` : ''}`
        : `<button class="link" data-act="cc-op" data-v="editar" data-id="${m.id}">Editar</button>${m.tipo === 'pago' ? `<button class="link" data-act="cc-op" data-v="mover" data-id="${m.id}">Pasar a otro cliente</button>` : ''}<button class="link" style="color:var(--danger)" data-act="cc-op" data-v="eliminar" data-id="${m.id}">Eliminar</button>`;
      const det = (m.nota || '').replace(/^Comprobante por WhatsApp · /, '');
      return `<li class="${E.id === m.id ? 'abierto' : ''}"><div class="cc-row"><div><b>${esc(nombre(m))}</b><small>${fch(m.created_at)}${det ? ' · ' + esc(det) : ''}</small></div>
        <span class="mono">${signo(m)}${money(m.importe)}</span></div><div class="cc-acc">${acc}</div>${opForm(m)}</li>`;
    }).join('');
    const aj = ov.ccAjuste ? `<form class="cc-op" id="cc-aj-form" onsubmit="return false"><span class="eyebrow">Ajuste a mano</span>
        <div class="grid2"><div class="fld"><label for="cc-aj-imp">Importe ($)</label><input id="cc-aj-imp" name="importe" type="number" min="0" step="1"></div>
        <div class="fld"><label for="cc-aj-s">Tipo</label><select id="cc-aj-s" name="sentido"><option value="a_favor">A favor del cliente (merma, descuento): baja lo que debe</option><option value="en_contra">En contra (faltó cobrar algo): sube lo que debe</option></select></div></div>
        <div class="fld"><label for="cc-aj-m">Motivo</label><input id="cc-aj-m" name="motivo" placeholder="Ej.: diferencia de 2 kg en el pedido del lunes"></div>
        <div class="cc-op-btns"><button type="button" class="btn sm" data-act="cc-ajuste">Cancelar</button><button class="btn sm pri" data-act="cc-ajuste-guardar">Guardar ajuste</button></div></form>` : '';
    return `<div class="sec-card cc-edit"><div class="cc-edit-h"><h3>Corregir cuenta corriente</h3><span><button class="btn sm" data-act="cc-ajuste">${I.plus || ''}Ajuste a mano</button><button class="btn sm" data-act="cc-abrir">Cerrar</button></span></div>
      <p class="muted" style="margin:0;font-size:13px">Pagos y ajustes se pueden editar, pasar a otro cliente o eliminar. Lo que viene de un pedido se corrige desde el pedido (Modificar entrega). Cada cambio queda registrado con el motivo.</p>
      ${hayCerrados ? `<div class="dia-aviso">${IC_LOCK}<span>Los movimientos de días anteriores se corrigen con el PIN de los dueños. Un ajuste a mano con fecha de hoy se puede hacer igual.</span><button class="btn sm" data-act="pin-abrir">Desbloquear con PIN</button></div>` : ''}
      ${aj}${mov.length ? `<ul class="cc-list">${filas}</ul>` : '<p class="muted">Sin movimientos.</p>'}</div>`;
  }

  /* Eliminar un cliente (p. ej. cargado dos veces). Si ya tiene pedidos o cuenta corriente, se pasa todo al correcto. */
  function cliBorrar(ov, c) {
    const B = ov.borrar;
    if (!B) return `<button class="link" style="color:var(--danger);align-self:flex-start" data-act="cli-borrar">Eliminar cliente</button>`;
    if (!B.ped && !B.mov) return `<div class="borrar-cli"><div class="cancel-row"><span style="flex:1">¿Eliminar a <b>${esc(c.negocio)}</b>? No tiene pedidos ni movimientos, así que se borra del todo. No se puede deshacer.</span>
      <button class="btn sm" data-act="cli-borrar-no">No</button><button class="btn sm peligro" data-act="cli-borrar-si">Sí, eliminar</button></div></div>`;
    const otros = registrados().filter(x => x.id !== c.id).sort((a, b) => a.negocio.localeCompare(b.negocio, 'es'));
    const dest = otros.find(x => x.id === B.destino);
    const que = [B.ped ? `${B.ped} ${B.ped === 1 ? 'pedido' : 'pedidos'}` : '', B.mov ? `${B.mov} ${B.mov === 1 ? 'movimiento' : 'movimientos'} en la cuenta corriente` : ''].filter(Boolean).join(' y ');
    return `<div class="borrar-cli"><b>${esc(c.negocio)} tiene ${que}.</b>
      <p>Para no perder nada, si está cargado dos veces elegí el cliente correcto: le pasamos los pedidos, la cuenta corriente y sus otros nombres, y este se elimina.</p>
      <div class="fld"><label for="cli-destino">Pasar todo a</label><select id="cli-destino" data-act-change="cli-destino"><option value="">Elegí el cliente correcto…</option>${otros.map(x => `<option value="${x.id}" ${x.id === B.destino ? 'selected' : ''}>${esc(x.negocio)}${x.activo === false ? ' (desactivado)' : ''}</option>`).join('')}</select></div>
      <div class="borrar-btns"><button class="btn sm" data-act="cli-borrar-no">Cancelar</button>
        <button class="btn sm peligro" data-act="cli-borrar-si" ${dest ? '' : 'disabled'}>${dest ? `Sí, pasar todo a ${esc(dest.negocio)} y eliminar` : 'Pasar todo y eliminar'}</button></div>
      <p class="muted">Si no es un repetido y solo no querés que aparezca, destildá «Cliente activo» y guardá.</p></div>`;
  }

  /* Planilla o remito en foto/PDF → la IA lee los renglones y completa el formulario para revisar */
  const aBase64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  async function prepararArchivo(f) {
    if (f.type === 'application/pdf') {
      if (f.size > 9e6) throw new Error('El PDF pesa mucho (máximo 9 MB).');
      return { tipo: 'application/pdf', archivo: aBase64(await f.arrayBuffer()) };
    }
    let img;
    try { img = await createImageBitmap(f); } catch { throw new Error('No pude abrir la imagen. Probá con una foto JPG o PNG.'); }
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
    return { tipo: 'image/jpeg', archivo: aBase64(await blob.arrayBuffer()) };
  }
  async function leerPlanilla(f) {
    const d = ui.overlay.data;
    d.lineas = leerLineas(); d.fecha = $('#cg-fecha')?.value || d.fecha; d.proveedor = $('#cg-prov')?.value || d.proveedor; d.nota = $('#cg-nota')?.value || d.nota;
    d.leyendo = true; d.error = null; d.dudas = null; renderOverlay();
    try {
      const body = await prepararArchivo(f);
      const { data: r, error } = await sb.functions.invoke('leer-planilla', { body });
      if (error || !r?.ok) throw new Error(r?.error === 'sin_permiso' ? 'Solo un administrador puede cargar planillas.' : 'No pude leer la planilla. Probá con una foto más nítida y derecha.');
      if (!r.items.length) throw new Error('No encontré renglones de mercadería en la planilla.');
      const dudas = r.dudas ? [r.dudas] : [];
      const nuevas = r.items.map(i => {
        const pr = buscarProd(i.producto);
        if (pr && i.unidad && i.unidad !== pr.unidad_base && (i.unidad === 'kg' || pr.unidad_base === 'kg')) dudas.push(`${pr.nombre} viene en ${UNID[i.unidad]?.[1] || i.unidad} y se cuenta en ${UNID[pr.unidad_base]?.[1] || pr.unidad_base}`);
        return { producto: pr ? pr.nombre : i.producto, cantidad: i.cantidad, unidad: pr ? pr.unidad_base : (i.unidad || 'kg') };
      });
      const conDatos = d.lineas.filter(l => l.producto || l.cantidad != null);
      d.lineas = [...conDatos, ...nuevas];
      if (r.proveedor && !d.proveedor) d.proveedor = r.proveedor;
      if (r.fecha && r.fecha <= hoyY()) {
        if (diaCerrado(r.fecha)) dudas.push(`La planilla es del ${r.fecha.split('-').reverse().join('/')}: se carga con fecha de hoy (los días anteriores están cerrados)`);
        else d.fecha = r.fecha;
      }
      d.dudas = dudas.join(' · ') || null;
      toast(`Leí ${nuevas.length} ${nuevas.length === 1 ? 'renglón' : 'renglones'}. Revisá y guardá.`);
    } catch (e) { d.error = e.message || String(e); }
    d.leyendo = false; renderOverlay();
  }

  function ovCarga(ov) {
    const d = ov.data, T = { ingreso:['Entrada de mercadería', 'Registrar ingreso', 'Sumar al stock'], venta_local:['Ventas que no pasaron por la caja', 'Ventas por planilla', 'Descontar del stock'], merma:['Salida sin venta', 'Registrar merma', 'Descontar del stock'], conteo:['Conteo físico', 'Conteo de stock', 'Ajustar al conteo'] }[d.tipo];
    const body = `<form class="form" id="cg-form" onsubmit="return false">
      ${d.tipo === 'conteo' ? '<p class="muted" style="margin:0;font-size:13.5px">Poné lo que hay contado; el sistema ajusta la diferencia.</p>' : ''}
      ${d.dudas ? `<div class="adv"><b>Revisá antes de guardar:</b> ${esc(d.dudas)}</div>` : ''}
      ${lineasHTML(d.lineas, false, true)}
      <div class="grid2"><div class="fld"><label>Fecha</label><input id="cg-fecha" type="date" value="${esc(d.fecha || ymd(new Date()))}" max="${hoyY()}" ${pinAbierto() ? '' : `min="${hoyY()}"`}>${pinAbierto() ? '' : '<small class="muted">Días anteriores: solo con el PIN de los dueños.</small>'}</div>
      ${d.tipo === 'ingreso' ? `<div class="fld"><label>Proveedor</label><input id="cg-prov" value="${esc(d.proveedor || '')}"></div>` : `<div class="fld"><label>Nota</label><input id="cg-nota" value="${esc(d.nota || '')}"></div>`}</div>
      ${d.equiv ? equivHTML(d.equiv) : ''}${d.error ? `<div class="err-box">${esc(d.error)}</div>` : ''}</form>`;
    return modal(T[1], T[0], T[1], body, `<button class="btn" data-act="cerrar">Cancelar</button><button class="btn pri" data-act="cg-guardar">${T[2]}</button>`);
  }

  /* Corregir el stock del día de un producto, columna por columna. Cada cambio es un movimiento de stock más:
     mueve el Final y el stock actual igual que una carga. Hoy se corrige libre; un día anterior, con el PIN. */
  const COLS_CORR = [['inicio', 'Inicio'], ['ingresos', 'Entró'], ['ventas_whatsapp', 'Ventas'], ['ventas_local', 'Planilla'], ['mermas', 'Mermas'], ['faltantes', 'Faltantes'], ['ajustes', 'Conteo'], ['stock', 'Final']];
  function corrStockHTML(p) {
    if (!ADMIN || ui.sec !== 'stock') return '';
    const st = (D.stockAl || []).find(x => x.producto_id === p.id);
    if (!st) return '';
    const esHoy = ui.fstock === ymd(new Date()), cerr = diaCerrado(ui.fstock), u = esc(UNID[p.unidad_base]?.[1] || p.unidad_base);
    return `<form class="sec-card corr-stock" id="cs-form" onsubmit="return false"><h3>Corregir el stock ${esHoy ? 'de hoy' : 'del ' + esc(fCorta(ui.fstock))}</h3>
      <p class="muted" style="margin:0 0 4px;font-size:13px">Cambiá solo lo que esté mal (en ${u}). Cada cambio mueve el stock final y el actual, como cualquier carga.${cerr ? ' <b>Ese día ya cerró: te va a pedir el PIN de los dueños.</b>' : ''}</p>
      <div class="grid4">${COLS_CORR.map(([k, t]) => `<div class="fld"><label>${t}${k === 'ajustes' ? ' <small>(+ / −)</small>' : ''}</label><input name="${k}" type="number" ${k === 'ajustes' ? '' : 'min="0" '}step="any" inputmode="decimal" value="${+st[k] || 0}"></div>`).join('')}</div>
      <p class="muted" style="margin:0;font-size:12px">En <b>Final</b> poné el stock real con el que cerró: la diferencia queda en Conteo. Si cambiás otra columna y también el Final, el Final manda.</p>
      <div class="fld"><label>Motivo <small>(opcional)</small></label><input name="motivo" placeholder="Ej.: era nalga, no bola de lomo"></div>
      <div class="row" style="justify-content:space-between;align-items:center"><span class="muted">Final ${esHoy ? 'ahora' : 'del día'}: <b class="mono">${num(st.stock)}</b> ${u}</span><button class="btn pri" data-act="stock-corregir" data-id="${p.id}">Guardar corrección</button></div></form>`;
  }

  function ovProducto(ov) {
    const p = ov.data; if (!p) return '';
    const eqs = (p.equivalencias || []).filter(e => e.unidad !== p.unidad_base);
    const u0 = ov.unidad || p.unidad_base, cambia = u0 !== p.unidad_base, eqU0 = eqs.find(e => e.unidad === u0);
    const body = corrStockHTML(p) + `<form class="form" id="pr-form" onsubmit="return false">
      <div class="grid2"><div class="fld"><label>Nombre</label><input name="nombre" value="${esc(p.nombre)}"></div>
        <div class="fld"><label>Se maneja en</label><select name="unidad_base" data-in="pr-unidad">${Object.keys(UNID).map(u => `<option value="${u}" ${u0 === u ? 'selected' : ''}>${UNID[u][1]}</option>`).join('')}</select></div></div>
      ${cambia ? (() => {
        /* Lo normal: la unidad estaba mal puesta (el cebollón viene en bolsas, no en cajones): lo cargado queda igual, solo cambia el nombre */
        const viejo = UNID[p.unidad_base] || [p.unidad_base, p.unidad_base], nuevo = UNID[u0], conv = ov.convertir;
        const st = (D.stock.find(s => s.producto_id === p.id) || {}).stock;
        return `<div class="adv"><b>Pasar ${esc(p.nombre)} de ${esc(viejo[1])} a ${esc(nuevo[1])}.</b> ¿Qué pasa con lo que ya está cargado${st != null ? ` (${num(st)} ${esc(viejo[1])})` : ''}?
        <label class="chk" style="margin-top:6px"><input type="radio" name="pr-modo" value="igual" data-in="pr-modo" ${conv ? '' : 'checked'}> Ya eran ${esc(nuevo[1])}, estaba mal puesto: solo cambia el nombre${st != null ? ` (quedan ${num(st)} ${esc(nuevo[1])})` : ''}</label>
        <label class="chk"><input type="radio" name="pr-modo" value="convertir" data-in="pr-modo" ${conv ? 'checked' : ''}> Convertir: cambia la forma de venderlo</label>
        ${conv ? `<div class="grid2" style="margin-top:6px;align-items:end"><span>1 ${esc(nuevo[0])} trae</span><div class="fld" style="margin:0"><input type="number" min="0" step="any" id="pr-conv" value="${eqU0 ? esc(eqU0.equivale) : ''}" placeholder="${esc(viejo[1])}"></div></div>` : ''}</div>`;
      })() : ''}
      <div class="fld"><label>Descripción (opcional)</label><input name="descripcion" value="${esc(p.descripcion || '')}" placeholder="Ej.: envasado al vacío"></div>
      <div class="fld"><label>Stock mínimo (${esc(UNID[p.unidad_base]?.[1] || p.unidad_base)})</label><input name="stock_minimo" type="number" min="0" step="any" value="${esc(p.stock_minimo)}"></div>
      <div class="fld"><label>Otros nombres (separados por comas)</label><input name="alias" value="${esc((p.alias || []).join(', '))}"></div>
      <details class="eqs" ${eqs.some(e => +e.equivale !== 1) ? 'open' : ''}><summary>Kilaje y equivalencias (opcional)</summary>
      <p class="muted" style="font-size:13px;margin:6px 0">Completalo solo si el producto también se vende por caja o por bandeja, y cuánto trae cada una.</p>
      ${['kg','unidad','bandeja','cajon','bolsa'].filter(u => u !== p.unidad_base).map(u => { const e = eqs.find(x => x.unidad === u); return `<div class="grid2" style="align-items:end"><span>1 ${UNID[u][0]} =</span><div class="fld" style="margin:0"><input type="number" min="0" step="any" data-eq-u="${u}" value="${e ? esc(e.equivale) : ''}" placeholder="${esc(UNID[p.unidad_base]?.[1] || p.unidad_base)}"></div></div>`; }).join('')}</details>
      <label class="chk"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}> Producto activo</label></form>`;
    const borrar = ov.borrar
      ? `<div class="adv borrar"><b>¿Eliminar ${esc(p.nombre)}?</b> Su stock queda en 0. Si ya figura en pedidos, queda desactivado para no romper esos pedidos; si lo volvés a cargar, arranca de cero.<div class="row" style="margin-top:8px"><button class="btn" data-act="pr-borrar-no">No</button><button class="btn peligro" data-act="pr-borrar-si" data-id="${p.id}">Sí, eliminar</button></div></div>` : '';
    return modal('Producto', 'Producto', p.nombre, body + borrar + (ov.error ? `<div class="err-box">${esc(ov.error)}</div>` : ''), `${ov.borrar ? '' : `<button class="btn btn-borrar" data-act="pr-borrar">Eliminar producto</button>`}<button class="btn" data-act="cerrar">Cancelar</button><button class="btn pri" data-act="pr-guardar" data-id="${p.id}">Guardar</button>`);
  }

  function renderOverlay() {
    const el = $('#overlay'), ov = ui.overlay;
    document.body.classList.toggle('has-drawer', !!ov && ['pedido', 'cliente'].includes(ov.type));
    document.body.classList.toggle('has-modal', !!ov && ['nuevo', 'carga', 'producto', 'editar'].includes(ov.type));
    if (!ov) { el.innerHTML = ''; window.PFX && PFX.overlay(el, ''); return; }
    el.innerHTML = ov.type === 'pedido' ? ovPedido(ov) : ov.type === 'nuevo' ? ovNuevoPedido(ov) : ov.type === 'cliente' ? ovCliente(ov)
      : ov.type === 'carga' ? ovCarga(ov) : ov.type === 'producto' ? ovProducto(ov) : ov.type === 'editar' ? ovEditarPedido(ov) : '';
    window.PFX && PFX.overlay(el, ov.type + ':' + (ov.id || ov.data?.id || ov.tipo || ''));
  }

  /* ---------- Menú del celular: barra arriba con "Menú" y un panel lateral con nombres ---------- */
  const IC_MENU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  const IC_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const IC_GO = '<svg class="mm-go" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  const secLabel = () => { for (const [, items] of NAV) for (const [id, l] of items) if (id === ui.sec) return l; return 'Panel'; };
  function mbar(pend, ret) {
    const n = pend + ret;
    return `<header class="mbar">
      <button class="mbar-menu" data-act="menu" aria-expanded="${!!ui.menu}" aria-controls="mmenu">${IC_MENU}<span>Menú</span>${n ? `<i class="mbar-dot${ret ? ' warn' : ''}">${n}</i>` : ''}</button>
      <div class="mbar-tit"><b>${esc(secLabel())}</b></div>
      <img class="mbar-logo" src="${window.DV_LOGO.claro}" alt="DISTROVIP">
    </header>`;
  }
  function renderMenu(pend, ret) {
    let box = document.getElementById('mmenu');
    if (!box) { box = document.createElement('div'); box.id = 'mmenu'; document.body.appendChild(box); }
    const noche = document.documentElement.dataset.modo === 'noche';
    box.innerHTML = `<div class="mm-scrim" data-act="menu-cerrar"></div>
      <nav class="mm" aria-label="Menú del panel" ${ui.menu ? '' : 'inert'}>
        <div class="mm-head"><div class="dv-marca"><img src="${window.DV_LOGO.claro}" alt="DISTROVIP"><small>Panel de gestión</small></div>
          <button class="mm-x" data-act="menu-cerrar" aria-label="Cerrar el menú">${IC_X}</button></div>
        <div class="mm-list">${NAV.map(([g, items]) => `<div class="mm-grp">${g}</div>` + items.map(([id, l, ic]) => `<button data-act="sec" data-v="${id}" ${ui.sec === id ? 'aria-current="page"' : ''}>${ic || ''}<span class="tx">${l}</span>${id === 'pedidos' && pend ? `<span class="nb">${pend}</span>` : ''}${id === 'pedidos' && ret ? `<span class="nb warn" title="Retenidos por crédito">${ret}</span>` : ''}${IC_GO}</button>`).join('')).join('')}</div>
        <div class="mm-foot">
          <div class="modo-seg" role="group" aria-label="Apariencia"><button data-act="modo" data-v="blanco" aria-pressed="${!noche}">Blanco</button><button data-act="modo" data-v="noche" aria-pressed="${noche}">Noche</button></div>
          <div class="user"><span class="avatar">${esc((ME || '?').slice(0, 2).toUpperCase())}</span><div><b>${esc(ME)}</b><small>${ADMIN ? 'Administrador' : 'Pedidos'}</small></div></div>
          <button class="btn mm-salir" data-act="salir">${I.back || ''}Salir</button>
        </div>
      </nav>`;
    document.body.classList.toggle('menu-abierto', !!ui.menu);
  }
  function menu(abrir) {
    ui.menu = abrir;
    document.body.classList.toggle('menu-abierto', abrir);
    const nav = document.querySelector('#mmenu .mm'); if (nav) nav.toggleAttribute('inert', !abrir);
    const b = document.querySelector('.mbar-menu'); if (b) b.setAttribute('aria-expanded', abrir);
    if (abrir) setTimeout(() => { const c = document.querySelector('#mmenu [aria-current="page"]') || document.querySelector('#mmenu .mm-x'); c && c.focus({ preventScroll: true }); }, 60);
    else if (b) b.focus({ preventScroll: true });
  }

  /* En el celular cada fila de tabla se muestra como tarjeta: cada dato lleva el nombre de su columna */
  function etiquetarTablas(root) {
    root.querySelectorAll('table.tbl').forEach(t => {
      const th = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
      if (!th.length) return;
      t.querySelectorAll('tbody tr, tfoot tr').forEach(tr => [...tr.children].forEach((td, i) => { if (th[i] && i > 0) td.dataset.l = th[i]; }));
    });
  }

  /* ---------- Render ---------- */
  function render() {
    const pend = D.pedidos.filter(o => o.estado === 'pendiente').length, ret = D.pedidos.filter(o => o.estado === 'retenido').length;
    const body = ui.sec === 'resumen' ? vResumen() : ui.sec === 'pedidos' ? vPedidos() : ui.sec === 'clientes' ? vClientes()
      : ui.sec === 'stock' ? vStock() : ui.sec === 'informe' ? vInforme() : ui.sec === 'caja' ? (ADMIN ? vCaja() : vPedidos()) : (ui.sec === 'transf' || ui.sec === 'cheques' || ui.sec === 'echeqs') ? (ADMIN ? vPagos(ui.sec) : vPedidos()) : ui.sec === 'cobro' ? vCobro() : ui.sec === 'precios' ? vPrecios() : ui.sec === 'desposte' ? vDesposte() : ui.sec === 'config' ? vConfig() : '';
    const foco = document.activeElement && document.activeElement.dataset.in;
    app.innerHTML = `<div class="adm">
      <aside class="side">
        <div class="brand"><div class="dv-marca"><img src="${window.DV_LOGO.claro}" alt="DISTROVIP"><small>Panel de gestión</small></div></div>
        <nav aria-label="Secciones del panel">${NAV.map(([g, items]) => `<div class="grp">${g}</div>` + items.map(([id, l, ic]) => `<button data-act="sec" data-v="${id}" ${ui.sec === id ? 'aria-current="page"' : ''}>${ic || ''}<span class="tx">${l}</span>${id === 'pedidos' && pend ? `<span class="nb">${pend}</span>` : ''}${id === 'pedidos' && ret ? `<span class="nb warn" title="Retenidos por crédito">${ret}</span>` : ''}</button>`).join('')).join('')}<button class="nav-salir" data-act="salir">${I.back || ''}<span class="tx">Salir</span></button></nav>
        <div class="modo-seg" role="group" aria-label="Apariencia"><button data-act="modo" data-v="blanco" aria-pressed="${document.documentElement.dataset.modo !== 'noche'}">Blanco</button><button data-act="modo" data-v="noche" aria-pressed="${document.documentElement.dataset.modo === 'noche'}">Noche</button></div>
        <div class="user"><span class="avatar">${esc((ME || '?').slice(0, 2).toUpperCase())}</span><div><b>${esc(ME)}</b><small>${ADMIN ? 'Administrador' : 'Pedidos'}</small></div></div>
        <button class="btn sm logout" data-act="salir">Salir</button>
      </aside>
      <div class="main">${mbar(pend, ret)}${barraSuc()}${pinPill()}${body}</div></div>`;
    renderMenu(pend, ret);
    etiquetarTablas(app);
    window.PFX && PFX.after(app);
    if (foco) { const i = app.querySelector(`[data-in="${foco}"]`); if (i) { i.focus(); if (i.setSelectionRange && i.type !== 'date') i.setSelectionRange(i.value.length, i.value.length); } }
    renderOverlay();
  }

  /* ---------- Acciones ---------- */
  const esDiaCerrado = e => /dia_cerrado/.test(typeof e === 'string' ? e : (e?.message || ''));
  const busy = async (el, fn) => { if (ui.busy) return; ui.busy = true; if (el) el.disabled = true; try { await fn(); } catch (e) { console.error(e); if (esDiaCerrado(e)) pedirPin('Eso es de un día que ya cerró.'); else toast(errText(e), 'warn'); } finally { ui.busy = false; if (el) el.disabled = false; } };
  const cerrar = () => { ui.overlay = null; renderOverlay(); };
  async function abrirPedido(id) {
    ui.overlay = { type:'pedido', id, data:null }; renderOverlay();
    const o = await q(sb.from('pedidos').select('*, clientes(negocio, contacto, whatsapp, direccion, es_varios), pedido_items(cantidad, unidad, precio_unitario, subtotal, productos(nombre, unidad_base)), pedido_historial(estado_anterior, estado_nuevo, nota, created_at)').eq('id', id).single());
    if (ui.overlay && ui.overlay.id === id) { ui.overlay.data = o; renderOverlay(); }
  }
  async function abrirCliente(id) {
    const c = D.clientes.find(x => x.id === id);
    ui.overlay = { type:'cliente', data:c, mov:[], items:[], cargando:true }; renderOverlay();
    const mov = await q(sb.from('cuenta_corriente').select('*').eq('cliente_id', id).order('created_at', { ascending:true }).limit(2000));
    const peds = [...new Set(mov.filter(m => m.pedido_id).map(m => m.pedido_id))];
    const items = peds.length ? await q(sb.from('pedido_items').select('pedido_id, cantidad, unidad, precio_unitario, productos(nombre, descripcion)').in('pedido_id', peds)) : [];
    if (ui.overlay?.type !== 'cliente' || ui.overlay.data?.id !== id) return;
    Object.assign(ui.overlay, { mov, items, cargando:false }); renderOverlay();
  }
  /* Cuenta corriente renglón por renglón, como la planilla del dueño:
     cada producto de cada pedido entregado, cada pago ("ENTREGA") y el saldo que va quedando. */
  function filasCuenta(mov, items) {
    const f = d => { const x = new Date(d); return x.toLocaleDateString('es-AR', { day:'numeric', month:'numeric', year:'numeric' }); };
    const partir = n => { const w = String(n || '').trim().split(/\s+/); return [(w.shift() || '').toUpperCase(), w.join(' ').toUpperCase()]; };
    let saldo = 0; const out = [];
    const orden = { saldo_inicial:0, cargo:1, anulacion:2, pago:3, ajuste:3 };
    const dia = d => ymd(new Date(d));
    const lista = [...mov].sort((a, b) => (a.tipo === 'saldo_inicial' ? -1 : 0) - (b.tipo === 'saldo_inicial' ? -1 : 0)
      || dia(a.created_at).localeCompare(dia(b.created_at)) || orden[a.tipo] - orden[b.tipo] || new Date(a.created_at) - new Date(b.created_at));
    for (const m of lista) {
      const imp = +m.importe || 0, fecha = f(m.created_at);
      if (m.tipo === 'cargo' && !m.pedido_id) {
        // Cargo sin pedido: un faltante de mercadería que se cobra (empleados) u otro cargo
        const falt = /^faltante:?\s*/i.test(m.nota || ''), gas = /^gasto:?\s*/i.test(m.nota || '');
        saldo += imp; out.push({ fecha, producto: falt ? 'FALTANTE' : gas ? 'GASTOS' : 'CARGO', variedad: String(m.nota || '').replace(/^(faltante|gasto):?\s*/i, '').toUpperCase(), total:imp, saldo });
      } else if (m.tipo === 'cargo') {
        const its = items.filter(i => i.pedido_id === m.pedido_id);
        const suma = its.reduce((t, i) => t + (+i.cantidad || 0) * (+i.precio_unitario || 0), 0);
        if (its.length && its.every(i => i.precio_unitario != null) && Math.abs(suma - imp) < 1) {
          for (const i of its) { const [p, v] = partir(i.productos?.nombre); const t = (+i.cantidad) * (+i.precio_unitario); saldo += t; out.push({ fecha, producto:p, variedad:v, cantidad:+i.cantidad, precio:+i.precio_unitario, total:t, saldo }); }
        } else {
          saldo += imp; out.push({ fecha, producto:'PEDIDO', variedad: its.map(i => `${num(i.cantidad)} ${i.productos?.nombre || ''}`).join(', ').toUpperCase(), total:imp, saldo });
        }
      } else if (m.tipo === 'saldo_inicial') { saldo += imp; out.push({ fecha, producto:'SALDO ANTERIOR', variedad:'', total:imp, saldo, inicial:true }); }
      else if (m.tipo === 'pago' || m.tipo === 'ajuste') {
        saldo -= imp;
        const banco = (/banco:\s*([^·\n]+)/i.exec(m.nota || '') || [])[1], rec = (/banco receptor:\s*([^·\n]+)/i.exec(m.nota || '') || [])[1];
        out.push({ fecha, producto: m.tipo === 'pago' ? 'ENTREGA' : 'AJUSTE', variedad: (m.tipo === 'pago' ? String(m.medio || '') : String(m.nota || '').replace(/^ajuste:\s*/i, '')).toUpperCase(), banco: [banco && banco.trim(), rec && '→ ' + rec.trim()].filter(Boolean).join(' '), pago:imp, saldo, comprobante: m.comprobante || null });
      } else if (m.tipo === 'anulacion') {
        const aj = /^ajuste:/i.test(m.nota || ''), rech = /^cheque rechazado/i.test(m.nota || ''); saldo += imp;
        out.push({ fecha, producto: aj ? 'AJUSTE' : rech ? 'CHEQUE RECHAZADO' : 'ANULACIÓN', variedad:(m.nota || '').replace(/^ajuste:\s*/i, '').replace(/^cheque rechazado\s*·?\s*/i, '').toUpperCase(), total:imp, saldo });
      }
    }
    return out;
  }
  // Foto o PDF del comprobante que mandaron por WhatsApp (bucket privado; se abre con un link que vence en 10 minutos)
  const btnComp = path => `<button type="button" class="ver-comp" data-act="ver-comp" data-path="${esc(path)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg><span>Ver comprobante</span></button>`;
  function cerrarVisor() { document.querySelector('.visor')?.remove(); }
  function mostrarComprobante(url, pdf) {
    cerrarVisor();
    const v = document.createElement('div');
    v.className = 'visor'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Comprobante');
    v.innerHTML = `<div class="visor-c"><div class="visor-h"><b>Comprobante</b><span><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Abrir aparte</a>
      <button type="button" class="icon-btn" data-cerrar-visor aria-label="Cerrar">×</button></span></div>
      <div class="visor-b">${pdf ? `<iframe src="${esc(url)}" title="Comprobante"></iframe>` : `<img src="${esc(url)}" alt="Comprobante de pago">`}</div></div>`;
    v.addEventListener('click', ev => { if (ev.target === v || ev.target.closest('[data-cerrar-visor]')) cerrarVisor(); });
    document.body.appendChild(v);
  }
  const form = id => Object.fromEntries(new FormData($(id)).entries());
  const leerEquiv = () => [...document.querySelectorAll('[data-eq]')].map(i => +i.value);
  async function guardarEquiv(det) {
    const v = leerEquiv();
    if (v.some(x => !(x > 0))) throw new Error('Completá cuánto trae cada unidad.');
    for (let i = 0; i < det.length; i++) await rpc('definir_equivalencia', { p_producto_id:det[i].producto_id, p_unidad:det[i].unidad, p_equivale:v[i] });
  }
  const lineasValidas = ls => ls.filter(l => l.producto && l.cantidad != null);

  const ACT = {
    sec: async el => { const desdeMenu = ui.menu; ui.menu = false; document.body.classList.remove('menu-abierto'); ui.sec = el.dataset.v; ui.overlay = null; window.PFX && PFX.section(); render(); if (desdeMenu) window.scrollTo({ top: 0 }); await refrescar(); },
    menu: () => menu(!ui.menu),
    'menu-cerrar': () => menu(false),
    cerrar,
    suc: el => cambiarSuc(el.dataset.v),
    'suc-cancelar': () => { ui.sucPara = null; renderSuc(); },
    'suc-elegir': async el => { const p = ui.sucPara; ui.sucPara = null; renderSuc(); await cambiarSuc(el.dataset.v); if (p) ACT[p[0]]({ dataset: p[1] }); },
    'reiniciar-datos': el => { if (!el.dataset.si) { el.dataset.si = '1'; el.textContent = 'Tocá de nuevo para confirmar'; return; } el.textContent = 'Reiniciando…'; A.signOut(); MOTOR.reiniciar(); },
    'precio-rubro': el => { ui.fpr.rubro = el.dataset.v; render(); },
    'precio-descartar': () => { ui.fpr.cambios = {}; render(); },
    'precio-pct': () => {
      const n = +($('#pr-pct')?.value || 0), f = ui.fpr, qs = normP(f.q);
      if (!n || n < -90 || n > 300) { toast('Poné el porcentaje. Ej.: 5 para subir, -5 para bajar.', 'warn'); return; }
      const L = (D.listaPrecios || []).filter(p => (!f.rubro || p.rubro === f.rubro) && (!qs || normP(p.nombre).includes(qs)));
      for (const p of L) { const c = f.cambios[p.id] || {}; for (const k of ['precio', 'precio_mayor']) c[k] = Math.round((c[k] ?? +p[k]) * (1 + n / 100) / 100) * 100; f.cambios[p.id] = c; }
      render(); toast(`${L.length} productos ajustados ${n > 0 ? '+' : ''}${num(n)} %, redondeados a $100. Revisá y guardá.`);
    },
    'precio-guardar': el => busy(el, async () => {
      const r = await rpc('actualizar_precios', { p_items: Object.entries(ui.fpr.cambios).map(([producto_id, c]) => ({ producto_id, ...c })) });
      if (!r.ok) throw r.error;
      ui.fpr.cambios = {}; await cargarPrecios(); render(); toast('Precios guardados: ya rigen en los tres locales');
    }),
    'desp-nuevo': el => { if (pideSuc(['desp-nuevo', {}])) return; ui.desp = { pieza: 'Media res', prov: '', kg: '', costo: '', cortes: {} }; render(); setTimeout(() => $('#ds-k')?.focus(), 30); },
    'desp-cancelar': () => { ui.desp = null; render(); },
    'desp-habitual': () => {
      const o = ui.desp, R = rendimiento();
      if (!(+o.kg > 0)) { toast('Poné primero los kilos que entraron.', 'warn'); $('#ds-k')?.focus(); return; }
      for (const [id, x] of Object.entries(R)) o.cortes[id] = Math.round(o.kg * x * 100) / 100;
      render(); toast('Completado con el promedio de los despostes anteriores. Corregí lo que haga falta.');
    },
    'desp-guardar': el => busy(el, async () => {
      const o = ui.desp, c = desposteCuentas(o);
      if (!(c.kg > 0) || !(+o.costo > 0)) { toast('Faltan los kilos que entraron o el costo por kilo.', 'warn'); return; }
      if (!c.sale) { toast('Cargá los kilos de al menos un corte.', 'warn'); return; }
      if (c.merma < 0) { toast('Los cortes suman más kilos que la carne que entró.', 'warn'); return; }
      const r = await rpc('registrar_desposte', { p_pieza: o.pieza, p_proveedor: o.prov, p_kg: +o.kg, p_costo_kg: +o.costo,
        p_items: Object.entries(o.cortes).filter(([, v]) => +v > 0).map(([producto_id, v]) => ({ producto_id, cantidad: +v, unidad: 'kg' })) });
      if (!r.ok) throw r.error;
      ui.desp = null; toast(`Desposte guardado: ${num(r.kg_cortes)} kg al stock, a ${money(r.costo_real)} el kilo`); await refrescar();
    }),
    modo: el => { document.documentElement.dataset.modo = el.dataset.v === 'noche' ? 'noche' : ''; try { localStorage.setItem('dv-panel:modo', el.dataset.v); } catch (e) {} render(); },
    salir: async () => { await A.signOut(); location.reload(); },
    'filtro-estado': async el => { ui.sec = 'pedidos'; ui.f.estado = el.dataset.v; render(); await refrescar(); },
    'abrir-pedido': el => busy(null, () => abrirPedido(el.dataset.id)),
    'cancelar-preguntar': () => { ui.overlay.cancelar = true; renderOverlay(); },
    'eliminar-preguntar': () => { ui.overlay.eliminar = true; renderOverlay(); },
    'eliminar-no': () => { ui.overlay.eliminar = false; renderOverlay(); },
    'eliminar-si': el => busy(el, async () => {
      const r = await rpc('eliminar_pedido', { p_pedido_id: el.dataset.id, p_motivo: 'Eliminado desde el panel' });
      if (!r.ok) throw r.error;
      toast(`${r.codigo} eliminado: la mercadería volvió al stock`);
      await cargarPedidos(); D.clientes.length && await cargarClientes(); render(); await abrirPedido(el.dataset.id);
    }),
    'ped-editar': el => busy(el, async () => {
      const o = ui.overlay?.data; if (!o || o.id !== el.dataset.id) return;
      if (!D.productos.length) await cargarStock();
      const lineas = (o.pedido_items || []).map(i => ({ producto: i.productos?.nombre || '', cantidad: +i.cantidad, unidad: i.unidad, ...(i.precio_unitario != null ? { precio: +i.precio_unitario } : {}) }));
      const suma = (o.pedido_items || []).reduce((t, i) => t + (+i.cantidad) * (+i.precio_unitario || 0), 0);
      const todosConPrecio = (o.pedido_items || []).every(i => i.precio_unitario != null);
      ui.overlay = { type:'editar', id:o.id, data:{ pedido:o, lineas: lineas.length ? lineas : [{ unidad:'kg' }], total: todosConPrecio && Math.abs(suma - o.total) < 1 ? '' : o.total } };
      renderOverlay();
    }),
    'ped-volver': el => busy(el, () => abrirPedido(el.dataset.id)),
    'ver-varias': () => { ui.f.estado = 'entregado'; ui.f.q = 'venta varia'; render(); },
    'ped-guardar': el => busy(el, async () => {
      const d = ui.overlay.data;
      d.lineas = leerLineas(); d.total = $('#ed-total').value; d.error = null;
      if (d.equiv) { await guardarEquiv(d.equiv); d.equiv = null; }
      const items = lineasValidas(d.lineas); if (!items.length) { d.error = 'Tiene que quedar al menos un producto. Si lo devolvieron entero, usá "Eliminar pedido".'; renderOverlay(); return; }
      const r = await rpc('modificar_pedido', { p_pedido_id: d.pedido.id, p_items: items, p_total: d.total === '' ? null : +d.total });
      if (!r.ok) { if (r.error === 'falta_equivalencia') d.equiv = r.detalle; else d.error = errText(r.error); renderOverlay(); return; }
      toast(`${r.codigo} modificado${+r.total !== +r.total_anterior ? ` · total ${money(r.total_anterior)} → ${money(r.total)}` : ''}`);
      await cargarPedidos(); D.clientes.length && await cargarClientes(); render(); await abrirPedido(d.pedido.id);
    }),
    'cancelar-no': () => { ui.overlay.cancelar = false; renderOverlay(); },
    estado: el => busy(el, async () => {
      await q(sb.from('pedidos').update({ estado:el.dataset.v }).eq('id', el.dataset.id).select('id'));
      toast(el.dataset.v === 'cancelado' ? 'Pedido cancelado' : 'Estado actualizado: ' + ST[el.dataset.v].label);
      await cargarPedidos(); render(); await abrirPedido(el.dataset.id);
    }),
    autorizar: el => busy(el, async () => {
      const r = await rpc('autorizar_pedido', { p_pedido_id:el.dataset.id, p_motivo:'Autorizado desde el panel', p_quien:ME });
      if (!r.ok) throw r.error;
      toast('Pedido autorizado'); await cargarPedidos(); render(); await abrirPedido(el.dataset.id);
    }),

    'nuevo-pedido': async el => !pideSuc(['nuevo-pedido', {}]) && busy(el, async () => {
      if (!D.clientes.length) await cargarClientes();
      if (!D.productos.length) await cargarStock();
      ui.overlay = { type:'nuevo', data:{ lineas:[{ unidad:'kg' }] } }; renderOverlay();
    }),
    'linea-agregar': () => { const d = ui.overlay.data; d.lineas = leerLineas(); d.lineas.push({ unidad: 'kg' }); d.rev = null; renderOverlay(); },
    'linea-quitar': el => { const d = ui.overlay.data; d.lineas = leerLineas(); d.lineas.splice(+el.dataset.i, 1); if (!d.lineas.length) d.lineas.push({ unidad:'kg' }); d.rev = null; renderOverlay(); },
    'np-editar': () => { ui.overlay.data.rev = null; renderOverlay(); },
    'np-archivo-quitar': () => { const d = ui.overlay.data; d.archivo = null; d.lineas = leerLineas(); d.rev = null; renderOverlay(); },
    'np-revisar': el => busy(el, async () => {
      const d = ui.overlay.data;
      d.cliente = $('#np-cli').value; d.comprador = ($('#np-comprador')?.value || '').trim(); d.lineas = leerLineas(); d.total = $('#np-total').value; d.entrega = $('#np-entrega').value; d.notas = $('#np-notas').value; d.error = null;
      d.medio = $('#np-medio')?.value || 'efectivo';
      if (esVariaNp(d) && d.medio === 'transferencia' && !d.archivo) { d.error = 'Cargá el comprobante de la transferencia (foto o PDF).'; renderOverlay(); return; }
      if (d.equiv) { await guardarEquiv(d.equiv); d.equiv = null; }
      if (!d.cliente) { d.error = 'Elegí un cliente.'; renderOverlay(); return; }
      const items = lineasValidas(d.lineas); if (!items.length) { d.error = 'Agregá al menos un producto con cantidad.'; renderOverlay(); return; }
      const r = await rpc('revisar_pedido', { p_cliente_id:d.cliente, p_items:items, p_total:d.total === '' ? null : +d.total });
      if (!r.ok) { if (r.error === 'falta_equivalencia') d.equiv = r.detalle; else d.error = errText(r.error); renderOverlay(); return; }
      d.rev = r; renderOverlay();
    }),
    'np-confirmar': el => busy(el, async () => {
      const d = ui.overlay.data;
      if (esVariaNp(d)) {
        // Venta varia: queda cobrada y entregada (como en la Caja de cobro). El comprobante se sube primero.
        let ruta = null;
        if (d.archivo && d.medio !== 'efectivo') {
          const ext = (d.archivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
          ruta = `${d.cliente}/panel-${Date.now()}.${ext}`;
          const { error } = await sb.storage.from('comprobantes').upload(ruta, d.archivo, { contentType: d.archivo.type || undefined, upsert: false });
          if (error) { d.error = 'No se pudo subir el comprobante: ' + error.message; renderOverlay(); return; }
        }
        const r = await rpc('venta_varia_panel', { p_items:lineasValidas(d.lineas), p_total:d.total === '' ? null : +d.total, p_medio:d.medio || 'efectivo',
          p_comprador:d.comprador || null, p_notas:d.notas || '', p_comprobante:ruta });
        if (!r.ok) { d.rev = null; d.error = errText(r.error); renderOverlay(); return; }
        toast(`Venta varia ${r.codigo} cobrada en ${r.medio}${r.medio === 'efectivo' ? ' · ya está en la Caja del día' : ''}`); ui.overlay = null; await refrescar();
        return;
      }
      const r = await rpc('crear_pedido', { p_cliente_id:d.cliente, p_items:lineasValidas(d.lineas), p_total:d.total === '' ? null : +d.total, p_origen:'panel', p_telefono:null, p_mensaje:null, p_notas:d.notas || '', p_entrega:d.entrega || 'envio' });
      if (!r.ok) { d.rev = null; d.error = errText(r.error); renderOverlay(); return; }
      const esVaria = clienteVarios()?.id === d.cliente;
      if (esVaria && d.comprador) await q(sb.from('pedidos').update({ comprador:d.comprador }).eq('id', r.pedido_id).select('id'));
      toast(esVaria ? `Venta varia ${r.codigo} cargada` : `${r.codigo} cargado${r.estado === 'retenido' ? ' como retenido' : ''}`); ui.overlay = null; await refrescar();
    }),

    'nuevo-cliente': () => { ui.overlay = { type:'cliente', data:{}, mov:[] }; renderOverlay(); },
    'abrir-cliente': el => busy(null, () => abrirCliente(el.dataset.id)),
    'cli-guardar': el => busy(el, async () => {
      const f = form('#cli-form'), c = ui.overlay.data;
      if (!f.negocio?.trim()) { ui.overlay.error = 'Falta el nombre del negocio.'; renderOverlay(); return; }
      const row = { negocio:f.negocio.trim(), contacto:(f.contacto || '').trim(), whatsapp:(f.whatsapp || '').trim() || null, direccion:(f.direccion || '').trim(),
        condicion:f.condicion, plazo_dias:+f.plazo_dias || 0, limite_credito:+f.limite_credito || 0,
        alias:(f.alias || '').split(',').map(s => s.trim()).filter(Boolean),
        acepta_whatsapp:!!f.acepta_whatsapp, recibe_recordatorios:!!f.recibe_recordatorios };
      if (c.id) row.activo = !!f.activo;
      try {
        if (c.id) await q(sb.from('clientes').update(row).eq('id', c.id).select('id'));
        else {
          const [n] = await q(sb.from('clientes').insert(row).select('id'));
          if (+f.saldo_inicial) { const r = await rpc('cargar_saldo_inicial', { p_cliente_id:n.id, p_importe:(f.saldo_signo === 'favor' ? -1 : 1) * Math.abs(+f.saldo_inicial), p_vencimiento:f.saldo_vence || null }); if (!r.ok) throw r.error; }
        }
      } catch (e) { ui.overlay.error = errText(e); renderOverlay(); return; }
      toast(c.id ? 'Cliente actualizado' : 'Cliente creado'); ui.overlay = null; await refrescar();
    }),
    'cli-borrar': el => busy(el, async () => {
      const c = ui.overlay?.data; if (!c?.id) return;
      const { count, error } = await sb.from('pedidos').select('id', { count: 'exact', head: true }).eq('cliente_id', c.id);
      if (error) throw error;
      ui.overlay.borrar = { ped: count || 0, mov: (ui.overlay.mov || []).length, destino: '' }; renderOverlay();
    }),
    'cli-borrar-no': () => { ui.overlay.borrar = null; renderOverlay(); },
    'cli-borrar-si': el => busy(el, async () => {
      const c = ui.overlay?.data, B = ui.overlay?.borrar; if (!c?.id || !B) return;
      const r = await rpc('eliminar_cliente', { p_cliente_id: c.id, p_unir_con: B.destino || null });
      if (!r.ok) {
        if (r.error === 'tiene_movimientos') { Object.assign(B, { ped: r.pedidos, mov: r.movimientos }); renderOverlay(); toast('Ese cliente ya tiene movimientos: elegí a quién pasárselos.', 'warn'); return; }
        throw ({ es_varios: '«Ventas varias» no se puede eliminar.', destino_varios: 'No se puede pasar todo a «Ventas varias».', mismo_cliente: 'Elegí otro cliente.' })[r.error] || r.error;
      }
      toast(r.modo === 'unido' ? `${r.negocio} se unió con ${r.destino} y se eliminó` : `${r.negocio} eliminado`);
      ui.overlay = null; await cargarClientes(); D.pedidos?.length && await cargarPedidos(); render();
    }),
    pago: el => busy(el, async () => {
      const f = form('#pago-form'); if (!(+f.importe > 0)) { toast('Poné el importe.', 'warn'); return; }
      if (f.medio === '__gasto' || f.medio === '__rechazado') {
        const rech = f.medio === '__rechazado';
        const det = rech ? [(f.numero || '').trim() && 'N.º ' + f.numero.trim(), (f.banco || '').trim(), (f.detalle || '').trim()].filter(Boolean).join(' · ') : (f.detalle || '').trim();
        const d = await rpc('registrar_deuda', { p_cliente_id: el.dataset.id, p_importe: +f.importe, p_motivo: rech ? 'cheque_rechazado' : 'gasto', p_detalle: det || null, p_origen: 'panel', p_telefono: null, p_medio: null });
        if (!d.ok) throw d.error;
        toast(`${rech ? 'Cheque rechazado' : 'Gasto'} cargado: suma a la cuenta · saldo ${money(d.saldo)}`); await cargarClientes(); render(); await abrirCliente(el.dataset.id);
        return;
      }
      const r = await rpc('registrar_pago', { p_cliente_id:el.dataset.id, p_importe:+f.importe, p_medio:f.medio, p_origen:'panel', p_telefono:null, p_nota:[(f.banco || '').trim() && 'Banco: ' + f.banco.trim(), (f.receptor || '').trim() && 'Banco receptor: ' + f.receptor.trim(), (f.numero || '').trim() && (f.medio === 'e-cheq' ? 'E-cheq N.º ' : 'Cheque N.º ') + f.numero.trim(), f.cobro && 'Cobro: ' + f.cobro].filter(Boolean).join(' · ') || null });
      if (!r.ok) throw r.error;
      toast(`Pago registrado · saldo ${money(r.saldo)}`); await cargarClientes(); render(); await abrirCliente(el.dataset.id);
    }),
    'falt-abrir': async () => {
      const o = ui.overlay; o.faltAbierto = !o.faltAbierto; renderOverlay();
      if (o.faltAbierto && !(D.productos || []).length) { try { D.productos = await q(sb.from('productos').select('*, equivalencias(unidad, equivale)').order('nombre')); } catch (e) { toast(errText(e), 'warn'); } renderOverlay(); }
      setTimeout(() => $('#falt-form select')?.focus(), 30);
    },
    'falt-guardar': el => busy(el, async () => {
      const f = form('#falt-form');
      if (!f.producto) { toast('Elegí el producto.', 'warn'); return; }
      if (!(+f.cantidad > 0)) { toast('Poné la cantidad.', 'warn'); return; }
      if (!(+f.precio > 0)) { toast('Poné el precio por unidad.', 'warn'); return; }
      const r = await rpc('registrar_faltante', { p_cliente_id: el.dataset.id, p_items: [{ producto_id: f.producto, cantidad: +f.cantidad, precio: +f.precio }], p_detalle: (f.detalle || '').trim() || null, p_origen: 'panel', p_telefono: null });
      if (!r.ok) throw ({ falta_equivalencia: 'Ese producto no tiene definida esa unidad.', falta_precio: 'Poné el precio.', cantidad_invalida: 'Revisá la cantidad.' }[r.error] || r.error);
      ui.overlay.faltAbierto = false; D.stockAl = null;
      toast(`Faltante cargado: ${money(r.total)} · se descontó del stock · saldo ${money(r.saldo)}`); await cargarClientes(); render(); await abrirCliente(el.dataset.id);
    }),
    'cc-abrir': () => { const o = ui.overlay; o.ccAbierto = !o.ccAbierto; o.cc = null; o.ccAjuste = false; renderOverlay(); },
    'cc-op': el => { ui.overlay.cc = { id: +el.dataset.id, modo: el.dataset.v }; ui.overlay.ccAjuste = false; renderOverlay(); setTimeout(() => $('#cc-imp:not([disabled]), #cc-dest, #cc-medio, #cc-motivo')?.focus(), 30); },
    'cc-op-no': () => { ui.overlay.cc = null; renderOverlay(); },
    'cc-ajuste': () => { ui.overlay.ccAjuste = !ui.overlay.ccAjuste; ui.overlay.cc = null; renderOverlay(); setTimeout(() => $('#cc-aj-imp')?.focus(), 30); },
    'cc-guardar': el => busy(el, async () => {
      const o = ui.overlay, c = o?.data, E = o?.cc; if (!c?.id || !E) return;
      const m = (o.mov || []).find(x => x.id === E.id); if (!m) return;
      const motivo = ($('#cc-motivo')?.value || '').trim() || null;
      let r;
      if (E.modo === 'eliminar') r = await rpc('cc_eliminar_movimiento', { p_id: m.id, p_motivo: motivo });
      else if (E.modo === 'mover') {
        const dest = $('#cc-dest')?.value; if (!dest) { toast('Elegí a qué cliente pasarlo.', 'warn'); return; }
        r = await rpc('cc_editar_movimiento', { p_id: m.id, p_importe: null, p_medio: null, p_cliente_id: dest, p_nota: null, p_motivo: motivo });
      } else {
        const imp = m.pedido_id ? null : +($('#cc-imp')?.value || 0);
        if (imp !== null && !(imp > 0)) { toast('Revisá el importe.', 'warn'); return; }
        const medio = $('#cc-medio')?.value ?? null;
        r = await rpc('cc_editar_movimiento', { p_id: m.id, p_importe: imp === +m.importe ? null : imp, p_medio: medio === m.medio ? null : medio, p_cliente_id: null, p_nota: null, p_motivo: motivo });
      }
      if (!r.ok) throw r.error;
      toast(E.modo === 'eliminar' ? 'Movimiento eliminado' : E.modo === 'mover' ? `Pago pasado a ${r.cliente}` : 'Cambio guardado');
      await cargarClientes(); render(); await abrirCliente(c.id); if (ui.overlay?.data?.id === c.id) { ui.overlay.ccAbierto = true; renderOverlay(); }
    }),
    'cc-ajuste-guardar': el => busy(el, async () => {
      const c = ui.overlay?.data; if (!c?.id) return;
      const f = form('#cc-aj-form');
      if (!(+f.importe > 0)) { toast('Poné el importe del ajuste.', 'warn'); return; }
      if (!(f.motivo || '').trim()) { toast('Escribí el motivo del ajuste.', 'warn'); return; }
      const r = await rpc('cc_ajuste', { p_cliente_id: c.id, p_importe: +f.importe, p_sentido: f.sentido, p_motivo: f.motivo.trim() });
      if (!r.ok) throw r.error;
      toast(`Ajuste cargado · saldo ${money(r.saldo)}`);
      await cargarClientes(); render(); await abrirCliente(c.id); if (ui.overlay?.data?.id === c.id) { ui.overlay.ccAbierto = true; renderOverlay(); }
    }),
    'saldo-inicial': el => busy(el, async () => {
      const f = form('#ini-form'); if (!+f.importe) { toast('Poné el importe.', 'warn'); return; }
      const r = await rpc('cargar_saldo_inicial', { p_cliente_id:el.dataset.id, p_importe:(f.signo === 'favor' ? -1 : 1) * Math.abs(+f.importe), p_vencimiento:f.vence || null });
      if (!r.ok) throw r.error;
      toast(f.signo === 'favor' ? `Saldo inicial cargado: ${money(Math.abs(f.importe))} a favor del cliente` : `Saldo inicial cargado: nos debe ${money(Math.abs(f.importe))}`); await cargarClientes(); render(); await abrirCliente(el.dataset.id);
    }),

    carga: async el => !pideSuc(['carga', { ...el.dataset }]) && busy(el, async () => {
      if (!D.productos.length) await cargarStock();
      ui.overlay = { type:'carga', data:{ tipo:el.dataset.v, lineas:[{ unidad:'kg' }] } }; renderOverlay();
      if (el.dataset.foto) $('[data-in="cg-archivo"]')?.click();
    }),
    'cg-guardar': el => busy(el, async () => {
      const d = ui.overlay.data;
      d.lineas = leerLineas(); d.fecha = $('#cg-fecha').value; d.proveedor = $('#cg-prov')?.value || null; d.nota = $('#cg-nota')?.value || null; d.error = null;
      if (d.equiv) { await guardarEquiv(d.equiv); d.equiv = null; }
      const items = lineasValidas(d.lineas); if (!items.length) { d.error = 'Agregá al menos un producto con cantidad.'; renderOverlay(); return; }
      if (d.fecha && d.fecha > hoyY()) { d.error = 'La fecha no puede ser futura.'; renderOverlay(); return; }
      if (diaCerrado(d.fecha)) { renderOverlay(); pedirPin(`Querés cargar stock en el ${fCorta(d.fecha)}, que ya cerró.`); return; }
      const r = await rpc('registrar_carga_stock', { p_tipo:d.tipo, p_items:items, p_origen:'panel', p_telefono:null, p_fecha:d.fecha || null, p_proveedor:d.proveedor, p_foto_url:null, p_mensaje:null, p_nota:d.nota });
      if (!r.ok) { if (r.error === 'falta_equivalencia') d.equiv = r.detalle; else d.error = errText(r.error); renderOverlay(); return; }
      toast('Stock actualizado'); ui.overlay = null; await refrescar();
    }),
    'stock-corregir': el => busy(el, async () => {
      const st = (D.stockAl || []).find(x => x.producto_id === el.dataset.id); if (!st) return;
      const f = form('#cs-form'), val = {};
      for (const [k, t] of COLS_CORR) {
        const v = String(f[k] ?? '').trim();
        if (v === '') continue;
        if (!isFinite(+v) || (k !== 'ajustes' && +v < 0)) { toast(`Revisá «${t}»: ${k === 'ajustes' ? 'tiene que ser un número' : 'tiene que ser un número de 0 para arriba'}.`, 'warn'); return; }
        if (Math.abs(+v - (+st[k] || 0)) > 0.0005) val[k] = +v;
      }
      if (!Object.keys(val).length) { toast('No cambiaste ningún número.', 'warn'); return; }
      if (diaCerrado(ui.fstock)) { pedirPin(`Querés corregir el stock del ${fCorta(ui.fstock)}, que ya cerró.`); return; }
      const r = await rpc('corregir_stock', { p_producto_id: el.dataset.id, p_fecha: ui.fstock, p_valores: val, p_motivo: (f.motivo || '').trim() || null });
      if (!r.ok) throw ({ fecha_invalida: 'No se puede corregir un día que todavía no llegó.', valor_negativo: 'Ningún número puede ser negativo.' }[r.error] || r.error);
      await cargarStock(); render(); renderOverlay();
      toast(`Stock corregido · ${r.detalle.join(' · ')} · final ${num(r.final)}`);
    }),
    'abrir-producto': el => { ui.overlay = { type:'producto', data:D.productos.find(p => p.id === el.dataset.id) }; renderOverlay(); },
    'pr-guardar': el => busy(el, async () => {
      const f = form('#pr-form'), id = el.dataset.id, p = ui.overlay.data;
      if (f.unidad_base && f.unidad_base !== p.unidad_base) {
        // "Solo cambia el nombre" = 1 a 1; "Convertir" = lo que diga cada unidad nueva
        const conv = ui.overlay.convertir ? +($('#pr-conv')?.value || 0) : 1;
        if (ui.overlay.convertir && !(conv > 0)) { ui.overlay.error = `Decí cuántos ${UNID[p.unidad_base]?.[1] || p.unidad_base} trae cada ${UNID[f.unidad_base][0]}.`; renderOverlay(); return; }
        const r = await rpc('cambiar_unidad_stock', { p_producto_id:id, p_unidad:f.unidad_base, p_equivale:conv });
        if (!r.ok) { ui.overlay.error = errText(r.error); renderOverlay(); return; }
        await cargarStock(); ui.overlay.data = D.productos.find(x => x.id === id) || p;
      }
      await q(sb.from('productos').update({ nombre:f.nombre.trim(), descripcion:(f.descripcion || '').trim() || null, stock_minimo:+f.stock_minimo || 0, alias:(f.alias || '').split(',').map(s => s.trim()).filter(Boolean), activo:!!f.activo }).eq('id', id).select('id'));
      for (const i of document.querySelectorAll('[data-eq-u]')) if (+i.value > 0) await rpc('definir_equivalencia', { p_producto_id:id, p_unidad:i.dataset.eqU, p_equivale:+i.value });
      toast('Producto guardado'); ui.overlay = null; await refrescar();
    }),

    'stock-hoy': () => { ui.fstock = ymd(new Date()); D.stockAl = null; refrescar(); },
    'pdf-stock': el => descargarPDF(el, 'stock'),
    'pr-borrar': () => { ui.overlay.borrar = true; renderOverlay(); },
    'pr-borrar-no': () => { ui.overlay.borrar = false; renderOverlay(); },
    'pr-borrar-si': el => busy(el, async () => {
      const r = await rpc('eliminar_producto', { p_producto_id: el.dataset.id });
      if (!r?.ok) { ui.overlay.error = errText(r?.error); renderOverlay(); return; }
      ui.overlay = null; toast(r.modo === 'eliminado' ? `${r.nombre} eliminado` : `${r.nombre} quedó desactivado con stock en 0 (ya estaba en pedidos)`); await refrescar();
    }),
    'activar-cliente': el => busy(el, async () => {
      await q(sb.from('clientes').update({ activo:true }).eq('id', el.dataset.id).select('id'));
      toast('Cliente activado'); await cargarClientes(); render();
    }),
    'fc-hoy': () => { ui.fc.fecha = ''; D.controlCC = null; refrescar(); },
    'pdf-resumen': el => busy(el, async () => {
      if (!window.InformePDF) throw new Error('No se pudo cargar el generador del PDF. Recargá la página.');
      const lista = clientesLista(true).map(c => ({ ...c, saldo: +(D.saldos[c.id] || {}).saldo || 0, vencido: +(D.saldos[c.id] || {}).vencido || 0 }));
      const control = D.controlCC && D.controlCC.fecha === ymd(new Date()) ? D.controlCC : null;
      const blob = await InformePDF.generar({ tipo:'resumen', quien: ME, logo:window.DV_LOGO.claro,
        R:{ fecha: ymd(new Date()), clientes: lista, control, peds:[], items:[], pagos:[], dia:[] } });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `Clientes y saldos DISTROVIP ${ymd(new Date())}.pdf`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('Clientes y saldos descargado en PDF');
    }),
    'activar-producto': el => busy(el, async () => {
      await q(sb.from('productos').update({ activo:true }).eq('id', el.dataset.id).select('id'));
      toast('Producto activado'); await refrescar();
    }),
    'ver-comp': el => busy(el, async () => {
      const path = el.dataset.path;
      const { data, error } = await sb.storage.from('comprobantes').createSignedUrl(path, 600);
      if (error || !data?.signedUrl) throw new Error('No se pudo abrir el comprobante.');
      mostrarComprobante(data.signedUrl, /\.pdf$/i.test(path));
    }),
    'cc-ver': async el => {
      const t = el.dataset.tipo, f = el.dataset.fecha;
      if (D.ccDet && D.ccDet.tipo === t && D.ccDet.fecha === f) { D.ccDet = null; render(); return; }
      D.ccDet = { tipo: t, fecha: f, rows: null }; render();
      try {
        const d0 = new Date(f + 'T00:00:00'), d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
        const rows = (await q(sb.from('cuenta_corriente').select('*, clientes(negocio, es_varios)').in('tipo', t === 'ajustes' ? ['saldo_inicial', 'ajuste'] : ['anulacion'])
          .gte('created_at', d0.toISOString()).lt('created_at', d1.toISOString()).order('created_at'))).filter(m => !m.clientes?.es_varios && (t === 'ajustes' ? ['saldo_inicial', 'ajuste'] : ['anulacion']).includes(m.tipo));
        if (D.ccDet && D.ccDet.tipo === t && D.ccDet.fecha === f) { D.ccDet.rows = rows; render(); }
      } catch (e) { D.ccDet = null; render(); toast(errText(e), 'warn'); }
    },
    'xls-cuenta': el => busy(el, async () => {
      const ov = ui.overlay, c = ov.data;
      const filas = filasCuenta(ov.mov, ov.items);
      const aFecha = t => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t || ''); return m ? new Date(Date.UTC(+(m[3].length === 2 ? '20' + m[3] : m[3]), +m[2] - 1, +m[1])) : (t || ''); };
      const B = v => ({ v, b: true });
      const datos = [[B(`Cuenta corriente · ${c.negocio}`)], [`Condición: ${c.condicion === 'cc' ? (c.plazo_dias || 0) + ' días' : 'contado'} · al ${new Date().toLocaleDateString('es-AR')}`], [],
        ['Fecha', 'Producto', 'Variedad', 'Cantidad', 'Precio', 'Total', 'Pago', 'Saldo'].map(B),
        ...filas.map(f => [aFecha(f.fecha), f.producto || '', f.variedad || '', f.cantidad ?? null, f.precio ?? null, f.total ?? null, f.pago ?? null, f.saldo ?? null])];
      const cargado = filas.reduce((t, f) => t + (+(f.total || 0)), 0), pagado = filas.reduce((t, f) => t + (+(f.pago || 0)), 0);
      datos.push([], ['', B('TOTALES'), '', null, null, cargado, pagado, filas.length ? filas[filas.length - 1].saldo : 0]);
      const blob = xlsxBlob(datos, [11, 20, 36, 9, 14, 15, 15, 16], 'Cuenta corriente', [4, 5, 6, 7]);
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `Cuenta corriente ${String(c.negocio).replace(/[\\/:*?"<>|]/g, '')} ${ymd(new Date())}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('Cuenta corriente descargada en Excel');
    }),
    'pdf-cuenta': el => busy(el, async () => {
      if (!window.InformePDF) throw new Error('No se pudo cargar el generador del PDF. Recargá la página.');
      const ov = ui.overlay, c = ov.data, s = D.saldos[c.id] || {};
      const filas = filasCuenta(ov.mov, ov.items);
      const blob = await InformePDF.cuenta({ empresa:'DISTROVIP', cliente:c, filas, fecha: new Date() });
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `Cuenta corriente ${c.negocio} ${ymd(new Date())}.pdf`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('Cuenta corriente descargada en PDF');
    }),
    /* El producto pasa a manejarse en la unidad de la carga: no hace falta equivalencia */
    'manejar-en': el => busy(el, async () => {
      const d = ui.overlay.data, e = d.equiv[+el.dataset.i]; d.lineas = leerLineas();
      const conv = document.querySelector(`[data-eq="${el.dataset.i}"]`)?.value;
      const r = await rpc('cambiar_unidad_stock', { p_producto_id:e.producto_id, p_unidad:e.unidad, p_equivale:conv ? +conv : null });
      if (!r.ok) { d.error = r.error === 'falta_equivalencia_cambio' ? `${e.producto} ya tiene stock en ${UNID[e.unidad_base]?.[1] || e.unidad_base}. Para pasarlo a ${UNID[e.unidad]?.[1] || e.unidad} poné cuánto trae cada ${UNID[e.unidad]?.[0] || e.unidad} y volvé a tocar el botón.` : errText(r.error); renderOverlay(); return; }
      d.equiv = d.equiv.filter((_, i) => i !== +el.dataset.i); if (!d.equiv.length) d.equiv = null; d.error = null;
      await cargarStock(); toast(`${e.producto} ahora se maneja en ${UNID[e.unidad]?.[1] || e.unidad}`); renderOverlay();
    }),
    pdf: el => descargarPDF(el, 'informe'),
    'pdf-planilla': el => descargarPDF(el, 'planilla'),
    'pdf-transf': el => descargarPDF(el, 'transferencias'),
    'pdf-cheques': el => descargarPDF(el, 'cheques'),
    'pdf-echeqs': el => descargarPDF(el, 'echeqs'),
    'pdf-reten': el => descargarPDF(el, 'retenciones'),
    'pdf-caja': el => descargarPDF(el, 'caja'),
    'cobro-add': el => {
      const C = ui.cobro, id = el.dataset.id, l = C.lineas.find(x => x.producto_id === id);
      if (l) { if (l.unidad !== 'kg') l.cantidad = (+l.cantidad || 0) + 1; }
      else { const p = D.stock.find(x => x.producto_id === id), pr = (D.precios || {})[id]; C.lineas.push({ producto_id:id, nombre:p.nombre, unidad:p.unidad_base, cantidad:1, precio: pr ? +pr.precio : '' }); }
      C.ultimo = null; render();
      const i = C.lineas.findIndex(x => x.producto_id === id);
      if (C.lineas[i]?.unidad === 'kg') { const e = document.querySelector(`[data-cobro="cant"][data-i="${i}"]`); e?.focus({ preventScroll: true }); e?.select(); }
    },
    'cobro-rubro': el => { ui.cobro.rubro = el.dataset.v; ui.cobro.q = ''; render(); },
    'cobro-mas': el => { const l = ui.cobro.lineas[+el.dataset.i]; l.cantidad = redondo((+l.cantidad || 0) + pasoDe(l)); render(); },
    'cobro-menos': el => { const C = ui.cobro, i = +el.dataset.i, l = C.lineas[i]; l.cantidad = redondo((+l.cantidad || 0) - pasoDe(l)); if (l.cantidad <= 0) C.lineas.splice(i, 1); render(); },
    'cobro-quitar': el => { ui.cobro.lineas.splice(+el.dataset.i, 1); render(); },
    'cobro-limpiar': () => { Object.assign(ui.cobro, { lineas: [], comprador: '', paga: '' }); render(); },
    'cobro-medio': el => { ui.cobro.medio = el.dataset.v; render(); },
    'cobro-billete': el => { ui.cobro.paga = (+ui.cobro.paga || 0) + +el.dataset.v; render(); },
    'cobro-exacto': () => { ui.cobro.paga = cobroTotal() || ''; render(); },
    'cobro-paga-borrar': () => { ui.cobro.paga = ''; render(); },
    'cobro-imprimir': () => { if (ui.cobro.ultimo?.ticket) imprimirTicket(ui.cobro.ultimo.ticket); },
    'cobro-reimprimir': el => busy(el, async () => {
      const o = await q(sb.from('pedidos').select('codigo, suc, total, cobro_caja, comprador, created_at, cliente_id, pedido_items(cantidad, unidad, precio_unitario, productos(nombre))').eq('id', el.dataset.id).single());
      imprimirTicket({ codigo:o.codigo, fecha: new Date(o.created_at).toLocaleDateString('es-AR') + ' ' + hhmm(o.created_at), cliente: nombreCliente(o.cliente_id, o.comprador),
        lineas: (o.pedido_items || []).map(i => ({ nombre:i.productos?.nombre || '', cantidad:+i.cantidad, unidad:i.unidad, precio:+i.precio_unitario || 0 })), total:+o.total, medio:o.cobro_caja, paga:null, suc:o.suc });
    }),
    'cobro-cobrar': el => busy(el, async () => {
      const C = ui.cobro, ls = C.lineas.filter(l => +l.cantidad > 0);
      if (!ls.length) { toast('Agregá al menos un producto.', 'warn'); return; }
      const sinPrecio = ls.find(l => !(+l.precio > 0));
      if (sinPrecio) { toast(`Falta el precio de ${sinPrecio.nombre}.`, 'warn'); return; }
      const tot = cobroTotal();
      if (C.medio === 'efectivo' && +C.paga && +C.paga < tot) { toast(`Con ${money(C.paga)} no alcanza: faltan ${money(tot - C.paga)}.`, 'warn'); return; }
      const r = await rpc('cobrar_venta', { p_cliente_id: C.cliente, p_items: ls.map(l => ({ producto_id: l.producto_id, cantidad: +l.cantidad, unidad: l.unidad, precio: +l.precio })),
        p_total: null, p_medio: C.medio, p_comprador: clienteVarios()?.id === C.cliente ? C.comprador : null });
      if (!r.ok) throw r.error === 'falta_equivalencia' ? 'Ese producto se vende en otra unidad: revisalo en Stock.' : r.error;
      const paga = C.medio === 'efectivo' && +C.paga ? +C.paga : null, ahora = new Date();
      const ticket = { codigo: r.codigo, fecha: ahora.toLocaleDateString('es-AR') + ' ' + hhmm(ahora.toISOString()), cliente: nombreCliente(C.cliente, C.comprador),
        lineas: ls.map(l => ({ nombre: l.nombre, cantidad: +l.cantidad, unidad: l.unidad, precio: +l.precio })), total: +r.total, medio: r.medio, paga, suc: SUC() };
      Object.assign(C, { lineas: [], comprador: '', paga: '', q: '', ultimo: { codigo: r.codigo, total: r.total, medio: r.medio, vuelto: paga ? paga - r.total : null, ticket } });
      toast(`Cobrado ${r.codigo}: ${money(r.total)}`);
      if (C.auto) imprimirTicket(ticket);
      await cargarCobro(); render();
      setTimeout(() => $('#cobro-q')?.focus(), 50);
    }),
    'caja-nuevo': el => !pideSuc(['caja-nuevo', { ...el.dataset }]) && busy(el, async () => {
      if (el.dataset.v === 'cobro' && !D.clientes.length) await cargarClientes();
      ui.cajaForm = el.dataset.v; ui.cajaAnular = null; render(); setTimeout(() => $('#caja-imp')?.focus(), 30);
    }),
    'caja-cancelar': () => { ui.cajaForm = null; render(); },
    'caja-guardar': el => busy(el, async () => {
      const f = form('#caja-form'), imp = +f.importe;
      if (!(imp > 0)) { toast('Poné el importe.', 'warn'); return; }
      const fecha = ui.sec === 'informe' && D.informe ? D.informe.fecha : ui.fcaja;
      if (ui.cajaForm === 'cobro') {
        if (!f.cliente) { toast('Elegí el cliente que pagó.', 'warn'); return; }
        if (fecha !== ymd(new Date())) { toast('Los cobros se cargan en la caja de hoy.', 'warn'); return; }
        const r = await rpc('cobrar_en_caja', { p_cliente_id: f.cliente, p_importe: imp, p_nota: (f.concepto || '').trim() || null });
        if (!r.ok) throw r.error;
        toast(`Cobro de ${r.negocio} cargado en la caja y en su cuenta corriente`);
        ui.cajaForm = null; await recargarCaja(); return;
      }
      await q(sb.from('caja_movimientos').insert({ fecha, tipo: ui.cajaForm, importe: imp, concepto: (f.concepto || '').trim() || f.categoria, categoria: f.categoria }).select('id'));
      toast(ui.cajaForm === 'gasto' ? 'Gasto cargado en la caja' : 'Ingreso cargado en la caja');
      ui.cajaForm = null; await recargarCaja();
    }),
    'caja-anular-preguntar': el => { ui.cajaAnular = el.dataset.id; render(); },
    'caja-anular': el => busy(el, async () => {
      await q(sb.from('caja_movimientos').update({ anulado: true }).eq('id', +el.dataset.id).select('id'));
      ui.cajaAnular = null; toast('Movimiento anulado'); await recargarCaja();
    }),

    'pin-abrir': () => pedirPin(),
    'pin-cancelar': () => { ui.pinCapa = null; renderPin(); },
    'pin-ir-config': () => { ui.pinCapa = null; renderPin(); ACT.sec({ dataset:{ v:'config' } }); },
    'pin-ok': el => busy(el, async () => {
      const pin = ($('#pin-in')?.value || '').trim();
      if (!pin) { ui.pinCapa.error = 'Escribí el PIN.'; renderPin(); return; }
      const r = await rpc('pin_desbloquear', { p_pin: pin });
      if (!r.ok) {
        if (r.error === 'sin_pin') { D.pin.creado = false; ui.pinCapa.error = null; }
        else ui.pinCapa.error = r.error === 'pin_incorrecto' ? `PIN incorrecto. ${r.quedan === 1 ? 'Te queda 1 intento' : `Te quedan ${r.quedan} intentos`} antes de que se bloquee 15 minutos.`
          : r.error === 'pin_bloqueado' ? `Demasiados intentos. Probá de nuevo a las ${hhmm(r.hasta)}.` : errText(r.error);
        renderPin(); return;
      }
      D.pin.hasta = Date.parse(r.hasta); ui.pinCapa = null; renderPin(); render();
      toast('Desbloqueado por 15 minutos. Ya podés corregir.');
    }),
    'pin-bloquear': el => busy(el, async () => { await rpc('pin_bloquear'); D.pin.hasta = 0; render(); toast('Días anteriores bloqueados'); }),
    'pin-definir': el => busy(el, async () => {
      const f = form('#pin-def'), nuevo = (f.nuevo || '').trim();
      if (!/^\d{4,8}$/.test(nuevo)) { toast('El PIN tiene que tener de 4 a 8 números.', 'warn'); return; }
      if (nuevo !== (f.repetir || '').trim()) { toast('Los dos PIN no coinciden.', 'warn'); return; }
      if (D.pin?.creado && !(f.actual || '').trim()) { toast('Poné el PIN actual.', 'warn'); return; }
      const r = await rpc('pin_definir', { p_actual: (f.actual || '').trim() || null, p_nuevo: nuevo });
      if (!r.ok) {
        toast(r.error === 'pin_incorrecto' ? `El PIN actual no es correcto (${r.quedan} ${r.quedan === 1 ? 'intento' : 'intentos'} más).` : r.error === 'pin_bloqueado' ? `Demasiados intentos. Probá de nuevo a las ${hhmm(r.hasta)}.` : 'El PIN tiene que tener de 4 a 8 números.', 'warn');
        return;
      }
      toast(r.nuevo ? 'PIN creado. Desde ahora los días anteriores se cambian solo con el PIN.' : 'PIN cambiado');
      await refrescar(true);
    }),

    'cfg-guardar': el => busy(el, async () => {
      const f = form('#cfg-form');
      await q(sb.from('configuracion').update({
        recordatorios_activos:!!f.recordatorios_activos, recordatorios_cada_dias:+f.recordatorios_cada_dias, recordatorios_saldo_minimo:+f.recordatorios_saldo_minimo || 0,
        recordatorios_solo_vencidos:!!f.recordatorios_solo_vencidos, whatsapp_atencion:(f.whatsapp_atencion || '').trim() || null,
        avisos_estados:['preparacion', 'listo', 'entregado'].filter(s => f['aviso_' + s]),
      }).eq('id', true).select('id'));
      toast('Configuración guardada'); await refrescar(true);
    }),
    'rec-ahora': el => busy(el, async () => {
      const n = await rpc('recordatorios_ahora');
      toast(n ? `Se avisaría a ${n} ${n === 1 ? 'cliente' : 'clientes'}. En la maqueta no se mandan mensajes.` : 'No hay clientes con saldo vencido para avisar', n ? undefined : 'warn');
    }),
    'num-agregar': el => busy(el, async () => {
      const f = form('#num-form'); if (!f.nombre?.trim() || !f.telefono?.trim()) { toast('Completá nombre y WhatsApp.', 'warn'); return; }
      await q(sb.from('numeros_autorizados').insert({ nombre:f.nombre.trim(), telefono:f.telefono.trim() }).select('telefono'));
      toast('Número agregado'); await refrescar(true);
    }),
    'num-borrar': el => busy(el, async () => { await q(sb.from('numeros_autorizados').delete().eq('telefono', el.dataset.id)); toast('Número borrado'); await refrescar(true); }),
  };
  const CHANGE = {
    'cobro-cli': el => { ui.cobro.cliente = el.value; ponerPrecios(); ui.cobro.lineas.forEach(l => { const p = D.precios[l.producto_id]; if (p) l.precio = +p.precio; }); render(); },
    'cli-destino': el => { if (ui.overlay?.borrar) { ui.overlay.borrar.destino = el.value; renderOverlay(); } },
    'cobro-auto': el => { ui.cobro.auto = el.checked; guardarPref('dv-ticket-auto', el.checked); },
    'np-cli': el => {
      const d = ui.overlay.data, varia = el.value === clienteVarios()?.id;
      d.cliente = el.value;
      const c = $('.np-comp'); if (c) c.hidden = !varia;
      document.querySelectorAll('.np-varia').forEach(x => x.hidden = !varia || (x.classList.contains('np-arch') && ($('#np-medio')?.value || 'efectivo') === 'efectivo'));
      const e = $('.np-entrega'); if (e) e.hidden = varia;
    },
    'np-medio': el => { const d = ui.overlay.data; d.medio = el.value; d.lineas = leerLineas(); d.comprador = ($('#np-comprador')?.value || '').trim(); d.total = $('#np-total').value; d.notas = $('#np-notas').value; d.rev = null; renderOverlay(); },
    'np-archivo': el => {
      const f = el.files?.[0], d = ui.overlay.data; if (!f) return;
      if (f.size > 8 * 1024 * 1024) { toast('El archivo es muy grande (máximo 8 MB).', 'warn'); el.value = ''; return; }
      d.archivo = f; d.lineas = leerLineas(); d.comprador = ($('#np-comprador')?.value || '').trim(); d.total = $('#np-total').value; d.notas = $('#np-notas').value; d.rev = null; renderOverlay();
    },
    'num-aut': el => busy(null, async () => { await q(sb.from('numeros_autorizados').update({ puede_autorizar:el.checked }).eq('telefono', el.dataset.id).select('telefono')); toast('Guardado'); }),
    'num-act': el => busy(null, async () => { await q(sb.from('numeros_autorizados').update({ activo:el.checked }).eq('telefono', el.dataset.id).select('telefono')); toast('Guardado'); }),
    rol: el => busy(null, async () => { await q(sb.from('profiles').update({ role:el.value }).eq('id', el.dataset.id).select('id')); toast('Rol actualizado'); }),
  };

  document.addEventListener('click', ev => {
    const el = ev.target.closest('[data-act]'); if (!el) return;
    if (el.type === 'checkbox') return;  // los checkboxes van por "change"
    const fn = ACT[el.dataset.act]; if (fn) { ev.preventDefault(); fn(el, ev); }
  });
  document.addEventListener('change', ev => {
    const el = ev.target;
    if (el.type === 'checkbox' && el.dataset.act && CHANGE[el.dataset.act]) CHANGE[el.dataset.act](el);
    else if (el.dataset.actChange && CHANGE[el.dataset.actChange]) CHANGE[el.dataset.actChange](el);
    else if (el.dataset.in === 'f-estado') { ui.f.estado = el.value; render(); }
    else if (el.dataset.in === 'f-rango') { ui.f.rango = el.value; refrescar(); }
    else if (el.dataset.in === 'finf') { ui.finf = el.value; D.informe = null; ui.cajaForm = null; render(); refrescar(); }
    else if (el.dataset.in === 'fcaja') { ui.fcaja = el.value; D.caja = null; ui.cajaForm = null; render(); refrescar(); }
    else if (el.dataset.in === 'cg-archivo' && el.files?.[0] && ui.overlay?.type === 'carga') leerPlanilla(el.files[0]);
    else if (el.dataset.in === 'linea-prod') {
      const pr = buscarProd(el.value), line = el.closest('.line'), sel = line?.querySelector('[data-k="unidad"]'), lab = sel?.closest('.fld')?.querySelector('label');
      if (sel) { if (pr) sel.value = pr.unidad_base; sel.disabled = !!pr; if (lab) lab.textContent = pr ? 'Se cuenta en' : 'Producto nuevo, en'; }
    }
    else if (el.dataset.in === 'linea-ped') {
      const pr = buscarProd(el.value), line = el.closest('.line'), pe = line?.querySelector('[data-k="precio"]'), un = line?.querySelector('[data-k="unidad"]');
      if (pr && un) un.value = pr.unidad_base;
      if (pr && pe) { const cli = $('#np-cli')?.value || ui.overlay?.data?.pedido?.cliente_id; pe.value = Math.round(+(cli && cli !== clienteVarios()?.id ? pr.precio_mayor : pr.precio) || 0) || ''; }
    }
    else if (el.dataset.in === 'fstock') { ui.fstock = el.value || ymd(new Date()); refrescar(); }
    else if (el.dataset.in === 'fpagos') { ui.fpagos = el.value || ymd(new Date()); D.pagosDia = null; render(); refrescar(); }
    else if (el.dataset.in === 'fc-fecha') { const h = ymd(new Date()); ui.fc.fecha = el.value && el.value < h ? el.value : ''; D.controlCC = null; refrescar(); }
    else if (el.dataset.in === 'pr-unidad' && ui.overlay?.type === 'producto') { ui.overlay.unidad = el.value; ui.overlay.convertir = false; ui.overlay.error = null; renderOverlay(); }
    else if (el.dataset.in === 'pr-modo' && ui.overlay?.type === 'producto') { ui.overlay.convertir = el.value === 'convertir'; ui.overlay.error = null; renderOverlay(); }
  });
  document.addEventListener('input', ev => {
    const el = ev.target;
    if (el.dataset.in === 'f-q') { ui.f.q = el.value; render(); }
    else if (el.dataset.in === 'fc-q') { ui.fc.q = el.value; render(); }
    else if (el.dataset.in === 'pr-q') { ui.fpr.q = el.value; const b = $('#pr-filas'); if (b) b.innerHTML = filasPrecios(); }
    else if (el.dataset.precio) { cambioPrecio(el); }
    else if (el.dataset.desp) { desposteCalc(el); }
    else if (el.dataset.in === 'cobro-q') { ui.cobro.q = el.value; const g = $('#pos-grid'); if (g) g.innerHTML = cobroTiles(); }
    else if (el.dataset.cobro) {
      const C = ui.cobro, k = el.dataset.cobro;
      if (k === 'cant' || k === 'precio') { const l = C.lineas[+el.dataset.i]; if (l) l[k === 'cant' ? 'cantidad' : 'precio'] = el.value === '' ? '' : +el.value; }
      else if (k === 'paga') C.paga = el.value; else if (k === 'comprador') C.comprador = el.value;
      cobroActualizar();
    }
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && document.querySelector('.visor')) { cerrarVisor(); return; }
    if (ui.pinCapa) {
      if (ev.key === 'Escape') { ui.pinCapa = null; renderPin(); return; }
      if (ev.key === 'Enter' && ev.target.id === 'pin-in') { ev.preventDefault(); $('[data-act="pin-ok"]')?.click(); return; }
    }
    if (ui.sec === 'cobro' && !ui.overlay) {
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); $('[data-act="cobro-cobrar"]')?.click(); return; }
      if (ev.key === 'Enter' && ev.target.dataset?.in === 'cobro-q') { ev.preventDefault(); const t = $('#pos-grid .pos-tile'); if (t) { t.click(); ui.cobro.q = ''; render(); setTimeout(() => $('#cobro-q')?.focus(), 30); } return; }
    }
    if (ev.key === 'Escape' && ui.menu) { menu(false); return; }
    if (ev.key === 'Escape' && ui.overlay) cerrar();
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('tr[data-act]')) { ev.preventDefault(); ACT[ev.target.dataset.act](ev.target); }
  });

  /* ---------- Tiempo real: si el agente carga o alguien cambia un pedido, se actualiza solo ---------- */
  try {
    let t = null;
    sb.channel('panel-pedidos').on('postgres_changes', { event:'*', schema:'public', table:'pedidos' }, () => {
      clearTimeout(t); t = setTimeout(() => { if (!ui.overlay || ui.overlay.type === 'pedido') refrescar(true); }, 600);
    }).subscribe();
  } catch (e) { console.warn('[tiempo real]', e); }

  if (!ses.profile.suc) { try { const v = sessionStorage.getItem('dv-panel:suc'); if (v && SUCS.some(x => x[0] === v)) MOTOR.sucursal = v; } catch (e) {} }
  render();
  await Promise.all([cargarPin(), refrescar()]);
  render();
})();
