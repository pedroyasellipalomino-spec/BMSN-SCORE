/* Zaperoco — motor de reglas (truco venezolano para 2, 3 o 4 jugadores).
   Funciones puras sobre un estado JSON. Lo usan la función de Supabase (servidor, fuente de verdad),
   la app (modo práctica sin conexión) y las pruebas. Copia idéntica en supabase/functions/zaperoco/motor.js
   (se sincroniza con scripts/sincronizar-motor.sh).

   Cartas: "<número><palo>", palos o=oros c=copas e=espadas b=bastos. Ej: "1e", "12o", "7b".
   Asientos 0..n-1 en orden de juego (hacia la derecha). Con 4 jugadores, pareja = asiento % 2. */

export const PALOS = { o: "oros", c: "copas", e: "espadas", b: "bastos" };
export const NUMEROS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
export const MAZO = Object.keys(PALOS).flatMap((p) => NUMEROS.map((n) => n + p));

export const REGLAS = {
  1: { nombre: "¡Zaperoco!", corto: "Todo vale el doble" },
  2: { nombre: "Carta al aire", corto: "Cada uno juega con una carta a la vista" },
  3: { nombre: "La última manda", corto: "Gana quien gane la tercera baza" },
  4: { nombre: "Mano a ciegas", corto: "La primera carta se tira boca abajo, todos a la vez" },
  5: { nombre: "Mano muda", corto: "Prohibido hablar: todo va con gestos" },
  6: { nombre: "Mundo al revés", corto: "Los cuatros mandan y el perico es la más débil" },
  7: { nombre: "Cambalache", corto: "Cada uno le pasa una carta al siguiente" },
  10: { nombre: "Doble vira", corto: "Se juega con las reglas de dos viras más" },
  11: { nombre: "Caballo desbocado", corto: "Nadie puede decir no quiero a un grito" },
  12: { nombre: "Mano del Rey", corto: "La mano arranca valiendo truco" },
};
export const GRITOS = ["", "Truco", "Retruco", "Vale nueve", "Vale partido"];
export const SENAS = { perico: "el perico", perica: "la perica", "1e": "el 1 de espadas", "1b": "el 1 de bastos", "7e": "el 7 de espadas", "7o": "el 7 de oros", tres: "un tres", nada: "nada bueno" };
export const REACCIONES = { bien: "👏 ¡Bien jugado!", rapido: "⏩ ¡Dale, juega!", risa: "😂", fuego: "🔥", llorar: "😭", ojo: "👀 Te tengo vigilado", farol: "🃏 Eso es farol", suerte: "🍀 Qué suerte" };

const num = (c) => parseInt(c, 10);
const palo = (c) => c.slice(-1);
const cara = (c) => (num(c) <= 7 ? num(c) : 0);

// ---------- Azar reproducible ----------
function azar(E) {
  let t = (E.semilla = (E.semilla + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function barajar(E, lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(azar(E) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- Cartas ----------
export function piezasDe(vira) {
  const p = palo(vira), n = num(vira);
  return { perico: (n === 11 ? 12 : 11) + p, perica: (n === 10 ? 12 : 10) + p };
}
const esPieza = (c, pz) => c === pz.perico || c === pz.perica;

function fuerzaBase(c) {
  if (c === "1e") return 14; if (c === "1b") return 13; if (c === "7e") return 12; if (c === "7o") return 11;
  return { 3: 10, 2: 9, 1: 8, 12: 7, 11: 6, 10: 5, 7: 4, 6: 3, 5: 2, 4: 1 }[num(c)];
}
/** Fuerza de una carta en esta mano (más alto gana). */
export function fuerza(m, c) {
  const f = c === m.piezas.perico ? 16 : c === m.piezas.perica ? 15 : fuerzaBase(c);
  return m.reglas.includes(6) ? -f : f;
}

function valorEnvido(c, pz) { return c === pz.perico ? 30 : c === pz.perica ? 29 : cara(c); }
/** Puntos de envido de unas cartas (con piezas como comodín). */
export function puntosEnvido(cartas, pz) {
  let mejor = 0;
  for (const c of cartas) mejor = Math.max(mejor, valorEnvido(c, pz));
  for (let i = 0; i < cartas.length; i++) for (let j = i + 1; j < cartas.length; j++) {
    const a = cartas[i], b = cartas[j];
    if (esPieza(a, pz) || esPieza(b, pz)) {
      if (esPieza(a, pz)) mejor = Math.max(mejor, valorEnvido(a, pz) + cara(b));
      if (esPieza(b, pz)) mejor = Math.max(mejor, valorEnvido(b, pz) + cara(a));
    } else if (palo(a) === palo(b)) mejor = Math.max(mejor, cara(a) + cara(b) + 20);
  }
  return mejor;
}
/** Puntos de flor, o null si esas tres cartas no son flor. */
export function puntosFlor(cartas, pz) {
  if (cartas.length !== 3) return null;
  const piezas = cartas.filter((c) => esPieza(c, pz)), resto = cartas.filter((c) => !esPieza(c, pz));
  if (new Set(resto.map(palo)).size > 1) return null;
  if (!piezas.length) return resto.reduce((s, c) => s + cara(c), 0) + 20;
  const top = piezas.reduce((a, b) => (valorEnvido(a, pz) >= valorEnvido(b, pz) ? a : b));
  return valorEnvido(top, pz) + cartas.filter((c) => c !== top).reduce((s, c) => s + cara(c), 0);
}
function categoriaSena(c, pz) {
  if (c === pz.perico) return "perico"; if (c === pz.perica) return "perica";
  if (["1e", "1b", "7e", "7o"].includes(c)) return c;
  if (num(c) === 3) return "tres";
  return null;
}

// ---------- Partida ----------
/**
 * @param {{n:number, meta?:number, rapida?:boolean, semilla?:number, napaInicial?:number[], reparte?:number}} op
 */
export function nuevaPartida(op) {
  const n = op.n;
  if (![2, 3, 4].includes(n)) throw new Error("Zaperoco se juega de 2, 3 o 4");
  const rapida = !!op.rapida;
  const E = {
    v: 1, n, rapida,
    meta: op.meta || (rapida ? 15 : 24),
    umbralCaceria: rapida ? 10 : 16,
    distNapa: rapida ? 6 : 10,
    equipos: Array.from({ length: n }, (_, s) => (n === 4 ? s % 2 : s)),
    marcador: Array(n === 4 ? 2 : n).fill(0),
    semilla: (op.semilla ?? Math.floor(Math.random() * 2 ** 31)) | 0,
    rep: 0, numMano: 0, fase: "mano", ganador: null,
    napaInicial: op.napaInicial || [], historial: [],
    ...(op.mazos ? { mazosForzados: op.mazos } : {}), ...(op.sinReglas ? { sinReglas: true } : {}),
  };
  E.rep = op.reparte ?? Math.floor(azar(E) * n);
  empezarMano(E, true);
  return E;
}

const sig = (E, s) => (s + 1) % E.n;
function ordenDesde(E, desde, filtro = () => true) {
  const r = [];
  for (let i = 0; i < E.n; i++) { const s = (desde + i) % E.n; if (filtro(s)) r.push(s); }
  return r;
}
const ladoEnvido = (E, s) => E.equipos[s];
function valorNivel(m, nivel) { return nivel >= 4 ? "partido" : [1, 3, 6, 9][nivel] * m.mult; }
function gallo(E) {
  const max = Math.max(...E.marcador);
  const top = E.marcador.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0);
  return top.length === 1 ? top[0] : null;
}
function logar(E, ev) { E.mano.log.push({ i: E.mano.log.length, ...ev }); }

function empezarMano(E, primera = false) {
  const n = E.n;
  if (!primera) E.rep = sig(E, E.rep);
  E.numMano++;
  E.fase = "mano";
  const mano = sig(E, E.rep);
  let mazo = E.mazosForzados?.length ? E.mazosForzados.shift() : barajar(E, MAZO); // forzados: solo en pruebas
  const saca = () => mazo.shift();
  const manos = Array.from({ length: n }, () => []);
  for (let r = 0; r < 3; r++) for (const s of ordenDesde(E, mano)) manos[s].push(saca());

  // La Ñapa: 10 puntos (6 en rápida) o más por detrás del primero. Revancha: el último de la anterior.
  const max = Math.max(...E.marcador);
  const napa = Array.from({ length: n }, (_, s) => max - E.marcador[E.equipos[s]] >= E.distNapa || (E.numMano === 1 && E.napaInicial.includes(E.equipos[s])));
  for (const s of ordenDesde(E, mano)) if (napa[s]) manos[s].push(saca());

  const vira = saca();
  const virasExtra = [];
  let reglas = [num(vira)];
  if (num(vira) === 10) {
    while (virasExtra.length < 2) {
      const c = saca();
      if (num(c) === 10 || virasExtra.some((x) => num(x) === num(c))) continue;
      virasExtra.push(c);
    }
    reglas = virasExtra.map(num).sort((a, b) => a - b);
  }
  if (E.sinReglas) reglas = [];
  const m = E.mano = {
    num: E.numMano, rep: E.rep, mano, vira, virasExtra, reglas, piezas: piezasDe(vira),
    mult: reglas.includes(1) ? 2 : 1,
    manos, iniciales: null, napa,
    previas: [], fase: "previa", pend: [], elec: {},
    aire: Array.from({ length: n }, () => []),
    caceria: null,
    bandos: [...E.equipos],
    activos: Array(n).fill(true),
    bazas: [], turno: null,
    truco: { nivel: 0, gritador: null, aceptantes: null },
    regalos: [],
    envido: null,
    flor: [],
    pila: [],
    senas: [], muda: [],
    ciegas: null,
    log: [], resultado: null, restoMazo: mazo.length,
  };
  if (reglas.includes(12)) m.truco = { nivel: 1, gritador: null, aceptantes: ordenDesde(E, 0) };
  logar(E, { k: "reparte", s: E.rep, vira, virasExtra, reglas });

  // Fases previas, en orden: ñapa → cambalache → carta al aire → cacería
  if (napa.some(Boolean)) m.previas.push("napa");
  if (reglas.includes(7)) m.previas.push("cambalache");
  if (reglas.includes(2)) m.previas.push("aire");
  const g = gallo(E);
  if (g !== null && E.marcador[g] >= E.umbralCaceria) m.previas.push("caceria");
  avanzarPrevias(E);
}

function avanzarPrevias(E) {
  const m = E.mano;
  while (m.previas.length) {
    const f = m.previas.shift();
    m.fase = f; m.elec = {};
    if (f === "napa") m.pend = ordenDesde(E, m.mano, (s) => m.napa[s]);
    else if (f === "caceria") {
      const g = gallo(E);
      m.pend = ordenDesde(E, m.mano, (s) => E.equipos[s] !== g);
      m.caceria = { gallo: g, estado: "votando" };
    } else if (f === "aireGallo") m.pend = ordenDesde(E, 0, (s) => E.equipos[s] === m.caceria.gallo);
    else m.pend = ordenDesde(E, m.mano);
    if (m.pend.length) return;
  }
  // Empieza el juego
  m.iniciales = m.manos.map((h) => [...h]);
  if (m.reglas.includes(4)) {
    m.fase = "ciegasCantos";
    m.ciegas = { listos: [] };
    nuevaBaza(E, m.mano);
  } else {
    m.fase = "juego";
    nuevaBaza(E, m.mano);
  }
}

function cerrarPrevia(E) {
  const m = E.mano, f = m.fase;
  if (f === "napa") {
    for (const [s, c] of Object.entries(m.elec)) { m.manos[s] = m.manos[s].filter((x) => x !== c); logar(E, { k: "napa", s: +s, c, para: [+s] }); }
  } else if (f === "cambalache") {
    const destino = (s) => (E.n === 4 ? (s + 2) % 4 : sig(E, s));
    const pasa = Object.entries(m.elec).map(([s, c]) => [+s, c]);
    for (const [s, c] of pasa) m.manos[s] = m.manos[s].filter((x) => x !== c);
    for (const [s, c] of pasa) { const d = destino(s); m.manos[d].push(c); logar(E, { k: "cambalache", s, d, c, para: [s, d] }); }
    logar(E, { k: "cambalacheHecho" });
  } else if (f === "aire") {
    for (const [s, c] of Object.entries(m.elec)) { m.aire[s].push(c); logar(E, { k: "aire", s: +s, c }); }
  } else if (f === "aireGallo") {
    for (const [s, c] of Object.entries(m.elec)) { m.aire[s].push(c); logar(E, { k: "aireGallo", s: +s, c }); }
  } else if (f === "caceria") {
    const si = Object.values(m.elec).every(Boolean);
    m.caceria.estado = si ? "si" : "no";
    logar(E, { k: "caceria", si, gallo: m.caceria.gallo });
    if (!si) m.caceria = null;
    else {
      const g = m.caceria.gallo;
      if (E.n === 3) m.bandos = E.equipos.map((e) => (e === g ? 0 : 1));
      if (E.n === 2) m.previas.unshift("aireGallo");
    }
  }
  m.elec = {}; m.pend = [];
  avanzarPrevias(E);
}

// ---------- Bazas ----------
function nuevaBaza(E, abre) {
  const m = E.mano;
  if (!m.activos[abre]) abre = ordenDesde(E, abre, (s) => m.activos[s])[0];
  m.bazas.push({ abre, jugadas: [], ganador: undefined });
  m.turno = abre;
}
const bazaActual = (m) => m.bazas[m.bazas.length - 1];
const jugoEnBaza = (b, s) => b.jugadas.some((j) => j.s === s);
const ladosVivos = (E) => new Set(ordenDesde(E, 0, (s) => E.mano.activos[s]).map((s) => E.mano.bandos[s]));
function ladoDeLaMano(E) { const m = E.mano; return m.bandos[ordenDesde(E, m.mano, (s) => m.activos[s])[0]]; }

function siguienteTurno(E) {
  const m = E.mano, b = bazaActual(m);
  const faltan = ordenDesde(E, b.abre, (s) => m.activos[s] && !jugoEnBaza(b, s));
  m.turno = faltan.length ? faltan[0] : null;
  return m.turno;
}

function resolverBaza(E) {
  const m = E.mano, b = bazaActual(m);
  const validas = b.jugadas.filter((j) => m.activos[j.s]);
  const f = (j) => (j.tapada ? -100 : fuerza(m, j.c));
  const max = Math.max(...validas.map(f));
  const top = validas.filter((j) => f(j) === max);
  const lados = new Set(top.map((j) => m.bandos[j.s]));
  b.ganador = lados.size === 1 ? top[0].s : null;
  logar(E, { k: "baza", n: m.bazas.length, g: b.ganador });
}

/** Resultado de las bazas: lado ganador, o undefined si aún no está decidido. */
function ganadorPorBazas(E, res, completo) {
  const m = E.mano;
  if (m.reglas.includes(3)) {
    if (!completo) return undefined;
    for (let i = 2; i >= 0; i--) if (res[i] != null) return res[i];
    return ladoDeLaMano(E);
  }
  const cuenta = {};
  for (const r of res) if (r != null) { cuenta[r] = (cuenta[r] || 0) + 1; if (cuenta[r] >= 2) return r; }
  if (!completo) return undefined;
  const primera = res.find((r) => r != null);
  return primera != null ? primera : ladoDeLaMano(E);
}
function resultadosEfectivos(E) {
  const m = E.mano;
  return m.bazas.filter((b) => b.ganador !== undefined).map((b) => (b.ganador != null && m.activos[b.ganador] ? m.bandos[b.ganador] : null));
}
function decidido(E) {
  const m = E.mano, res = resultadosEfectivos(E);
  if (res.length >= 3) return ganadorPorBazas(E, res.slice(0, 3), true);
  if (m.reglas.includes(3)) return undefined;
  const opciones = [...ladosVivos(E), null];
  const faltan = 3 - res.length;
  let unico;
  const probar = (acc) => {
    if (acc.length === faltan) {
      const g = ganadorPorBazas(E, [...res, ...acc], true);
      if (unico === undefined) unico = g; else if (unico !== g) unico = "x";
      return;
    }
    for (const o of opciones) { probar([...acc, o]); if (unico === "x") return; }
  };
  const ya = ganadorPorBazas(E, res, false);
  if (ya !== undefined) return ya;
  probar([]);
  return unico === "x" ? undefined : unico;
}

function trasBaza(E) {
  const m = E.mano;
  resolverBaza(E);
  const g = decidido(E);
  if (g !== undefined) return finMano(E, "bazas", g);
  const b = bazaActual(m);
  nuevaBaza(E, b.ganador != null ? b.ganador : b.abre);
}

function retirarLado(E, lado) {
  const m = E.mano;
  for (let s = 0; s < E.n; s++) if (m.bandos[s] === lado && m.activos[s]) { m.activos[s] = false; logar(E, { k: "sale", s }); }
}

// ---------- Acciones posibles ----------
const SIMULTANEAS = { napa: "descartar", cambalache: "pasar", aire: "aire", aireGallo: "aire", caceria: "caceria" };

function maxNivel(m) { return m.reglas.includes(11) ? 3 : 4; }
function puedeEnvido(E, s) {
  const m = E.mano;
  return m.bazas.length === 1 && !jugoEnBaza(m.bazas[0], s) && m.envido === null && !m.flor.length && m.activos[s];
}
function puedeFlor(E, s) {
  const m = E.mano;
  return m.bazas.length === 1 && !jugoEnBaza(m.bazas[0], s) && !m.flor.includes(s) && (!m.envido || m.envido.estado !== "hecho") && m.activos[s];
}
function companeros(E, s) {
  const m = E.mano;
  if (m.caceria && E.n === 4 && E.equipos[s] === m.caceria.gallo) return [];
  if (E.n === 3 && !(m.caceria && m.bandos[s] === 1)) return [];
  if (E.n === 2) return [];
  return ordenDesde(E, 0, (x) => x !== s && m.bandos[x] === m.bandos[s] && m.activos[x]);
}
const enJuego = (m) => ["juego", "ciegasCantos", "ciegasCartas"].includes(m.fase);

/** Lista de acciones que puede hacer el asiento `s` ahora. */
export function accionesPosibles(E, s) {
  const m = E.mano, A = [];
  if (E.fase === "fin" || s == null || s < 0) return A;
  if (E.fase === "finMano") return [{ t: "seguir" }, { t: "reaccion", opciones: Object.keys(REACCIONES) }];

  // Fases simultáneas
  const sim = SIMULTANEAS[m.fase];
  if (sim && m.pend.includes(s) && !(s in m.elec)) {
    if (sim === "caceria") A.push({ t: "caceria", v: true }, { t: "caceria", v: false });
    else for (const c of m.manos[s]) A.push({ t: sim, c });
  }
  if (m.fase === "ciegasCartas" && m.activos[s] && !(s in m.ciegas.elec)) for (const c of m.manos[s]) A.push({ t: "jugar", c });

  const top = m.pila[m.pila.length - 1];
  if (top && top.cola[0] === s) {
    if (top.t === "grito") {
      A.push({ t: "quiero" });
      if (!m.reglas.includes(11)) A.push({ t: "no_quiero" });
      if (top.nivel < maxNivel(m)) A.push({ t: "subir" });
      if (puedeEnvido(E, s)) A.push({ t: "envido" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
    } else if (top.t === "envido") {
      A.push({ t: "quiero" }, { t: "no_quiero" });
      if (top.nivel === 1) A.push({ t: "subir" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
    } else if (top.t === "declarar") {
      const real = puntosEnvido(m.iniciales[s], m.piezas);
      A.push({ t: "declarar", v: real, real: true });
      if (!m.reglas.includes(5)) A.push({ t: "declarar", opciones: Array.from({ length: 38 }, (_, i) => i) });
      if (m.envido.decl.some((d) => d.v != null)) A.push({ t: "son_buenas" });
    }
  } else if (!top && enJuego(m) && m.turno === s && m.activos[s]) {
    const t = m.truco;
    const puedeGritar = t.nivel < maxNivel(m) && (t.nivel === 0 || (t.aceptantes || []).includes(s));
    if (m.fase === "ciegasCantos") {
      if (puedeEnvido(E, s)) A.push({ t: "envido" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
      if (puedeGritar) A.push({ t: "gritar" });
      A.push({ t: "listo" });
    } else if (m.fase === "juego") {
      if (puedeEnvido(E, s)) A.push({ t: "envido" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
      if (puedeGritar) A.push({ t: "gritar" });
      const primera = m.bazas.length === 1;
      for (const c of m.manos[s]) {
        A.push({ t: "jugar", c });
        if (!primera && !m.aire[s].includes(c)) A.push({ t: "jugar", c, tapada: true });
      }
    }
  }

  // Señas, acusaciones y reacciones
  if (enJuego(m) && m.activos[s]) {
    if (companeros(E, s).length) A.push({ t: "sena", opciones: Object.keys(SENAS) });
    for (const x of m.senas) if (!x.acusada && m.bandos[x.de] !== m.bandos[s]) A.push({ t: "acusar", sena: x.id, opciones: Object.keys(SENAS) });
  }
  A.push({ t: "reaccion", opciones: Object.keys(REACCIONES) });
  return A;
}

function permitida(A, a) {
  return A.some((x) => {
    if (x.t !== a.t) return false;
    if (x.opciones) return x.opciones.includes(a.v) && (x.sena === undefined || x.sena === a.sena);
    return (x.c ?? null) === (a.c ?? null) && !!x.tapada === !!a.tapada && (x.v ?? null) === (a.v ?? null);
  });
}

/** Quién tiene que hacer algo para que la partida avance (no cuenta reacciones ni señas). */
export function esperandoA(E) {
  if (E.fase === "fin") return [];
  if (E.fase === "finMano") return [];
  const m = E.mano;
  if (SIMULTANEAS[m.fase]) return m.pend.filter((s) => !(s in m.elec));
  if (m.fase === "ciegasCartas") return ordenDesde(E, 0, (s) => m.activos[s] && !(s in m.ciegas.elec));
  const top = m.pila[m.pila.length - 1];
  if (top) return [top.cola[0]];
  return m.turno != null ? [m.turno] : [];
}

// ---------- Aplicar una acción ----------
export function aplicar(E0, s, a) {
  const E = structuredClone(E0);
  if (!a || typeof a.t !== "string") throw new Error("Acción vacía");
  if (!permitida(accionesPosibles(E, s), a)) throw new Error("Ahora no puedes hacer eso");
  ejecutar(E, s, a);
  return E;
}

function ejecutar(E, s, a) {
  const m = E.mano;
  switch (a.t) {
    case "seguir": return empezarMano(E);
    case "reaccion":
      logar(E, { k: "reaccion", s, v: a.v });
      if (m.reglas.includes(5) && E.fase === "mano" && !m.resultado) { m.muda.push(s); logar(E, { k: "hablo", s }); }
      return;
    case "sena": {
      const id = m.senas.length + 1;
      m.senas.push({ id, de: s, v: a.v, acusada: null });
      logar(E, { k: "sena", s, id });
      logar(E, { k: "senaVista", s, id, v: a.v, para: [s, ...companeros(E, s)] });
      return;
    }
    case "acusar": {
      const x = m.senas.find((y) => y.id === a.sena);
      x.acusada = { por: s, v: a.v };
      logar(E, { k: "acusa", s, de: x.de, v: a.v });
      return;
    }
    case "descartar": case "pasar": case "aire": case "caceria":
      m.elec[s] = a.t === "caceria" ? a.v : a.c;
      if (a.t === "caceria" && !a.v) { // un "no" basta para que no haya cacería
        for (const x of m.pend) if (!(x in m.elec)) m.elec[x] = false;
      }
      if (m.pend.every((x) => x in m.elec)) cerrarPrevia(E);
      return;
    case "listo": {
      m.ciegas.listos.push(s);
      logar(E, { k: "listo", s });
      const faltan = ordenDesde(E, m.mano, (x) => m.activos[x] && !m.ciegas.listos.includes(x));
      if (faltan.length) m.turno = faltan[0];
      else { m.fase = "ciegasCartas"; m.ciegas.elec = {}; m.turno = null; }
      return;
    }
    case "jugar": {
      if (m.fase === "ciegasCartas") {
        m.ciegas.elec[s] = a.c;
        const faltan = ordenDesde(E, 0, (x) => m.activos[x] && !(x in m.ciegas.elec));
        if (!faltan.length) {
          const b = bazaActual(m);
          for (const x of ordenDesde(E, b.abre, (y) => m.activos[y])) {
            const c = m.ciegas.elec[x];
            m.manos[x] = m.manos[x].filter((y) => y !== c);
            m.aire[x] = m.aire[x].filter((y) => y !== c);
            b.jugadas.push({ s: x, c, tapada: false });
          }
          logar(E, { k: "ciegasVolteo" });
          m.fase = "juego";
          trasBaza(E);
        }
        return;
      }
      const b = bazaActual(m);
      m.manos[s] = m.manos[s].filter((y) => y !== a.c);
      m.aire[s] = m.aire[s].filter((y) => y !== a.c);
      b.jugadas.push({ s, c: a.c, tapada: !!a.tapada });
      logar(E, { k: "juega", s, c: a.tapada ? null : a.c, tapada: !!a.tapada });
      if (a.tapada) logar(E, { k: "juegaTapadaPropia", s, c: a.c, para: [s] });
      if (siguienteTurno(E) === null) trasBaza(E);
      return;
    }
    case "gritar": {
      const nivel = m.truco.nivel + 1;
      m.pila.push({ t: "grito", nivel, de: s, previo: valorNivel(m, nivel - 1), cola: ordenDesde(E, sig(E, s), (x) => m.activos[x] && m.bandos[x] !== m.bandos[s]), no: [] });
      logar(E, { k: "grito", s, nivel });
      return;
    }
    case "envido": {
      m.envido = { estado: "cantando", nivel: 1, de: s, en: [ladoEnvido(E, s)], fuera: [], regalos: [], decl: [] };
      m.pila.push(frameEnvido(E, s, 1));
      logar(E, { k: "envido", s, nivel: 1 });
      return;
    }
    case "flor": {
      m.flor.push(s);
      logar(E, { k: "flor", s });
      if (m.envido && m.envido.estado !== "hecho") {
        m.envido.estado = "anulado";
        while (m.pila.length && m.pila[m.pila.length - 1].t !== "grito") m.pila.pop();
        logar(E, { k: "envidoAnulado" });
      }
      return;
    }
    case "quiero": case "no_quiero": case "subir":
      return responder(E, s, a.t);
    case "declarar": case "son_buenas": {
      const top = m.pila[m.pila.length - 1];
      top.cola.shift();
      const v = a.t === "declarar" ? a.v : null;
      m.envido.decl.push({ s, v });
      const mostrar = m.reglas.includes(5) && v != null; // en mano muda los puntos se enseñan con las cartas
      logar(E, { k: "declara", s, v, cartas: mostrar ? m.iniciales[s] : undefined });
      if (!top.cola.length) { m.pila.pop(); m.envido.estado = "hecho"; logar(E, { k: "envidoHecho" }); }
      return;
    }
  }
  throw new Error("Acción desconocida");
}

function frameEnvido(E, s, nivel) {
  const m = E.mano, mio = ladoEnvido(E, s);
  return { t: "envido", nivel, de: s, cola: ordenDesde(E, sig(E, s), (x) => m.activos[x] && ladoEnvido(E, x) !== mio && !m.envido.fuera.includes(ladoEnvido(E, x))) };
}

function responder(E, s, r) {
  const m = E.mano, f = m.pila[m.pila.length - 1];
  const lado = f.t === "grito" ? m.bandos[s] : ladoEnvido(E, s);
  const ladoDe = (x) => (f.t === "grito" ? m.bandos[x] : ladoEnvido(E, x));
  f.cola.shift();
  const quitarCompaneros = () => { f.cola = f.cola.filter((x) => ladoDe(x) !== lado); };

  if (f.t === "grito") {
    if (r === "quiero") { quitarCompaneros(); logar(E, { k: "quiero", s }); }
    else if (r === "no_quiero") {
      logar(E, { k: "noQuiero", s });
      if (!f.cola.some((x) => ladoDe(x) === lado)) {
        retirarLado(E, lado);
        m.regalos.push({ a: f.de, pts: f.previo, nivel: f.nivel, lado });
      }
    } else if (r === "subir") {
      const nivel = f.nivel + 1;
      m.pila.pop();
      logar(E, { k: "grito", s, nivel });
      m.pila.push({ t: "grito", nivel, de: s, previo: valorNivel(m, f.nivel), cola: ordenDesde(E, sig(E, s), (x) => m.activos[x] && m.bandos[x] !== m.bandos[s]), no: [] });
      return;
    }
    if (!f.cola.length) {
      m.pila.pop();
      if (ladosVivos(E).size <= 1) return finMano(E, "retiro", [...ladosVivos(E)][0]);
      m.truco = { nivel: f.nivel, gritador: f.de, aceptantes: ordenDesde(E, 0, (x) => m.activos[x] && m.bandos[x] !== m.bandos[f.de]) };
      // Si alguien se fue, sus bazas ganadas pasan a pardas: puede que la mano ya esté decidida
      if (m.fase === "juego" && m.bazas.some((b) => b.ganador !== undefined)) {
        const g = decidido(E);
        if (g !== undefined) return finMano(E, "bazas", g);
      }
    }
    if (m.turno != null && !m.activos[m.turno] && enJuego(m)) {
      if (m.fase === "ciegasCantos") {
        const faltan = ordenDesde(E, m.turno, (x) => m.activos[x] && !m.ciegas.listos.includes(x));
        m.turno = faltan[0] ?? null;
        if (m.turno == null) { m.fase = "ciegasCartas"; m.ciegas.elec = {}; }
      } else if (siguienteTurno(E) === null) trasBaza(E);
    } else if (m.fase === "juego" && !m.pila.length) {
      // Quien se fue pudo dejar la baza completa entre los que siguen
      const b = bazaActual(m);
      if (b && b.ganador === undefined && siguienteTurno(E) === null) trasBaza(E);
    }
    return;
  }

  // Envido
  const env = m.envido;
  const regalo = (f.nivel === 1 ? 1 : 2) * m.mult;
  if (r === "quiero") { quitarCompaneros(); if (!env.en.includes(lado)) env.en.push(lado); logar(E, { k: "quiero", s, envido: true }); }
  else if (r === "no_quiero") {
    logar(E, { k: "noQuiero", s, envido: true });
    if (!f.cola.some((x) => ladoDe(x) === lado)) { env.fuera.push(lado); env.regalos.push({ a: f.de, pts: regalo }); }
  } else if (r === "subir") {
    env.nivel = 2; env.de = s; env.en = [lado];
    m.pila.pop();
    m.pila.push(frameEnvido(E, s, 2));
    logar(E, { k: "envido", s, nivel: 2 });
    return;
  }
  if (!f.cola.length) {
    m.pila.pop();
    if (env.en.length >= 2) {
      const lados = env.en;
      m.pila.push({ t: "declarar", cola: ordenDesde(E, m.mano, (x) => lados.includes(ladoEnvido(E, x))) });
      env.estado = "declarando";
    } else { env.estado = "hecho"; logar(E, { k: "envidoHecho" }); }
  }
}

// ---------- Fin de la mano y puntos ----------
function distMano(E, s) { return (s - E.mano.mano + E.n) % E.n; }

function finMano(E, motivo, ladoGanador) {
  const m = E.mano;
  m.pila = [];
  m.fase = "fin"; m.turno = null;
  const items = [], mostrar = {};
  const mult = m.mult;
  const rivalesDe = (s) => ordenDesde(E, 0, (x) => E.equipos[x] !== E.equipos[s]);

  // 1. Flor
  if (m.flor.length) {
    const reales = m.flor.filter((s) => puntosFlor(m.iniciales[s], m.piezas) != null);
    const falsas = m.flor.filter((s) => !reales.includes(s));
    for (const s of m.flor) mostrar[s] = m.iniciales[s];
    if (reales.length) {
      const g = [...reales].sort((a, b) => puntosFlor(m.iniciales[b], m.piezas) - puntosFlor(m.iniciales[a], m.piezas) || distMano(E, a) - distMano(E, b))[0];
      const pts = 3 * mult * reales.length;
      items.push({ tipo: "flor", s: g, pts, texto: reales.length > 1 ? `Contraflor (${reales.length} flores)` : "Flor" });
    }
    for (const s of falsas) for (const r of rivalesDe(s)) items.push({ tipo: "florFalsa", s: r, pts: 3 * mult, texto: "Flor falsa", de: s });
  }

  // 2. Envido
  const env = m.envido;
  if (env && env.estado !== "anulado") {
    for (const g of env.regalos) items.push({ tipo: "envidoNo", s: g.a, pts: g.pts, texto: "No quiero al envido" });
    const dicen = env.decl.filter((d) => d.v != null).sort((a, b) => b.v - a.v || distMano(E, a.s) - distMano(E, b.s));
    let ganador = null;
    for (const d of dicen) {
      mostrar[d.s] = m.iniciales[d.s];
      const real = puntosEnvido(m.iniciales[d.s], m.piezas);
      if (real === d.v) { ganador = d; break; }
      items.push({ tipo: "mentira", s: d.s, pts: 0, texto: `Mintió en el envido (dijo ${d.v}, tenía ${real})` });
    }
    if (ganador) items.push({ tipo: "envido", s: ganador.s, pts: (env.nivel === 1 ? 2 : 5) * mult, texto: `${env.nivel === 1 ? "Envido" : "Real envido"} con ${ganador.v}` });
  }

  // 3. La mano (gritos y bazas)
  const cac = m.caceria;
  const esGallo = (s) => cac && E.equipos[s] === cac.gallo;
  const factor = (s) => (esGallo(s) && ladoGanador === m.bandos[s] ? 2 : 1);
  for (const g of m.regalos) {
    const pts = g.pts === "partido" ? 0 : g.pts;
    items.push({ tipo: "regalo", s: g.a, pts: pts * factor(g.a), texto: `No quiero al ${GRITOS[g.nivel].toLowerCase()}` + (factor(g.a) > 1 ? " (Gallo ×2)" : "") });
  }
  let cobra = null;
  if (motivo === "bazas") {
    const miembros = ordenDesde(E, 0, (s) => m.bandos[s] === ladoGanador && m.activos[s]);
    if (miembros.length === 1) cobra = miembros[0];
    else {
      // Cacería a tres: cobra el cazador que ganó más bazas (si empatan, el que ganó primero)
      const gan = m.bazas.map((b) => b.ganador).filter((g) => g != null && miembros.includes(g));
      const cuenta = (s) => gan.filter((g) => g === s).length;
      cobra = [...miembros].sort((a, b) => cuenta(b) - cuenta(a) || (gan.indexOf(a) < 0 ? 9 : gan.indexOf(a)) - (gan.indexOf(b) < 0 ? 9 : gan.indexOf(b)) || distMano(E, a) - distMano(E, b))[0];
    }
    const valor = valorNivel(m, m.truco.nivel);
    if (valor === "partido") items.push({ tipo: "partido", s: cobra, pts: 0, texto: "¡Vale partido!" });
    else items.push({ tipo: "mano", s: cobra, pts: valor * factor(cobra), texto: (m.truco.nivel ? GRITOS[m.truco.nivel] : "La mano") + (factor(cobra) > 1 ? " (Gallo ×2)" : "") });
  }

  // 4. Señas y mano muda
  for (const x of m.senas) if (x.acusada) {
    mostrar[x.de] = m.iniciales[x.de];
    const acierta = x.acusada.v === x.v;
    items.push({ tipo: "sena", s: acierta ? x.acusada.por : x.de, pts: 1, texto: acierta ? `Seña cazada (${SENAS[x.v]})` : "Acusación falsa" });
  }
  for (const s of m.muda) for (const r of rivalesDe(s)) items.push({ tipo: "muda", s: r, pts: 1, texto: "Habló en la mano muda", de: s });

  // Anotar en orden; el primero que llega a la meta gana ahí mismo
  for (const it of items) {
    if (E.ganador != null) { it.sinContar = true; continue; }
    it.equipo = E.equipos[it.s];
    if (it.tipo === "partido") { E.ganador = it.equipo; continue; }
    E.marcador[it.equipo] += it.pts;
    if (E.marcador[it.equipo] >= E.meta) E.ganador = it.equipo;
  }
  m.resultado = { motivo, lado: ladoGanador, cobra, items, mostrar, marcador: [...E.marcador] };
  E.historial.push({ num: m.num, vira: m.vira, reglas: m.reglas, cobra, puntos: items.filter((i) => !i.sinContar && i.pts).map((i) => [i.equipo, i.pts]) });
  if (E.historial.length > 60) E.historial.shift();
  logar(E, { k: "finMano", cobra });
  E.fase = E.ganador != null ? "fin" : "finMano";
}

// ---------- Lo que ve cada uno ----------
export function vista(E, s = -1) {
  const m = E.mano, fin = m.fase === "fin";
  const top = m.pila[m.pila.length - 1];
  const yo = s >= 0 && s < E.n ? s : -1;
  const mios = yo >= 0 ? [yo, ...companeros(E, yo)] : [];
  return {
    n: E.n, meta: E.meta, rapida: E.rapida, equipos: E.equipos, marcador: E.marcador, rep: E.rep, numMano: E.numMano,
    fase: E.fase, ganador: E.ganador, umbralCaceria: E.umbralCaceria, distNapa: E.distNapa, gallo: gallo(E),
    historial: E.historial.slice(-12),
    mano: {
      mano: m.mano, vira: m.vira, virasExtra: m.virasExtra, reglas: m.reglas, piezas: m.piezas, mult: m.mult,
      fase: m.fase, turno: m.turno, activos: m.activos, bandos: m.bandos, napa: m.napa,
      cartasEn: m.manos.map((h) => h.length), aire: m.aire, caceria: m.caceria,
      pend: SIMULTANEAS[m.fase] ? m.pend.map((x) => ({ s: x, listo: x in m.elec })) : m.fase === "ciegasCartas" ? ordenDesde(E, 0, (x) => m.activos[x]).map((x) => ({ s: x, listo: x in m.ciegas.elec })) : [],
      bazas: m.bazas.map((b) => ({ abre: b.abre, ganador: b.ganador, jugadas: b.jugadas.map((j) => ({ s: j.s, c: j.tapada && j.s !== yo ? null : j.c, tapada: j.tapada, fuera: !m.activos[j.s] })) })),
      truco: { nivel: m.truco.nivel, valor: valorNivel(m, m.truco.nivel), gritador: m.truco.gritador, aceptantes: m.truco.aceptantes },
      envido: m.envido && { estado: m.envido.estado, nivel: m.envido.nivel, de: m.envido.de, decl: m.envido.decl, fuera: m.envido.fuera },
      flor: m.flor,
      pila: top ? { t: top.t, nivel: top.nivel, de: top.de, espera: top.cola[0], cola: top.cola } : null,
      esperando: esperandoA(E),
      senas: m.senas.map((x) => ({ id: x.id, de: x.de, acusada: x.acusada, v: mios.includes(x.de) || fin ? x.v : null })),
      log: m.log.filter((l) => !l.para || l.para.includes(yo)).slice(-40),
      resultado: m.resultado,
    },
    yo: yo >= 0 ? {
      asiento: yo, cartas: m.manos[yo], acciones: accionesPosibles(E, yo),
      envido: puntosEnvido((m.iniciales || m.manos)[yo].slice(0, 4), m.piezas),
      flor: m.iniciales ? puntosFlor(m.iniciales[yo], m.piezas) : null,
      eleccion: SIMULTANEAS[m.fase] ? m.elec[yo] ?? null : m.fase === "ciegasCartas" ? m.ciegas.elec[yo] ?? null : null,
      companeros: companeros(E, yo),
    } : null,
  };
}

// ---------- Bot ----------
/** Elige una acción razonable para el asiento `s` (para bots y para jugadores ausentes). */
export function bot(E, s, rnd = Math.random) {
  const m = E.mano;
  const A = accionesPosibles(E, s).filter((a) => !["reaccion", "sena", "acusar"].includes(a.t));
  if (!A.length) return null;
  const tiene = (t) => A.find((a) => a.t === t);
  if (tiene("seguir")) return { t: "seguir" };
  const f = (c) => fuerza(m, c);
  const mano = [...m.manos[s]].sort((a, b) => f(a) - f(b));
  const fuerzaMano = mano.reduce((t, c) => t + Math.max(0, f(c) + (m.reglas.includes(6) ? 17 : 0)), 0) / Math.max(1, mano.length);
  const env = m.iniciales ? puntosEnvido(m.iniciales[s], m.piezas) : 0;

  if (tiene("descartar")) return { t: "descartar", c: mano[0] };
  if (tiene("pasar")) return { t: "pasar", c: mano[0] };
  if (tiene("aire")) return { t: "aire", c: mano[0] };
  if (tiene("caceria")) return { t: "caceria", v: fuerzaMano > 9 || rnd() < 0.5 };

  if (tiene("son_buenas")) return rnd() < 0.08 && env < 25 ? { t: "son_buenas" } : { t: "declarar", v: env };
  const top = m.pila[m.pila.length - 1];
  if (top && top.t === "envido") {
    if (tiene("flor") && m.iniciales && puntosFlor(m.iniciales[s], m.piezas) != null) return { t: "flor" };
    if (tiene("subir") && env >= 31) return { t: "subir" };
    return env >= (top.nivel === 1 ? 26 : 29) || !tiene("no_quiero") ? { t: "quiero" } : { t: "no_quiero" };
  }
  if (top && top.t === "grito") {
    if (tiene("flor") && m.iniciales && puntosFlor(m.iniciales[s], m.piezas) != null) return { t: "flor" };
    if (tiene("envido") && env >= 28) return { t: "envido" };
    const umbral = 8 + top.nivel * 1.2;
    if (tiene("subir") && fuerzaMano > umbral + 3 && rnd() < 0.5) return { t: "subir" };
    if (fuerzaMano >= umbral || !tiene("no_quiero") || rnd() < 0.15) return { t: "quiero" };
    return { t: "no_quiero" };
  }
  if (tiene("flor") && m.iniciales && puntosFlor(m.iniciales[s], m.piezas) != null) return { t: "flor" };
  if (tiene("envido") && (env >= 29 || (env >= 24 && rnd() < 0.3))) return { t: "envido" };
  if (tiene("gritar") && (fuerzaMano > 11 || rnd() < 0.07)) return { t: "gritar" };
  if (tiene("listo")) return { t: "listo" };

  const jugables = A.filter((a) => a.t === "jugar" && !a.tapada);
  if (!jugables.length) return A[0];
  if (m.fase === "ciegasCartas") return { t: "jugar", c: mano[Math.floor(mano.length / 2)] };
  const b = bazaActual(m);
  const rivales = b.jugadas.filter((j) => m.activos[j.s] && m.bandos[j.s] !== m.bandos[s] && !j.tapada);
  const companeroGana = b.jugadas.some((j) => m.activos[j.s] && m.bandos[j.s] === m.bandos[s] && !j.tapada && rivales.every((r) => f(j.c) > f(r.c)));
  const mejorRival = rivales.length ? Math.max(...rivales.map((j) => f(j.c))) : -Infinity;
  const aire = m.aire[s];
  if (aire.length && mano.length <= aire.length + 0) return { t: "jugar", c: aire[0] };
  if (companeroGana) return { t: "jugar", c: mano[0] };
  const ganadoras = mano.filter((c) => f(c) > mejorRival);
  if (!rivales.length) return { t: "jugar", c: mano.length > 1 ? mano[mano.length - 1 - (rnd() < 0.5 ? 1 : 0)] ?? mano[0] : mano[0] };
  if (ganadoras.length) return { t: "jugar", c: ganadoras[0] };
  return { t: "jugar", c: mano[0] };
}

/** Descripción corta de una carta: "1 de espadas", "perico". */
export function nombreCarta(c, pz) {
  if (!c) return "carta tapada";
  const base = `${num(c)} de ${PALOS[palo(c)]}`;
  if (pz && c === pz.perico) return `${base} (perico)`;
  if (pz && c === pz.perica) return `${base} (perica)`;
  return base;
}
