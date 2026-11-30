/* BMSN — 🃏 Zaperoco: lobby de mesas, mesa en tiempo real y práctica contra bots.
   Las reglas viven en zaperoco/motor.js. En línea, el servidor (función `zaperoco`) es el árbitro:
   aquí solo se pinta lo que cada uno puede ver y se envían las jugadas. */
import * as Z from "./zaperoco/motor.js?v=33";

const B = () => window.BMSN;
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (s, el = document) => el.querySelector(s);

// ---------- Estado del módulo ----------
const st = {
  raiz: null, ruta: "",
  salas: [], ranking: [], cargandoLobby: false, canalLobby: null,
  mesa: null,       // en línea: { codigo, id, sala, vista, version, canal, online:Set }
  local: null,      // práctica: { E, asientos, timer }
  sel: null, tapada: false,
  vistoLog: {}, autoSeguir: null, ultimaFirma: "",
};

// ---------- Cartas españolas ----------
const COLOR = { o: "#c99a1a", c: "#cf3a2e", e: "#2c66b8", b: "#2f8a45" };
const FIG = { 10: "Sota", 11: "Caballo", 12: "Rey" };
const PALO_SVG = {
  o: '<circle cx="12" cy="12" r="8.5" fill="currentColor"/><circle cx="12" cy="12" r="5" fill="none" stroke="#fff" stroke-width="1.6" opacity=".8"/><circle cx="12" cy="12" r="1.6" fill="#fff" opacity=".8"/>',
  c: '<path d="M4.5 4h15c0 5.2-3.2 8.6-7.5 8.6S4.5 9.2 4.5 4z" fill="currentColor"/><path d="M12 12.6v5.2M7.6 20.4h8.8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  e: '<path d="M12 1.8l2.3 3v11.4H9.7V4.8z" fill="currentColor"/><path d="M6.2 16.6h11.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M12 17v4.4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  b: '<path d="M8.6 21.6L11 3.2c.4-1.6 3.4-1.4 3.6.2l-2.2 18.2z" fill="currentColor"/><circle cx="11.2" cy="8" r="1.7" fill="currentColor"/><circle cx="13.6" cy="12.6" r="1.7" fill="currentColor"/><circle cx="10.6" cy="16.4" r="1.6" fill="currentColor"/>',
};
const icPalo = (p, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" style="color:${COLOR[p]}" aria-hidden="true">${PALO_SVG[p]}</svg>`;

function carta(c, op = {}) {
  const { piezas, sel, mini, clase = "", attrs = "" } = op;
  if (!c) return `<div class="carta dorso ${mini ? "mini" : ""} ${clase}" ${attrs}><span></span></div>`;
  const n = parseInt(c, 10), p = c.slice(-1);
  const pieza = piezas && (c === piezas.perico ? "Perico" : c === piezas.perica ? "Perica" : "");
  return `<div class="carta p-${p} ${sel ? "sel" : ""} ${mini ? "mini" : ""} ${pieza ? "pieza" : ""} ${clase}" style="--pc:${COLOR[p]}" ${attrs} aria-label="${esc(Z.nombreCarta(c, piezas))}">
    <span class="cn">${n}</span>${icPalo(p, "cp")}${FIG[n] && !mini ? `<span class="cfig">${FIG[n]}</span>` : ""}${pieza ? `<span class="cpz">${pieza}</span>` : ""}</div>`;
}

// ---------- Utilidades ----------
const S = () => B()?.S || {};
const sb = () => B()?.sb;
const toast = (m, e) => B()?.toast(m, e);
const personaDe = (a) => (a?.persona_id && (S().personas || []).find((p) => p.id === a.persona_id)) || a || { nombre: "?" };
const av = (a, cls = "") => (a?.bot ? `<span class="av ${cls} emoji" style="--h:200">🤖</span>` : B()?.avatar(personaDe(a), cls) || "");
const nombre = (V, s) => (s == null ? "" : s === V?.yo?.asiento ? "Tú" : esc(V?.asientos?.[s]?.nombre || `Jugador ${s + 1}`));
const nom1 = (V, s) => esc(V?.asientos?.[s]?.nombre || `Jugador ${s + 1}`);
const vibrar = (ms = 25) => { try { navigator.vibrate?.(ms); } catch {} };

async function llamar(body) {
  const cli = sb();
  if (!cli) throw new Error("Sin conexión con BMSN");
  const { data, error } = await cli.functions.invoke("zaperoco", { body });
  if (error) {
    let m = error.message;
    try { m = (await error.context.json()).error || m; } catch {}
    if (/Failed to send|fetch/i.test(m)) m = "No se pudo conectar. Revisa tu señal.";
    throw new Error(m);
  }
  return data;
}

// ---------- Rutas ----------
function rutaActual() {
  const m = location.hash.match(/^#cartas(?:\/([A-Za-z0-9-]+))?/);
  return m ? (m[1] || "") : null;
}

export function montar(el) {
  st.raiz = el;
  document.body.classList.add("en-cartas");
  const r = rutaActual() ?? "";
  if (r !== st.ruta) cambiarRuta(r);
  pintar();
}
export function desmontar() {
  if (!st.raiz) return;
  st.raiz = null; st.ruta = "";
  salirMesa(); salirLocal(); cerrarLobby();
  document.body.classList.remove("en-cartas", "en-mesa");
  document.title = "BMSN";
}

function cambiarRuta(r) {
  st.ruta = r;
  st.sel = null; st.tapada = false;
  if (r === "practica") { salirMesa(); cerrarLobby(); if (!st.local) hojaPractica(); }
  else if (r) { salirLocal(); cerrarLobby(); abrirMesa(r.toUpperCase()); }
  else { salirMesa(); salirLocal(); abrirLobby(); }
  document.body.classList.toggle("en-mesa", !!r && (r !== "practica" || !!st.local));
}

function pintar() {
  if (!st.raiz) return;
  const r = st.ruta;
  let html;
  if (r === "practica") html = st.local ? vMesa(vistaLocal()) : vLobby();
  else if (r) html = st.mesa?.sala ? (st.mesa.sala.estado === "espera" ? vEspera() : vMesa(st.mesa.vista || { ...st.mesa.sala.publico, asientos: st.mesa.sala.asientos })) : `<div class="z-cargando">Abriendo la mesa…</div>`;
  else html = vLobby();
  st.raiz.innerHTML = html;
  document.body.classList.toggle("en-mesa", !!r && (r !== "practica" || !!st.local));
  const sc = $(".z-log-lista", st.raiz); if (sc) sc.scrollTop = sc.scrollHeight;
}

// ---------- Lobby ----------
async function abrirLobby() {
  cargarLobby();
  const cli = sb();
  if (cli && !st.canalLobby) {
    st.canalLobby = cli.channel("zap-lobby").on("postgres_changes", { event: "*", schema: "public", table: "zap_salas" }, () => {
      clearTimeout(st.tLobby); st.tLobby = setTimeout(cargarLobby, 400);
    }).subscribe();
  }
}
function cerrarLobby() { if (st.canalLobby) { sb()?.removeChannel(st.canalLobby); st.canalLobby = null; } }

async function cargarLobby() {
  const cli = sb();
  if (!cli) { pintar(); return; }
  st.cargandoLobby = true;
  try {
    const desde = new Date(Date.now() - 2 * 864e5).toISOString();
    const [a, b] = await Promise.all([
      cli.from("zap_salas").select("id,codigo,estado,opciones,asientos,creador,actualizada").in("estado", ["espera", "jugando", "terminada"]).gt("actualizada", desde).order("actualizada", { ascending: false }).limit(30),
      cli.rpc("zap_ranking"),
    ]);
    st.salas = a.data || [];
    st.ranking = b.data || [];
    st.errorLobby = a.error ? a.error.message : null;
  } catch (e) { st.errorLobby = e.message; }
  st.cargandoLobby = false;
  if (st.ruta === "" || (st.ruta === "practica" && !st.local)) pintar();
}

const miPersona = () => S().yo;
function soyDe(sala) { const yo = miPersona(); return yo && sala.asientos.some((a) => a && !a.bot && a.persona_id === yo.id); }

function vLobby() {
  const yo = miPersona();
  const online = !!sb();
  const mias = st.salas.filter((x) => soyDe(x) && x.estado !== "terminada");
  const abiertas = st.salas.filter((x) => x.estado === "espera" && !soyDe(x) && x.asientos.some((a) => !a));
  const enJuego = st.salas.filter((x) => x.estado === "jugando" && !soyDe(x));
  const acceso = !online ? `<div class="banner"><span>El juego en línea necesita conexión. Puedes practicar contra bots.</span></div>`
    : !S().user ? `<div class="banner"><span>Entra con tu correo para jugar en línea con el grupo.</span><button class="btn chico" data-a="login">Entrar</button></div>`
    : !yo ? `<div class="banner"><span>Une tu correo a tu perfil para jugar.</span><button class="btn chico" data-a="quien-soy">¿Quién eres?</button></div>` : "";
  const rk = [...st.ranking].sort((a, b) => b.ganadas - a.ganadas || a.jugadas - b.jugadas).slice(0, 10);
  return `<div class="z-lobby">
    <div class="z-hero">
      <div class="z-hero-cartas">${carta("11c", { clase: "r1" })}${carta("1e", { clase: "r2" })}${carta("7o", { clase: "r3" })}</div>
      <div class="eyebrow">Truco venezolano · 2, 3 o 4</div>
      <div class="display z-titulo">Zaperoco</div>
      <p class="sub">La vira manda, la Cacería al Gallo y la Ñapa para el que va atrás. Gana el primero que llegue a 24.</p>
    </div>
    ${acceso}
    <div class="z-botones">
      <button class="btn" data-z="nueva" ${!yo ? "disabled" : ""}>🃏 Abrir mesa</button>
      <button class="btn sec" data-z="codigo" ${!yo ? "disabled" : ""}>Tengo un código</button>
      <button class="btn linea" data-z="practica">🤖 Practicar contra bots</button>
      <button class="btn linea" data-z="reglas">📖 Reglas</button>
    </div>
    ${mias.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Tus mesas</span></div>${mias.map(filaSala).join("")}</div>` : ""}
    ${online ? `<div class="seccion"><div class="cab"><span class="eyebrow">Mesas abiertas</span></div>
      ${abiertas.length ? abiertas.map(filaSala).join("") : `<div class="z-vacio sub">${st.cargandoLobby && !st.salas.length ? "Buscando mesas…" : "No hay mesas esperando. ¡Abre una y avisa al grupo!"}</div>`}</div>` : ""}
    ${enJuego.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Jugando ahora</span></div>${enJuego.map(filaSala).join("")}</div>` : ""}
    ${rk.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Ranking de Zaperoco</span><span class="sub">sin contar partidas con bots</span></div>
      <div class="lista">${rk.map((r, i) => { const p = (S().personas || []).find((x) => x.id === r.persona_id) || { nombre: "?" }; return `<div class="fila z-rk"><span class="pos">${i + 1}</span>${B().avatar(p)}<span class="cuerpo"><div class="nom">${esc(p.nombre)}</div><div class="det">${r.ganadas} de ${r.jugadas} ganadas</div></span><span class="big">${r.jugadas ? Math.round((100 * r.ganadas) / r.jugadas) : 0}%</span></div>`; }).join("")}</div></div>` : ""}
    ${st.errorLobby && online ? `<div class="banner error">No se pudieron cargar las mesas: ${esc(st.errorLobby)}. ¿Falta ejecutar supabase/16_zaperoco.sql?</div>` : ""}
  </div>`;
}

function filaSala(x) {
  const n = x.opciones?.n || x.asientos.length;
  const faltan = x.asientos.filter((a) => !a).length;
  const estado = x.estado === "espera" ? (faltan ? `Falta${faltan > 1 ? "n" : ""} ${faltan}` : "Lista para empezar") : x.estado === "jugando" ? "En juego" : "Terminada";
  return `<button class="z-sala" data-z="ir" data-v="${x.codigo}">
    <div class="z-sala-av">${x.asientos.map((a) => (a ? av(a, "sm") : `<span class="av sm z-libre">+</span>`)).join("")}</div>
    <div class="z-sala-txt"><b>Mesa ${esc(x.codigo)}</b><span class="sub">${n} jugadores${n === 4 ? " (parejas)" : ""} · a ${x.opciones?.rapida ? 15 : 24} · ${estado}</span></div>
    <span class="z-flecha">→</span></button>`;
}

// ---------- Mesa en línea ----------
async function abrirMesa(codigo) {
  salirMesa();
  const cli = sb();
  st.mesa = { codigo, id: null, sala: null, vista: null, version: -1, canal: null, online: new Set() };
  pintar();
  if (!cli) return;
  const { data: sala, error } = await cli.from("zap_salas").select("*").eq("codigo", codigo).maybeSingle();
  if (!st.mesa || st.mesa.codigo !== codigo) return;
  if (error || !sala) { toast(error ? error.message : "No existe la mesa " + codigo, true); location.hash = "#cartas"; return; }
  st.mesa.id = sala.id; st.mesa.sala = sala;
  await refrescarVista();
  const yo = miPersona();
  st.mesa.canal = cli.channel("zap-" + sala.id, { config: { presence: { key: yo?.id || "anon-" + Math.random() } } })
    .on("postgres_changes", { event: "*", schema: "public", table: "zap_vistas", filter: `sala_id=eq.${sala.id}` }, (p) => {
      if (p.new?.vista && p.new.user_id === S().user?.id) recibir(p.new.vista, p.new.version);
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "zap_salas", filter: `id=eq.${sala.id}` }, (p) => {
      if (!st.mesa || p.new.id !== st.mesa.id) return;
      st.mesa.sala = { ...st.mesa.sala, ...p.new };
      if (!st.mesa.vista || st.mesa.vista.asientos === undefined || !soyDe(st.mesa.sala)) refrescarVista(); else pintar();
    })
    .on("presence", { event: "sync" }, () => {
      if (!st.mesa?.canal) return;
      st.mesa.online = new Set(Object.keys(st.mesa.canal.presenceState()));
      pintarSuave();
    })
    .subscribe((estado) => { if (estado === "SUBSCRIBED" && yo) st.mesa?.canal?.track({ persona: yo.id }); });
  // Respaldo por si el tiempo real se corta (redes de móvil)
  st.mesa.sondeo = setInterval(() => { if (document.visibilityState === "visible") refrescarVista(true); }, 8000);
}

function salirMesa() {
  if (!st.mesa) return;
  clearInterval(st.mesa.sondeo);
  if (st.mesa.canal) sb()?.removeChannel(st.mesa.canal);
  st.mesa = null;
  clearTimeout(st.autoSeguir);
}

async function refrescarVista(silencioso) {
  const m = st.mesa, cli = sb();
  if (!m?.id || !cli) return;
  const [{ data: sala }, { data: vs }] = await Promise.all([
    cli.from("zap_salas").select("*").eq("id", m.id).maybeSingle(),
    S().user ? cli.from("zap_vistas").select("vista,version").eq("sala_id", m.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (st.mesa !== m) return;
  if (sala) m.sala = sala;
  if (vs?.vista) recibir(vs.vista, vs.version, silencioso);
  else { if (m.vista && !soyDe(m.sala)) m.vista = null; pintar(); }
}

function recibir(vista, version, silencioso) {
  const m = st.mesa;
  if (!m) return;
  if (version != null && version < m.version) return;
  const firma = version + ":" + JSON.stringify(vista.mano?.log?.slice(-1)) + vista.fase;
  if (silencioso && version === m.version) return;
  m.version = version ?? m.version;
  m.vista = vista;
  avisosNuevos(vista);
  if (firma !== st.ultimaFirma) { st.ultimaFirma = firma; pintar(); } else pintarSuave();
}
function pintarSuave() { if (st.raiz && !document.activeElement?.closest?.(".z-num")) pintar(); }

async function jugar(a) {
  if (st.local) return jugarLocal(a);
  const m = st.mesa;
  if (!m?.id) return;
  if (m.enviando) return;
  m.enviando = true;
  st.sel = null; st.tapada = false;
  pintar();
  try { await llamar({ accion: "jugar", sala: m.id, a }); await refrescarVista(); }
  catch (e) { toast(e.message, true); await refrescarVista(); }
  finally { m.enviando = false; pintar(); }
}

async function mesaAccion(accion, extra = {}, ok) {
  const m = st.mesa;
  try {
    const r = await llamar({ accion, sala: m?.id, ...extra });
    if (ok) toast(ok);
    await refrescarVista();
    return r;
  } catch (e) { toast(e.message, true); }
}

// ---------- Sala de espera ----------
function vEspera() {
  const m = st.mesa, x = m.sala, yo = miPersona();
  const n = x.asientos.length;
  const mio = yo ? x.asientos.findIndex((a) => a && !a.bot && a.persona_id === yo.id) : -1;
  const creador = yo && x.creador === yo.id;
  const lleno = x.asientos.every(Boolean);
  const url = location.origin + location.pathname + "#cartas/" + x.codigo;
  const asiento = (a, s) => {
    const enLinea = a && !a.bot && m.online.has(a.persona_id);
    return `<div class="z-asiento ${a ? "" : "libre"}">
      ${a ? av(a) : `<span class="av z-libre">+</span>`}
      <div class="z-as-txt"><b>${a ? esc(a.nombre) : "Libre"}</b><span class="sub">${n === 4 ? `Pareja ${s % 2 ? "B" : "A"} · ` : ""}${a?.bot ? "Bot" : a ? (enLinea ? "🟢 Conectado" : "Fuera de la mesa") : "Esperando jugador"}${x.creador && a?.persona_id === x.creador ? " · abrió la mesa" : ""}</span></div>
      <div class="z-as-acc">
        ${!a && yo && mio < 0 ? `<button class="btn chico" data-z="unirse" data-v="${s}">Sentarme</button>` : ""}
        ${!a && mio >= 0 ? `<button class="btn chico sec" data-z="sentar" data-v="${s}">Cambiarme</button>` : ""}
        ${!a && creador ? `<button class="btn chico linea" data-z="bot" data-v="${s}">+ Bot</button>` : ""}
        ${a && creador && s !== mio ? `<button class="btn chico linea" data-z="quitar" data-v="${s}">Quitar</button>` : ""}
      </div></div>`;
  };
  return `<div class="z-espera">
    <div class="z-espera-cab"><button class="z-atras" data-z="lobby" aria-label="Volver">←</button><div><div class="eyebrow">Mesa · ${n} jugadores${x.opciones?.rapida ? " · rápida a 15" : " · a 24"}</div><div class="h2">Código ${esc(x.codigo)}</div></div></div>
    <div class="z-asientos">${x.asientos.map(asiento).join("")}</div>
    ${n === 4 ? `<p class="sub">Con 4 se juega en parejas: los asientos 1 y 3 contra 2 y 4. Cámbiate de asiento para elegir pareja.</p>` : ""}
    <div class="z-botones">
      ${creador ? `<button class="btn" data-z="empezar" ${lleno ? "" : "disabled"}>${lleno ? "¡A jugar!" : "Faltan jugadores"}</button>` : mio >= 0 ? `<div class="sub z-centro">Esperando a que ${esc((S().personas || []).find((p) => p.id === x.creador)?.nombre || "quien abrió la mesa")} empiece…</div>` : ""}
      ${!yo && S().user ? `<button class="btn" data-a="quien-soy">¿Quién eres?</button>` : !S().user ? `<button class="btn" data-a="login">Entrar para jugar</button>` : ""}
      ${mio >= 0 && !lleno ? `<button class="btn sec" data-z="avisar">📣 Avisar al grupo</button>` : ""}
      <button class="btn linea" data-z="compartir" data-v="${esc(url)}">🔗 Compartir enlace</button>
      ${mio >= 0 ? `<button class="btn peligro" data-z="salir">${creador && !x.asientos.some((a, s) => a && !a.bot && s !== mio) ? "Cerrar la mesa" : "Salir de la mesa"}</button>` : ""}
    </div>
  </div>`;
}

// ---------- Práctica local ----------
const NOMBRES_BOT = ["Bot Perico", "Bot Perica", "Bot Gallo"];
function hojaPractica() {
  B().abrirHoja(`${B().cabHoja("Practicar", "Contra bots, sin conexión")}
    <p class="sub">Juega una partida contra la máquina para aprender las reglas. No cuenta para el ranking.</p>
    <div class="eyebrow" style="margin:16px 0 8px">Jugadores</div>
    <div class="seg z-seg" id="z-pn">${[2, 3, 4].map((n) => `<button type="button" class="${n === 3 ? "on" : ""}" data-zp="${n}">${n}${n === 4 ? " (parejas)" : ""}</button>`).join("")}</div>
    <div class="eyebrow" style="margin:16px 0 8px">Partida</div>
    <div class="seg z-seg" id="z-pr"><button type="button" class="on" data-zr="0">Normal a 24</button><button type="button" data-zr="1">Rápida a 15</button></div>
    <div class="pie-hoja"><button class="btn full" data-z="empezar-practica">Empezar</button></div>`);
}
function empezarPractica(n, rapida) {
  salirLocal();
  const yo = miPersona();
  const asientos = Array.from({ length: n }, (_, s) => (s === 0 ? { persona_id: yo?.id || null, nombre: yo?.nombre || "Tú", emoji: yo?.emoji, foto: yo?.foto, color: yo?.color } : { nombre: NOMBRES_BOT[s - 1], bot: true }));
  st.local = { E: Z.nuevaPartida({ n, rapida }), asientos };
  B().cerrarHoja();
  st.vistoLog = {};
  if (location.hash !== "#cartas/practica") location.hash = "#cartas/practica";
  pasoBots();
  pintar();
}
function salirLocal() { if (st.local) { clearTimeout(st.local.timer); st.local = null; } }
function vistaLocal() { const L = st.local; return { ...Z.vista(L.E, 0), asientos: L.asientos, local: true }; }
function jugarLocal(a) {
  const L = st.local;
  try { L.E = Z.aplicar(L.E, 0, a); } catch (e) { toast(e.message, true); return; }
  st.sel = null; st.tapada = false;
  avisosNuevos(vistaLocal());
  pintar();
  pasoBots();
}
function pasoBots() {
  const L = st.local;
  if (!L) return;
  clearTimeout(L.timer);
  if (L.E.fase !== "mano") return;
  const bots = Z.esperandoA(L.E).filter((s) => s !== 0);
  if (!bots.length) return;
  L.timer = setTimeout(() => {
    if (st.local !== L) return;
    const s = bots[0];
    const a = Z.bot(L.E, s);
    if (a) L.E = Z.aplicar(L.E, s, a);
    avisosNuevos(vistaLocal());
    pintar();
    pasoBots();
  }, 650 + Math.random() * 450);
}

// ---------- La mesa ----------
// Posición en la pantalla de cada asiento, relativa a mí (0 = abajo)
const HUECOS = { 2: ["abajo", "arriba"], 3: ["abajo", "der", "izq"], 4: ["abajo", "der", "arriba", "izq"] };
const relativo = (V, s) => (s - (V.yo?.asiento ?? 0) + V.n) % V.n;
const hueco = (V, s) => HUECOS[V.n][relativo(V, s)];

const GESTOS = { envido: "👃 Se toca la nariz", flor: "✋ Mano abierta en la mesa", 1: "👊 Un golpe en la mesa", 2: "👊👊 Dos golpes", 3: "👊👊👊 Tres golpes", 4: "✊ Puño arriba", quiero: "👍", no: "👎" };
function dicho(V, ev) {
  const muda = V.mano?.reglas?.includes(5);
  switch (ev.k) {
    case "grito": return muda ? GESTOS[ev.nivel] : `¡${Z.GRITOS[ev.nivel]}!`;
    case "envido": return muda ? GESTOS.envido : ev.nivel === 2 ? "¡Real envido!" : "¡Envido!";
    case "flor": return muda ? GESTOS.flor : "¡Flor!";
    case "quiero": return muda ? GESTOS.quiero : "Quiero";
    case "noQuiero": return muda ? GESTOS.no : "No quiero";
    case "declara": return ev.v == null ? "Son buenas" : muda ? `Enseña: ${ev.v}` : `${ev.v}`;
    case "listo": return "Listo";
    case "reaccion": return Z.REACCIONES[ev.v] || "";
    case "sena": return "😉";
    default: return "";
  }
}

function textoEvento(V, ev) {
  const n = (s) => nombre(V, s);
  switch (ev.k) {
    case "reparte": return `${n(ev.s)} reparte. Vira: ${Z.nombreCarta(ev.vira)}${ev.virasExtra?.length ? ` + ${ev.virasExtra.map((c) => Z.nombreCarta(c)).join(" y ")}` : ""}`;
    case "napa": return `Botaste ${Z.nombreCarta(ev.c)} (ñapa)`;
    case "cambalache": return ev.s === V.yo?.asiento ? `Le pasaste ${Z.nombreCarta(ev.c)} a ${n(ev.d)}` : `${n(ev.s)} te pasó ${Z.nombreCarta(ev.c)}`;
    case "cambalacheHecho": return "Cambalache hecho";
    case "aire": case "aireGallo": return `${n(ev.s)} pone al aire ${Z.nombreCarta(ev.c)}`;
    case "caceria": return ev.si ? `¡Cacería contra el Gallo!` : "No hay Cacería";
    case "juega": return `${n(ev.s)} tira ${ev.tapada ? "una carta tapada" : Z.nombreCarta(ev.c, V.mano?.piezas)}`;
    case "juegaTapadaPropia": return `(tu tapada era ${Z.nombreCarta(ev.c)})`;
    case "ciegasVolteo": return "Se voltean las cartas a ciegas";
    case "baza": return ev.g == null ? `Baza ${ev.n}: parda` : `Baza ${ev.n} para ${n(ev.g)}`;
    case "grito": case "envido": case "flor": case "quiero": case "noQuiero": case "declara": case "listo":
      return `${n(ev.s)}: ${dicho(V, ev)}${ev.envido ? " (envido)" : ""}`;
    case "envidoAnulado": return "Con flor no hay envido";
    case "envidoHecho": return "Envido cerrado";
    case "sale": return `${n(ev.s)} sale de la mano`;
    case "sena": return `${n(ev.s)} hizo una seña 👀`;
    case "senaVista": return ev.s === V.yo?.asiento ? `Hiciste la seña: ${Z.SENAS[ev.v]}` : `😉 ${n(ev.s)} te dice: tengo ${Z.SENAS[ev.v]}`;
    case "acusa": return `${n(ev.s)} acusa a ${n(ev.de)}: «¡vi ${Z.SENAS[ev.v]}!»`;
    case "reaccion": return `${n(ev.s)}: ${Z.REACCIONES[ev.v] || ""}`;
    case "hablo": return `🤐 ${n(ev.s)} habló en la mano muda: regala 1 a cada rival`;
    case "finMano": return "Fin de la mano";
    default: return "";
  }
}

function avisosNuevos(V) {
  const clave = (V.sala || "local") + ":" + V.numMano;
  const visto = st.vistoLog[clave] ?? -1;
  const log = V.mano?.log || [];
  const nuevos = log.filter((l) => l.i > visto);
  if (!nuevos.length) return;
  st.vistoLog[clave] = Math.max(...nuevos.map((l) => l.i));
  if (visto < 0) return; // primera carga: no repetir lo viejo
  const yo = V.yo?.asiento;
  for (const ev of nuevos) {
    if (ev.k === "senaVista" && ev.s !== yo) { toast(textoEvento(V, ev)); vibrar(40); }
    else if (ev.k === "acusa" && ev.de === yo) toast(textoEvento(V, ev), true);
  }
  if (V.yo && V.mano?.esperando?.includes(yo) && V.fase === "mano") { vibrar(); }
  document.title = V.yo && V.mano?.esperando?.includes(yo) && V.fase === "mano" ? "¡Te toca! · BMSN" : "Zaperoco · BMSN";
}

function marcadorHTML(V) {
  const n = V.n;
  const eqs = n === 4 ? [0, 1] : Array.from({ length: n }, (_, i) => i);
  return `<div class="z-marcador">${eqs.map((e) => {
    const quienes = Array.from({ length: n }, (_, s) => s).filter((s) => V.equipos[s] === e);
    const mio = V.yo && V.equipos[V.yo.asiento] === e;
    const gallo = V.gallo === e;
    return `<div class="z-pts ${mio ? "mio" : ""}"><span class="z-pts-n">${gallo ? "🐓 " : ""}${quienes.map((s) => (s === V.yo?.asiento ? "Tú" : V.asientos?.[s]?.bot ? nom1(V, s).replace(/^Bot (de )?/, "") : nom1(V, s).split(" ")[0])).join(" y ")}</span><b>${V.marcador[e]}</b><i style="--p:${Math.min(100, (100 * V.marcador[e]) / V.meta)}%"></i></div>`;
  }).join("")}<span class="z-meta">a ${V.meta}</span></div>`;
}

function jugadorHTML(V, s) {
  const M = V.mano, a = V.asientos?.[s] || {};
  const yo = V.yo?.asiento;
  const espera = M.esperando?.includes(s) && V.fase === "mano";
  const fuera = !M.activos[s];
  const ult = [...(M.log || [])].reverse().slice(0, 8).find((ev) => ev.s === s && dicho(V, ev));
  const badges = [
    s === M.mano ? "Mano" : "", s === V.rep ? "Reparte" : "",
    M.napa?.[s] ? "Ñapa" : "", V.gallo === V.equipos[s] ? "🐓 Gallo" : "",
    V.n === 4 && yo != null && s !== yo && V.equipos[s] === V.equipos[yo] ? "Pareja" : "",
    M.caceria && M.bandos[s] !== M.bandos[V.equipos.indexOf(M.caceria.gallo)] && V.n === 3 ? "Cazador" : "",
    fuera ? "Fuera" : "",
  ].filter(Boolean);
  const conectado = st.mesa && !a.bot && st.mesa.online.has(a.persona_id);
  return `<div class="z-jug h-${hueco(V, s)} ${espera ? "turno" : ""} ${fuera ? "fuera" : ""}">
    <div class="z-jug-av">${av(a)}${st.mesa && !a.bot ? `<i class="z-online ${conectado ? "si" : ""}"></i>` : ""}</div>
    <div class="z-jug-txt"><b>${nom1(V, s)}</b><span>${badges.map((b) => `<em>${b}</em>`).join("")}</span></div>
    <div class="z-jug-cartas">${Array.from({ length: Math.max(0, M.cartasEn[s] - (M.aire[s]?.length || 0)) }, () => carta(null, { mini: true })).join("")}${(M.aire[s] || []).map((c) => carta(c, { mini: true, piezas: M.piezas, clase: "aire" })).join("")}</div>
    ${ult && !fuera ? `<div class="z-burbuja">${esc(dicho(V, ult))}</div>` : ""}
    ${espera ? `<div class="z-pensando">pensando…</div>` : ""}
  </div>`;
}

function tapeteHTML(V) {
  const M = V.mano;
  const b = M.bazas[M.bazas.length - 1];
  const reglas = M.reglas.map((r) => `<span class="z-regla" data-z="regla" data-v="${r}"><b>${r === 1 ? "As" : r}</b> ${Z.REGLAS[r].nombre}</span>`).join("");
  const jugadas = (b?.jugadas || []).map((j) => `<div class="z-jugada h-${hueco(V, j.s)} ${j.fuera ? "fuera" : ""} ${b.ganador === j.s ? "gana" : ""}">${carta(j.c, { piezas: M.piezas, clase: j.tapada ? "tapada" : "" })}</div>`).join("");
  const ciegas = M.fase === "ciegasCartas" ? M.pend.filter((p) => p.listo).map((p) => `<div class="z-jugada h-${hueco(V, p.s)}">${carta(null)}</div>`).join("") : "";
  const historial = M.bazas.filter((x) => x.ganador !== undefined).map((x, i) => `<span class="z-baza-res ${x.ganador == null ? "parda" : V.yo && M.bandos[x.ganador] === M.bandos[V.yo.asiento] ? "mia" : ""}">${i + 1}·${x.ganador == null ? "Parda" : nombre(V, x.ganador)}</span>`).join("");
  const valor = M.truco.valor === "partido" ? "¡Vale partido!" : `Vale ${M.truco.valor}${M.truco.nivel ? ` · ${Z.GRITOS[M.truco.nivel]}` : ""}`;
  return `<div class="z-tapete">
    <div class="z-vira" data-z="vira">
      <div class="z-vira-cartas">${carta(M.vira, { mini: true })}${M.virasExtra.map((c) => carta(c, { mini: true })).join("")}</div>
      <div class="z-vira-txt"><span class="eyebrow">Vira</span><span class="z-piezas">Perico ${Z.nombreCarta(M.piezas.perico).replace(" de ", " ")} · Perica ${Z.nombreCarta(M.piezas.perica).replace(" de ", " ")}</span></div>
    </div>
    <div class="z-reglas">${reglas}${M.caceria ? `<span class="z-regla caza">🎯 Cacería</span>` : ""}${M.mult > 1 ? `<span class="z-regla x2">×2</span>` : ""}</div>
    <div class="z-valor">${valor}</div>
    <div class="z-centro-jugadas n${V.n}">${jugadas}${ciegas}</div>
    <div class="z-bazas">${historial}</div>
  </div>`;
}

function botonesAccion(V) {
  const M = V.mano, yo = V.yo, A = yo?.acciones || [];
  const has = (t) => A.find((a) => a.t === t);
  const muda = M.reglas.includes(5);
  const top = M.pila;
  const out = [];
  let aviso = "";

  if (V.fase === "finMano" || V.fase === "fin") return "";
  if (!yo) return `<div class="z-aviso">Estás mirando la partida.</div>`;

  const fase = M.fase;
  const simul = { napa: ["descartar", "Ñapa: elige la carta que botas debajo del mazo", "Botar"], cambalache: ["pasar", `Cambalache: elige la carta que le pasas a ${V.n === 4 ? "tu pareja" : nombre(V, (yo.asiento + 1) % V.n)}`, "Pasar"], aire: ["aire", "Carta al aire: elige la carta que juegas a la vista de todos", "Poner al aire"], aireGallo: ["aire", "Cacería: eres el Gallo, enseña una carta", "Enseñar"] }[fase];
  if (simul) {
    if (has(simul[0])) return `<div class="z-aviso fuerte">${simul[1]}</div><div class="z-acc">${st.sel ? `<button class="btn" data-z="simul" data-t="${simul[0]}">${simul[2]} ${Z.nombreCarta(st.sel)}</button>` : `<span class="sub">Toca una carta</span>`}</div>`;
    return `<div class="z-aviso">${yo.eleccion ? "Listo. " : ""}Esperando a ${M.pend.filter((p) => !p.listo).map((p) => nombre(V, p.s)).join(", ")}…</div>`;
  }
  if (fase === "caceria") {
    if (has("caceria")) {
      const g = V.equipos.findIndex((e) => e === M.caceria.gallo);
      return `<div class="z-aviso fuerte">🐓 ${nombre(V, g)}${V.n === 4 ? " y su pareja tienen" : " tiene"} ${V.marcador[M.caceria.gallo]}. ${V.n === 3 ? "¿Te alías con el otro para cazar al Gallo?" : "¿Declaras la Cacería?"}</div>
        <div class="z-acc"><button class="btn" data-z="a" data-t="caceria" data-v="1">🎯 ¡Cacería!</button><button class="btn sec" data-z="a" data-t="caceria" data-v="0">No</button></div>`;
    }
    return `<div class="z-aviso">Los rivales del Gallo deciden si hay Cacería…</div>`;
  }

  if (top && top.espera === yo.asiento) {
    const quien = nombre(V, top.de);
    if (top.t === "grito") {
      aviso = `${quien} ${muda ? "hace la seña de" : "grita"} ¡${Z.GRITOS[top.nivel]}!`;
      out.push(`<button class="btn" data-z="a" data-t="quiero">Quiero</button>`);
      if (has("no_quiero")) out.push(`<button class="btn sec" data-z="a" data-t="no_quiero">No quiero</button>`);
      if (has("subir")) out.push(`<button class="btn acento" data-z="a" data-t="subir">¡${Z.GRITOS[top.nivel + 1]}!</button>`);
      if (has("envido")) out.push(`<button class="btn linea" data-z="a" data-t="envido">El envido está primero</button>`);
      if (has("flor")) out.push(`<button class="btn linea" data-z="flor">¡Flor!</button>`);
    } else if (top.t === "envido") {
      aviso = `${quien} canta ${top.nivel === 2 ? "¡Real envido!" : "¡Envido!"} · tienes ${yo.envido}`;
      out.push(`<button class="btn" data-z="a" data-t="quiero">Quiero</button><button class="btn sec" data-z="a" data-t="no_quiero">No quiero</button>`);
      if (has("subir")) out.push(`<button class="btn acento" data-z="a" data-t="subir">¡Real envido!</button>`);
      if (has("flor")) out.push(`<button class="btn linea" data-z="flor">¡Flor!</button>`);
    } else if (top.t === "declarar") {
      const prev = (M.envido?.decl || []).filter((d) => d.v != null);
      aviso = `Di tus puntos de envido${prev.length ? ` · ${prev.map((d) => `${nombre(V, d.s)}: ${d.v}`).join(", ")}` : ""}`;
      out.push(`<button class="btn" data-z="a" data-t="declarar" data-v="${yo.envido}">${muda ? "Enseñar" : "Tengo"} ${yo.envido}</button>`);
      if (has("son_buenas")) out.push(`<button class="btn sec" data-z="a" data-t="son_buenas">Son buenas</button>`);
      if (!muda) out.push(`<button class="btn linea" data-z="mentir">Decir otro…</button>`);
    }
    return `<div class="z-aviso fuerte">${esc(aviso)}</div><div class="z-acc">${out.join("")}</div>`;
  }
  if (top) {
    const lbl = top.t === "declarar" ? "diga sus puntos" : "responda";
    return `<div class="z-aviso">Esperando a que ${nombre(V, top.espera)} ${lbl}…</div>`;
  }

  if (fase === "ciegasCartas") {
    if (has("jugar")) return `<div class="z-aviso fuerte">Mano a ciegas: elige tu primera carta (todos a la vez)</div><div class="z-acc">${st.sel ? `<button class="btn" data-z="tirar">Tirar ${Z.nombreCarta(st.sel)} a ciegas</button>` : `<span class="sub">Toca una carta</span>`}</div>`;
    return `<div class="z-aviso">Esperando las cartas a ciegas de ${M.pend.filter((p) => !p.listo).map((p) => nombre(V, p.s)).join(", ")}…</div>`;
  }

  if (M.turno === yo.asiento && M.activos[yo.asiento]) {
    const cantos = [];
    if (has("envido")) cantos.push(`<button class="btn linea" data-z="a" data-t="envido">Envido <small>(${yo.envido})</small></button>`);
    if (has("flor")) cantos.push(`<button class="btn linea ${yo.flor != null ? "brilla" : ""}" data-z="flor">Flor${yo.flor != null ? ` <small>(${yo.flor})</small>` : ""}</button>`);
    if (has("gritar")) cantos.push(`<button class="btn acento" data-z="a" data-t="gritar">¡${Z.GRITOS[M.truco.nivel + 1]}!</button>`);
    if (fase === "ciegasCantos") {
      return `<div class="z-aviso fuerte">Mano a ciegas: canta o grita ahora, luego todos tiran a ciegas</div><div class="z-acc">${cantos.join("")}<button class="btn" data-z="a" data-t="listo">Listo</button></div>`;
    }
    const tapable = st.sel && A.some((a) => a.t === "jugar" && a.c === st.sel && a.tapada);
    const tirar = st.sel ? `<button class="btn" data-z="tirar">${st.tapada ? "Tirar tapada" : `Tirar ${Z.nombreCarta(st.sel, M.piezas).replace(/ \((perico|perica)\)/, "")}`}</button>${tapable ? `<button class="btn linea ${st.tapada ? "on" : ""}" data-z="tapada">${st.tapada ? "✓ Tapada" : "Tapada"}</button>` : ""}` : `<span class="sub">Te toca: toca una carta</span>`;
    return `<div class="z-acc">${cantos.join("")}</div><div class="z-acc">${tirar}</div>`;
  }
  if (!M.activos[yo.asiento]) return `<div class="z-aviso">Saliste de esta mano. Mira cómo termina…</div>`;
  const quien = M.esperando?.[0];
  return `<div class="z-aviso">${quien != null ? `Le toca a ${nombre(V, quien)}…` : ""}</div>`;
}

function miManoHTML(V) {
  const M = V.mano, yo = V.yo;
  if (!yo) return "";
  const A = yo.acciones || [];
  const seleccionables = new Set(A.filter((a) => ["jugar", "descartar", "pasar", "aire"].includes(a.t)).map((a) => a.c));
  return `<div class="z-mimano n${yo.cartas.length}">${yo.cartas.map((c) => carta(c, {
    piezas: M.piezas, sel: st.sel === c, clase: `${seleccionables.has(c) ? "toca" : ""} ${M.aire[yo.asiento]?.includes(c) ? "aire" : ""}`,
    attrs: `data-z="carta" data-v="${c}" role="button" tabindex="0"`,
  })).join("")}</div>`;
}

function finManoHTML(V) {
  const M = V.mano, R = M.resultado;
  if (!R || (V.fase !== "finMano" && V.fase !== "fin")) return "";
  const yo = V.yo?.asiento;
  const items = R.items.filter((i) => i.pts || i.tipo === "partido" || i.tipo === "mentira");
  const mostrar = Object.entries(R.mostrar || {});
  const ganoPartida = V.fase === "fin";
  const ganadores = ganoPartida ? Array.from({ length: V.n }, (_, s) => s).filter((s) => V.equipos[s] === V.ganador) : [];
  const yoGane = ganadores.includes(yo);
  const local = !!V.local;
  const creador = !local && st.mesa?.sala?.creador === miPersona()?.id;
  return `<div class="z-fin ${ganoPartida ? "partida" : ""}"><div class="z-fin-caja">
    ${ganoPartida ? `<div class="z-fin-trofeo">${yoGane ? "🏆" : "🃏"}</div><div class="h2">${yoGane ? "¡Ganaste!" : `Gana ${ganadores.map((s) => nom1(V, s)).join(" y ")}`}</div>` : `<div class="eyebrow">Fin de la mano ${V.numMano}</div>`}
    <div class="z-fin-items">${items.length ? items.map((i) => `<div class="z-fin-it ${i.sinContar ? "tachado" : ""} ${V.yo && V.equipos[i.s] === V.equipos[yo] ? "mio" : ""}"><span>${i.tipo === "mentira" ? "🤥" : i.tipo === "partido" ? "🏁" : "+" + i.pts}</span><span><b>${nombre(V, i.s)}</b> · ${esc(i.texto)}</span></div>`).join("") : `<div class="sub">Nadie sumó en esta mano.</div>`}</div>
    ${mostrar.length ? `<div class="z-fin-muestra">${mostrar.map(([s, cs]) => `<div><span class="sub">${+s === yo ? "Enseñas" : `${nombre(V, +s)} enseña`}</span><div class="z-fila-cartas">${cs.map((c) => carta(c, { mini: true, piezas: M.piezas })).join("")}</div></div>`).join("")}</div>` : ""}
    ${marcadorHTML(V)}
    ${ganoPartida
      ? `<div class="z-acc">${local ? `<button class="btn" data-z="practica">Otra partida</button>` : creador ? `<button class="btn" data-z="otra">Otra partida</button><button class="btn sec" data-z="otra" data-v="1">Otra con revancha</button>` : `<span class="sub">Quien abrió la mesa puede empezar otra.</span>`}<button class="btn linea" data-z="lobby">Volver</button></div>`
      : `<div class="z-acc"><button class="btn" data-z="a" data-t="seguir">Siguiente mano</button></div><div class="sub z-centro" id="z-cuenta"></div>`}
  </div></div>`;
}

function vMesa(V) {
  if (!V || !V.mano) return `<div class="z-cargando">Cargando la partida…</div>`;
  const M = V.mano, yo = V.yo;
  const otros = Array.from({ length: V.n }, (_, s) => s).filter((s) => s !== (yo?.asiento ?? -99));
  const A = yo?.acciones || [];
  const senas = A.find((a) => a.t === "sena");
  const acusar = A.filter((a) => a.t === "acusar");
  const espectador = !yo;
  const reglaMuda = M.reglas.includes(5);
  programarSeguir(V);
  return `<div class="z-mesa n${V.n} ${reglaMuda ? "muda" : ""}">
    <div class="z-barra">
      <button class="z-atras" data-z="lobby" aria-label="Volver">←</button>
      ${marcadorHTML(V)}
      <button class="z-ic" data-z="menu" aria-label="Más">⋯</button>
    </div>
    <div class="z-campo">
      ${otros.map((s) => jugadorHTML(V, s)).join("")}
      ${tapeteHTML(V)}
    </div>
    <div class="z-pie">
      ${acusar.length ? `<div class="z-acc">${acusar.map((a) => `<button class="chip z-acusar" data-z="acusar" data-v="${a.sena}">👀 ${nom1(V, M.senas.find((x) => x.id === a.sena)?.de)} hizo una seña: ¿qué viste?</button>`).join("")}</div>` : ""}
      ${botonesAccion(V)}
      ${miManoHTML(V)}
      ${yo ? `<div class="z-mios"><span class="z-env">Envido ${yo.envido}${yo.flor != null ? ` · Flor ${yo.flor}` : ""}</span>
        ${yo && M.activos?.[yo.asiento] && senas ? `<button class="chip" data-z="sena">😉 Seña</button>` : ""}
        <button class="chip" data-z="reaccion">💬${reglaMuda ? " 🤐" : ""}</button>
        ${espectador ? "" : `<button class="chip" data-z="log">📜</button>`}</div>` : ""}
    </div>
    ${finManoHTML(V)}
  </div>`;
}

function programarSeguir(V) {
  clearTimeout(st.autoSeguir);
  if (V.fase !== "finMano" || !V.yo) return;
  // Pasa sola a la siguiente mano: en línea solo lo envía la primera persona sentada, para no chocar
  const humanos = (V.asientos || []).map((a, s) => (a && !a.bot ? s : -1)).filter((s) => s >= 0);
  const yoEnvio = V.local || humanos[0] === V.yo.asiento;
  let t = 12;
  const tic = () => {
    const el = document.getElementById("z-cuenta");
    if (el) el.textContent = yoEnvio ? `La siguiente mano empieza en ${t} s` : "";
    if (t-- <= 0) { if (yoEnvio) jugar({ t: "seguir" }); return; }
    st.autoSeguir = setTimeout(tic, 1000);
  };
  st.autoSeguir = setTimeout(tic, 0);
}

// ---------- Hojas (menús) ----------
function hojaReglas(soloVira) {
  const fila = (n) => `<div class="z-regla-fila"><span class="z-regla-num">${n === 1 ? "As" : n}</span><div><b>${Z.REGLAS[n].nombre}</b><div class="sub">${REGLAS_LARGAS[n]}</div></div></div>`;
  B().abrirHoja(`${B().cabHoja(soloVira ? "La vira manda" : "Reglas de Zaperoco", "Truco venezolano")}
    ${soloVira ? soloVira.map(fila).join("") : `
    <div class="z-reglas-txt">
      <p><b>Objetivo:</b> llegar a 24 (o 15 en rápida). Cada uno juega por su cuenta con 3 cartas; con 4, en parejas.</p>
      <p><b>La vira:</b> después de repartir se voltea una carta. Su palo marca el <b>perico</b> (11) y la <b>perica</b> (10), las más fuertes. Si la vira es el 10 o el 11, el 12 ocupa su lugar.</p>
      <p><b>Orden:</b> perico, perica, 1 de espadas, 1 de bastos, 7 de espadas, 7 de oros, treses, doses, 1 de copas y oros, reyes, caballos, sotas, 7 de copas y bastos, seises, cincos, cuatros.</p>
      <p><b>Bazas:</b> gana la mano quien gane 2 bazas; si no, el de la primera baza no parda; si todas son pardas, la mano. Desde la segunda baza puedes tirar una carta tapada (pierde siempre).</p>
      <p><b>Gritos:</b> Truco 3 · Retruco 6 · Vale nueve 9 · Vale partido gana la partida. «No quiero» te saca de la mano y regala lo que valía antes del grito. Solo sube quien aceptó el último grito.</p>
      <p><b>Envido</b> (2, real envido 5) y <b>flor</b> (3) se cantan en la primera baza antes de tirar. Puedes mentir en tus puntos: si te pillan, los puntos van al segundo.</p>
      <p><b>Gallo y Cacería:</b> el que va solo primero es el Gallo. Con 16 o más, los otros pueden aliarse contra él esa mano (con señas). Si gana el Gallo, cobra doble.</p>
      <p><b>Ñapa:</b> si vas 10 puntos o más atrás del primero, recibes una carta extra y botas una.</p>
      <p class="sub">En la app: las señas se mandan con el botón 😉 a tu compañero. Los rivales ven que hiciste una seña (no cuál) y pueden acusarte adivinándola.</p>
    </div>
    <div class="eyebrow" style="margin:18px 0 8px">La vira manda</div>
    ${[1, 2, 3, 4, 5, 6, 7, 10, 11, 12].map(fila).join("")}`}`);
}
const REGLAS_LARGAS = {
  1: "Todo vale el doble: la mano, el envido, la flor y los gritos (truco 6, retruco 12, vale nueve 18).",
  2: "Cada uno pone una carta boca arriba que todos ven. Hay que jugarla en alguna baza.",
  3: "Gana la mano quien gane la tercera baza (si es parda, la segunda; luego la primera). Siempre se juegan las tres.",
  4: "Se canta y se grita por turnos; después todos tiran la primera carta boca abajo a la vez.",
  5: "Prohibido hablar: los cantos salen como gestos y el envido se enseña con las cartas. Si mandas una reacción, regalas 1 punto a cada rival.",
  6: "La jerarquía se voltea: los cuatros son las más fuertes y el perico la más débil.",
  7: "Antes de cantar nada, cada uno le pasa una carta boca abajo al siguiente (con 4, a su pareja).",
  10: "Se voltean dos cartas más y la mano se juega con las reglas de las dos. Las piezas las marca el 10.",
  11: "Nadie puede decir no quiero a un grito, y no existe vale partido.",
  12: "La mano arranca valiendo truco (3). El primer grito es retruco.",
};

function hojaMenu() {
  const V = vistaActual();
  const local = !!st.local, m = st.mesa;
  const creador = m?.sala?.creador === miPersona()?.id;
  const ausentes = !local && m?.sala?.estado === "jugando" && creador ? (m.sala.asientos || []).map((a, s) => ({ a, s })).filter(({ a }) => a && !a.bot && a.persona_id !== miPersona()?.id) : [];
  const mioBot = !local && m?.sala?.estado === "jugando" && (m.sala.asientos || []).some((a) => a?.bot && a.antes === miPersona()?.id);
  B().abrirHoja(`${B().cabHoja(local ? "Práctica" : `Mesa ${esc(m?.codigo || "")}`, "Zaperoco")}
    <div class="z-menu">
      <button class="btn linea full" data-z="reglas">📖 Reglas</button>
      ${V?.mano ? `<button class="btn linea full" data-z="vira">🃏 Reglas de esta vira</button><button class="btn linea full" data-z="log">📜 Lo que pasó en esta mano</button>` : ""}
      ${!local && m ? `<button class="btn linea full" data-z="compartir" data-v="${esc(location.origin + location.pathname + "#cartas/" + m.codigo)}">🔗 Compartir la mesa</button>` : ""}
      ${mioBot ? `<button class="btn full" data-z="volver">Volver a mi asiento</button>` : ""}
      ${ausentes.map(({ a, s }) => `<button class="btn linea full" data-z="a-bot" data-v="${s}">🤖 Poner un bot en lugar de ${esc(a.nombre)}</button>`).join("")}
      ${local ? `<button class="btn peligro full" data-z="dejar-practica">Dejar la práctica</button>`
        : V?.yo && m?.sala?.estado === "jugando" ? `<button class="btn peligro full" data-z="abandonar">Abandonar la partida (te reemplaza un bot)</button>` : ""}
    </div>`);
}

function hojaLog() {
  const V = vistaActual();
  if (!V?.mano) return;
  const evs = (V.mano.log || []).map((ev) => textoEvento(V, ev)).filter(Boolean);
  const hist = (V.historial || []).slice(-8).reverse();
  B().abrirHoja(`${B().cabHoja(`Mano ${V.numMano}`, "Lo que pasó")}
    <div class="z-log-lista">${evs.map((t) => `<div>${esc(t)}</div>`).join("")}</div>
    ${hist.length ? `<div class="eyebrow" style="margin:18px 0 8px">Manos anteriores</div><div class="z-log-lista">${hist.map((h) => `<div>Mano ${h.num} · vira ${Z.nombreCarta(h.vira)} · ${h.puntos.length ? h.puntos.map(([e, p]) => `+${p} ${V.n === 4 ? `pareja ${e ? "B" : "A"}` : nom1(V, e)}`).join(", ") : "sin puntos"}</div>`).join("")}</div>` : ""}`);
}

function hojaSenas(acusar) {
  const V = vistaActual();
  const de = acusar ? V.mano.senas.find((x) => x.id === +acusar)?.de : null;
  B().abrirHoja(`${B().cabHoja(acusar ? `¿Qué seña hizo ${nom1(V, de)}?` : "Hacer una seña", acusar ? "Acusar" : "Solo la ve tu compañero")}
    <p class="sub">${acusar ? "Si aciertas, ganas 1 punto. Si te equivocas, el punto es para él." : "Los rivales verán que hiciste una seña (no cuál) y pueden intentar adivinarla: si aciertan, ganan 1 punto."}</p>
    <div class="z-senas">${Object.entries(Z.SENAS).map(([k, t]) => `<button class="chip" data-z="${acusar ? "acusar-ok" : "sena-ok"}" data-v="${k}" ${acusar ? `data-s="${acusar}"` : ""}>${{ perico: "😉 ", perica: "😜 ", "1e": "🤨 ", "1b": "😗 ", "7e": "😏 ", "7o": "🙃 ", tres: "😬 ", nada: "😑 " }[k]}${esc(t)}</button>`).join("")}</div>`);
}

function hojaReacciones() {
  const V = vistaActual();
  const muda = V?.mano?.reglas?.includes(5) && V.fase === "mano";
  B().abrirHoja(`${B().cabHoja("Decir algo", muda ? "🤐 ¡Mano muda!" : "A toda la mesa")}
    ${muda ? `<div class="banner error">En la mano muda está prohibido hablar: si mandas algo, regalas 1 punto a cada rival.</div>` : ""}
    <div class="z-senas">${Object.entries(Z.REACCIONES).map(([k, t]) => `<button class="chip" data-z="reaccion-ok" data-v="${k}">${esc(t)}</button>`).join("")}</div>`);
}

function hojaMentir() {
  const V = vistaActual();
  B().abrirHoja(`${B().cabHoja("¿Cuántos dices?", `Tienes ${V.yo.envido}`)}
    <p class="sub">Puedes mentir. Si ganas el envido con una mentira, al final enseñas las cartas y los puntos pasan al segundo.</p>
    <div class="z-numeros">${Array.from({ length: 38 }, (_, i) => `<button class="chip ${i === V.yo.envido ? "on" : ""}" data-z="decir" data-v="${i}">${i}</button>`).join("")}</div>`);
}

function hojaNueva() {
  B().abrirHoja(`${B().cabHoja("Abrir mesa", "Zaperoco en línea")}
    <div class="eyebrow" style="margin:6px 0 8px">Jugadores</div>
    <div class="seg z-seg" id="z-pn">${[2, 3, 4].map((n) => `<button type="button" class="${n === 3 ? "on" : ""}" data-zp="${n}">${n}${n === 4 ? " (parejas)" : ""}</button>`).join("")}</div>
    <div class="eyebrow" style="margin:16px 0 8px">Partida</div>
    <div class="seg z-seg" id="z-pr"><button type="button" class="on" data-zr="0">Normal a 24</button><button type="button" data-zr="1">Rápida a 15</button></div>
    <p class="sub" style="margin-top:14px">Te damos un código de 4 letras para compartir. Los asientos libres se pueden llenar con bots.</p>
    <div class="pie-hoja"><button class="btn full" data-z="crear">Abrir mesa</button></div>`);
}

function hojaCodigo() {
  B().abrirHoja(`${B().cabHoja("Unirme a una mesa")}
    <form id="z-f-codigo" class="z-form-codigo"><input name="codigo" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD" class="input-grande" required>
    <button class="btn full" type="submit">Entrar a la mesa</button></form>`);
  setTimeout(() => $("#z-f-codigo input")?.focus(), 60);
}

const vistaActual = () => (st.local ? vistaLocal() : st.mesa?.vista);
const opcionHoja = () => ({ n: +($("#z-pn .on")?.dataset.zp || 3), rapida: $("#z-pr .on")?.dataset.zr === "1" });

// ---------- Eventos ----------
document.addEventListener("click", async (ev) => {
  const segP = ev.target.closest("[data-zp],[data-zr]");
  if (segP) { segP.parentElement.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === segP)); return; }
  const el = ev.target.closest("[data-z]");
  if (!el || el.disabled) return;
  const z = el.dataset.z, v = el.dataset.v;
  ev.preventDefault();
  const V = vistaActual();
  switch (z) {
    case "lobby": B().cerrarHoja(); location.hash = "#cartas"; return;
    case "ir": location.hash = "#cartas/" + v; return;
    case "nueva": return hojaNueva();
    case "codigo": return hojaCodigo();
    case "reglas": return hojaReglas();
    case "vira": case "regla": return V?.mano && hojaReglas(z === "regla" ? [+v] : V.mano.reglas);
    case "practica": B().cerrarHoja(); salirLocal(); if (location.hash !== "#cartas/practica") location.hash = "#cartas/practica"; else { pintar(); hojaPractica(); } return;
    case "empezar-practica": { const o = opcionHoja(); return empezarPractica(o.n, o.rapida); }
    case "dejar-practica": B().cerrarHoja(); salirLocal(); location.hash = "#cartas"; return;
    case "crear": {
      const o = opcionHoja();
      el.disabled = true;
      try { const r = await llamar({ accion: "crear", ...o }); B().cerrarHoja(); location.hash = "#cartas/" + r.codigo; }
      catch (e) { toast(e.message, true); el.disabled = false; }
      return;
    }
    case "unirse": return mesaAccion("unirse", { asiento: +v }, "Te sentaste");
    case "sentar": return mesaAccion("sentar", { asiento: +v });
    case "bot": return mesaAccion("bot", { asiento: +v });
    case "quitar": return mesaAccion("quitar", { asiento: +v });
    case "empezar": el.disabled = true; return mesaAccion("empezar", {}, "¡Que empiece el Zaperoco!");
    case "otra": return mesaAccion("otra", { revancha: v === "1" });
    case "avisar": return mesaAccion("avisar", {}, "📣 Aviso enviado al grupo");
    case "salir": {
      if (!confirm("¿Salir de la mesa?")) return;
      await mesaAccion("salir"); location.hash = "#cartas"; return;
    }
    case "abandonar": {
      if (!confirm("¿Abandonar la partida? Un bot jugará por ti (puedes volver desde el menú).")) return;
      B().cerrarHoja(); await mesaAccion("salir", {}, "Un bot juega por ti"); return;
    }
    case "volver": B().cerrarHoja(); return mesaAccion("volver", {}, "¡De vuelta en la mesa!");
    case "a-bot": B().cerrarHoja(); return mesaAccion("a_bot", { asiento: +v }, "Un bot toma su lugar");
    case "compartir": {
      const datos = { title: "Zaperoco en BMSN", text: "¿Un Zaperoco? Siéntate en mi mesa:", url: v };
      try { if (navigator.share) await navigator.share(datos); else { await navigator.clipboard.writeText(v); toast("Enlace copiado"); } } catch {}
      return;
    }
    case "menu": return hojaMenu();
    case "log": return hojaLog();
    case "sena": return hojaSenas();
    case "acusar": return hojaSenas(v);
    case "sena-ok": B().cerrarHoja(); return jugar({ t: "sena", v });
    case "acusar-ok": B().cerrarHoja(); return jugar({ t: "acusar", sena: +el.dataset.s, v });
    case "reaccion": return hojaReacciones();
    case "reaccion-ok": B().cerrarHoja(); return jugar({ t: "reaccion", v });
    case "mentir": return hojaMentir();
    case "decir": B().cerrarHoja(); return jugar({ t: "declarar", v: +v });
    case "carta": {
      const A = V?.yo?.acciones || [];
      if (!A.some((a) => a.c === v && ["jugar", "descartar", "pasar", "aire"].includes(a.t))) return;
      if (st.sel === v && V.mano.fase === "juego") { // segundo toque: tirar
        st.sel = null;
        return jugar({ t: "jugar", c: v, ...(st.tapada ? { tapada: true } : {}) });
      }
      st.sel = v; st.tapada = false; vibrar(10); pintar(); return;
    }
    case "tapada": st.tapada = !st.tapada; return pintar();
    case "tirar": { const c = st.sel; if (!c) return; return jugar({ t: "jugar", c, ...(st.tapada ? { tapada: true } : {}) }); }
    case "simul": { const c = st.sel; if (!c) return; return jugar({ t: el.dataset.t, c }); }
    case "flor": {
      if (V?.yo?.flor == null && !confirm("No tienes flor. Si la cantas y es falsa, cada rival gana 3 puntos. ¿Cantarla de farol?")) return;
      return jugar({ t: "flor" });
    }
    case "a": {
      const t = el.dataset.t;
      const a = { t };
      if (t === "caceria") a.v = v === "1";
      if (t === "declarar") a.v = +v;
      return jugar(a);
    }
  }
});

document.addEventListener("submit", async (ev) => {
  if (ev.target.id !== "z-f-codigo") return;
  ev.preventDefault();
  const codigo = ev.target.codigo.value.trim().toUpperCase();
  if (codigo.length !== 4) return toast("El código tiene 4 letras", true);
  B().cerrarHoja();
  location.hash = "#cartas/" + codigo;
});

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && st.mesa) refrescarVista(); });

// Tarjeta para Inicio: tus mesas activas
export function tarjetaInicio() {
  const yo = miPersona();
  const mia = yo && st.salas.find((x) => soyDe(x) && (x.estado === "jugando" || x.estado === "espera"));
  return `<button class="wrapped-tarjeta z-tarjeta" data-z="${mia ? "ir" : "lobby"}" ${mia ? `data-v="${mia.codigo}"` : ""}><span class="wt-ic">🃏</span><span><span class="eyebrow">${mia ? (mia.estado === "jugando" ? "Tienes una partida en juego" : "Tu mesa está esperando") : "Nuevo · truco venezolano"}</span><b>Zaperoco</b><span class="sub">${mia ? `Mesa ${esc(mia.codigo)} · toca para volver` : "Abre una mesa con el grupo o practica contra bots"}</span></span><span class="wt-flecha">→</span></button>`;
}

window.Cartas = { montar, desmontar, tarjetaInicio, precargar: () => { if (!st.salas.length && sb()) cargarLobby().then(() => B()?.rerender?.()); } };
// Si la app ya pintó la sección antes de que cargara este módulo, se monta ahora
B()?.rerender?.();
