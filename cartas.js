/* BMSN — 🃏 Zaperoco: lobby de mesas, mesa en tiempo real y práctica contra bots.
   Las reglas viven en zaperoco/motor.js. En línea, el servidor (función `zaperoco`) es el árbitro:
   aquí solo se pinta lo que cada uno puede ver y se envían las jugadas. */
import * as Z from "./zaperoco/motor.js?v=37";
import { caraSVG, dorsoSVG } from "./zaperoco/naipes.js?v=37";
import * as D from "./zaperoco/domino.js?v=37";

// ---------- Arcade: los juegos ----------
const JUEGOS = {
  zaperoco: { nombre: "Zaperoco", icono: "🌶️", eyebrow: "Truco venezolano a tres bandas · 2, 3 o 4", desc: "La vira manda, la Cacería al Gallo y la Ñapa para el que va atrás. Con modo Loco a 48." },
  truco: { nombre: "Truco venezolano", icono: "🃏", eyebrow: "El clásico · 1 contra 1 o 2 contra 2", desc: "Vira, perico y perica, envido, flor y gritos hasta vale juego. Sin reglas de Zaperoco. A 24." },
  domino: { nombre: "Dominó", icono: "🁫", eyebrow: "Venezolano · 2 contra 2", desc: "Doble seis, sale la cochina, tranque y partida a 100." },
};
const juegoDe = (o) => o?.juego || "zaperoco";
const motorDe = (juego) => (juego === "domino" ? D : Z);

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

// ---------- Cartas españolas (dibujos en zaperoco/naipes.js) ----------
function carta(c, op = {}) {
  const { piezas, sel, mini, clase = "", attrs = "" } = op;
  if (!c) return `<div class="carta dorso ${mini ? "mini" : ""} ${clase}" ${attrs}>${dorsoSVG()}</div>`;
  const pieza = piezas && (c === piezas.perico ? "Perico" : c === piezas.perica ? "Perica" : "");
  return `<div class="carta ${sel ? "sel" : ""} ${mini ? "mini" : ""} ${pieza ? "pieza" : ""} ${clase}" ${attrs} aria-label="${esc(Z.nombreCarta(c, piezas))}">${caraSVG(c, mini)}${pieza && !mini ? `<span class="cpz">${pieza}</span>` : ""}</div>`;
}

// ---------- Utilidades ----------
// Carta elegida: "1e" normalmente; "#0", "#1"… a ciegas (se elige la posición sin ver la carta)
const claveAccion = (a) => (a.c != null ? a.c : "#" + a.i);
const paramCarta = (k) => (k.startsWith("#") ? { i: +k.slice(1) } : { c: k });
const grito = (V, n) => Z.nombreGrito(V, n);
const nombreSel = (k, pz) => (k.startsWith("#") ? "a ciegas" : Z.nombreCarta(k, pz).replace(/ \((perico|perica)\)/, ""));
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
// #arcade → menú · #arcade/<juego> → mesas de ese juego · #arcade/practica · #cartas/<CÓDIGO> → una mesa
function rutaActual() {
  const m = location.hash.match(/^#(arcade|cartas)(?:\/([A-Za-z0-9-]+))?/);
  if (!m) return null;
  const x = m[2] || "";
  if (!x) return m[1] === "cartas" ? "j:zaperoco" : "";
  if (JUEGOS[x]) return "j:" + x;
  return x;
}
const irA = (h) => { if (location.hash !== h) location.hash = h; else { cambiarRuta(rutaActual() ?? ""); pintar(); } };
const esLista = (r) => r === "" || r.startsWith("j:");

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
  if (r.startsWith("j:")) st.juego = r.slice(2);
  if (r === "practica") { salirMesa(); cerrarLobby(); if (!st.local) hojaPractica(st.juego || "zaperoco"); }
  else if (esLista(r)) { salirMesa(); salirLocal(); abrirLobby(); }
  else { salirLocal(); cerrarLobby(); abrirMesa(r.toUpperCase()); }
  document.body.classList.toggle("en-mesa", !esLista(r) && (r !== "practica" || !!st.local));
}

const vMesaJuego = (V) => (V?.juego === "domino" ? vDomino(V) : vMesa(V));

function pintar() {
  if (!st.raiz) return;
  const r = st.ruta;
  let html;
  if (r === "practica") html = st.local ? vMesaJuego(vistaLocal()) : vLobby(st.juego || "zaperoco");
  else if (r === "") html = vArcade();
  else if (r.startsWith("j:")) html = vLobby(r.slice(2));
  else html = st.mesa?.sala ? (st.mesa.sala.estado === "espera" ? vEspera() : vMesaJuego(st.mesa.vista || { ...st.mesa.sala.publico, asientos: st.mesa.sala.asientos })) : `<div class="z-cargando">Abriendo la mesa…</div>`;
  st.raiz.innerHTML = html;
  document.body.classList.toggle("en-mesa", !esLista(r) && (r !== "practica" || !!st.local));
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
  if (esLista(st.ruta) || (st.ruta === "practica" && !st.local)) pintar();
}

const miPersona = () => S().yo;
function soyDe(sala) { const yo = miPersona(); return yo && sala.asientos.some((a) => a && !a.bot && a.persona_id === yo.id); }

function bannerAcceso() {
  const yo = miPersona();
  return !sb() ? `<div class="banner"><span>El juego en línea necesita conexión. Puedes practicar contra bots.</span></div>`
    : !S().user ? `<div class="banner"><span>Entra con tu correo para jugar en línea con el grupo.</span><button class="btn chico" data-a="login">Entrar</button></div>`
    : !yo ? `<div class="banner"><span>Une tu correo a tu perfil para jugar.</span><button class="btn chico" data-a="quien-soy">¿Quién eres?</button></div>` : "";
}

const HERO = {
  zaperoco: () => `<div class="z-hero-cartas">${carta("11c", { clase: "r1" })}${carta("1e", { clase: "r2" })}${carta("7o", { clase: "r3" })}</div>`,
  truco: () => `<div class="z-hero-cartas">${carta("1b", { clase: "r1" })}${carta("1e", { clase: "r2" })}${carta("3o", { clase: "r3" })}</div>`,
  domino: () => `<div class="z-hero-cartas d">${ficha("6-6", { clase: "r1" })}${ficha("3-5", { clase: "r2" })}${ficha("1-4", { clase: "r3" })}</div>`,
};

// Menú del Arcade
function vArcade() {
  const mias = st.salas.filter((x) => soyDe(x) && x.estado !== "terminada");
  const abiertas = st.salas.filter((x) => x.estado === "espera" && !soyDe(x) && x.asientos.some((a) => !a));
  return `<div class="z-lobby">
    <div class="z-hero"><div class="eyebrow">Juegos de mesa del grupo</div><div class="display z-titulo">Arcade</div>
      <p class="sub">Elige un juego: mesas en línea con el grupo o práctica contra bots.</p></div>
    ${bannerAcceso()}
    <div class="z-juegos">${Object.entries(JUEGOS).map(([k, j]) => {
      const n = st.salas.filter((x) => juegoDe(x.opciones) === k && x.estado === "espera").length;
      return `<button class="z-juego j-${k}" data-z="ir-juego" data-v="${k}">
        <div class="z-juego-arte">${HERO[k]()}</div>
        <div class="z-juego-txt"><span class="eyebrow">${j.eyebrow}</span><b>${j.icono} ${j.nombre}</b><span class="sub">${j.desc}</span>
        ${n ? `<span class="z-juego-n">${n} mesa${n > 1 ? "s" : ""} esperando</span>` : ""}</div></button>`;
    }).join("")}</div>
    ${mias.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Tus mesas</span></div>${mias.map(filaSala).join("")}</div>` : ""}
    ${abiertas.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Mesas abiertas</span></div>${abiertas.map(filaSala).join("")}</div>` : ""}
  </div>`;
}

function vLobby(juego = "zaperoco") {
  const J = JUEGOS[juego] || JUEGOS.zaperoco;
  const yo = miPersona();
  const online = !!sb();
  const delJuego = st.salas.filter((x) => juegoDe(x.opciones) === juego);
  const mias = delJuego.filter((x) => soyDe(x) && x.estado !== "terminada");
  const abiertas = delJuego.filter((x) => x.estado === "espera" && !soyDe(x) && x.asientos.some((a) => !a));
  const enJuego = delJuego.filter((x) => x.estado === "jugando" && !soyDe(x));
  const acceso = !online ? `<div class="banner"><span>El juego en línea necesita conexión. Puedes practicar contra bots.</span></div>`
    : !S().user ? `<div class="banner"><span>Entra con tu correo para jugar en línea con el grupo.</span><button class="btn chico" data-a="login">Entrar</button></div>`
    : !yo ? `<div class="banner"><span>Une tu correo a tu perfil para jugar.</span><button class="btn chico" data-a="quien-soy">¿Quién eres?</button></div>` : "";
  const rk = st.ranking.filter((r) => (r.juego || "zaperoco") === juego).sort((a, b) => b.ganadas - a.ganadas || a.jugadas - b.jugadas).slice(0, 10);
  return `<div class="z-lobby">
    <button class="z-volver-arcade" data-z="arcade">← Arcade</button>
    <div class="z-hero">
      ${HERO[juego]()}
      <div class="eyebrow">${J.eyebrow}</div>
      <div class="display z-titulo ${juego !== "zaperoco" ? "largo" : ""}">${J.nombre}</div>
      <p class="sub">${J.desc}</p>
    </div>
    ${acceso}
    <div class="z-botones">
      <button class="btn" data-z="nueva" data-v="${juego}" ${!yo ? "disabled" : ""}>${J.icono} Abrir mesa</button>
      <button class="btn sec" data-z="codigo" ${!yo ? "disabled" : ""}>Tengo un código</button>
      <button class="btn linea" data-z="practica" data-v="${juego}">🤖 Practicar contra bots</button>
      <button class="btn linea" data-z="reglas" data-v="${juego}">📖 Reglas</button>
    </div>
    ${mias.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Tus mesas</span></div>${mias.map(filaSala).join("")}</div>` : ""}
    ${online ? `<div class="seccion"><div class="cab"><span class="eyebrow">Mesas abiertas</span></div>
      ${abiertas.length ? abiertas.map(filaSala).join("") : `<div class="z-vacio sub">${st.cargandoLobby && !st.salas.length ? "Buscando mesas…" : "No hay mesas esperando. ¡Abre una y avisa al grupo!"}</div>`}</div>` : ""}
    ${enJuego.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Jugando ahora</span></div>${enJuego.map(filaSala).join("")}</div>` : ""}
    ${rk.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Ranking de ${J.nombre}</span><span class="sub">sin contar partidas con bots</span></div>
      <div class="lista">${rk.map((r, i) => { const p = (S().personas || []).find((x) => x.id === r.persona_id) || { nombre: "?" }; return `<div class="fila z-rk"><span class="pos">${i + 1}</span>${B().avatar(p)}<span class="cuerpo"><div class="nom">${esc(p.nombre)}</div><div class="det">${r.ganadas} de ${r.jugadas} ganadas</div></span><span class="big">${r.jugadas ? Math.round((100 * r.ganadas) / r.jugadas) : 0}%</span></div>`; }).join("")}</div></div>` : ""}
    ${st.errorLobby && online ? `<div class="banner error">No se pudieron cargar las mesas: ${esc(st.errorLobby)}. ¿Falta ejecutar supabase/16_zaperoco.sql?</div>` : ""}
  </div>`;
}

function tipoMesa(o) {
  const j = juegoDe(o);
  if (j === "domino") return `2 contra 2 · a ${o.meta || 100}${o.capicua ? " · capicúa" : ""}`;
  if (j === "truco") return `${o.n === 4 ? "2 contra 2" : "1 contra 1"} · a ${o.meta || 24}`;
  return `${o.n} jugadores${o.n === 4 ? " (parejas)" : ""} · ${tipoPartida(o)}`;
}

function filaSala(x) {
  const faltan = x.asientos.filter((a) => !a).length;
  const estado = x.estado === "espera" ? (faltan ? `Falta${faltan > 1 ? "n" : ""} ${faltan}` : "Lista para empezar") : x.estado === "jugando" ? "En juego" : "Terminada";
  return `<button class="z-sala" data-z="ir" data-v="${x.codigo}">
    <div class="z-sala-av">${x.asientos.map((a) => (a ? av(a, "sm") : `<span class="av sm z-libre">+</span>`)).join("")}</div>
    <div class="z-sala-txt"><b>${JUEGOS[juegoDe(x.opciones)].icono} Mesa ${esc(x.codigo)}</b><span class="sub">${JUEGOS[juegoDe(x.opciones)].nombre} · ${tipoMesa(x.opciones || {})} · ${estado}</span></div>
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
  if (error || !sala) { toast(error ? error.message : "No existe la mesa " + codigo, true); location.hash = "#arcade"; return; }
  st.juego = juegoDe(sala.opciones);
  st.mesa.id = sala.id; st.mesa.sala = sala;
  if (mesaCerrada(st.mesa)) return;
  await refrescarVista();
  const yo = miPersona();
  st.mesa.canal = cli.channel("zap-" + sala.id, { config: { presence: { key: yo?.id || "anon-" + Math.random() } } })
    .on("postgres_changes", { event: "*", schema: "public", table: "zap_vistas", filter: `sala_id=eq.${sala.id}` }, (p) => {
      if (p.new?.vista && p.new.user_id === S().user?.id) recibir(p.new.vista, p.new.version);
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "zap_salas", filter: `id=eq.${sala.id}` }, (p) => {
      if (!st.mesa || p.new.id !== st.mesa.id) return;
      st.mesa.sala = { ...st.mesa.sala, ...p.new };
      if (mesaCerrada(st.mesa)) return;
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

// Mesa cerrada por quien la abrió o por inactividad: avisar y volver a la lista
function mesaCerrada(m) {
  if (m?.sala?.estado !== "cancelada") return false;
  toast("Esta mesa se cerró");
  if (rutaActual()) location.hash = "#arcade/" + juegoDe(m.sala.opciones);
  return true;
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
  if (mesaCerrada(m)) return;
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
    <div class="z-espera-cab"><button class="z-atras" data-z="lobby" aria-label="Volver">←</button><div><div class="eyebrow">${JUEGOS[juegoDe(x.opciones)].nombre} · ${tipoMesa(x.opciones || {})}</div><div class="h2">Código ${esc(x.codigo)}</div></div></div>
    <div class="z-asientos">${x.asientos.map(asiento).join("")}</div>
    ${n === 4 ? `<p class="sub">Con 4 se juega en parejas, con el compañero enfrente: los asientos 1 y 3 contra 2 y 4. Cámbiate de asiento para elegir pareja.</p>` : ""}
    <div class="z-botones">
      ${creador ? `<button class="btn" data-z="empezar" ${lleno ? "" : "disabled"}>${lleno ? "¡A jugar!" : "Faltan jugadores"}</button>` : mio >= 0 ? `<div class="sub z-centro">Esperando a que ${esc((S().personas || []).find((p) => p.id === x.creador)?.nombre || "quien abrió la mesa")} empiece…</div>` : ""}
      ${!yo && S().user ? `<button class="btn" data-a="quien-soy">¿Quién eres?</button>` : !S().user ? `<button class="btn" data-a="login">Entrar para jugar</button>` : ""}
      ${mio >= 0 && !lleno ? `<button class="btn sec" data-z="avisar">📣 Avisar al grupo</button>` : ""}
      <button class="btn linea" data-z="compartir" data-v="${esc(url)}">🔗 Compartir enlace</button>
      ${creador ? `<button class="btn peligro" data-z="cerrar-mesa">Cerrar la mesa</button>` : mio >= 0 ? `<button class="btn peligro" data-z="salir">Salir de la mesa</button>` : ""}
    </div>
  </div>`;
}

// ---------- Práctica local ----------
const NOMBRES_BOT = { zaperoco: ["Bot Perico", "Bot Perica", "Bot Gallo"], truco: ["Bot Perico", "Bot Perica", "Bot Vira"], domino: ["Bot Cochina", "Bot Tranca", "Bot Capicúa"] };

// Opciones al abrir mesa o practicar, según el juego
function opcionesJuegoHTML(juego) {
  const seg = (id, ops) => `<div class="seg z-seg" id="${id}">${ops.map(([v, t], i) => `<button type="button" class="${i === 0 ? "on" : ""}" data-zo="${v}">${t}</button>`).join("")}</div>`;
  const tit = (t) => `<div class="eyebrow" style="margin:16px 0 8px">${t}</div>`;
  if (juego === "domino") return `<p class="sub">Cuatro jugadores, 2 contra 2 con el compañero enfrente. Los asientos libres se llenan con bots.</p>${tit("Partida")}${seg("z-pm", [[100, "A 100"], [75, "A 75"]])}${tit("Capicúa")}${seg("z-pc", [[0, "Sin bono"], [1, "+25 por capicúa"]])}`;
  if (juego === "truco") return `${tit("Jugadores")}${seg("z-pn", [[2, "1 contra 1"], [4, "2 contra 2"]])}${tit("Partida")}${seg("z-pm", [[24, "A 24"], [12, "A 12"]])}`;
  return `${tit("Jugadores")}<div class="seg z-seg" id="z-pn">${[2, 3, 4].map((n) => `<button type="button" class="${n === 3 ? "on" : ""}" data-zo="${n}">${n}${n === 4 ? " (parejas)" : ""}</button>`).join("")}</div>
    ${tit("Partida")}${seg("z-pr", [["0", "Normal a 24"], ["1", "Rápida a 15"], ["loco", "Loco 🌶️ a 48"]])}
    <p class="sub z-loco-txt">🌶️ Loco: dos viras en cada mano y una ruleta de caos que cambia las reglas cada mano.</p>`;
}
const opcion = (id, def) => $(`#${id} .on`)?.dataset.zo ?? def;
const opcionHoja = (juego) => ({
  juego, n: juego === "domino" ? 4 : +opcion("z-pn", juego === "truco" ? 2 : 3),
  rapida: opcion("z-pr") === "1", loco: opcion("z-pr") === "loco",
  meta: +opcion("z-pm", 0) || undefined, capicua: opcion("z-pc") === "1",
});

function hojaPractica(juego = "zaperoco") {
  B().abrirHoja(`${B().cabHoja("Practicar", `${JUEGOS[juego].nombre} · contra bots`)}
    <p class="sub">Juega contra la máquina para aprender las reglas. No cuenta para el ranking.</p>
    ${opcionesJuegoHTML(juego)}
    <div class="pie-hoja"><button class="btn full" data-z="empezar-practica" data-v="${juego}">Empezar</button></div>`);
}
function empezarPractica(o) {
  salirLocal();
  const yo = miPersona();
  const n = o.n;
  const asientos = Array.from({ length: n }, (_, s) => (s === 0 ? { persona_id: yo?.id || null, nombre: yo?.nombre || "Tú", emoji: yo?.emoji, foto: yo?.foto, color: yo?.color } : { nombre: NOMBRES_BOT[o.juego][s - 1], bot: true }));
  const semilla = Number(new URLSearchParams(location.search).get("semilla")) || undefined; // solo para pruebas
  const E = o.juego === "domino" ? D.nuevaPartida({ meta: o.meta, capicua: o.capicua, semilla })
    : o.juego === "truco" ? Z.nuevaPartida({ n, clasico: true, meta: o.meta, semilla })
    : Z.nuevaPartida({ n, rapida: o.rapida, loco: o.loco, semilla });
  st.local = { E, asientos, juego: o.juego };
  st.juego = o.juego;
  B().cerrarHoja();
  st.vistoLog = {};
  if (location.hash !== "#arcade/practica") location.hash = "#arcade/practica";
  pasoBots();
  pintar();
}
function salirLocal() { if (st.local) { clearTimeout(st.local.timer); st.local = null; } }
function vistaLocal() { const L = st.local; return { ...motorDe(L.juego).vista(L.E, 0), asientos: L.asientos, local: true }; }
function jugarLocal(a) {
  const L = st.local;
  try { L.E = motorDe(L.juego).aplicar(L.E, 0, a); } catch (e) { toast(e.message, true); return; }
  st.sel = null; st.tapada = false;
  avisosNuevos(vistaLocal());
  pintar();
  pasoBots();
}
function pasoBots() {
  const L = st.local;
  if (!L) return;
  clearTimeout(L.timer);
  if (L.E.fase === "fin") return;
  const M = motorDe(L.juego);
  const bots = M.esperandoA(L.E).filter((s) => s !== 0);
  if (!bots.length) return;
  L.timer = setTimeout(() => {
    if (st.local !== L) return;
    const s = bots[0];
    const a = M.bot(L.E, s);
    if (a) L.E = M.aplicar(L.E, s, a);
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
    case "grito": return muda ? GESTOS[ev.nivel] : `¡${grito(V, ev.nivel)}!`;
    case "envido": return muda ? GESTOS.envido : ev.nivel === 2 ? "¡Real envido!" : "¡Envido!";
    case "flor": return muda ? GESTOS.flor : "¡Flor!";
    case "quiero": return muda ? GESTOS.quiero : "Quiero";
    case "noQuiero": return muda ? GESTOS.no : "No quiero";
    case "declara": return ev.v == null ? "Son buenas" : muda ? `Enseña: ${ev.v}` : `${ev.v}`;
    case "listo": return "Listo";
    case "reaccion": return Z.REACCIONES[ev.v] || "";
    default: return "";
  }
}

function textoEvento(V, ev) {
  const n = (s) => nombre(V, s);
  switch (ev.k) {
    case "reparte": return `${n(ev.s)} reparte. Vira: ${Z.nombreCarta(ev.vira)}${ev.virasExtra?.length ? ` + ${ev.virasExtra.map((c) => Z.nombreCarta(c)).join(" y ")}` : ""}`;
    case "napa": return ev.c ? `Botaste ${Z.nombreCarta(ev.c)} (ñapa)` : "Botaste una carta (ñapa)";
    case "cambalache": return ev.s === V.yo?.asiento ? `Le pasaste ${ev.c ? Z.nombreCarta(ev.c) : "una carta"} a ${n(ev.d)}` : `${n(ev.s)} te pasó ${ev.c ? Z.nombreCarta(ev.c) : "una carta"}`;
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
    case "reaccion": return `${n(ev.s)}: ${Z.REACCIONES[ev.v] || ""}`;
    case "finMano": return "Fin de la mano";
    case "ruleta": return `🌶️ Ruleta: ${Z.RULETA[ev.v].emoji} ${Z.RULETA[ev.v].nombre}`;
    case "robin": return `🏹 Robin Hood: ${n(ev.de)} le regala ${ev.pts} a ${n(ev.a)}`;
    case "vecino": return "🔄 Todos juegan con las cartas del de su izquierda";
    case "atraco": return `🦹 Le robaste ${ev.c ? Z.nombreCarta(ev.c) : "una carta"} a ${n(ev.v)}`;
    case "atracado": return `🦹 ${n(ev.de)} te robó ${ev.c ? Z.nombreCarta(ev.c) : "una carta"}`;
    case "atracoHecho": return "🦹 Atraco hecho: todos robaron una carta";
    case "piezaRobada": return `🦜 ${n(ev.de)} le da el perico a ${n(ev.a)}`;
    case "piezaNada": return "🦜 Nadie tuvo que dar el perico";
    case "bolsillo": return `👖 ${n(ev.s)} enseña ${Z.nombreCarta(ev.c)}`;
    case "botada": return `🎁 ${n(ev.s)} bota ${Z.nombreCarta(ev.c)}`;
    case "apuesta": return `🎲 ${n(ev.s)} apuesta por ${n(ev.v)}`;
    case "bomba": return `🧨 ¡La baza ${ev.n} explotó! ${ev.quienes.map(n).join(" y ")} pierden 1`;
    case "anular": return `🃏 ${n(ev.s)} usó el comodín y anuló la carta de ${n(ev.d)}`;
    case "rusa": return `💀 ¡${n(ev.s)} sacó la carta de la ruleta rusa: ${Z.nombreCarta(ev.c)}!`;
    case "golpePosible": return `👑 ${n(ev.s)} ganó con un 4: ¡puede dar un Golpe de Estado!`;
    case "golpe": return `👑 Golpe de Estado de ${n(ev.s)}`;
    case "golpeNo": return `👑 ${n(ev.s)} perdonó: no hay golpe`;
    case "voto": return `🗳️ ${n(ev.s)} propone repetir ${Z.RULETA[ev.v].nombre}`;
    case "votoFin": return ev.pasa ? `🗳️ Se repite ${Z.RULETA[ev.v].nombre} (${ev.si} a ${ev.no})` : `🗳️ No se repite la ruleta (${ev.si} a ${ev.no})`;
    default: return "";
  }
}

function avisosNuevos(V) {
  const textoDe = V.juego === "domino" ? textoDomino : textoEvento;
  const clave = (V.sala || "local") + ":" + V.numMano;
  const visto = st.vistoLog[clave] ?? -1;
  const log = V.mano?.log || [];
  const nuevos = log.filter((l) => l.i > visto);
  if (!nuevos.length) return;
  st.vistoLog[clave] = Math.max(...nuevos.map((l) => l.i));
  if (visto < 0) return; // primera carga: no repetir lo viejo
  const yo = V.yo?.asiento;
  for (const ev of nuevos) {
    if (ev.k === "reaccion" && ev.s !== yo) toast(textoDe(V, ev));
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
    M.duelo?.jugadores.includes(s) ? "⚔️ Duelo" : "",
    M.duelo?.apostador === s ? "🎲 Apuesta" : fuera ? "Fuera" : "",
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

// Lo que deja la ruleta a la vista: cartas botadas, la carta de la ruleta rusa, el comodín usado…
function extrasLocoHTML(V) {
  const M = V.mano, out = [];
  if (M.botadas?.length) out.push(`<span class="z-loco-dato">🎁 Botadas: ${M.botadas.map((b) => carta(b.c, { mini: true, piezas: M.piezas })).join("")}</span>`);
  if (M.rusa) out.push(`<span class="z-loco-dato">💀 La carta de la ruleta rusa era ${carta(M.rusa, { mini: true })}</span>`);
  if (M.ruleta === "rusa" && !M.rusa) out.push(`<span class="z-loco-dato">💀 Hay una carta secreta que gana a todas…</span>`);
  if (M.comodin) out.push(`<span class="z-loco-dato">🃏 ${nombre(V, M.comodin.s)} usó el comodín</span>`);
  if (M.robin) out.push(`<span class="z-loco-dato">🏹 ${nombre(V, M.robin.de)} le regaló ${M.robin.pts} a ${nombre(V, M.robin.a)}</span>`);
  if (M.duelo) out.push(`<span class="z-loco-dato">⚔️ ${nombre(V, M.duelo.jugadores[0])} contra ${nombre(V, M.duelo.jugadores[1])}${M.duelo.apuesta != null ? ` · ${nombre(V, M.duelo.apostador)} apuesta por ${nombre(V, M.duelo.apuesta)}` : ""}</span>`);
  if (M.inversa) out.push(`<span class="z-loco-dato">↩️ Se juega al revés</span>`);
  return out.length ? `<div class="z-loco-datos">${out.join("")}</div>` : "";
}

function tapeteHTML(V) {
  const M = V.mano;
  // Si la baza nueva aún está vacía, se sigue viendo la anterior (atenuada) para saber qué salió
  const ult = M.bazas[M.bazas.length - 1];
  const previa = ult && !ult.jugadas.length && M.fase !== "ciegasCartas" && M.bazas.length > 1 ? M.bazas[M.bazas.length - 2] : null;
  const b = previa || ult;
  const reglas = M.reglas.map((r) => `<span class="z-regla" data-z="regla" data-v="${r}"><b>${r === 1 ? "As" : r}</b> ${Z.REGLAS[r].nombre}</span>`).join("");
  const jugadas = (b?.jugadas || []).map((j) => `<div class="z-jugada h-${hueco(V, j.s)} ${j.fuera ? "fuera" : ""} ${previa ? "previa" : ""} ${b.ganador === j.s ? "gana" : ""}">${carta(j.c, { piezas: M.piezas, clase: j.tapada ? "tapada" : j.anulada ? "anulada" : "" })}</div>`).join("");
  const ciegas = M.fase === "ciegasCartas" ? M.pend.filter((p) => p.listo).map((p) => `<div class="z-jugada h-${hueco(V, p.s)}">${carta(null)}</div>`).join("") : "";
  const historial = M.bazas.filter((x) => x.ganador !== undefined).map((x, i) => `<span class="z-baza-res ${x.ganador == null ? "parda" : V.yo && M.bandos[x.ganador] === M.bandos[V.yo.asiento] ? "mia" : ""}">${i + 1}·${x.bomba ? "🧨 Explotó" : x.ganador == null ? "Parda" : nombre(V, x.ganador)}</span>`).join("");
  const valor = M.truco.valor === "partido" ? `¡${grito(V, 4)}!` : `Vale ${M.truco.valor}${M.truco.nivel ? ` · ${grito(V, M.truco.nivel)}` : ""}`;
  return `<div class="z-tapete">
    <div class="z-vira" data-z="vira">
      <div class="z-vira-cartas">${carta(M.vira, { mini: true })}${M.virasExtra.map((c) => carta(c, { mini: true })).join("")}</div>
      <div class="z-vira-txt"><span class="eyebrow">Vira</span><span class="z-piezas">Perico ${Z.nombreCarta(M.piezas.perico).replace(" de ", " ")} · Perica ${Z.nombreCarta(M.piezas.perica).replace(" de ", " ")}</span></div>
    </div>
    <div class="z-reglas">${M.ruleta ? `<span class="z-regla loco" data-z="ruleta">${Z.RULETA[M.ruleta].emoji} ${Z.RULETA[M.ruleta].nombre}</span>` : ""}${reglas}${M.caceria ? `<span class="z-regla caza">🎯 Cacería</span>` : ""}${M.mult > 1 ? `<span class="z-regla x2">×2</span>` : ""}</div>
    ${extrasLocoHTML(V)}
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

  if (V.fase === "finMano" || V.fase === "fin" || V.fase === "golpe") return "";
  if (!yo) return `<div class="z-aviso">Estás mirando la partida.</div>`;

  const fase = M.fase;
  const simul = { napa: ["descartar", "Ñapa: elige la carta que botas debajo del mazo", "Botar"], cambalache: ["pasar", `Cambalache: elige la carta que le pasas a ${V.n === 4 ? "tu pareja" : nombre(V, (yo.asiento + 1) % V.n)}`, "Pasar"], aire: ["aire", "Carta al aire: elige la carta que juegas a la vista de todos", "Poner al aire"], aireGallo: ["aire", "Cacería: eres el Gallo, enseña una carta", "Enseñar"] }[fase];
  if (simul) {
    if (has(simul[0])) return `<div class="z-aviso fuerte">${simul[1]}</div><div class="z-acc">${st.sel ? `<button class="btn" data-z="simul" data-t="${simul[0]}">${simul[2]} ${nombreSel(st.sel)}</button>` : `<span class="sub">Toca una carta</span>`}</div>`;
    return `<div class="z-aviso">${yo.eleccion ? "Listo. " : ""}Esperando a ${M.pend.filter((p) => !p.listo).map((p) => nombre(V, p.s)).join(", ")}…</div>`;
  }
  if (fase === "apuesta") {
    if (A.some((a) => a.t === "apostar")) return `<div class="z-aviso fuerte">⚔️ Duelo: no juegas esta mano. ¿Quién gana? Si aciertas, +1</div><div class="z-acc">${A.filter((a) => a.t === "apostar").map((a) => `<button class="btn" data-z="a" data-t="apostar" data-v="${a.v}">${nombre(V, a.v)}</button>`).join("")}</div>`;
    return `<div class="z-aviso">⚔️ Duelo: ${nombre(V, M.duelo.apostador)} está apostando…</div>`;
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
      aviso = `${quien} ${muda ? "hace la seña de" : "grita"} ¡${grito(V, top.nivel)}!`;
      out.push(`<button class="btn" data-z="a" data-t="quiero">Quiero</button>`);
      if (has("no_quiero")) out.push(`<button class="btn sec" data-z="a" data-t="no_quiero">No quiero</button>`);
      if (has("subir")) out.push(`<button class="btn acento" data-z="a" data-t="subir">¡${grito(V, top.nivel + 1)}!</button>`);
      if (has("envido")) out.push(`<button class="btn linea" data-z="a" data-t="envido">El envido está primero</button>`);
      if (has("flor")) out.push(`<button class="btn linea" data-z="flor">¡Flor!</button>`);
    } else if (top.t === "envido") {
      aviso = `${quien} canta ${top.nivel === 2 ? "¡Real envido!" : "¡Envido!"}${yo.envido != null ? ` · tienes ${yo.envido}` : ""}`;
      out.push(`<button class="btn" data-z="a" data-t="quiero">Quiero</button><button class="btn sec" data-z="a" data-t="no_quiero">No quiero</button>`);
      if (has("subir")) out.push(`<button class="btn acento" data-z="a" data-t="subir">¡Real envido!</button>`);
      if (has("flor")) out.push(`<button class="btn linea" data-z="flor">¡Flor!</button>`);
    } else if (top.t === "declarar") {
      const prev = (M.envido?.decl || []).filter((d) => d.v != null);
      aviso = `Di tus puntos de envido${prev.length ? ` · ${prev.map((d) => `${nombre(V, d.s)}: ${d.v}`).join(", ")}` : ""}`;
      if (has("ensenar")) out.push(`<button class="btn" data-z="a" data-t="ensenar">Enseñar mis cartas</button>`);
      const real = A.find((a) => a.t === "declarar" && a.real);
      if (real) out.push(`<button class="btn" data-z="a" data-t="declarar" data-v="${real.v}">Tengo ${real.v}</button>`);
      if (has("son_buenas")) out.push(`<button class="btn sec" data-z="a" data-t="son_buenas">Son buenas</button>`);
      if (A.some((a) => a.t === "declarar" && a.opciones)) out.push(`<button class="btn ${real ? "linea" : ""}" data-z="mentir">${real ? "Decir otro…" : "Decir un número"}</button>`);
    }
    return `<div class="z-aviso fuerte">${esc(aviso)}</div><div class="z-acc">${out.join("")}</div>`;
  }
  if (top) {
    const lbl = top.t === "declarar" ? "diga sus puntos" : "responda";
    return `<div class="z-aviso">Esperando a que ${nombre(V, top.espera)} ${lbl}…</div>`;
  }

  if (fase === "ciegasCartas") {
    if (has("jugar")) return `<div class="z-aviso fuerte">🙈 Mano a ciegas: elige una carta sin verla (todos a la vez)</div><div class="z-acc">${st.sel ? `<button class="btn" data-z="tirar">Tirar esta carta</button>` : `<span class="sub">Toca una carta</span>`}</div>`;
    return `<div class="z-aviso">Esperando las cartas a ciegas de ${M.pend.filter((p) => !p.listo).map((p) => nombre(V, p.s)).join(", ")}…</div>`;
  }

  if (M.turno === yo.asiento && M.activos[yo.asiento]) {
    const cantos = [];
    if (has("envido")) cantos.push(`<button class="btn linea" data-z="a" data-t="envido">Envido${yo.envido != null ? ` <small>(${yo.envido})</small>` : ""}</button>`);
    if (has("flor")) cantos.push(`<button class="btn linea ${yo.flor != null ? "brilla" : ""}" data-z="flor">Flor${yo.flor != null ? ` <small>(${yo.flor})</small>` : ""}</button>`);
    if (has("gritar")) cantos.push(`<button class="btn acento" data-z="a" data-t="gritar">¡${grito(V, M.truco.nivel + 1)}!</button>`);
    if (has("mazo")) cantos.push(`<button class="btn linea peligro" data-z="mazo">Irse al mazo</button>`);
    for (const a of A.filter((x) => x.t === "anular")) cantos.push(`<button class="btn linea brilla" data-z="a" data-t="anular" data-v="${a.v}">🃏 Anular la carta de ${nombre(V, a.v)}</button>`);
    const obligado = M.ruleta === "truco" && has("gritar") && !A.some((x) => x.t === "jugar" || x.t === "listo");
    if (obligado) return `<div class="z-aviso fuerte">📢 Truco obligatorio: tienes que gritar antes de tirar</div><div class="z-acc">${cantos.join("")}</div>`;
    if (fase === "ciegasCantos") {
      return `<div class="z-aviso fuerte">🙈 Mano a ciegas: canta o grita si quieres; luego todos tiran sin ver sus cartas</div><div class="z-acc">${cantos.join("")}<button class="btn" data-z="a" data-t="listo">Listo</button></div>`;
    }
    const tapable = st.sel && A.some((a) => a.t === "jugar" && a.c === st.sel && a.tapada);
    const tirar = st.sel ? `<button class="btn" data-z="tirar">${st.tapada ? "Tirar tapada" : `Tirar ${nombreSel(st.sel, M.piezas)}`}</button>${tapable ? `<button class="btn linea ${st.tapada ? "on" : ""}" data-z="tapada">${st.tapada ? "✓ Tapada" : "Tapada"}</button>` : ""}` : `<span class="sub">Te toca: toca una carta</span>`;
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
  const seleccionables = new Set(A.filter((a) => ["jugar", "descartar", "pasar", "aire"].includes(a.t)).map(claveAccion));
  return `<div class="z-mimano n${yo.cartas.length} ${M.ciegas ? "ciegas" : ""}">${yo.cartas.map((c, i) => {
    const k = M.ciegas ? "#" + i : c;
    return carta(c, {
      piezas: M.piezas, sel: st.sel === k, clase: `${seleccionables.has(k) ? "toca" : ""} ${c && M.aire[yo.asiento]?.includes(c) ? "aire" : ""}`,
      attrs: `data-z="carta" data-v="${k}" role="button" tabindex="0"`,
    });
  }).join("")}</div>`;
}

function finManoHTML(V) {
  const M = V.mano, R = M.resultado;
  if (!R || !["finMano", "fin", "golpe"].includes(V.fase)) return "";
  const A = V.yo?.acciones || [];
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
    <div class="z-fin-items">${items.length ? items.map((i) => `<div class="z-fin-it ${i.sinContar ? "tachado" : ""} ${V.yo && V.equipos[i.s] === V.equipos[yo] ? "mio" : ""}"><span>${i.tipo === "mentira" ? "🤥" : i.tipo === "partido" ? "🏁" : i.pts < 0 ? "−" + -i.pts : "+" + i.pts}</span><span><b>${nombre(V, i.s)}</b> · ${esc(i.texto)}</span></div>`).join("") : `<div class="sub">Nadie sumó en esta mano.</div>`}</div>
    ${mostrar.length ? `<div class="z-fin-muestra">${mostrar.map(([s, cs]) => `<div><span class="sub">${+s === yo ? "Enseñas" : `${nombre(V, +s)} enseña`}</span><div class="z-fila-cartas">${cs.map((c) => carta(c, { mini: true, piezas: M.piezas })).join("")}</div></div>`).join("")}</div>` : ""}
    ${marcadorHTML(V)}
    ${ganoPartida
      ? `<div class="z-acc">${local ? `<button class="btn" data-z="practica">Otra partida</button>` : creador ? `<button class="btn" data-z="otra">Otra partida</button><button class="btn sec" data-z="otra" data-v="1">Otra con revancha</button>` : `<span class="sub">Quien abrió la mesa puede empezar otra.</span>`}<button class="btn linea" data-z="lobby">Volver</button>${creador ? `<button class="btn peligro" data-z="cerrar-mesa">Cerrar la mesa</button>` : ""}</div>`
      : decisionesFinHTML(V, A, R)}
  </div></div>`;
}

// Al terminar una mano en modo Loco: Golpe de Estado y Votación picante
function decisionesFinHTML(V, A, R) {
  const out = [];
  if (R.golpe) out.push(`<div class="z-aviso fuerte">👑 ¡Golpe de Estado! ${nombre(V, R.golpe.s)} cambió su marcador con ${V.n === 4 ? `la pareja ${R.golpe.con ? "B" : "A"}` : nombre(V, R.golpe.con)}</div>`);
  if (R.voto) out.push(`<div class="z-aviso">🗳️ Votación: ${R.voto.si} sí, ${R.voto.no} no. ${R.voto.pasa ? `Se repite ${Z.RULETA[R.voto.ruleta].nombre}` : "No se repite la ruleta"}</div>`);
  if (V.fase === "golpe") {
    if (A.some((a) => a.t === "golpe")) {
      out.push(`<div class="z-aviso fuerte">👑 Ganaste con un 4: ¡Golpe de Estado! Cambia tu marcador con…</div><div class="z-acc">${A.filter((a) => a.t === "golpe" && a.v >= 0).map((a) => `<button class="btn" data-z="a" data-t="golpe" data-v="${a.v}">${V.n === 4 ? `Pareja ${a.v ? "B" : "A"}` : nombre(V, a.v)} (${V.marcador[a.v]})</button>`).join("")}<button class="btn sec" data-z="a" data-t="golpe" data-v="-1">No, gracias</button></div>`);
    } else out.push(`<div class="z-aviso">👑 ${nombre(V, V.golpe?.s)} puede dar un Golpe de Estado…</div>`);
    return out.join("");
  }
  if (V.voto) {
    const r = Z.RULETA[V.voto.ruleta];
    out.push(`<div class="z-aviso fuerte">🗳️ ${nombre(V, V.voto.de)} propone repetir ${r.emoji} ${r.nombre}. ¿Votas?</div>`);
    if (A.some((a) => a.t === "votar")) out.push(`<div class="z-acc"><button class="btn" data-z="a" data-t="votar" data-v="1">Sí, otra vez</button><button class="btn sec" data-z="a" data-t="votar" data-v="0">No</button></div>`);
    else out.push(`<div class="sub z-centro">Esperando los votos…</div>`);
    return out.join("");
  }
  const acc = [];
  if (A.some((a) => a.t === "seguir")) acc.push(`<button class="btn" data-z="a" data-t="seguir">Siguiente mano</button>`);
  if (A.some((a) => a.t === "proponer_voto")) acc.push(`<button class="btn linea" data-z="a" data-t="proponer_voto">🗳️ Votar repetir ${Z.RULETA[V.mano.ruleta].emoji} ${Z.RULETA[V.mano.ruleta].nombre}</button>`);
  out.push(`<div class="z-acc">${acc.join("")}</div><div class="sub z-centro" id="z-cuenta"></div>`);
  return out.join("");
}

// La ruleta: un cartel grande al empezar cada mano del modo Loco
function cartelRuleta(V) {
  const M = V.mano;
  if (!M?.ruleta || V.fase !== "mano") return "";
  const clave = (V.sala || "local") + ":" + V.numMano;
  if (st.ruletaVista === clave) return "";
  if (!st.ruletaDesde || st.ruletaClave !== clave) { st.ruletaClave = clave; st.ruletaDesde = Date.now(); setTimeout(() => { st.ruletaVista = clave; pintar(); }, 3600); }
  const r = Z.RULETA[M.ruleta];
  const nombres = Object.values(Z.RULETA).map((x) => `<span>${x.emoji} ${x.nombre}</span>`).join("");
  return `<div class="z-ruleta" data-z="ruleta-ok"><div class="z-ruleta-caja">
    <div class="eyebrow">🌶️ Ruleta loca · mano ${V.numMano}</div>
    <div class="z-ruleta-rodillo"><div class="z-ruleta-tira">${nombres}${nombres}</div></div>
    <div class="z-ruleta-final"><div class="z-ruleta-emoji">${r.emoji}</div><div class="h2">${r.nombre}</div><p>${r.corto}</p></div>
    <span class="sub">Toca para seguir</span></div></div>`;
}

function vMesa(V) {
  if (!V || !V.mano) return `<div class="z-cargando">Cargando la partida…</div>`;
  const M = V.mano, yo = V.yo;
  const otros = Array.from({ length: V.n }, (_, s) => s).filter((s) => s !== (yo?.asiento ?? -99));
  const A = yo?.acciones || [];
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
      ${botonesAccion(V)}
      ${miManoHTML(V)}
      ${yo ? `<div class="z-mios"><span class="z-env">${yo.envido != null ? `Envido ${yo.envido}${yo.flor != null ? ` · Flor ${yo.flor}` : ""}` : M.ciegas ? "🙈 A ciegas" : ""}</span>
        ${A.some((a) => a.t === "reaccion") ? `<button class="chip" data-z="reaccion">💬</button>` : reglaMuda ? `<span class="chip z-callado">🤐 Mano muda</span>` : ""}
        ${espectador ? "" : `<button class="chip" data-z="log">📜</button>`}</div>` : ""}
    </div>
    ${finManoHTML(V)}
    ${cartelRuleta(V)}
  </div>`;
}

function programarSeguir(V) {
  clearTimeout(st.autoSeguir);
  if (V.fase !== "finMano" || !V.yo || V.voto) return;
  // Pasa sola a la siguiente mano: en línea solo lo envía la primera persona sentada, para no chocar
  const humanos = (V.asientos || []).map((a, s) => (a && !a.bot ? s : -1)).filter((s) => s >= 0);
  const yoEnvio = V.local || humanos[0] === V.yo.asiento;
  let t = 12;
  const tic = () => {
    const el = document.getElementById("z-cuenta");
    if (el) el.textContent = yoEnvio ? `La siguiente mano empieza en ${t} s` : "";
    // Si hay votación o golpe en marcha, se espera a que terminen
    const puede = vistaActual()?.yo?.acciones?.some((a) => a.t === "seguir");
    if (!puede) { t = 12; st.autoSeguir = setTimeout(tic, 1000); return; }
    if (t-- <= 0) { if (yoEnvio) jugar({ t: "seguir" }); return; }
    st.autoSeguir = setTimeout(tic, 1000);
  };
  st.autoSeguir = setTimeout(tic, 0);
}

// ---------- Dominó ----------
const PIPS = { 0: [], 1: [[10, 10]], 2: [[5, 5], [15, 15]], 3: [[5, 5], [10, 10], [15, 15]], 4: [[5, 5], [15, 5], [5, 15], [15, 15]], 5: [[5, 5], [15, 5], [10, 10], [5, 15], [15, 15]], 6: [[5, 4.6], [15, 4.6], [5, 10], [15, 10], [5, 15.4], [15, 15.4]] };
function fichaSVG(a, b, h) {
  const mitad = (n, ox, oy, rot) => PIPS[n].map(([x, y]) => (rot ? `<circle cx="${ox + y}" cy="${oy + x}" r="1.85"/>` : `<circle cx="${ox + x}" cy="${oy + y}" r="1.85"/>`)).join("");
  return h
    ? `<svg viewBox="0 0 40 20" aria-hidden="true"><rect x=".6" y=".6" width="38.8" height="18.8" rx="3" class="d-cuerpo"/><path d="M20 3v14" class="d-linea"/><g class="d-pip">${mitad(a, 0, 0, true)}${mitad(b, 20, 0, true)}</g></svg>`
    : `<svg viewBox="0 0 20 40" aria-hidden="true"><rect x=".6" y=".6" width="18.8" height="38.8" rx="3" class="d-cuerpo"/><path d="M3 20h14" class="d-linea"/><g class="d-pip">${mitad(a, 0, 0)}${mitad(b, 0, 20)}</g></svg>`;
}
function ficha(f, op = {}) {
  if (!f) return `<div class="ficha v dorso ${op.clase || ""}"></div>`;
  const [a, b] = op.ab || f.split("-").map(Number);
  return `<div class="ficha ${op.h ? "h" : "v"} ${op.sel ? "sel" : ""} ${op.clase || ""}" ${op.attrs || ""} aria-label="${esc(D.nombreFicha(f))}">${fichaSVG(a, b, op.h)}</div>`;
}

function textoDomino(V, ev) {
  const n = (s) => nombre(V, s);
  switch (ev.k) {
    case "sale": return ev.cochina ? `${n(ev.s)} sale con la cochina (doble seis)` : `${n(ev.s)} sale`;
    case "juega": return `${n(ev.s)} pone ${D.nombreFicha(ev.f)}`;
    case "pasa": return `${n(ev.s)} pasa`;
    case "domino": return `🁫 ¡Dominó de ${n(ev.s)}!`;
    case "tranque": return "🔒 ¡Tranque!";
    case "reaccion": return `${n(ev.s)}: ${D.REACCIONES[ev.v] || ""}`;
    default: return "";
  }
}

function dJugador(V, s) {
  const M = V.mano, a = V.asientos?.[s] || {};
  const yo = V.yo?.asiento;
  const turno = M.turno === s && V.fase === "mano";
  const ult = [...(M.log || [])].reverse().find((ev) => ev.s === s && ["juega", "pasa", "reaccion"].includes(ev.k));
  const burbuja = ult?.k === "pasa" && M.log.indexOf(ult) >= M.log.length - 4 ? "Paso" : ult?.k === "reaccion" && M.log.indexOf(ult) >= M.log.length - 3 ? D.REACCIONES[ult.v] : "";
  const badges = [yo != null && s !== yo && V.equipos[s] === V.equipos[yo] ? "Pareja" : "", s === M.sale ? "Salió" : ""].filter(Boolean);
  const conectado = st.mesa && !a.bot && st.mesa.online.has(a.persona_id);
  const fichas = V.fase !== "mano" && M.manos ? M.manos[s].map((f) => ficha(f, { clase: "mini" })).join("") : Array.from({ length: M.fichasEn[s] }, () => ficha(null, { clase: "mini" })).join("");
  return `<div class="z-jug h-${["abajo", "der", "arriba", "izq"][(s - (yo ?? 0) + 4) % 4]} ${turno ? "turno" : ""}">
    <div class="z-jug-av">${av(a)}${st.mesa && !a.bot ? `<i class="z-online ${conectado ? "si" : ""}"></i>` : ""}</div>
    <div class="z-jug-txt"><b>${nom1(V, s)}</b><span>${badges.map((b) => `<em>${b}</em>`).join("")}<em>${M.fichasEn[s]} fichas</em></span></div>
    <div class="z-jug-cartas d-fichas">${fichas}</div>
    ${burbuja ? `<div class="z-burbuja">${esc(burbuja)}</div>` : ""}
    ${turno ? `<div class="z-pensando">pensando…</div>` : ""}
  </div>`;
}

function dMesaHTML(V) {
  const M = V.mano;
  const ult = M.ultima?.f;
  const cadena = M.mesa.map((x) => ficha(x.f, { ab: [x.a, x.b], h: x.a !== x.b, clase: x.f === ult ? "ultima" : "" })).join("");
  return `<div class="z-tapete d-tapete">
    <div class="d-puntas">${M.mesa.length ? `<span class="d-punta">◀ ${M.izq}</span><span class="sub">${M.mesa.length} fichas en la mesa</span><span class="d-punta">${M.der} ▶</span>` : `<span class="sub">${M.obligada ? "Sale la cochina (doble seis)" : "Mesa vacía: sale " + nombre(V, M.sale)}</span>`}</div>
    <div class="d-cadena">${cadena}</div>
  </div>`;
}

function dAcciones(V) {
  const M = V.mano, yo = V.yo;
  if (V.fase !== "mano") return "";
  if (!yo) return `<div class="z-aviso">Estás mirando la partida.</div>`;
  if (M.turno !== yo.asiento) return `<div class="z-aviso">Le toca a ${nombre(V, M.turno)}…</div>`;
  const A = yo.acciones.filter((a) => a.t === "jugar");
  if (!st.sel || !A.some((a) => a.f === st.sel)) return `<div class="z-aviso fuerte">${M.obligada ? "Te toca salir con la cochina (doble seis)" : M.mesa.length ? "Te toca: elige una ficha" : "Te toca salir: elige la ficha que quieras"}</div>`;
  const ops = A.filter((a) => a.f === st.sel);
  const txt = (a) => (!M.mesa.length ? `Salir con ${D.nombreFicha(a.f)}` : a.lado === "izq" ? `◀ Poner en la punta del ${M.izq}` : `Poner en la punta del ${M.der} ▶`);
  return `<div class="z-acc">${ops.map((a) => `<button class="btn" data-z="domino" data-f="${a.f}" data-lado="${a.lado}">${txt(a)}</button>`).join("")}</div>`;
}

function dFinHTML(V) {
  const M = V.mano, R = M.resultado;
  if (!R || V.fase === "mano") return "";
  const yo = V.yo?.asiento;
  const A = V.yo?.acciones || [];
  const fin = V.fase === "fin";
  const ganadores = fin ? [0, 1, 2, 3].filter((s) => V.equipos[s] === V.ganador) : [];
  const local = !!V.local;
  const creador = !local && st.mesa?.sala?.creador === miPersona()?.id;
  const titulo = R.motivo === "domino" ? `🁫 ¡Dominó de ${nombre(V, R.quien)}!${R.capicua ? " ¡Con capicúa!" : ""}` : R.ganaEq == null ? "🔒 Tranque empatado: nadie suma" : "🔒 ¡Tranque!";
  const pareja = (e) => [e, e + 2].map((s) => nombre(V, s)).join(" y ");
  return `<div class="z-fin ${fin ? "partida" : ""}"><div class="z-fin-caja">
    ${fin ? `<div class="z-fin-trofeo">${ganadores.includes(yo) ? "🏆" : "🁫"}</div><div class="h2">${ganadores.includes(yo) ? "¡Ganaron!" : `Ganan ${ganadores.map((s) => nom1(V, s)).join(" y ")}`}</div>` : `<div class="eyebrow">Fin de la mano ${V.numMano}</div>`}
    <div class="h3">${titulo}</div>
    <div class="z-fin-items">${R.items.map((i) => `<div class="z-fin-it ${i.sinContar ? "tachado" : ""} ${yo != null && V.equipos[i.s] === V.equipos[yo] ? "mio" : ""}"><span>+${i.pts}</span><span><b>${pareja(i.equipo)}</b> · ${esc(i.texto)}</span></div>`).join("") || `<div class="sub">Nadie sumó en esta mano.</div>`}</div>
    <div class="z-fin-muestra">${[0, 1].map((e) => `<div><span class="sub">${pareja(e)} · ${R.pts[e]} puntos en mano</span><div class="z-fila-cartas">${[e, e + 2].flatMap((s) => R.manos[s]).map((f) => ficha(f, { clase: "mini" })).join("") || "—"}</div></div>`).join("")}</div>
    ${marcadorHTML(V)}
    ${fin
      ? `<div class="z-acc">${local ? `<button class="btn" data-z="practica" data-v="domino">Otra partida</button>` : creador ? `<button class="btn" data-z="otra">Otra partida</button>` : `<span class="sub">Quien abrió la mesa puede empezar otra.</span>`}<button class="btn linea" data-z="lobby">Volver</button>${creador ? `<button class="btn peligro" data-z="cerrar-mesa">Cerrar la mesa</button>` : ""}</div>`
      : `<div class="z-acc">${A.some((a) => a.t === "seguir") ? `<button class="btn" data-z="a" data-t="seguir">Siguiente mano</button>` : ""}</div><div class="sub z-centro" id="z-cuenta"></div>`}
  </div></div>`;
}

function vDomino(V) {
  if (!V || !V.mano) return `<div class="z-cargando">Cargando la partida…</div>`;
  const yo = V.yo;
  const otros = [0, 1, 2, 3].filter((s) => s !== (yo?.asiento ?? -99));
  const A = yo?.acciones || [];
  const jugables = new Set(A.filter((a) => a.t === "jugar").map((a) => a.f));
  programarSeguir(V);
  const mano = yo ? `<div class="d-mimano">${yo.fichas.map((f) => ficha(f, { sel: st.sel === f, clase: jugables.has(f) ? "toca" : "", attrs: `data-z="ficha" data-v="${f}" role="button" tabindex="0"` })).join("")}</div>` : "";
  return `<div class="z-mesa d n4">
    <div class="z-barra"><button class="z-atras" data-z="lobby" aria-label="Volver">←</button>${marcadorHTML(V)}<button class="z-ic" data-z="menu" aria-label="Más">⋯</button></div>
    <div class="z-campo">${otros.map((s) => dJugador(V, s)).join("")}${dMesaHTML(V)}</div>
    <div class="z-pie">
      ${dAcciones(V)}
      ${mano}
      ${yo ? `<div class="z-mios"><span class="z-env">Tus fichas suman ${yo.puntos}</span><button class="chip" data-z="reaccion">💬</button><button class="chip" data-z="log">📜</button></div>` : ""}
    </div>
    ${dFinHTML(V)}
  </div>`;
}

// ---------- Hojas (menús) ----------
function hojaReglasTruco() {
  B().abrirHoja(`${B().cabHoja("Truco venezolano", "Las reglas del clásico")}
    <div class="z-reglas-txt">
      <p><b>Jugadores:</b> 1 contra 1, o 2 contra 2 con el compañero enfrente. 40 cartas, 3 a cada uno. Gana la primera pareja que llegue a 24 (o a 12).</p>
      <p><b>La vira:</b> después de repartir se voltea una carta. Su palo marca el <b>perico</b> (el 11) y la <b>perica</b> (el 10), las dos cartas más fuertes. Si la vira es el 10 o el 11, el 12 ocupa su lugar.</p>
      <p><b>Orden:</b> perico, perica, 1 de espadas, 1 de bastos, 7 de espadas, 7 de oros, treses, doses, 1 de copas y oros, reyes, caballos, sotas, 7 de copas y bastos, seises, cincos, cuatros.</p>
      <p><b>Bazas:</b> gana la mano quien gane 2 de las 3 bazas. Si una es parda (empate), decide la primera que no lo sea; si todas son pardas, gana la mano. Una mano sin gritos vale 1.</p>
      <p><b>Gritos:</b> truco 3 · retruco 6 · vale nueve 9 · vale juego, que gana la partida. Si no se quieren valen 1, 3, 6 y 9. Los gritos se alternan entre las parejas: solo sube quien aceptó el último.</p>
      <p><b>Envido:</b> dos cartas del mismo palo suman sus valores + 20 (las figuras valen 0). El perico vale 30 y la perica 29, más tu mejor otra carta. Envido 2, real envido 5; si no se quiere, 1 o 2. Se canta en la primera baza.</p>
      <p><b>Flor:</b> tres cartas del mismo palo (una pieza sirve de comodín). Vale 3 y anula el envido. Si hay dos o más flores, gana la más alta y cobra 3 por cada una.</p>
      <p><b>Irse al mazo:</b> en tu turno puedes rendirte: los rivales cobran lo que valga la mano en ese momento.</p>
    </div>`);
}

function hojaReglasDomino() {
  B().abrirHoja(`${B().cabHoja("Dominó venezolano", "2 contra 2")}
    <div class="z-reglas-txt">
      <p><b>Fichas:</b> doble seis, 28 fichas. 7 a cada uno de los cuatro jugadores. El compañero se sienta enfrente y se juega por turnos.</p>
      <p><b>Salida:</b> la primera mano la abre quien tiene el doble seis («la cochina»), con él. Las siguientes las abre quien ganó la mano anterior, con la ficha que quiera.</p>
      <p><b>Jugar:</b> pon una ficha que coincida con una de las dos puntas. Si no tienes, pasas (la app lo hace sola).</p>
      <p><b>Dominó:</b> quien se queda sin fichas gana la mano. Su pareja se anota los puntos de las fichas que le quedan a la pareja rival.</p>
      <p><b>Tranque:</b> si nadie puede jugar, gana la pareja con menos puntos en la mano y se anota los de la otra. Si empatan, nadie suma y sale el siguiente jugador.</p>
      <p><b>Capicúa</b> (si la mesa la activa): +25 por dominar con una ficha que entraba por las dos puntas.</p>
      <p><b>Partida:</b> gana la primera pareja que llegue a 100 (o a 75).</p>
    </div>`);
}

function hojaReglas(soloVira, juego) {
  if (!soloVira && juego === "truco") return hojaReglasTruco();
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
      <p><b>Gallo y Cacería:</b> el que va solo primero es el Gallo. Con 16 o más, los otros pueden aliarse contra él esa mano. Si gana el Gallo, cobra doble.</p>
      <p><b>Ñapa:</b> si vas 10 puntos o más atrás del primero, recibes una carta extra y botas una.</p>
    </div>
    <div class="eyebrow" style="margin:18px 0 8px">La vira manda</div>
    ${[1, 2, 3, 4, 5, 6, 7, 10, 11, 12].map(fila).join("")}`}`);
}
const REGLAS_LARGAS = {
  1: "Todo vale el doble: la mano, el envido, la flor y los gritos (truco 6, retruco 12, vale nueve 18).",
  2: "Cada uno pone una carta boca arriba que todos ven. Hay que jugarla en alguna baza.",
  3: "Gana la mano quien gane la tercera baza (si es parda, la segunda; luego la primera). Siempre se juegan las tres.",
  4: "Nadie ve sus cartas, ni las propias. En cada una de las tres bazas se canta y se grita por turnos, y luego todos tiran a la vez una carta sin verla.",
  5: "Prohibido hablar: no se pueden mandar mensajes, los cantos salen como gestos y el envido se enseña con las cartas.",
  6: "La jerarquía se voltea: los cuatros son las más fuertes y el perico la más débil.",
  7: "Antes de cantar nada, cada uno le pasa una carta boca abajo al siguiente (con 4, a su pareja).",
  10: "Se voltean dos cartas más y la mano se juega con las reglas de las dos. Las piezas las marca el 10.",
  11: "Nadie puede decir no quiero, ni a los gritos ni al envido: todo se quiere. No existe vale partido.",
  12: "La mano arranca valiendo truco (3). El primer grito es retruco.",
};

function hojaRuleta() {
  const V = vistaActual();
  const actual = V?.mano?.ruleta;
  B().abrirHoja(`${B().cabHoja("Ruleta loca", "🌶️ Modo Loco · a 48")}
    <p class="sub">Cada mano se voltean dos viras y gira la ruleta: sale una de estas reglas solo para esa mano.</p>
    ${Object.entries(Z.RULETA).map(([k, r]) => `<div class="z-regla-fila ${k === actual ? "actual" : ""}"><span class="z-regla-num loco">${r.emoji}</span><div><b>${r.nombre}${k === actual ? " · ahora" : ""}</b><div class="sub">${r.corto}</div></div></div>`).join("")}
    <div class="eyebrow" style="margin:18px 0 8px">Extras</div>
    ${Object.values(Z.EXTRAS_LOCO).map((r) => `<div class="z-regla-fila"><span class="z-regla-num loco">${r.emoji}</span><div><b>${r.nombre}</b><div class="sub">${r.corto}</div></div></div>`).join("")}`);
}

function hojaMenu() {
  const V = vistaActual();
  const local = !!st.local, m = st.mesa;
  const creador = m?.sala?.creador === miPersona()?.id;
  const ausentes = !local && m?.sala?.estado === "jugando" && creador ? (m.sala.asientos || []).map((a, s) => ({ a, s })).filter(({ a }) => a && !a.bot && a.persona_id !== miPersona()?.id) : [];
  const mioBot = !local && m?.sala?.estado === "jugando" && (m.sala.asientos || []).some((a) => a?.bot && a.antes === miPersona()?.id);
  B().abrirHoja(`${B().cabHoja(local ? "Práctica" : `Mesa ${esc(m?.codigo || "")}`, "Zaperoco")}
    <div class="z-menu">
      <button class="btn linea full" data-z="reglas" data-v="${V?.juego || st.juego || "zaperoco"}">📖 Reglas</button>
      ${V?.loco ? `<button class="btn linea full" data-z="ruleta">🌶️ Ruleta loca</button>` : ""}
      ${V?.mano && V.juego !== "domino" ? `<button class="btn linea full" data-z="vira">🃏 Reglas de esta vira</button><button class="btn linea full" data-z="log">📜 Lo que pasó en esta mano</button>` : ""}
      ${!local && m ? `<button class="btn linea full" data-z="compartir" data-v="${esc(location.origin + location.pathname + "#cartas/" + m.codigo)}">🔗 Compartir la mesa</button>` : ""}
      ${mioBot ? `<button class="btn full" data-z="volver">Volver a mi asiento</button>` : ""}
      ${ausentes.map(({ a, s }) => `<button class="btn linea full" data-z="a-bot" data-v="${s}">🤖 Poner un bot en lugar de ${esc(a.nombre)}</button>`).join("")}
      ${local ? `<button class="btn peligro full" data-z="dejar-practica">Dejar la práctica</button>`
        : V?.yo && m?.sala?.estado === "jugando" ? `<button class="btn peligro full" data-z="abandonar">Abandonar la partida (te reemplaza un bot)</button>` : ""}
      ${!local && creador && m?.sala && m.sala.estado !== "cancelada" ? `<button class="btn peligro full" data-z="cerrar-mesa">Cerrar la mesa para todos</button>` : ""}
    </div>`);
}

function hojaLog() {
  const V = vistaActual();
  if (!V?.mano) return;
  const dom = V.juego === "domino";
  const evs = (V.mano.log || []).map((ev) => (dom ? textoDomino : textoEvento)(V, ev)).filter(Boolean);
  const hist = (V.historial || []).slice(-8).reverse();
  B().abrirHoja(`${B().cabHoja(`Mano ${V.numMano}`, "Lo que pasó")}
    <div class="z-log-lista">${evs.map((t) => `<div>${esc(t)}</div>`).join("")}</div>
    ${hist.length ? `<div class="eyebrow" style="margin:18px 0 8px">Manos anteriores</div><div class="z-log-lista">${hist.map((h) => `<div>Mano ${h.num} · ${dom ? (h.motivo === "tranque" ? "tranque" : "dominó") : `vira ${Z.nombreCarta(h.vira)}`} · ${h.puntos.length ? h.puntos.map(([e, p]) => `+${p} ${V.n === 4 ? `pareja ${e ? "B" : "A"}` : nom1(V, e)}`).join(", ") : "sin puntos"}</div>`).join("")}</div>` : ""}`);
}


function hojaReacciones() {
  const V = vistaActual();
  if (!V?.yo?.acciones?.some((a) => a.t === "reaccion")) return toast("🤐 En la mano muda no se puede hablar", true);
  B().abrirHoja(`${B().cabHoja("Decir algo", "A toda la mesa")}
    <div class="z-senas">${Object.entries(V?.juego === "domino" ? D.REACCIONES : Z.REACCIONES).map(([k, t]) => `<button class="chip" data-z="reaccion-ok" data-v="${k}">${esc(t)}</button>`).join("")}</div>`);
}

function hojaMentir() {
  const V = vistaActual();
  B().abrirHoja(`${B().cabHoja("¿Cuántos dices?", V.yo.envido != null ? `Tienes ${V.yo.envido}` : "A ciegas: no sabes tus puntos")}
    <p class="sub">Puedes mentir. Si ganas el envido con una mentira, al final enseñas las cartas y los puntos pasan al segundo.</p>
    <div class="z-numeros">${Array.from({ length: 38 }, (_, i) => `<button class="chip ${i === V.yo.envido ? "on" : ""}" data-z="decir" data-v="${i}">${i}</button>`).join("")}</div>`);
}

function hojaNueva(juego = "zaperoco") {
  B().abrirHoja(`${B().cabHoja("Abrir mesa", `${JUEGOS[juego].nombre} en línea`)}
    ${opcionesJuegoHTML(juego)}
    <p class="sub" style="margin-top:14px">Te damos un código de 4 letras para compartir. Los asientos libres se pueden llenar con bots.</p>
    <div class="pie-hoja"><button class="btn full" data-z="crear" data-v="${juego}">Abrir mesa</button></div>`);
}

function hojaCodigo() {
  B().abrirHoja(`${B().cabHoja("Unirme a una mesa")}
    <form id="z-f-codigo" class="z-form-codigo"><input name="codigo" maxlength="4" autocomplete="off" autocapitalize="characters" placeholder="ABCD" class="input-grande" required>
    <button class="btn full" type="submit">Entrar a la mesa</button></form>`);
  setTimeout(() => $("#z-f-codigo input")?.focus(), 60);
}

const vistaActual = () => (st.local ? vistaLocal() : st.mesa?.vista);
const tipoPartida = (o) => (o?.loco ? "Loco 🌶️ a 48" : o?.rapida ? "rápida a 15" : "a 24");

// ---------- Eventos ----------
document.addEventListener("click", async (ev) => {
  const segP = ev.target.closest("[data-zo]");
  if (segP) { segP.parentElement.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === segP)); return; }
  const el = ev.target.closest("[data-z]");
  if (!el || el.disabled) return;
  const z = el.dataset.z, v = el.dataset.v;
  ev.preventDefault();
  const V = vistaActual();
  switch (z) {
    case "lobby": B().cerrarHoja(); location.hash = "#arcade/" + (st.juego || "zaperoco"); return;
    case "arcade": location.hash = "#arcade"; return;
    case "ir-juego": location.hash = "#arcade/" + v; return;
    case "ir": location.hash = "#cartas/" + v; return;
    case "nueva": return hojaNueva(v);
    case "codigo": return hojaCodigo();
    case "reglas": return v === "domino" || (!v && st.juego === "domino") ? hojaReglasDomino() : hojaReglas(undefined, v || st.juego);
    case "vira": case "regla": return V?.mano && hojaReglas(z === "regla" ? [+v] : V.mano.reglas);
    case "practica": {
      B().cerrarHoja(); const j = v || st.local?.juego || st.juego || "zaperoco"; salirLocal(); st.juego = j;
      if (location.hash !== "#arcade/practica") location.hash = "#arcade/practica"; else { pintar(); hojaPractica(j); }
      return;
    }
    case "empezar-practica": return empezarPractica(opcionHoja(v));
    case "dejar-practica": B().cerrarHoja(); salirLocal(); location.hash = "#arcade/" + (st.juego || "zaperoco"); return;
    case "crear": {
      el.disabled = true;
      try { const r = await llamar({ accion: "crear", ...opcionHoja(v) }); B().cerrarHoja(); location.hash = "#cartas/" + r.codigo; }
      catch (e) { toast(e.message, true); el.disabled = false; }
      return;
    }
    case "unirse": return mesaAccion("unirse", { asiento: +v }, "Te sentaste");
    case "sentar": return mesaAccion("sentar", { asiento: +v });
    case "bot": return mesaAccion("bot", { asiento: +v });
    case "quitar": return mesaAccion("quitar", { asiento: +v });
    case "empezar": el.disabled = true; return mesaAccion("empezar", {}, "¡A jugar!");
    case "otra": return mesaAccion("otra", { revancha: v === "1" });
    case "avisar": return mesaAccion("avisar", {}, "📣 Aviso enviado al grupo");
    case "salir": {
      if (!confirm("¿Salir de la mesa?")) return;
      await mesaAccion("salir"); location.hash = "#arcade/" + (st.juego || "zaperoco"); return;
    }
    case "abandonar": {
      if (!confirm("¿Abandonar la partida? Un bot jugará por ti (puedes volver desde el menú).")) return;
      B().cerrarHoja(); await mesaAccion("salir", {}, "Un bot juega por ti"); return;
    }
    case "cerrar-mesa": {
      if (!confirm("¿Cerrar la mesa? La partida termina para todos y nadie más podrá entrar.")) return;
      B().cerrarHoja();
      await mesaAccion("cancelar", {}, "Mesa cerrada");
      location.hash = "#arcade/" + (st.juego || "zaperoco"); return;
    }
    case "volver": B().cerrarHoja(); return mesaAccion("volver", {}, "¡De vuelta en la mesa!");
    case "a-bot": B().cerrarHoja(); return mesaAccion("a_bot", { asiento: +v }, "Un bot toma su lugar");
    case "compartir": {
      const datos = { title: "Zaperoco en BMSN", text: "¿Un Zaperoco? Siéntate en mi mesa:", url: v };
      try { if (navigator.share) await navigator.share(datos); else { await navigator.clipboard.writeText(v); toast("Enlace copiado"); } } catch {}
      return;
    }
    case "menu": return hojaMenu();
    case "ruleta-ok": { const V2 = vistaActual(); st.ruletaVista = (V2?.sala || "local") + ":" + V2?.numMano; return pintar(); }
    case "ruleta": return hojaRuleta();
    case "log": return hojaLog();
    case "reaccion": return hojaReacciones();
    case "reaccion-ok": B().cerrarHoja(); return jugar({ t: "reaccion", v });
    case "mentir": return hojaMentir();
    case "decir": B().cerrarHoja(); return jugar({ t: "declarar", v: +v });
    case "carta": {
      const A = V?.yo?.acciones || [];
      if (!A.some((a) => claveAccion(a) === v && ["jugar", "descartar", "pasar", "aire"].includes(a.t))) return;
      if (st.sel === v && V.mano.fase === "juego") { // segundo toque: tirar
        st.sel = null;
        return jugar({ t: "jugar", ...paramCarta(v), ...(st.tapada ? { tapada: true } : {}) });
      }
      st.sel = v; st.tapada = false; vibrar(10); pintar(); return;
    }
    case "tapada": st.tapada = !st.tapada; return pintar();
    case "tirar": { const k = st.sel; if (!k) return; return jugar({ t: "jugar", ...paramCarta(k), ...(st.tapada ? { tapada: true } : {}) }); }
    case "simul": { const k = st.sel; if (!k) return; return jugar({ t: el.dataset.t, ...paramCarta(k) }); }
    case "mazo":
      if (!confirm("¿Irse al mazo? Los rivales cobran lo que valga la mano ahora.")) return;
      return jugar({ t: "mazo" });
    case "domino": return jugar({ t: "jugar", f: el.dataset.f, lado: el.dataset.lado });
    case "ficha": {
      const A = V?.yo?.acciones || [];
      const ops = A.filter((a) => a.t === "jugar" && a.f === v);
      if (!ops.length) return;
      if (st.sel === v && ops.length === 1) { st.sel = null; return jugar({ t: "jugar", f: v, lado: ops[0].lado }); }
      st.sel = v; vibrar(10); pintar(); return;
    }
    case "flor": {
      if (V?.yo?.flor == null && !confirm("No tienes flor. Si la cantas y es falsa, cada rival gana 3 puntos. ¿Cantarla de farol?")) return;
      return jugar({ t: "flor" });
    }
    case "a": {
      const t = el.dataset.t;
      const a = { t };
      if (t === "caceria") a.v = v === "1";
      if (t === "declarar" || t === "apostar" || t === "anular" || t === "golpe") a.v = +v;
      if (t === "votar") a.v = v === "1";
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
  const J = mia ? JUEGOS[juegoDe(mia.opciones)] : null;
  return `<button class="wrapped-tarjeta z-tarjeta" data-z="${mia ? "ir" : "arcade"}" ${mia ? `data-v="${mia.codigo}"` : ""}><span class="wt-ic">${J ? J.icono : "🕹️"}</span><span><span class="eyebrow">${mia ? (mia.estado === "jugando" ? "Tienes una partida en juego" : "Tu mesa está esperando") : "Arcade"}</span><b>${J ? J.nombre : "Arcade"}</b><span class="sub">${mia ? `Mesa ${esc(mia.codigo)} · toca para volver` : "Zaperoco, truco venezolano y dominó con el grupo"}</span></span><span class="wt-flecha">→</span></button>`;
}

window.Cartas = { montar, desmontar, tarjetaInicio, precargar: () => { if (!st.salas.length && sb()) cargarLobby().then(() => B()?.rerender?.()); } };
// Si la app ya pintó la sección antes de que cargara este módulo, se monta ahora
B()?.rerender?.();
