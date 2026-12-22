/* Informe del día en PDF — generado en el navegador, sin librerías externas.
   Usa las fuentes estándar de PDF (Helvetica), así el archivo se abre en cualquier visor.
   Uso: const blob = await InformePDF.generar({ R, fecha, quien, estados, logo }) */
(function () {
  /* Anchos de Helvetica y Helvetica-Bold (AFM de Adobe), códigos WinAnsi 32–255 */
  var W = {
    R: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,556,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,556,556,333,556,537,278,333,556,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
    B: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,556,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,556,556,333,611,556,278,333,556,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556]
  };
  /* Unicode → WinAnsi (cp1252) */
  var EXTRA = { 0x20AC:0x80,0x201A:0x82,0x0192:0x83,0x201E:0x84,0x2026:0x85,0x2020:0x86,0x2021:0x87,0x02C6:0x88,0x2030:0x89,0x0160:0x8A,0x2039:0x8B,0x0152:0x8C,0x017D:0x8E,0x2018:0x91,0x2019:0x92,0x201C:0x93,0x201D:0x94,0x2022:0x95,0x2013:0x96,0x2014:0x97,0x02DC:0x98,0x2122:0x99,0x0161:0x9A,0x203A:0x9B,0x0153:0x9C,0x017E:0x9E,0x0178:0x9F };
  function enc(s) {
    var out = '';
    s = String(s == null ? '' : s).replace(/[   ]/g, ' ');
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i), b;
      if (c >= 32 && c < 127) b = c;
      else if (c >= 160 && c < 256) b = c;
      else if (EXTRA[c]) b = EXTRA[c];
      else if (c === 10 || c === 9) b = 32;
      else b = 63; // ?
      out += String.fromCharCode(b);
    }
    return out;
  }
  function width(bin, size, bold) {
    var t = W[bold ? 'B' : 'R'], w = 0;
    for (var i = 0; i < bin.length; i++) { var c = bin.charCodeAt(i); w += c >= 32 ? (t[c - 32] || 556) : 0; }
    return (w * size) / 1000;
  }
  function fit(bin, size, bold, max) {
    if (width(bin, size, bold) <= max) return bin;
    var ell = '\x85';
    while (bin.length > 1 && width(bin + ell, size, bold) > max) bin = bin.slice(0, -1);
    return bin.replace(/\s+$/, '') + ell;
  }
  var esc = function (bin) { return bin.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); };
  var rgb = function (hex) { var n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(function (v) { return v.toFixed(3); }).join(' '); };

  var C = { soil:'#0D0B0B', ink:'#141212', muted:'#5F5854', faint:'#8D8580', line:'#E1DCD8', paper:'#F4F2F0', zebra:'#FAF9F8', sun:'#C4161C', sunDeep:'#7D1019', cream:'#FFFFFF', danger:'#B42318' };
  var PW = 595.28, PH = 841.89, M = 36, BOTTOM = PH - 54;

  /* Logo → JPEG (fondo tierra) para incrustarlo */
  function logoJPEG(url, bg) {
    return new Promise(function (resolve) {
      if (!url) return resolve(null);
      var img = new Image();
      img.onload = function () {
        try {
          var s = 3, cw = img.naturalWidth * s / 2, ch = img.naturalHeight * s / 2;
          var cv = document.createElement('canvas'); cv.width = Math.round(cw); cv.height = Math.round(ch);
          var x = cv.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
          var b64 = cv.toDataURL('image/jpeg', 0.92).split(',')[1], bin = atob(b64);
          resolve({ data: bin, w: cv.width, h: cv.height, ratio: img.naturalWidth / img.naturalHeight });
        } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
  }

  function Doc(w, h) {
    this.W = w || PW; this.H = h || PH;
    this.pages = []; this.page = null; this.y = 0;
  }
  Doc.prototype.newPage = function () { this.page = []; this.pages.push(this.page); this.y = M; };
  Doc.prototype.op = function (s) { this.page.push(s); };
  Doc.prototype.rect = function (x, y, w, h, fill, stroke, lw) {
    var Y = this.H - y - h;
    if (fill) this.op(rgb(fill) + ' rg ' + x.toFixed(2) + ' ' + Y.toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re f');
    if (stroke) this.op((lw || 0.6) + ' w ' + rgb(stroke) + ' RG ' + x.toFixed(2) + ' ' + Y.toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re S');
  };
  Doc.prototype.line = function (x1, y1, x2, y2, color, lw) {
    this.op((lw || 0.6) + ' w ' + rgb(color) + ' RG ' + x1.toFixed(2) + ' ' + (this.H - y1).toFixed(2) + ' m ' + x2.toFixed(2) + ' ' + (this.H - y2).toFixed(2) + ' l S');
  };
  /* y = línea de base, medida desde arriba */
  Doc.prototype.text = function (str, x, y, o) {
    o = o || {}; var size = o.size || 9, bold = !!o.bold, bin = enc(str);
    if (o.upper) bin = enc(String(str).toUpperCase());
    if (o.shrink && o.max && width(bin, size, bold) > o.max) size = Math.max(o.min || 4.2, 0.97 * size * o.max / width(bin, size, bold));
    if (o.max) bin = fit(bin, size, bold, o.max);
    var w = width(bin, size, bold);
    if (o.align === 'right') x -= w; else if (o.align === 'center') x -= w / 2;
    var cs = o.spacing ? ' ' + o.spacing + ' Tc' : ' 0 Tc';
    this.op('BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf' + cs + ' ' + rgb(o.color || C.ink) + ' rg ' + x.toFixed(2) + ' ' + (this.H - y).toFixed(2) + ' Td (' + esc(bin) + ') Tj ET');
    return w;
  };
  Doc.prototype.image = function (x, y, w, h) {
    this.op('q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + x.toFixed(2) + ' ' + (this.H - y - h).toFixed(2) + ' cm /Im1 Do Q');
  };

  /* Arma el archivo PDF (objetos + tabla xref) */
  Doc.prototype.build = function (logo) {
    var objs = [], add = function (s) { objs.push(s); return objs.length; };
    var catalog = add(null), pagesId = add(null), W = this.W, H = this.H;
    var f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    var f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    var im = logo ? add('<< /Type /XObject /Subtype /Image /Width ' + logo.w + ' /Height ' + logo.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + logo.data.length + ' >>\nstream\n' + logo.data + '\nendstream') : 0;
    var kids = [];
    this.pages.forEach(function (ops) {
      var content = ops.join('\n');
      var cid = add('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
      var res = '<< /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >>' + (im ? ' /XObject << /Im1 ' + im + ' 0 R >>' : '') + ' >>';
      kids.push(add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources ' + res + ' /Contents ' + cid + ' 0 R >>'));
    });
    objs[catalog - 1] = '<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>';
    objs[pagesId - 1] = '<< /Type /Pages /Kids [' + kids.map(function (k) { return k + ' 0 R'; }).join(' ') + '] /Count ' + kids.length + ' >>';
    var out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', offs = [];
    objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    offs.forEach(function (o) { out += ('0000000000' + o).slice(-10) + ' 00000 n \n'; });
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalog + ' 0 R /Info << /Title (' + esc(enc(this.title || 'Informe')) + ') /Producer (DISTROVIP) >> >>\nstartxref\n' + xref + '\n%%EOF';
    var bytes = new Uint8Array(out.length);
    for (var i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return new Blob([bytes], { type: 'application/pdf' });
  };

  /* ---------- Contenido del informe ---------- */
  async function generar(opt) {
    var R = opt.R, ST = opt.estados || {};
    var ARS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
    var money = function (n) { return ARS.format(Math.round(+n || 0)); };
    var num = function (n) { return (Math.round((+n || 0) * 100) / 100).toLocaleString('es-AR'); };
    var hhmm = function (iso) { return new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }); };
    var UN = { kg: ['kg', 'kg'], cajon: ['caja', 'cajas'], bolsa: ['bolsa', 'bolsas'], unidad: ['unidad', 'unidades'], atado: ['atado', 'atados'], bandeja: ['bandeja', 'bandejas'] };
    var qty = function (q, u) { return num(q) + ' ' + (UN[u] || [u, u])[+q === 1 ? 0 : 1]; };
    var est = function (s) { return (ST[s] && ST[s].label) || s || ''; };

    var d0 = new Date(R.fecha + 'T12:00:00');
    var fechaLarga = d0.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    fechaLarga = fechaLarga.charAt(0).toUpperCase() + fechaLarga.slice(1);
    var ahora = new Date();
    var generado = 'Generado el ' + ahora.toLocaleDateString('es-AR') + ' a las ' + hhmm(ahora.toISOString()) + (opt.quien ? ' · ' + opt.quien : '');

    var vivos = R.peds.filter(function (p) { return p.estado !== 'cancelado'; });
    var tot = vivos.reduce(function (s, p) { return s + +p.total; }, 0);
    var cobr = R.pagos.reduce(function (s, p) { return s + +p.importe; }, 0);
    var prods = {};
    R.items.filter(function (i) { return i.estado !== 'cancelado'; }).forEach(function (i) { prods[i.producto + '|' + i.unidad_base] = 1; });

    var MED = { transferencias: 'Transferencias y depósitos', cheques: 'Cheques', echeqs: 'E-cheqs', retenciones: 'Retenciones' };
    var TRF = !!MED[opt.tipo], STK = opt.tipo === 'stock', CTA = opt.tipo === 'cuenta', RES = opt.tipo === 'resumen', CAJ = opt.tipo === 'caja';
    var titulo = TRF ? MED[opt.tipo] : STK ? 'Informe de stock' : CTA ? 'Cuenta corriente' : RES ? 'Clientes y saldos' : CAJ ? 'Caja en efectivo' : 'Informe del día';
    var logo = await logoJPEG(opt.logo, C.soil);
    var doc = new Doc(); doc.title = titulo + ' ' + R.fecha;
    var CW = PW - 2 * M;

    function bigHeader() {
      doc.rect(0, 0, PW, 104, C.soil);
      doc.rect(0, 104, PW, 3, C.sun);
      if (logo) { var h = 30, w = h * logo.ratio; doc.image(M, 37, w, h); }
      else doc.text('DISTROVIP', M, 60, { size: 20, bold: true, color: C.cream });
      doc.text(titulo, PW - M, 50, { size: TRF ? 17 : 20, bold: true, color: C.sun, align: 'right', upper: true });
      doc.text(fechaLarga, PW - M, 66, { size: 10.5, color: C.cream, align: 'right' });
      doc.text(generado, PW - M, 80, { size: 7.5, color: '#B9A88F', align: 'right' });
      doc.y = 130;
    }
    function smallHeader() {
      doc.rect(0, 0, PW, 40, C.soil); doc.rect(0, 40, PW, 2, C.sun);
      doc.text('DISTROVIP', M, 25, { size: 11, bold: true, color: C.cream, spacing: 0.6 });
      doc.text(titulo + ' · ' + fechaLarga, PW - M, 25, { size: 8.5, color: C.cream, align: 'right' });
      doc.y = 64;
    }
    function ensure(h) { if (doc.y + h > BOTTOM) { doc.newPage(); smallHeader(); return true; } return false; }

    function kpis(items) {
      items = items || [
        ['Pedidos', String(vivos.length), (R.peds.length - vivos.length) + ' cancelados'],
        ['Cotizado', money(tot), 'Suma de los pedidos del día'],
        ['Cobrado', money(cobr), R.pagos.length + (R.pagos.length === 1 ? ' pago registrado' : ' pagos registrados')],
        ['Productos movidos', String(Object.keys(prods).length), 'Distintos'],
      ];
      var gap = 10, bw = (CW - gap * 3) / 4, bh = 62, y = doc.y;
      items.forEach(function (k, i) {
        var x = M + i * (bw + gap);
        doc.rect(x, y, bw, bh, '#FFFFFF', C.line, 0.7);
        doc.rect(x, y + bh - 2.5, bw, 2.5, C.sun);
        doc.text(k[0], x + 10, y + 16, { size: 6.8, bold: true, color: C.muted, upper: true, spacing: 0.5, max: bw - 20 });
        doc.text(k[1], x + 10, y + 38, { size: 17, bold: true, color: C.ink, max: bw - 20 });
        doc.text(k[2], x + 10, y + 51, { size: 7, color: C.muted, max: bw - 20 });
      });
      doc.y = y + bh + 26;
    }

    function section(title, count) {
      ensure(60);
      doc.rect(M, doc.y - 8, 6, 6, C.sun);
      var w = doc.text(title, M + 12, doc.y, { size: 11.5, bold: true, color: C.ink, upper: true, spacing: 0.3 });
      if (count != null) doc.text(String(count), M + 12 + w + 8, doc.y, { size: 8, color: C.faint });
      doc.y += 10;
    }

    /* cols: [{t:'Título', w:num|null(flex), a:'right'}], rows: [[...]], total: [...]|null */
    function table(cols, rows, total, emptyText) {
      if (!rows.length) {
        doc.text(emptyText, M, doc.y + 12, { size: 9, color: C.muted });
        doc.y += 34; return;
      }
      var fixed = cols.reduce(function (s, c) { return s + (c.w || 0); }, 0);
      var flex = cols.filter(function (c) { return !c.w; }).length || 1;
      var ws = cols.map(function (c) { return c.w || (CW - fixed) / flex; });
      var xs = []; ws.reduce(function (x, w) { xs.push(x); return x + w; }, M);
      var HH = 20, RH = 18, PAD = 6;
      function head() {
        doc.rect(M, doc.y, CW, HH, C.paper);
        cols.forEach(function (c, i) {
          var right = c.a === 'right';
          doc.text(c.t, right ? xs[i] + ws[i] - PAD : xs[i] + PAD, doc.y + 13, { size: 6.6, bold: true, color: C.muted, upper: true, spacing: 0.4, align: right ? 'right' : 'left', max: ws[i] - 2 * PAD });
        });
        doc.y += HH;
      }
      function row(cells, opts) {
        opts = opts || {};
        if (ensure(RH + (opts.total ? 4 : 0))) head();
        if (opts.zebra) doc.rect(M, doc.y, CW, RH, C.zebra);
        if (opts.total) doc.line(M, doc.y, M + CW, doc.y, C.ink, 0.9);
        cols.forEach(function (c, i) {
          var v = cells[i]; if (v == null || v === '') return;
          var right = c.a === 'right', st = typeof v === 'object' ? v : { v: v };
          doc.text(st.v, right ? xs[i] + ws[i] - PAD : xs[i] + PAD, doc.y + 12, {
            size: 8.2, bold: !!(opts.total || st.bold || c.bold), color: st.color || (c.mono ? C.muted : C.ink), align: right ? 'right' : 'left', max: ws[i] - 2 * PAD, shrink: true, min: 6
          });
        });
        doc.y += RH;
        if (!opts.total) doc.line(M, doc.y, M + CW, doc.y, C.line, 0.5);
      }
      ensure(HH + RH * 2); head();
      rows.forEach(function (r, i) { row(r, { zebra: i % 2 === 1 }); });
      if (total) row(total, { total: true });
      doc.y += 26;
    }

    doc.newPage(); bigHeader();

    /* Caja en efectivo: arranca en $0, entra lo cobrado en efectivo y salen los gastos */
    function cajaMovs(K) { return ((K && K.movimientos) || []).filter(function (m) { return !m.anulado; }); }
    function cajaTabla(K) {
      var MV = cajaMovs(K), acum = 0;
      table([
        { t: 'Detalle' }, { t: 'Ingreso', w: 92, a: 'right' }, { t: 'Salida', w: 92, a: 'right' }, { t: 'Saldo', w: 96, a: 'right' },
      ], [[{ v: 'Saldo inicial', color: C.muted }, '', '', { v: money(0), color: C.muted }]].concat(MV.map(function (m) {
        acum += (m.tipo === 'ingreso' ? 1 : -1) * (+m.importe || 0);
        var det = m.concepto || m.categoria || '';
        if (m.categoria && m.categoria !== m.concepto) det += ' (' + m.categoria.toLowerCase() + ')';
        return [det + ' · ' + hhmm(m.created_at) + (m.quien ? ' · ' + m.quien : ''),
          m.tipo === 'ingreso' ? { v: money(m.importe), color: '#2F6B2F' } : '', m.tipo === 'gasto' ? { v: money(m.importe), color: C.danger } : '', { v: money(acum), bold: true }];
      })), ['SALDO EN EFECTIVO', money(K ? K.ingresos : 0), money(K ? K.gastos : 0), money(K ? K.saldo : 0)], '');
    }
    /* Día · Mes · Año, como el encabezado de la planilla de caja en papel */
    function cajaFecha() {
      var p = String(R.fecha || '').split('-'), w = 90, x = PW - M - 3 * w;
      ['DÍA', 'MES', 'AÑO'].forEach(function (t, i) {
        doc.rect(x + i * w, doc.y, w, 34, null, C.line, 0.8);
        doc.text(t, x + i * w + 8, doc.y + 12, { size: 7, bold: true, color: C.muted });
        doc.text([p[2], p[1], p[0]][i] || '', x + i * w + w - 8, doc.y + 26, { size: 13, bold: true, color: C.ink, align: 'right' });
      });
      doc.text('Caja del local', M, doc.y + 22, { size: 12, bold: true, color: C.ink });
      doc.y += 48;
    }

    if (CAJ) {
      var K = R.caja || { ingresos: 0, gastos: 0, saldo: 0, movimientos: [] }, MV = cajaMovs(K);
      cajaFecha();
      var nI = MV.filter(function (m) { return m.tipo === 'ingreso'; }).length, nG = MV.length - nI;
      kpis([
        ['Saldo inicial', money(0), 'La caja arranca en cero'],
        ['Entró en efectivo', money(K.ingresos), nI + (nI === 1 ? ' ingreso' : ' ingresos')],
        ['Salidas', money(K.gastos), nG + (nG === 1 ? ' gasto' : ' gastos')],
        ['Saldo en efectivo', money(K.saldo), 'Lo que tiene que haber en la caja'],
      ]);
      section('Movimientos de caja', MV.length);
      cajaTabla(K);
      var rub = {};
      MV.filter(function (m) { return m.tipo === 'gasto'; }).forEach(function (g) { var k = g.categoria || 'Otros'; rub[k] = (rub[k] || 0) + (+g.importe || 0); });
      if (Object.keys(rub).length) {
        section('Salidas por rubro', Object.keys(rub).length);
        table([{ t: 'Rubro' }, { t: 'Importe', w: 100, a: 'right' }], Object.keys(rub).map(function (k) { return [k, money(rub[k])]; }), ['Total salidas', money(K.gastos)], '');
      }
      ensure(30);
      doc.text('Los cobros en efectivo de clientes entran solos y se descuentan de su cuenta corriente. Los anulados no se cuentan.', M, doc.y, { size: 7.5, color: C.faint, max: CW });
    } else if (RES) {
      /* Resumen de cuentas corrientes: todos los clientes con su saldo y el total que deben */
      var L = (R.clientes || []).slice().sort(function (a, b) { return String(a.negocio).localeCompare(String(b.negocio), 'es'); });
      var tS = L.reduce(function (t, c) { return t + (c.es_varios ? 0 : c.saldo); }, 0), tV = L.reduce(function (t, c) { return t + (c.es_varios ? 0 : c.vencido); }, 0);  // Ventas varias es de contado: no suma
      var conSaldo = L.filter(function (c) { return c.saldo > 0; }).length;
      kpis([
        ['Total que deben', money(tS), conSaldo + (conSaldo === 1 ? ' cliente con saldo' : ' clientes con saldo')],
        ['Total vencido', money(tV), L.filter(function (c) { return c.vencido > 0; }).length + ' con algo vencido'],
        ['Clientes', String(L.length), 'Activos'],
        ['Al día', String(L.length - conSaldo), 'Sin saldo'],
      ]);
      section('Resumen de cuentas corrientes', L.length);
      table([
        { t: 'Cliente', bold: true }, { t: 'Contacto', w: 120 }, { t: 'Plazo', w: 56 }, { t: 'Saldo', w: 92, a: 'right' }, { t: 'Vencido', w: 92, a: 'right' },
      ], L.map(function (c) {
        return [c.negocio, c.contacto || '', c.condicion === 'cc' ? (c.plazo_dias || 0) + ' días' : 'Contado',
          { v: money(c.saldo), bold: c.saldo > 0, color: c.saldo > 0 ? C.ink : C.faint }, c.vencido > 0 ? { v: money(c.vencido), color: C.danger, bold: true } : { v: money(0), color: C.faint }];
      }), L.length ? ['TOTAL', '', '', money(tS), money(tV)] : null, 'Todavía no hay clientes.');
      /* Control del día (como el cuadrito del Excel): inicio + venta − cobranza ± ajustes = cierre, contra el listado */
      var K2 = R.control;
      if (K2) {
        var dmy = function (f) { var p = String(f).split('-'); return +p[2] + '/' + +p[1] + '/' + p[0]; };
        var ay = new Date(K2.fecha + 'T12:00:00'); ay.setDate(ay.getDate() - 1);
        var ayer = ay.getFullYear() + '-' + (ay.getMonth() + 1) + '-' + ay.getDate();
        var filasK = [['Saldo al inicio (cierre del ' + dmy(ayer) + ')', money(K2.inicio)], ['+ Venta en cuenta corriente', money(K2.venta)], ['- Cobranza en cuenta corriente', money(K2.cobranza)]];
        if (+K2.anulaciones) filasK.push(['+/- Anulaciones', money(K2.anulaciones)]);
        if (+K2.ajustes) filasK.push(['+/- Ajustes', money(K2.ajustes)]);
        filasK.push([{ v: '= Saldo al cierre del ' + dmy(K2.fecha), bold: true }, { v: money(K2.final), bold: true }]);
        filasK.push(['Listado de saldos (lo que suman los clientes)', money(K2.listado)]);
        ensure(170);
        section('Control del día');
        table([{ t: 'Concepto' }, { t: 'Importe', w: 120, a: 'right' }], filasK, null, '');
        var dif = +K2.diferencia || 0;
        doc.text(Math.abs(dif) < 1 ? 'Cierra: el saldo al cierre da igual que el listado.' : 'NO CIERRA por ' + money(dif) + ': se cambió algo de un día anterior o hay un error en una carga o una cobranza.',
          M, doc.y + 2, { size: 9, bold: true, color: Math.abs(dif) < 1 ? C.ink : C.danger, max: CW });
        doc.y += 16;
        doc.text('No incluye Ventas varias (es de contado).', M, doc.y + 2, { size: 7.5, color: C.faint, max: CW });
        doc.y += 14;
      }
    } else if (CTA) {
      /* Cuenta corriente de un cliente, renglón por renglón (como la planilla en papel) */
      var cli = R.cliente || {}, sal = R.saldo || {}, F = R.cuenta || [];
      doc.text(cli.negocio || '', M, doc.y + 6, { size: 22, bold: true, color: C.ink, upper: true, max: CW });
      doc.line(M, doc.y + 12, M + Math.min(CW, 16 + (cli.negocio || '').length * 13), doc.y + 12, C.sun, 2);
      var cond = cli.condicion === 'cc' ? 'Cuenta corriente · ' + (cli.plazo_dias || 0) + ' días' : 'Contado';
      doc.text('Cliente: ' + (cli.contacto || '—') + '     Cond. de cuenta: ' + cond + (cli.whatsapp ? '     WhatsApp: ' + cli.whatsapp : ''), M, doc.y + 32, { size: 9, color: C.muted, max: CW });
      doc.y += 56;
      var cargado = F.reduce(function (t, f) { return t + (+f.total || 0); }, 0), pagado = F.reduce(function (t, f) { return t + (+f.pago || 0); }, 0);
      kpis([
        ['Saldo actual', money(sal.saldo), +sal.saldo > 0 ? 'Lo que debe hoy' : 'Al día'],
        ['Vencido', money(sal.vencido), +sal.vencido > 0 ? 'Pasado el plazo' : 'Nada vencido'],
        ['Cargas', money(cargado), F.filter(function (f) { return f.total; }).length + ' renglones'],
        ['Pagos', money(pagado), F.filter(function (f) { return f.pago; }).length + ' entregas'],
      ]);
      section('Detalle de cargas', F.length);
      table([
        { t: 'Fecha', w: 54 }, { t: 'Producto', w: 66, bold: true }, { t: 'Variedad' }, { t: 'Cant.', w: 38, a: 'right' },
        { t: 'Precio', w: 62, a: 'right' }, { t: 'Total', w: 68, a: 'right' }, { t: 'Pago', w: 68, a: 'right' }, { t: 'Saldo', w: 72, a: 'right' },
      ], F.map(function (f) {
        return [f.fecha, f.producto, f.variedad || '', f.cantidad != null ? num(f.cantidad) : '', f.precio != null ? money(f.precio) : '',
          f.total ? money(f.total) : '', f.pago ? { v: money(f.pago), color: '#2F6B2F' } : '', { v: money(f.saldo), bold: true }];
      }), F.length ? ['', 'TOTALES', '', '', '', money(cargado), money(pagado), money(F[F.length - 1].saldo)] : null, 'Sin movimientos todavía.');
    } else if (STK) {
      /* Informe de stock: cómo quedó cada producto al cierre del día elegido */
      var S = R.stock || [];
      var cnt = function (f) { return S.filter(f).length; };
      var plural = function (n, a, b) { return n + ' ' + (n === 1 ? a : b); };
      kpis([
        ['Productos', String(S.length), 'Activos en el sistema'],
        ['Con stock', String(cnt(function (x) { return x.nivel === 'ok'; })), 'Por encima del mínimo'],
        ['Bajo mínimo', String(cnt(function (x) { return x.nivel === 'bajo'; })), 'Conviene reponer'],
        ['Agotados', String(cnt(function (x) { return x.nivel === 'agotado'; })), 'Sin mercadería'],
      ]);
      var nivelTxt = function (n) { return n === 'ok' ? { v: 'OK', color: C.muted } : n === 'bajo' ? { v: 'Bajo mínimo', color: '#B7791F', bold: true } : { v: 'Agotado', color: C.danger, bold: true }; };
      section('Stock al cierre', S.length);
      // Como la planilla de existencia: inicio (cierre del día anterior), movimientos del día y final
      var conAj = S.some(function (x) { return +x.ajustes; });
      var cols = [
        { t: 'Producto' }, { t: 'Inicio', w: 52, a: 'right' }, { t: 'Entró', w: 48, a: 'right' },
        { t: 'Ventas', w: 54, a: 'right' }, { t: 'Planilla', w: 46, a: 'right' }, { t: 'Mermas', w: 48, a: 'right' }, { t: 'Faltantes', w: 52, a: 'right' },
      ];
      if (conAj) cols.push({ t: 'Conteo', w: 48, a: 'right' });
      cols.push({ t: 'Final', w: 56, a: 'right' }, { t: 'Nivel', w: 62 });
      table(cols, S.map(function (x) {
        var f = [x.nombre + ' · ' + (UN[x.unidad_base] || [x.unidad_base, x.unidad_base])[1] + (x.descripcion ? ' · ' + x.descripcion : ''),
          num(x.inicio), num(x.ingresos), num(x.ventas_whatsapp), num(x.ventas_local), num(x.mermas), num(x.faltantes || 0)];
        if (conAj) f.push(+x.ajustes ? (+x.ajustes > 0 ? '+' : '-') + num(Math.abs(x.ajustes)) : '0');
        f.push({ v: num(x.stock), bold: true }, nivelTxt(x.nivel));
        return f;
      }), null, 'Todavía no hay productos cargados.');
      ensure(30);
      doc.text('Inicio = cierre del día anterior. Final = inicio + entró - ventas - planilla - mermas - faltantes' + (conAj ? ' +/- conteo' : '') + ': es el inicio del día siguiente.', M, doc.y, { size: 7.5, color: C.faint });
      doc.y += 10;
      doc.text(plural(cnt(function (x) { return x.nivel !== 'ok'; }), 'producto necesita', 'productos necesitan') + ' atención.', M, doc.y, { size: 7.5, color: C.faint });
    } else if (TRF) {
      /* Una planilla por forma de pago: transferencias, cheques o retenciones del día */
      var banco = function (p) {
        if (p.banco) return p.banco;
        var m = /banco:\s*([^·\n]+)/i.exec(p.nota || ''); return m ? m[1].trim() : '';
      };
      /* Transferencias: banco emisor (desde dónde pagó el cliente) y receptor (la cuenta propia donde entró) */
      var receptor = function (p) { var m = /banco receptor:\s*([^·\n]+)/i.exec(p.nota || ''); return m ? m[1].trim() : ''; };
      var dato = function (p, k) { var m = new RegExp(k + ':\\s*([^·\\n]+)', 'i').exec(p.nota || ''); return m ? m[1].trim() : ''; };
      var fecha = function (iso) { return new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
      var medio = function (p) { return String(p.medio || '').toLowerCase().replace(/[^a-z]/g, ''); };   // «e-cheq» → «echeq»
      var pref = { transferencias: 'transf', cheques: 'cheq', echeqs: 'echeq', retenciones: 'reten' }[opt.tipo];
      /* Los depósitos bancarios van en la planilla de transferencias, marcados como depósito */
      var esDep = function (p) { return medio(p).indexOf('dep') === 0; };
      var L = R.pagos.filter(function (p) { return medio(p).indexOf(pref) === 0 || (opt.tipo === 'transferencias' && esDep(p)); });
      /* E-cheqs: número y fecha de cobro salen de la nota (panel: «E-cheq N.º 123 · Cobro: AAAA-MM-DD»; agente: «Op: 123 · Fecha: DD/MM/AAAA») */
      var esEch = opt.tipo === 'echeqs';
      var dCobro = function (p) {
        var m = /cobro:\s*(\d{4})-(\d{2})-(\d{2})/i.exec(p.nota || ''); if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12);
        m = /fecha:\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i.exec(p.nota || ''); if (!m) return null;
        return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1], 12);
      };
      var numCheq = function (p) { var m = /e?-?cheq(?:ue)?\s*n\.?\s*º?\s*([\w-]+)/i.exec(p.nota || '') || /op:\s*([\w-]+)/i.exec(p.nota || ''); return m ? m[1] : ''; };
      if (esEch) L.sort(function (a, b) { return (dCobro(a) || 0) - (dCobro(b) || 0); });
      var suma = function (l) { return l.reduce(function (s, p) { return s + +p.importe; }, 0); };
      var cuenta = function (l) { return l.length + (l.length === 1 ? ' pago' : ' pagos'); };
      var prox = esEch ? L.map(dCobro).filter(Boolean)[0] : null;
      kpis([
        [opt.tipo === 'transferencias' ? 'Transf. y depósitos' : titulo, money(suma(L)), cuenta(L)],
        esEch ? ['Próximo cobro', prox ? prox.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) : '—', prox ? 'Fecha de pago del primero' : 'Sin fecha cargada']
              : ['Clientes', String(new Set(L.map(function (p) { return p.cliente_id; })).size), 'Que pagaron así'],
        ['Total cobrado del día', money(cobr), 'Todas las formas de pago'],
        ['Otras formas de pago', money(cobr - suma(L)), cuenta(R.pagos.filter(function (p) { return L.indexOf(p) < 0; }))],
      ]);
      section(titulo, L.length);
      var acum = 0;
      var esRet = opt.tipo === 'retenciones';
      if (esEch) table([
        { t: 'Cliente' }, { t: 'N.º de e-cheq', w: 92 }, { t: 'Banco', w: 104 }, { t: 'Fecha de cobro', w: 82 }, { t: 'Importe', w: 76, a: 'right' }, { t: 'Total', w: 80, a: 'right' },
      ], L.map(function (p) {
        acum += +p.importe; var d = dCobro(p);
        return [(p.clientes && p.clientes.negocio) || '', numCheq(p) || '—', banco(p) || '—', d ? d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—', money(p.importe), { v: money(acum), color: C.muted }];
      }), L.length ? ['Total', '', '', '', money(suma(L)), money(suma(L))] : null, 'Sin e-cheqs ese día.');
      else if (opt.tipo === 'transferencias') table([
        { t: 'Cliente' }, { t: 'Tipo', w: 62 }, { t: 'Fecha', w: 62 }, { t: 'Banco emisor', w: 90 }, { t: 'Banco receptor', w: 90 },
        { t: 'Importe', w: 70, a: 'right' }, { t: 'Total', w: 74, a: 'right' },
      ], L.map(function (p) {
        acum += +p.importe;
        return [(p.clientes && p.clientes.negocio) || '', esDep(p) ? 'Depósito' : 'Transferencia', dato(p, 'fecha') || fecha(p.created_at), banco(p) || '—', receptor(p) || '—',
          money(p.importe), { v: money(acum), color: C.muted }];
      }), L.length ? ['Total', '', '', '', '', money(suma(L)), money(suma(L))] : null, 'Sin transferencias ni depósitos ese día.');
      else table([
        { t: 'Cliente' }, { t: esRet ? 'Fecha' : opt.tipo === 'cheques' ? 'Fecha' : 'Fecha de transferencia', w: 108 },
        { t: esRet ? 'Detalle' : 'Banco', w: 122 }, { t: 'Importe', w: 80, a: 'right' }, { t: 'Total', w: 84, a: 'right' },
      ], L.map(function (p) {
        acum += +p.importe;
        var det = esRet ? (p.nota || '').replace(/^comprobante por whatsapp · /i, '') : (banco(p) || '—');
        var f = dato(p, 'fecha') || fecha(p.created_at);
        return [(p.clientes && p.clientes.negocio) || '', f, det || '—', money(p.importe), { v: money(acum), color: C.muted }];
      }), L.length ? ['Total', '', '', money(suma(L)), money(suma(L))] : null, 'Sin ' + titulo.toLowerCase() + ' ese día.');
      ensure(30);
      var nota = esEch ? 'El número, el banco y la fecha de cobro se cargan al registrar el pago (Clientes y saldos › Registrar pago › e-cheq) o salen de la captura que se manda al agente.'
        : esRet ? 'Las retenciones de ganancias se registran como un pago más (Clientes y saldos › Registrar pago › retención).'
        : opt.tipo === 'transferencias' ? 'Incluye los depósitos bancarios (columna Tipo). Banco emisor: desde dónde pagó el cliente. Banco receptor: la cuenta donde entró la plata. Se cargan al registrar el pago en el panel.'
        : 'El banco se completa al registrar el pago en el panel (Clientes y saldos › Registrar pago) o sale del comprobante.';
      // En varias líneas, para que no se corte al final de la hoja
      var renglon = '';
      nota.split(' ').forEach(function (pal) {
        var prueba = renglon ? renglon + ' ' + pal : pal;
        if (renglon && width(enc(prueba), 7.5, false) > CW) { doc.text(renglon, M, doc.y, { size: 7.5, color: C.faint }); doc.y += 10; renglon = pal; }
        else renglon = prueba;
      });
      if (renglon) doc.text(renglon, M, doc.y, { size: 7.5, color: C.faint });
    } else {
    kpis();

    section('Pedidos', R.peds.length);
    table([
      { t: 'Código', w: 62, mono: true }, { t: 'Hora', w: 38 }, { t: 'Cliente', w: 118 }, { t: 'Detalle' },
      { t: 'Total', w: 72, a: 'right' }, { t: 'Estado', w: 96 },
    ], R.peds.map(function (p) {
      var c = p.estado === 'cancelado' ? C.faint : (p.estado === 'retenido' ? C.danger : null);
      return [p.codigo, hhmm(p.created_at), p.negocio, p.detalle || '', { v: money(p.total), color: c || C.ink }, { v: est(p.estado), color: c || C.muted }];
    }), vivos.length ? ['', '', 'Total cotizado', '(sin cancelados)', money(tot), ''] : null, 'Sin pedidos ese día.');

    section('Detalle por producto', R.items.length);
    table([
      { t: 'Código', w: 62, mono: true }, { t: 'Cliente', w: 112 }, { t: 'Producto' },
      { t: 'Cantidad', w: 78, a: 'right' }, { t: 'Precio unit.', w: 70, a: 'right' }, { t: 'Subtotal', w: 72, a: 'right' },
    ], R.items.map(function (i) {
      var c = i.estado === 'cancelado' ? C.faint : null;
      return [i.codigo, i.cliente, { v: i.producto + (i.estado === 'cancelado' ? ' (cancelado)' : ''), color: c }, { v: qty(i.cantidad, i.unidad), color: c },
        i.precio_unitario != null ? { v: money(i.precio_unitario), color: c } : '—', i.subtotal != null ? { v: money(i.subtotal), color: c } : '—'];
    }), null, 'Sin productos ese día.');

    section('Mercadería del día', R.dia.length);
    table([
      { t: 'Producto' }, { t: 'Unidad', w: 52 }, { t: 'Ingresos', w: 62, a: 'right' }, { t: 'Ventas', w: 70, a: 'right' },
      { t: 'Planilla', w: 66, a: 'right' }, { t: 'Mermas', w: 54, a: 'right' }, { t: 'Ajustes', w: 54, a: 'right' },
    ], R.dia.map(function (d) {
      return [d.nombre, d.unidad_base, num(d.ingresos), num(d.ventas_whatsapp), num(d.ventas_local), num(d.mermas), num(d.ajustes)];
    }), null, 'Sin movimientos de mercadería.');

    section('Cobros', R.pagos.length);
    table([
      { t: 'Hora', w: 46 }, { t: 'Cliente' }, { t: 'Medio', w: 110 }, { t: 'Importe', w: 90, a: 'right' },
    ], R.pagos.map(function (p) {
      return [hhmm(p.created_at), (p.clientes && p.clientes.negocio) || '', p.medio === 'deposito' ? 'depósito' : (p.medio || ''), money(p.importe)];
    }), R.pagos.length ? ['', 'Total cobrado', '', money(cobr)] : null, 'Sin cobros ese día.');

    if (R.caja) {
      section('Caja en efectivo', cajaMovs(R.caja).length);
      cajaTabla(R.caja);
    }
    }

    /* Pie de cada página */
    var n = doc.pages.length;
    doc.pages.forEach(function (ops, i) {
      doc.page = ops;
      doc.line(M, PH - 34, PW - M, PH - 34, C.line, 0.6);
      doc.text('DISTROVIP · Mendoza', M, PH - 20, { size: 7.5, color: C.faint });
      doc.text('Página ' + (i + 1) + ' de ' + n, PW - M, PH - 20, { size: 7.5, color: C.faint, align: 'right' });
    });

    return doc.build(logo);
  }


  /* ---------- Planilla diaria (como la planilla en papel del dueño) ----------
     Una fila por pedido; por cada producto: Cant., P.Unit, Total y Stock. 7 productos por hoja,
     igual que la planilla impresa; si hay más, sigue en otra hoja con los mismos clientes. */
  async function planilla(opt) {
    var R = opt.R, LW = 841.89, LH = 595.28, LM = 22, LCW = LW - 2 * LM;
    var num = function (n) { return (Math.round((+n || 0) * 100) / 100).toLocaleString('es-AR'); };
    var pesos = function (n) { return Math.round(+n || 0).toLocaleString('es-AR'); };
    var CORTO = { kg: 'kg', cajon: 'caj', bolsa: 'bol', unidad: 'u', atado: 'at', bandeja: 'band' };
    var d0 = new Date(R.fecha + 'T12:00:00');
    var fechaLarga = 'Mendoza, ' + d0.getDate() + ' de ' + d0.toLocaleDateString('es-AR', { month: 'long' }) + ' de ' + d0.getFullYear();

    var peds = R.peds.filter(function (p) { return p.estado !== 'cancelado'; });
    var items = R.items.filter(function (i) { return i.estado !== 'cancelado'; });
    var cli = {}; (R.clientes || []).forEach(function (c) { cli[c.id] = c; });
    var stock = {}; (R.stock || []).forEach(function (s) { stock[s.nombre] = s; });

    /* Productos del día, los que más se movieron primero */
    var mov = {};
    items.forEach(function (i) { mov[i.producto] = (mov[i.producto] || 0) + (+i.subtotal || 0) + 1e-6 * (+i.cantidad_stock || 0); });
    var productos = Object.keys(mov).sort(function (a, b) { return mov[b] - mov[a]; });
    var hojas = []; for (var k = 0; k < Math.max(1, productos.length); k += 7) hojas.push(productos.slice(k, k + 7));

    /* Ventas varias: todas juntas en un solo renglón; por producto, la cantidad sumada y el precio promedio */
    var esVaria = function (p) { return !!(p.es_varios || (cli[p.cliente_id] || {}).es_varios); };
    var VAR = '·VARIAS·', codVar = {}, pedsVar = peds.filter(esVaria);
    pedsVar.forEach(function (p) { codVar[p.codigo] = true; });
    var lineas = peds.filter(function (p) { return !esVaria(p); }).map(function (p) { return { p: p }; });
    if (pedsVar.length) lineas.push({ varias: pedsVar });

    var porPedido = {};
    items.forEach(function (i) {
      var k = (codVar[i.codigo] ? VAR : i.codigo) + '|' + i.producto, a = porPedido[k] || (porPedido[k] = { cant: {}, unit: null, total: 0, sinPrecio: false, n: 0 });
      a.cant[i.unidad] = (a.cant[i.unidad] || 0) + +i.cantidad;
      if (i.precio_unitario != null) a.unit = +i.precio_unitario; else a.sinPrecio = true;
      a.total += +i.subtotal || 0; a.n++;
    });

    var logo = await logoJPEG(opt.logo, C.soil);
    var doc = new Doc(LW, LH); doc.title = 'Planilla diaria ' + R.fecha;
    var totalDia = peds.reduce(function (s, p) { return s + +p.total; }, 0);

    var FIX = [{ t: 'R', w: 15 }, { t: 'P', w: 15 }, { t: 'Nombre', w: 112 }, { t: 'Forma de pago', w: 58 }];
    var fixW = FIX.reduce(function (s, c) { return s + c.w; }, 0);
    var GW = (LCW - fixW) / 7, SUB = [{ t: 'Cant.', f: 0.27 }, { t: 'P.Unit', f: 0.22 }, { t: 'Total', f: 0.29 }, { t: 'Stock', f: 0.22 }];
    var TOP = 84, H1 = 17, H2 = 13, RH = 15.5, BOT = LH - 34;
    var porHoja = Math.floor((BOT - TOP - H1 - H2) / RH) - 1;   // la última fila de cada página queda para el total

    function cabecera(hoja, h, pagina, paginas) {
      doc.rect(0, 0, LW, 52, C.soil); doc.rect(0, 52, LW, 2.5, C.sun);
      if (logo) { var lh = 22, lw = lh * logo.ratio; doc.image(LM, 15, lw, lh); }
      else doc.text('DISTROVIP', LM, 33, { size: 15, bold: true, color: C.cream });
      doc.text('Planilla diaria', LW / 2, 33, { size: 16, bold: true, color: C.sun, align: 'center', upper: true, spacing: 0.6 });
      doc.text(fechaLarga, LW - LM, 30, { size: 10, color: C.cream, align: 'right' });
      doc.text(peds.length + (peds.length === 1 ? ' pedido' : ' pedidos') + ' · ' + money(totalDia), LW - LM, 43, { size: 7.5, color: '#B9A88F', align: 'right' });
      var ley = 'R: retira en el depósito   ·   P: pagado (contado entregado)   ·   Cantidades en la unidad del pedido   ·   Importes en pesos' + (pedsVar.length ? '   ·   Ventas varias: un solo renglón, P.Unit = precio promedio' : '');
      if (hojas.length > 1) ley += '   ·   Hoja ' + (h + 1) + ' de ' + hojas.length + ' (productos ' + (h * 7 + 1) + '–' + (h * 7 + hoja.length) + ' de ' + productos.length + ')';
      doc.text(ley, LM, 70, { size: 7, color: C.muted });
      if (paginas > 1) doc.text('Página ' + pagina + ' de ' + paginas, LW - LM, 70, { size: 7, color: C.muted, align: 'right' });
    }
    function money(n) { return '$ ' + pesos(n); }

    function grilla(hoja, y0, filas) {
      /* Encabezados */
      var x = LM;
      doc.rect(LM, y0, LCW, H1 + H2, C.paper);
      FIX.forEach(function (c) {
        doc.text(c.t, x + c.w / 2, y0 + (H1 + H2) / 2 + 3, { size: 6.8, bold: true, color: C.ink, align: 'center', upper: true, max: c.w - 3, shrink: true });
        x += c.w;
      });
      for (var g = 0; g < 7; g++) {
        var gx = LM + fixW + g * GW, nombre = hoja[g] || '';
        doc.text(nombre, gx + GW / 2, y0 + 12, { size: 7.4, bold: true, color: C.ink, align: 'center', max: GW - 6 });
        var sx = gx;
        SUB.forEach(function (sc) { var w = GW * sc.f; doc.text(sc.t, sx + w / 2, y0 + H1 + 9.5, { size: 5.6, bold: true, color: C.muted, align: 'center', max: w - 1, shrink: true }); sx += w; });
      }
      /* Filas */
      var y = y0 + H1 + H2;
      filas.forEach(function (f, i) {
        if (f.total) doc.rect(LM, y, LCW, RH, C.cream);
        else if (i % 2 === 1) doc.rect(LM, y, LCW, RH, C.zebra);
        var xx = LM, cells = f.fijas || ['', '', '', ''];
        FIX.forEach(function (c, ci) {
          var v = cells[ci];
          if (v) doc.text(v, ci < 2 ? xx + c.w / 2 : xx + 4, y + 10.6, { size: ci < 2 ? 7.5 : 7.2, bold: ci < 2 || !!f.total, color: C.ink, align: ci < 2 ? 'center' : 'left', max: c.w - 6 });
          xx += c.w;
        });
        for (var g = 0; g < 7; g++) {
          var gx = LM + fixW + g * GW, vals = (f.grupos && f.grupos[g]) || [], sx = gx;
          SUB.forEach(function (sc, si) {
            var w = GW * sc.f, v = vals[si];
            /* En la fila del total, el importe usa también el lugar de P.Unit */
            var mx = f.total && si === 2 ? GW * (SUB[1].f + SUB[2].f) - 4 : w - 4;
            if (v) doc.text(v, sx + w - 2.5, y + 10.6, { size: 6.6, bold: !!f.total, color: si === 3 && !f.total ? C.muted : C.ink, align: 'right', max: mx, shrink: true, min: 3.2 });
            sx += w;
          });
        }
        y += RH;
      });
      /* Líneas de la grilla, como la planilla en papel */
      var yEnd = y, h = yEnd - y0, conTotal = !!(filas.length && filas[filas.length - 1].total);
      for (var yy = y0 + H1 + H2; yy <= yEnd + 0.1; yy += RH) doc.line(LM, yy, LM + LCW, yy, C.line, 0.5);
      x = LM; FIX.forEach(function (c) { x += c.w; doc.line(x, y0, x, yEnd, C.line, 0.6); });
      for (var g2 = 0; g2 < 7; g2++) {
        var gx2 = LM + fixW + g2 * GW, sx2 = gx2;
        doc.line(gx2, y0 + H1, gx2 + GW, y0 + H1, C.line, 0.5);
        SUB.forEach(function (sc, si) { sx2 += GW * sc.f; if (si < 3) doc.line(sx2, y0 + H1, sx2, si === 1 && conTotal ? yEnd - RH : yEnd, C.line, 0.4); });
        doc.line(gx2 + GW, y0, gx2 + GW, yEnd, C.faint, 0.8);
      }
      doc.rect(LM, y0, LCW, h, null, C.ink, 0.9);
      doc.line(LM, y0 + H1 + H2, LM + LCW, y0 + H1 + H2, C.ink, 0.8);
    }

    /* Precio unitario: el del renglón, o el promedio si hay varios (total ÷ cantidad, cuando es una sola unidad) */
    function unitario(a) {
      var us = Object.keys(a.cant); if (a.sinPrecio || us.length !== 1 || !(a.cant[us[0]] > 0)) return '';
      return pesos(a.n === 1 && a.unit != null ? a.unit : a.total / a.cant[us[0]]);
    }
    function celdas(a) {
      if (!a) return [];
      var cant = Object.keys(a.cant).map(function (u) { return num(a.cant[u]) + ' ' + (CORTO[u] || u); }).join(' + ');
      return [cant, unitario(a), a.sinPrecio ? '' : pesos(a.total), ''];
    }
    function filaVarias(L, hoja) {
      var retiran = L.every(function (p) { return p.entrega === 'retiro'; }), pagadas = L.every(function (p) { return p.estado === 'entregado'; });
      return {
        fijas: [retiran ? 'X' : '', pagadas ? 'X' : '', 'VENTAS VARIAS · ' + L.length + (L.length === 1 ? ' venta' : ' ventas'), 'Contado'],
        grupos: hoja.map(function (prod) { return celdas(porPedido[VAR + '|' + prod]); }),
      };
    }
    function filaPedido(p, hoja) {
      var c = cli[p.cliente_id] || {};
      var forma = c.condicion === 'contado' ? 'Contado' : 'Cta. cte.' + (c.plazo_dias ? ' ' + c.plazo_dias + ' d' : '');
      var pagado = c.condicion === 'contado' && p.estado === 'entregado';
      return {
        fijas: [p.entrega === 'retiro' ? 'X' : '', pagado ? 'X' : '', p.negocio + '  ' + p.codigo, forma],
        grupos: hoja.map(function (prod) { return celdas(porPedido[p.codigo + '|' + prod]); }),
      };
    }
    function filaTotal(hoja) {
      return {
        total: true,
        fijas: ['', '', 'TOTAL', ''],
        grupos: hoja.map(function (prod) {
          var l = items.filter(function (i) { return i.producto === prod; });
          var base = (l[0] && l[0].unidad_base) || 'kg', q = l.reduce(function (s, i) { return s + +i.cantidad_stock; }, 0);
          var t = l.reduce(function (s, i) { return s + (+i.subtotal || 0); }, 0), st = stock[prod];
          return [num(q) + ' ' + (CORTO[base] || base), '', pesos(t), st ? num(st.stock) : ''];
        }),
      };
    }

    hojas.forEach(function (hoja, h) {
      var paginas = Math.max(1, Math.ceil(lineas.length / porHoja));
      for (var pg = 0; pg < paginas; pg++) {
        doc.newPage(); cabecera(hoja, h, pg + 1, paginas);
        var filas = lineas.slice(pg * porHoja, (pg + 1) * porHoja).map(function (l) { return l.p ? filaPedido(l.p, hoja) : filaVarias(l.varias, hoja); });
        var ultima = pg === paginas - 1;
        while (filas.length < porHoja + (ultima ? 0 : 1)) filas.push({});   // renglones vacíos para anotar a mano
        if (ultima) filas.push(filaTotal(hoja));
        grilla(hoja, TOP, filas);
        doc.text('El total muestra la cantidad en la unidad de stock y, en Stock, lo que queda hoy en el sistema.', LM, LH - 18, { size: 6.8, color: C.faint });
        doc.text('DISTROVIP', LW - LM, LH - 18, { size: 6.8, color: C.faint, align: 'right' });
      }
    });
    return doc.build(logo);
  }


  /* ---------- Cuenta corriente de un cliente, con el formato de la planilla del dueño ----------
     Título centrado, CLIENTE / COND. DE CUENTA / fecha, DETALLE DE CARGAS y la grilla:
     FECHA · PRODUCTO · VARIEDAD · CANTIDAD · PRECIO · TOTAL · Pago · Saldo. */
  async function cuenta(opt) {
    var cli = opt.cliente || {}, F = opt.filas || [];
    var ARS = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    var $ = function (n) { var v = +n || 0; return (v < 0 ? '-$' : '$') + ARS.format(Math.abs(v)); };
    var cant = function (n) { return (Math.round((+n || 0) * 100) / 100).toLocaleString('es-AR'); };
    var doc = new Doc(); doc.title = 'Cuenta corriente ' + (cli.negocio || '');
    var X = 40, CWc = PW - 2 * X, NEGRO = '#111111', GRIS = '#BFBFBF', GRIS2 = '#E6E6E6';
    var cols = [
      { t: 'FECHA', w: 60, a: 'right' }, { t: 'PRODUCTO', w: 74 }, { t: 'VARIEDAD', w: 88 }, { t: 'CANTIDAD', w: 50, a: 'right' },
      { t: 'PRECIO', w: 62, a: 'right' }, { t: 'TOTAL', w: 66, a: 'right' }, { t: 'Pago', w: 59, a: 'right' }, { t: 'Saldo', w: 56, a: 'right' },
    ];
    var sum = cols.reduce(function (t, c) { return t + c.w; }, 0), k = CWc / sum;
    cols.forEach(function (c) { c.w *= k; });
    var xs = []; cols.reduce(function (x, c) { xs.push(x); return x + c.w; }, X);
    var RH = 14.5, HH = 17;
    var fechaHoy = (opt.fecha || new Date()).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' });
    var cond = cli.condicion === 'cc' ? (cli.plazo_dias || 0) + ' DÍAS.' : 'CONTADO.';

    function subr(txt, x, y, o) { var w = doc.text(txt, x, y, o); var x0 = o && o.align === 'center' ? x - w / 2 : o && o.align === 'right' ? x - w : x; doc.line(x0, y + 2, x0 + w, y + 2, NEGRO, o && o.size > 14 ? 1.6 : 0.7); return w; }
    function encabezado(primera) {
      doc.y = 46;
      if (primera) {
        doc.rect(X, doc.y - 8, CWc, 0.6, GRIS2);
        subr(opt.empresa || 'DISTROVIP', PW / 2, doc.y + 30, { size: 26, bold: true, color: NEGRO, align: 'center' });
        doc.y += 62;
        subr('CLIENTE :', X, doc.y, { size: 9, bold: true, color: NEGRO });
        subr(String(cli.negocio || '').toUpperCase(), X + 150, doc.y, { size: 9.5, bold: true, color: NEGRO, max: 200 });
        doc.text('COND. DE CUENTA: ' + cond, X + 330, doc.y, { size: 9, bold: true, color: NEGRO });
        doc.y += 17;
        if (cli.contacto && cli.contacto !== cli.negocio) doc.text('Contacto: ' + cli.contacto, X + 150, doc.y, { size: 8, color: '#444444', max: 170 });
        subr(fechaHoy, X + 435, doc.y, { size: 9, bold: true, color: NEGRO });
        doc.y += 22;
        subr('DETALLE DE CARGAS', X + 70, doc.y, { size: 8.5, bold: true, color: NEGRO });
        doc.y += 16;
      } else {
        doc.text(String(cli.negocio || '').toUpperCase() + ' · detalle de cargas (continuación)', X, doc.y, { size: 8.5, bold: true, color: NEGRO });
        doc.y += 14;
      }
      // fila de títulos
      doc.line(X, doc.y, X + CWc, doc.y, NEGRO, 1.1);
      cols.forEach(function (c, i) { subr(c.t, xs[i] + c.w / 2, doc.y + 11.5, { size: 7.6, bold: true, color: NEGRO, align: 'center' }); });
      doc.y += HH;
      doc.line(X, doc.y, X + CWc, doc.y, NEGRO, 1.1);
    }
    function fila(celdas, negrita) {
      if (doc.y + RH > PH - 50) { doc.newPage(); encabezado(false); }
      celdas.forEach(function (v, i) {
        if (v == null || v === '') return;
        var c = cols[i], right = c.a === 'right', st = typeof v === 'object' ? v : { v: v };
        doc.text(st.v, right ? xs[i] + c.w - 3 : xs[i] + 3, doc.y + 10.3, { size: 7.4, bold: !!(negrita || st.bold), color: st.color || NEGRO, align: right ? 'right' : 'left', max: c.w - 5, shrink: true, min: 5.5 });
      });
      doc.y += RH;
      doc.line(X, doc.y, X + CWc, doc.y, GRIS, 0.35);
      xs.concat([X + CWc]).forEach(function (x) { doc.line(x, doc.y - RH, x, doc.y, GRIS, 0.35); });
    }

    doc.newPage(); encabezado(true);
    F.forEach(function (f) {
      fila([f.fecha.replace(/\/0?(\d+)\//, function (m, d) { return '/' + d + '/'; }).replace(/^0/, ''), f.producto, f.variedad || '',
        f.cantidad != null ? cant(f.cantidad) : '', f.precio != null ? $(f.precio) : '', f.total ? $(f.total) : '', f.pago ? $(f.pago) : '', $(f.saldo)]);
    });
    if (!F.length) fila(['', 'Sin movimientos', '', '', '', '', '', $(0)]);
    // cierre: totales y saldo final
    var cargado = F.reduce(function (t, f) { return t + (+f.total || 0); }, 0), pagado = F.reduce(function (t, f) { return t + (+f.pago || 0); }, 0);
    doc.line(X, doc.y, X + CWc, doc.y, NEGRO, 1.1);
    fila(['', 'TOTALES', '', '', '', $(cargado), $(pagado), $(F.length ? F[F.length - 1].saldo : 0)], true);
    doc.y += 8;
    doc.text('SALDO A LA FECHA: ' + $(F.length ? F[F.length - 1].saldo : 0), X + CWc, doc.y + 8, { size: 10, bold: true, color: NEGRO, align: 'right' });

    var n = doc.pages.length;
    doc.pages.forEach(function (ops, i) {
      doc.page = ops;
      doc.text('DISTROVIP · Mendoza', X, PH - 24, { size: 7, color: '#888888' });
      doc.text('Página ' + (i + 1) + ' de ' + n, PW - X, PH - 24, { size: 7, color: '#888888', align: 'right' });
    });
    return doc.build(null);
  }

  window.InformePDF = { generar: generar, planilla: planilla, cuenta: cuenta };
})();
