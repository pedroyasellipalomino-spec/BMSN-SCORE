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
  4: { nombre: "Mano a ciegas", corto: "Nadie ve sus cartas: las tres bazas se juegan a ciegas" },
  5: { nombre: "Mano muda", corto: "Prohibido hablar: no se pueden mandar mensajes" },
  6: { nombre: "Mundo al revés", corto: "Los cuatros mandan y el perico es la más débil" },
  7: { nombre: "Cambalache", corto: "Cada uno le pasa una carta al siguiente" },
  10: { nombre: "Doble vira", corto: "Se juega con las reglas de dos viras más" },
  11: { nombre: "Caballo desbocado", corto: "Nadie puede decir no quiero: ni a los gritos ni al envido" },
  12: { nombre: "Mano del Rey", corto: "La mano arranca valiendo truco" },
};
export const GRITOS = ["", "Truco", "Retruco", "Vale nueve", "Vale partido"];
/** En el truco clásico el último grito se llama "vale juego". */
export const nombreGrito = (E, nivel) => (nivel === 4 && E?.clasico ? "Vale juego" : GRITOS[nivel]);

/** Modo Loco 🌶️: cada mano gira la ruleta y sale una de estas reglas. */
export const RULETA = {
  atraco: { nombre: "El Atraco", emoji: "🦹", corto: "Antes de jugar, cada uno le roba sin verla una carta al de su derecha." },
  bolsillo: { nombre: "Bolsillo roto", emoji: "👖", corto: "Cada uno enseña su peor carta a toda la mesa." },
  vecino: { nombre: "Mano del vecino", emoji: "🔄", corto: "Todos juegan con las cartas del de su izquierda." },
  pieza: { nombre: "Pieza robada", emoji: "🦜", corto: "Quien tenga el perico se lo da al último del marcador (y recibe una carta suya)." },
  todo: { nombre: "Todo o nada", emoji: "💣", corto: "La mano arranca en vale nueve y quien la pierde baja 3 puntos." },
  truco: { nombre: "Truco obligatorio", emoji: "📢", corto: "El primero en jugar tiene que gritar truco sí o sí." },
  reves: { nombre: "Puntos al revés", emoji: "🙃", corto: "Quien pierde la mano suma lo que vale y quien gana no suma nada. No hay vale partido." },
  envido27: { nombre: "Envido loco", emoji: "🎯", corto: "En el envido gana el que diga los puntos más cercanos a 27." },
  rusa: { nombre: "Ruleta rusa", emoji: "💀", corto: "Una carta secreta de la baraja es la más fuerte de todas. Nadie sabe cuál hasta que sale." },
  inversa: { nombre: "Ronda a la inversa", emoji: "↩️", corto: "Se juega en sentido contrario y es mano el que reparte." },
  bomba: { nombre: "La Bomba", emoji: "🧨", corto: "Si en una baza salen dos cartas del mismo número, explota: nadie la gana y esos dos pierden 1 punto." },
  comodin: { nombre: "Comodín del Caos", emoji: "🃏", corto: "Alguien recibe en secreto un poder para anular una vez la carta de otro." },
  robin: { nombre: "Robin Hood", emoji: "🏹", corto: "El primero del marcador le regala 2 puntos al último." },
  duelo: { nombre: "Duelo", emoji: "⚔️", corto: "Los dos primeros del marcador juegan solos esta mano. El otro apuesta quién gana (+1 si acierta)." },
  napaTodos: { nombre: "Ñapa para todos", emoji: "🎁", corto: "Todos reciben 4 cartas y botan una, que queda boca arriba en la mesa." },
};
/** Extras del modo Loco */
export const EXTRAS_LOCO = {
  golpe: { nombre: "Golpe de Estado", emoji: "👑", corto: "Quien gane una mano habiendo ganado una baza con un 4 puede cambiar su marcador por el de otro." },
  voto: { nombre: "Votación picante", emoji: "🗳️", corto: "Una vez por partida, la mesa puede votar repetir la última ruleta en la mano siguiente." },
};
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
  if (m.rusa && c === m.rusa) return 50; // Ruleta rusa: la carta secreta gana a todas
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

// ---------- Partida ----------
/**
 * @param {{n:number, meta?:number, rapida?:boolean, semilla?:number, napaInicial?:number[], reparte?:number}} op
 */
export function nuevaPartida(op) {
  const n = op.n;
  if (![2, 3, 4].includes(n)) throw new Error("Zaperoco se juega de 2, 3 o 4");
  // Truco venezolano clásico: sin reglas de la vira, sin Gallo ni Cacería, sin Ñapa, con "irse al mazo"
  const clasico = !!op.clasico;
  if (clasico && ![2, 4].includes(n)) throw new Error("El truco clásico se juega de 2 o de 4 (parejas)");
  const loco = !clasico && !!op.loco, rapida = !clasico && !loco && !!op.rapida;
  const E = {
    v: 1, n, rapida, loco, clasico,
    meta: op.meta || (clasico ? 24 : loco ? 48 : rapida ? 15 : 24),
    umbralCaceria: clasico ? 9999 : loco ? 32 : rapida ? 10 : 16,
    distNapa: clasico ? 9999 : loco ? 15 : rapida ? 6 : 10,
    votoUsado: false, voto: null, golpe: null, repetirRuleta: null,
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

// Ronda a la inversa (modo Loco): el orden de juego va al revés
const dir = (E) => (E.mano?.inversa ? -1 : 1);
const sig = (E, s) => (s + dir(E) + E.n) % E.n;
function ordenDesde(E, desde, filtro = () => true) {
  const r = [], d = dir(E);
  for (let i = 0; i < E.n; i++) { const s = (((desde + d * i) % E.n) + E.n) % E.n; if (filtro(s)) r.push(s); }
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

function elegirRuleta(E, reglas) {
  if (E.repetirRuleta) { const r = E.repetirRuleta; E.repetirRuleta = null; return r; }
  const prev = E.mano?.ruleta;
  const max = Math.max(...E.marcador), min = Math.min(...E.marcador);
  const ok = Object.keys(RULETA).filter((k) => {
    if (k === prev) return false;
    if (k === "duelo") return E.n === 3 && max > 0;
    if (k === "robin") return max > min;
    if (k === "comodin") return !reglas.includes(4);
    if (k === "truco") return !reglas.includes(12);
    return true;
  });
  return ok[Math.floor(azar(E) * ok.length)];
}
const primeroDe = (E, eq, desde) => ordenDesde(E, desde, (s) => E.equipos[s] === eq)[0];

function empezarMano(E, primera = false) {
  const n = E.n;
  if (!primera) E.rep = (E.rep + 1) % n;
  E.numMano++;
  E.fase = "mano"; E.golpe = null; E.voto = null;
  const anterior = E.mano;
  E.mano = null;
  let mazo = E.mazosForzados?.length ? E.mazosForzados.shift() : barajar(E, MAZO); // forzados: solo en pruebas
  const saca = () => mazo.shift();
  const manos = Array.from({ length: n }, () => []);
  for (let r = 0; r < 3; r++) for (const s of ordenDesde(E, (E.rep + 1) % n)) manos[s].push(saca());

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
  } else if (E.loco) {
    // Modo Loco: siempre dos viras
    while (!virasExtra.length) { const c = saca(); if (num(c) !== 10 && num(c) !== num(vira)) virasExtra.push(c); }
    reglas = [num(vira), num(virasExtra[0])].sort((a, b) => a - b);
  }
  if (E.sinReglas || E.clasico) reglas = [];

  // La ruleta del modo Loco
  E.mano = { ruleta: anterior?.ruleta }; // para no repetir la anterior
  const ruleta = E.loco && !E.sinReglas ? elegirRuleta(E, reglas) : null;
  const inversa = ruleta === "inversa";
  E.mano = { inversa };
  const mano = inversa ? E.rep : sig(E, E.rep);
  const log = [];

  // Robin Hood: el primero le regala 2 al último, antes de todo
  let robin = null;
  if (ruleta === "robin") {
    const max = Math.max(...E.marcador), min = Math.min(...E.marcador);
    const de = E.marcador.indexOf(max), a = E.marcador.indexOf(min);
    const pts = Math.min(2, E.marcador[de]);
    E.marcador[de] -= pts; E.marcador[a] += pts;
    robin = { de: primeroDe(E, de, mano), a: primeroDe(E, a, mano), pts };
  }

  // La Ñapa: 10 puntos (6 en rápida, 15 en Loco) o más por detrás del primero. Revancha: el último de la anterior.
  const max = Math.max(...E.marcador);
  const napa = Array.from({ length: n }, (_, s) => ruleta === "napaTodos" || max - E.marcador[E.equipos[s]] >= E.distNapa || (E.numMano === 1 && E.napaInicial.includes(E.equipos[s])));
  for (const s of ordenDesde(E, mano)) if (napa[s]) manos[s].push(saca());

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
    ciegas: null,
    ruleta, inversa, robin, botadas: [], bombas: [], rusa: null, comodin: null, duelo: null,
    log, resultado: null, restoMazo: mazo.length,
  };
  if (reglas.includes(12)) m.truco = { nivel: 1, gritador: null, aceptantes: ordenDesde(E, 0) };
  if (ruleta === "todo") m.truco = { nivel: 3, gritador: null, aceptantes: ordenDesde(E, 0) };
  if (ruleta === "rusa") m.rusa = MAZO[Math.floor(azar(E) * MAZO.length)];
  if (ruleta === "comodin") m.comodin = { s: Math.floor(azar(E) * n), usado: false };
  if (ruleta === "duelo") {
    const orden = ordenDesde(E, mano).sort((a, b) => E.marcador[b] - E.marcador[a]);
    m.duelo = { jugadores: [orden[0], orden[1]], apostador: orden[2], apuesta: null };
    m.activos[orden[2]] = false;
  }
  logar(E, { k: "reparte", s: E.rep, vira, virasExtra, reglas });
  if (ruleta) logar(E, { k: "ruleta", v: ruleta });
  if (robin) logar(E, { k: "robin", ...robin });

  // Fases previas, en orden: ñapa → cambalache → carta al aire → cacería → apuesta del duelo
  if (napa.some(Boolean)) m.previas.push("napa");
  if (reglas.includes(7)) m.previas.push("cambalache");
  if (reglas.includes(2)) m.previas.push("aire");
  const g = gallo(E);
  if (g !== null && E.marcador[g] >= E.umbralCaceria && ruleta !== "duelo") m.previas.push("caceria");
  if (m.duelo) m.previas.push("apuesta");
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
    else if (f === "apuesta") m.pend = [m.duelo.apostador];
    else m.pend = ordenDesde(E, m.mano, (s) => m.activos[s] || f === "napa");
    if (m.pend.length) return;
  }
  // Empieza el juego (antes, los efectos automáticos de la ruleta)
  efectosRuleta(E);
  m.iniciales = m.manos.map((h) => [...h]);
  m.fase = "juego";
  nuevaBaza(E, m.mano);
}

function efectosRuleta(E) {
  const m = E.mano, n = E.n, r = m.ruleta;
  const ciega = m.reglas.includes(4);
  aplicarRuleta(E, m, n, r, ciega);
  // Las cartas al aire siguen a quien las tenga ahora (el Atraco o el vecino las cambian de mano)
  const alAire = m.aire.flat();
  m.aire = m.manos.map((h) => h.filter((c) => alAire.includes(c)));
}
function aplicarRuleta(E, m, n, r, ciega) {
  if (r === "vecino") {
    const viejas = m.manos.map((h) => [...h]);
    // Cada uno se queda con las cartas del de su izquierda (el anterior en el orden de juego)
    for (let s = 0; s < n; s++) m.manos[s] = viejas[(s - dir(E) + n) % n];
    logar(E, { k: "vecino" });
  } else if (r === "atraco") {
    const robos = [];
    for (let s = 0; s < n; s++) {
      const v = sig(E, s), h = m.manos[v];
      robos.push([s, v, h[Math.floor(azar(E) * h.length)]]);
    }
    for (const [, v, c] of robos) m.manos[v] = m.manos[v].filter((x) => x !== c);
    for (const [s, v, c] of robos) {
      m.manos[s].push(c);
      logar(E, { k: "atraco", s, v, c: ciega ? null : c, para: [s] });
      logar(E, { k: "atracado", s: v, de: s, c: ciega ? null : c, para: [v] });
    }
    logar(E, { k: "atracoHecho" });
  } else if (r === "pieza") {
    const h = m.manos.findIndex((x) => x.includes(m.piezas.perico));
    const min = Math.min(...E.marcador);
    const a = ordenDesde(E, m.mano, (s) => E.marcador[E.equipos[s]] === min)[0];
    if (h >= 0 && a !== h && E.equipos[a] !== E.equipos[h]) {
      const vuelta = m.manos[a][Math.floor(azar(E) * m.manos[a].length)];
      m.manos[h] = m.manos[h].filter((x) => x !== m.piezas.perico).concat(vuelta);
      m.manos[a] = m.manos[a].filter((x) => x !== vuelta).concat(m.piezas.perico);
      logar(E, { k: "piezaRobada", de: h, a });
    } else logar(E, { k: "piezaNada" });
  } else if (r === "bolsillo") {
    for (let s = 0; s < n; s++) if (m.activos[s] && m.manos[s].length) {
      const peor = [...m.manos[s]].sort((x, y) => fuerza(m, x) - fuerza(m, y))[0];
      if (!m.aire[s].includes(peor)) m.aire[s].push(peor);
      logar(E, { k: "bolsillo", s, c: peor });
    }
  }
}

/** Mano a ciegas: nadie ve sus cartas (ni las propias) hasta que se juegan. */
export const aCiegas = (m) => !!m && m.reglas.includes(4) && m.fase !== "fin";

function cerrarPrevia(E) {
  const m = E.mano, f = m.fase;
  if (f === "napa") {
    for (const [s, c] of Object.entries(m.elec)) {
      m.manos[s] = m.manos[s].filter((x) => x !== c);
      if (m.ruleta === "napaTodos") { m.botadas.push({ s: +s, c }); logar(E, { k: "botada", s: +s, c }); }
      else logar(E, { k: "napa", s: +s, c: aCiegas(m) ? null : c, para: [+s] });
    }
  } else if (f === "cambalache") {
    const destino = (s) => (E.n === 4 ? (s + 2) % 4 : sig(E, s));
    const pasa = Object.entries(m.elec).map(([s, c]) => [+s, c]);
    for (const [s, c] of pasa) m.manos[s] = m.manos[s].filter((x) => x !== c);
    for (const [s, c] of pasa) { const d = destino(s); m.manos[d].push(c); logar(E, { k: "cambalache", s, d, c: aCiegas(m) ? null : c, para: [s, d] }); }
    logar(E, { k: "cambalacheHecho" });
  } else if (f === "aire") {
    for (const [s, c] of Object.entries(m.elec)) { m.aire[s].push(c); logar(E, { k: "aire", s: +s, c }); }
  } else if (f === "aireGallo") {
    for (const [s, c] of Object.entries(m.elec)) { m.aire[s].push(c); logar(E, { k: "aireGallo", s: +s, c }); }
  } else if (f === "apuesta") {
    m.duelo.apuesta = m.elec[m.duelo.apostador];
    logar(E, { k: "apuesta", s: m.duelo.apostador, v: m.duelo.apuesta });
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
  // A ciegas, cada baza: primero cantos y gritos por turno; luego todos tiran a la vez sin ver
  if (m.reglas.includes(4)) { m.fase = "ciegasCantos"; m.ciegas = { listos: [] }; }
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
  const f = (j) => (j.tapada || j.anulada ? -100 : fuerza(m, j.c));
  if (m.ruleta === "bomba") {
    // La Bomba: dos cartas del mismo número en la baza → explota, nadie la gana y esos pierden 1
    const vistas = validas.filter((j) => !j.tapada && !j.anulada);
    const repetidos = vistas.filter((j) => vistas.some((k) => k !== j && num(k.c) === num(j.c)));
    if (repetidos.length) {
      b.ganador = null; b.bomba = true;
      for (const j of repetidos) m.bombas.push(j.s);
      logar(E, { k: "bomba", n: m.bazas.length, quienes: repetidos.map((j) => j.s) });
      return;
    }
  }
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
const SIMULTANEAS = { napa: "descartar", cambalache: "pasar", aire: "aire", aireGallo: "aire", caceria: "caceria", apuesta: "apostar" };

function maxNivel(m) { return m.reglas.includes(11) || m.ruleta === "reves" ? 3 : 4; }
function puedeEnvido(E, s) {
  const m = E.mano;
  return m.bazas.length === 1 && !jugoEnBaza(m.bazas[0], s) && m.envido === null && !m.flor.length && m.activos[s];
}
function puedeFlor(E, s) {
  const m = E.mano;
  return m.bazas.length === 1 && !jugoEnBaza(m.bazas[0], s) && !m.flor.includes(s) && (!m.envido || m.envido.estado !== "hecho") && m.activos[s];
}
const enJuego = (m) => ["juego", "ciegasCantos", "ciegasCartas"].includes(m.fase);

/** Lista de acciones que puede hacer el asiento `s` ahora. */
export function accionesPosibles(E, s) {
  const m = E.mano, A = [];
  if (E.fase === "fin" || s == null || s < 0) return A;
  if (E.fase === "golpe") {
    if (E.golpe.s !== s) return [];
    return [...[...new Set(E.equipos)].filter((e) => e !== E.equipos[s]).map((e) => ({ t: "golpe", v: e })), { t: "golpe", v: -1 }];
  }
  if (E.fase === "finMano") {
    if (E.voto) return E.voto.votos[s] === undefined ? [{ t: "votar", v: true }, { t: "votar", v: false }] : [];
    const A0 = [{ t: "seguir" }, { t: "reaccion", opciones: Object.keys(REACCIONES) }];
    if (E.loco && !E.votoUsado && m.ruleta) A0.push({ t: "proponer_voto" });
    return A0;
  }

  // Fases simultáneas
  // A ciegas las cartas se eligen por posición (i), sin saber cuál es
  const ciega = aCiegas(m);
  const conCarta = (t, i, extra = {}) => (ciega ? { t, i, ...extra } : { t, c: m.manos[s][i], ...extra });
  const sim = SIMULTANEAS[m.fase];
  if (sim && m.pend.includes(s) && !(s in m.elec)) {
    if (sim === "caceria") A.push({ t: "caceria", v: true }, { t: "caceria", v: false });
    else if (sim === "apostar") m.duelo.jugadores.forEach((x) => A.push({ t: "apostar", v: x }));
    else m.manos[s].forEach((_, i) => A.push(conCarta(sim, i)));
  }
  if (m.fase === "ciegasCartas" && m.activos[s] && !(s in m.ciegas.elec)) m.manos[s].forEach((_, i) => A.push(conCarta("jugar", i)));

  const top = m.pila[m.pila.length - 1];
  if (top && top.cola[0] === s) {
    if (top.t === "grito") {
      A.push({ t: "quiero" });
      if (!m.reglas.includes(11)) A.push({ t: "no_quiero" });
      if (top.nivel < maxNivel(m)) A.push({ t: "subir" });
      if (puedeEnvido(E, s)) A.push({ t: "envido" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
    } else if (top.t === "envido") {
      A.push({ t: "quiero" });
      if (!m.reglas.includes(11)) A.push({ t: "no_quiero" });
      if (top.nivel === 1) A.push({ t: "subir" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
    } else if (top.t === "declarar") {
      // En mano muda los puntos se enseñan (no se dicen); a ciegas no sabes tus puntos
      if (m.reglas.includes(5)) A.push({ t: "ensenar" });
      else {
        if (!ciega) A.push({ t: "declarar", v: puntosEnvido(m.iniciales[s], m.piezas), real: true });
        A.push({ t: "declarar", opciones: Array.from({ length: 38 }, (_, i) => i) });
      }
      if (m.envido.decl.some((d) => d.v != null)) A.push({ t: "son_buenas" });
    }
  } else if (!top && enJuego(m) && m.turno === s && m.activos[s]) {
    const t = m.truco;
    const puedeGritar = t.nivel < maxNivel(m) && (t.nivel === 0 || (t.aceptantes || []).includes(s));
    // Truco obligatorio: el primero en jugar no puede tirar (ni pasar) sin gritar truco
    const debeGritar = m.ruleta === "truco" && t.nivel === 0 && m.bazas.length === 1 && s === m.bazas[0].abre;
    if (m.fase === "ciegasCantos") {
      if (puedeEnvido(E, s)) A.push({ t: "envido" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
      if (puedeGritar) A.push({ t: "gritar" });
      if (!debeGritar) A.push({ t: "listo" });
    } else if (m.fase === "juego") {
      if (puedeEnvido(E, s)) A.push({ t: "envido" });
      if (puedeFlor(E, s)) A.push({ t: "flor" });
      if (puedeGritar) A.push({ t: "gritar" });
      if (E.clasico) A.push({ t: "mazo" });
      const b = bazaActual(m);
      if (m.comodin && m.comodin.s === s && !m.comodin.usado) {
        for (const j of b.jugadas) if (m.activos[j.s] && m.bandos[j.s] !== m.bandos[s] && !j.tapada && !j.anulada) A.push({ t: "anular", v: j.s });
      }
      const primera = m.bazas.length === 1;
      if (!debeGritar) m.manos[s].forEach((c, i) => {
        A.push(conCarta("jugar", i));
        if (!primera && !ciega && !m.aire[s].includes(c)) A.push({ t: "jugar", c, tapada: true });
      });
    }
  }

  // Mensajes a la mesa (en la mano muda no se puede hablar)
  if (!m.reglas.includes(5)) A.push({ t: "reaccion", opciones: Object.keys(REACCIONES) });
  return A;
}

function permitida(A, a) {
  return A.some((x) => {
    if (x.t !== a.t) return false;
    if (x.opciones) return x.opciones.includes(a.v);
    return (x.c ?? null) === (a.c ?? null) && (x.i ?? null) === (a.i ?? null) && !!x.tapada === !!a.tapada && (x.v ?? null) === (a.v ?? null);
  });
}

/** Quién tiene que hacer algo para que la partida avance (no cuenta reacciones ni señas). */
export function esperandoA(E) {
  if (E.fase === "fin") return [];
  if (E.fase === "golpe") return [E.golpe.s];
  if (E.fase === "finMano") return E.voto ? ordenDesde(E, 0, (s) => E.voto.votos[s] === undefined) : [];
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
  if (a.i != null) a = { ...a, c: m.manos[s][a.i] }; // a ciegas: la carta en esa posición
  switch (a.t) {
    case "seguir": return empezarMano(E);
    case "proponer_voto":
      E.votoUsado = true;
      E.voto = { de: s, ruleta: m.ruleta, votos: { [s]: true } };
      logar(E, { k: "voto", s, v: m.ruleta });
      return cerrarVoto(E);
    case "votar":
      E.voto.votos[s] = !!a.v;
      return cerrarVoto(E);
    case "golpe": {
      if (a.v >= 0) {
        const mio = E.equipos[s];
        [E.marcador[mio], E.marcador[a.v]] = [E.marcador[a.v], E.marcador[mio]];
        m.resultado.golpe = { s, con: a.v, marcador: [...E.marcador] };
        m.resultado.marcador = [...E.marcador];
        logar(E, { k: "golpe", s, con: a.v });
      } else logar(E, { k: "golpeNo", s });
      E.golpe = null; E.fase = "finMano";
      return;
    }
    case "apostar":
      m.elec[s] = a.v;
      if (m.pend.every((x) => x in m.elec)) cerrarPrevia(E);
      return;
    case "anular": {
      const j = bazaActual(m).jugadas.find((x) => x.s === a.v);
      j.anulada = true;
      m.comodin.usado = true;
      logar(E, { k: "anular", s, d: a.v, c: j.c });
      return;
    }
    case "reaccion":
      logar(E, { k: "reaccion", s, v: a.v });
      return;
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
      const faltan = ordenDesde(E, bazaActual(m).abre, (x) => m.activos[x] && !m.ciegas.listos.includes(x));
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
            if (c === m.rusa) logar(E, { k: "rusa", s: x, c });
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
      if (!a.tapada && a.c === m.rusa) logar(E, { k: "rusa", s, c: a.c });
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
    case "mazo": {
      // Irse al mazo (truco clásico): tu lado deja la mano y los rivales cobran lo que vale ahora
      const lado = m.bandos[s];
      retirarLado(E, lado);
      const rival = ordenDesde(E, sig(E, s), (x) => m.activos[x])[0];
      m.regalos.push({ a: rival, pts: valorNivel(m, m.truco.nivel), nivel: m.truco.nivel, lado, mazo: true });
      logar(E, { k: "mazo", s });
      return finMano(E, "retiro", m.bandos[rival]);
    }
    case "declarar": case "son_buenas": case "ensenar": {
      const top = m.pila[m.pila.length - 1];
      top.cola.shift();
      const v = a.t === "ensenar" ? puntosEnvido(m.iniciales[s], m.piezas) : a.t === "declarar" ? a.v : null;
      m.envido.decl.push({ s, v });
      const mostrar = m.reglas.includes(5) && v != null; // en mano muda los puntos se enseñan con las cartas
      logar(E, { k: "declara", s, v, cartas: mostrar ? m.iniciales[s] : undefined });
      if (!top.cola.length) { m.pila.pop(); m.envido.estado = "hecho"; logar(E, { k: "envidoHecho" }); }
      return;
    }
  }
  throw new Error("Acción desconocida");
}

function cerrarVoto(E) {
  const v = E.voto, n = E.n;
  if (Object.keys(v.votos).length < n) return;
  const si = Object.values(v.votos).filter(Boolean).length;
  const pasa = si > n / 2;
  if (pasa) E.repetirRuleta = v.ruleta;
  logar(E, { k: "votoFin", si, no: n - si, pasa, v: v.ruleta });
  E.mano.resultado.voto = { pasa, si, no: n - si, ruleta: v.ruleta };
  E.voto = null;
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
function distMano(E, s) { const d = (s - E.mano.mano + E.n) % E.n; return E.mano.inversa ? (E.n - d) % E.n : d; }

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
    const orden = m.ruleta === "envido27" ? (a, b) => Math.abs(a.v - 27) - Math.abs(b.v - 27) : (a, b) => b.v - a.v;
    const dicen = env.decl.filter((d) => d.v != null).sort((a, b) => orden(a, b) || distMano(E, a.s) - distMano(E, b.s));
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
    if (g.pts === "partido") { items.push({ tipo: "partido", s: g.a, pts: 0, texto: "Se fueron al mazo con vale juego" }); continue; }
    const texto = g.mazo ? "Se fueron al mazo" : `No quiero al ${nombreGrito(E, g.nivel).toLowerCase()}`;
    items.push({ tipo: "regalo", s: g.a, pts: g.pts * factor(g.a), texto: texto + (factor(g.a) > 1 ? " (Gallo ×2)" : "") });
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
    const nombreMano = m.truco.nivel ? nombreGrito(E, m.truco.nivel) : "La mano";
    if (valor === "partido") items.push({ tipo: "partido", s: cobra, pts: 0, texto: `¡${nombreGrito(E, 4)}!` });
    else if (m.ruleta === "reves") {
      // Puntos al revés: suman los que pierden
      for (const e of new Set(E.equipos)) if (e !== E.equipos[cobra]) items.push({ tipo: "mano", s: primeroDe(E, e, m.mano), pts: valor, texto: `${nombreMano} (al revés: suma el que pierde)` });
    } else items.push({ tipo: "mano", s: cobra, pts: valor * factor(cobra), texto: nombreMano + (factor(cobra) > 1 ? " (Gallo ×2)" : "") });
  }

  // 4. Modo Loco
  const ganaEq = cobra != null ? E.equipos[cobra] : ladoGanador != null ? E.equipos[ordenDesde(E, 0, (x) => m.bandos[x] === ladoGanador)[0]] : null;
  if (m.ruleta === "todo" && ganaEq != null) {
    for (const e of new Set(E.equipos)) if (e !== ganaEq) items.push({ tipo: "castigo", s: primeroDe(E, e, m.mano), pts: -3, texto: "Todo o nada: perdió la mano" });
  }
  for (const x of m.bombas) items.push({ tipo: "bomba", s: x, pts: -1, texto: "🧨 Le explotó la bomba" });
  if (m.duelo && m.duelo.apuesta != null && ganaEq != null && E.equipos[m.duelo.apuesta] === ganaEq) {
    items.push({ tipo: "apuesta", s: m.duelo.apostador, pts: 1, texto: "Acertó la apuesta del duelo" });
  }


  // Anotar en orden; el primero que llega a la meta gana ahí mismo
  for (const it of items) {
    if (E.ganador != null) { it.sinContar = true; continue; }
    it.equipo = E.equipos[it.s];
    if (it.tipo === "partido") { E.ganador = it.equipo; continue; }
    E.marcador[it.equipo] = Math.max(0, E.marcador[it.equipo] + it.pts);
    if (E.marcador[it.equipo] >= E.meta) E.ganador = it.equipo;
  }
  m.resultado = { motivo, lado: ladoGanador, cobra, items, mostrar, marcador: [...E.marcador] };
  E.historial.push({ num: m.num, vira: m.vira, reglas: m.reglas, cobra, puntos: items.filter((i) => !i.sinContar && i.pts).map((i) => [i.equipo, i.pts]) });
  if (E.historial.length > 60) E.historial.shift();
  logar(E, { k: "finMano", cobra });
  E.fase = E.ganador != null ? "fin" : "finMano";
  // Golpe de Estado (modo Loco): quien gana la mano tras ganar una baza con un 4 puede cambiar su marcador
  if (E.fase === "finMano" && E.loco && cobra != null) {
    const conCuatro = m.bazas.some((b) => b.ganador === cobra && b.jugadas.some((j) => j.s === cobra && !j.tapada && !j.anulada && num(j.c) === 4));
    const otros = [...new Set(E.equipos)].filter((e) => e !== E.equipos[cobra] && E.marcador[e] > E.marcador[E.equipos[cobra]]);
    if (conCuatro && otros.length) { E.golpe = { s: cobra }; E.fase = "golpe"; logar(E, { k: "golpePosible", s: cobra }); }
  }
}

// ---------- Lo que ve cada uno ----------
export function vista(E, s = -1) {
  const m = E.mano, fin = m.fase === "fin";
  const top = m.pila[m.pila.length - 1];
  const yo = s >= 0 && s < E.n ? s : -1;
  const ciega = aCiegas(m);
  return {
    n: E.n, meta: E.meta, rapida: E.rapida, loco: E.loco, clasico: E.clasico, juego: E.clasico ? "truco" : "zaperoco", golpe: E.golpe, voto: E.voto, votoUsado: E.votoUsado, equipos: E.equipos, marcador: E.marcador, rep: E.rep, numMano: E.numMano,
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
      ciegas: ciega,
      ruleta: m.ruleta, inversa: m.inversa, robin: m.robin, botadas: m.botadas, bombas: m.bombas, duelo: m.duelo,
      rusa: m.rusa && (fin || m.bazas.some((b) => b.jugadas.some((j) => j.c === m.rusa && !j.tapada))) ? m.rusa : null,
      comodin: m.comodin?.usado ? m.comodin : null,
      log: m.log.filter((l) => !l.para || l.para.includes(yo)).slice(-40),
      resultado: m.resultado,
    },
    yo: yo >= 0 ? {
      asiento: yo, cartas: ciega ? m.manos[yo].map((c) => (m.aire[yo].includes(c) ? c : null)) : m.manos[yo], acciones: accionesPosibles(E, yo),
      envido: ciega ? null : puntosEnvido((m.iniciales || m.manos)[yo].slice(0, 4), m.piezas),
      flor: ciega ? null : m.iniciales ? puntosFlor(m.iniciales[yo], m.piezas) : null,
      comodin: !!(m.comodin && m.comodin.s === yo && !m.comodin.usado),
      eleccion: ciega ? null : SIMULTANEAS[m.fase] ? m.elec[yo] ?? null : m.fase === "ciegasCartas" ? m.ciegas.elec[yo] ?? null : null,
    } : null,
  };
}

// ---------- Bot ----------
/** Elige una acción razonable para el asiento `s` (para bots y para jugadores ausentes). */
export function bot(E, s, rnd = Math.random) {
  const a = botElige(E, s, rnd);
  const m = E.mano;
  if (!a || !aCiegas(m) || a.c == null) return a;
  // A ciegas el bot tampoco ve: elige una posición al azar
  const n = m.manos[s].length;
  return { t: a.t, i: Math.floor(rnd() * n) };
}
function botElige(E, s, rnd) {
  const m = E.mano;
  const A = accionesPosibles(E, s).filter((a) => a.t !== "reaccion");
  if (!A.length) return null;
  const tiene = (t) => A.find((a) => a.t === t);
  if (tiene("votar")) return { t: "votar", v: rnd() < 0.5 };
  if (tiene("golpe")) {
    const op = A.filter((a) => a.t === "golpe" && a.v >= 0).sort((x, y) => E.marcador[y.v] - E.marcador[x.v])[0];
    return op || { t: "golpe", v: -1 };
  }
  if (tiene("seguir")) return { t: "seguir" };
  if (tiene("apostar")) { const op = A.filter((a) => a.t === "apostar"); return op[Math.floor(rnd() * op.length)]; }
  const f = (c) => fuerza(m, c);
  const mano = [...m.manos[s]].sort((a, b) => f(a) - f(b));
  const fuerzaMano = mano.reduce((t, c) => t + Math.max(0, f(c) + (m.reglas.includes(6) ? 17 : 0)), 0) / Math.max(1, mano.length);
  const env = m.iniciales ? puntosEnvido(m.iniciales[s], m.piezas) : 0;

  if (tiene("descartar")) return { t: "descartar", c: mano[0] };
  if (tiene("pasar")) return { t: "pasar", c: mano[0] };
  if (tiene("aire")) return { t: "aire", c: mano[0] };
  if (tiene("caceria")) return { t: "caceria", v: fuerzaMano > 9 || rnd() < 0.5 };

  if (tiene("ensenar")) return { t: "ensenar" };
  if (A.some((a) => a.t === "declarar")) return tiene("son_buenas") && rnd() < 0.08 && env < 25 ? { t: "son_buenas" } : { t: "declarar", v: aCiegas(m) ? 20 + Math.floor(rnd() * 13) : env };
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

  const anular = A.filter((a) => a.t === "anular");
  if (anular.length && rnd() < 0.5) return anular[0];
  const jugables = A.filter((a) => a.t === "jugar" && !a.tapada);
  // Sin carta que tirar (p. ej. truco obligatorio): grita
  if (!jugables.length) return tiene("gritar") || A.find((a) => a.t !== "anular") || A[0];
  if (aCiegas(m)) return { t: "jugar", c: mano[0] };
  if (m.fase === "ciegasCartas") return { t: "jugar", c: mano[Math.floor(mano.length / 2)] };
  const b = bazaActual(m);
  const rivales = b.jugadas.filter((j) => m.activos[j.s] && m.bandos[j.s] !== m.bandos[s] && !j.tapada && !j.anulada);
  const companeroGana = b.jugadas.some((j) => m.activos[j.s] && m.bandos[j.s] === m.bandos[s] && !j.tapada && !j.anulada && rivales.every((r) => f(j.c) > f(r.c)));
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
