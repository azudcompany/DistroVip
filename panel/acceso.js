/* Ingreso al panel — MAQUETA.
   Las cuentas de abajo son de muestra y están a la vista: no protegen nada, sirven para mostrar el recorrido.
   Con el panel real, este archivo se cambia por el ingreso de Supabase y panel.js queda igual. */
(function () {
  const CUENTAS = { admin: 'distrovip', mostrador: 'distrovip' };
  const $ = s => document.querySelector(s), CLAVE = 'dv-panel:cuenta';
  const guardada = { get() { try { return sessionStorage.getItem(CLAVE); } catch (e) { return null; } }, set(v) { try { v ? sessionStorage.setItem(CLAVE, v) : sessionStorage.removeItem(CLAVE); } catch (e) {} } };
  $('#lg-logo').src = $('#boot-logo').src = window.DV_LOGO.claro;
  const mostrar = panel => { $('#ingreso').hidden = panel; $('#panel').hidden = !panel; document.body.classList.toggle('en-ingreso', !panel); };
  const motor = async () => { while (!window.DVMotor) await new Promise(r => setTimeout(r, 40)); return window.DVMotor; };

  let avisar; const adentro = new Promise(ok => { avisar = ok; });
  async function abrir(cuenta) {
    const u = await (await motor()).entrar(cuenta);
    if (!u) return false;
    guardada.set(cuenta); mostrar(true); scrollTo(0, 0);
    avisar({ user: { id: u.id, usuario: u.email }, profile: { full_name: u.full_name, role: u.role, suc: u.suc } });
    return true;
  }
  const out = $('#lg-out'), ok = $('#lg-ok');
  $('#lg-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const u = $('#lg-u').value.trim().toLowerCase(), c = $('#lg-c').value;
    out.textContent = '';
    if (!Object.hasOwn(CUENTAS, u) || CUENTAS[u] !== c) { out.textContent = 'El usuario o la contraseña no coinciden.'; $('#lg-c').select(); return; }
    ok.disabled = true; ok.textContent = 'Abriendo el panel…';
    try { if (!await abrir(u)) out.textContent = 'Ese usuario no tiene acceso al panel.'; }
    catch (e) { console.error(e); out.textContent = 'No se pudo abrir el panel en este navegador. Probá con Chrome o Edge actualizados.'; }
    ok.disabled = false; ok.textContent = 'Ingresar';
  });
  document.querySelectorAll('[data-cuenta]').forEach(b => b.addEventListener('click', () => { $('#lg-u').value = b.dataset.cuenta; $('#lg-c').value = CUENTAS[b.dataset.cuenta]; out.textContent = ''; ok.focus(); }));
  $('#lg-ver').addEventListener('click', ev => { const i = $('#lg-c'), ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; ev.target.textContent = ver ? 'Ocultar' : 'Ver'; ev.target.setAttribute('aria-pressed', ver); });

  window.DVAuth = {
    get client() { return window.DVMotor.cliente; },
    requirePanel: () => adentro,
    async signOut() { guardada.set(null); },
  };
  const c = guardada.get();
  if (c && Object.hasOwn(CUENTAS, c)) { mostrar(true); abrir(c).then(x => x || mostrar(false)).catch(e => { console.error(e); guardada.set(null); mostrar(false); }); }
  else mostrar(false);
})();
