/* Dominó venezolano por parejas (2 contra 2) — motor de reglas.
   Mismas funciones que el motor del truco (nuevaPartida, accionesPosibles, aplicar, esperandoA, vista, bot)
   para que el servidor y la app los usen igual. Copia idéntica en supabase/functions/zaperoco/domino.js.

   Reglas:
   · Doble seis (28 fichas), 7 por jugador. Asientos 0..3; parejas 0+2 y 1+3 (el compañero, enfrente).
   · Se juega en orden de asiento. La primera mano la abre quien tiene el doble seis ("la cochina"), con él.
     Las siguientes las abre quien ganó la mano anterior, con la ficha que quiera.
   · Quien no puede jugar, pasa (el paso es automático).
   · Dominó: quien se queda sin fichas gana la mano; su pareja se anota los puntos de las fichas que le quedan
     a la pareja rival. Capicúa (opcional): +25 si dominó con una ficha que entraba por las dos puntas.
   · Tranque: si nadie puede jugar, gana la pareja con menos puntos en la mano y se anota los de la otra.
     Si empatan, nadie suma y la salida pasa al siguiente.
   · Gana la partida la primera pareja que llega a la meta (100 o 75). */

export const FICHAS = [];
for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) FICHAS.push(`${a}-${b}`);
export const REACCIONES = { bien: "👏 ¡Bien jugado!", rapido: "⏩ ¡Dale, juega!", risa: "😂", fuego: "🔥", llorar: "😭", tranca: "🔒 ¡Tranque!", capicua: "🎯 ¡Capicúa!", suerte: "🍀 Qué suerte" };

const lados = (f) => f.split("-").map(Number);
export const puntosFicha = (f) => lados(f).reduce((a, b) => a + b, 0);
const suma = (fs) => fs.reduce((t, f) => t + puntosFicha(f), 0);
const esDoble = (f) => { const [a, b] = lados(f); return a === b; };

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
const sig = (s) => (s + 1) % 4;
const logar = (E, ev) => E.mano.log.push({ i: E.mano.log.length, ...ev });

/** @param {{meta?:number, capicua?:boolean, semilla?:number, manos?:string[][]}} op */
export function nuevaPartida(op = {}) {
  const E = {
    juego: "domino", v: 1, n: 4, equipos: [0, 1, 0, 1], marcador: [0, 0],
    meta: op.meta || 100, capicua: !!op.capicua,
    semilla: (op.semilla ?? Math.floor(Math.random() * 2 ** 31)) | 0,
    numMano: 0, fase: "mano", ganador: null, sale: null, historial: [],
    ...(op.manos ? { manosForzadas: op.manos } : {}),
  };
  empezarMano(E);
  return E;
}

function empezarMano(E) {
  E.numMano++;
  E.fase = "mano";
  const fichas = E.manosForzadas ? E.manosForzadas.flat() : barajar(E, FICHAS);
  delete E.manosForzadas;
  const manos = [0, 1, 2, 3].map((s) => fichas.slice(s * 7, s * 7 + 7));
  const primera = E.numMano === 1 || E.sale == null;
  const sale = primera ? manos.findIndex((h) => h.includes("6-6")) : E.sale;
  E.mano = {
    num: E.numMano, manos, mesa: [], izq: null, der: null,
    turno: sale, sale, obligada: primera ? "6-6" : null,
    pases: [], log: [], resultado: null, ultima: null,
  };
  logar(E, { k: "sale", s: sale, cochina: primera });
}

/** Jugadas posibles de una ficha: lados de la mesa donde entra. */
function dondeEntra(m, f) {
  if (!m.mesa.length) return ["der"];
  const [a, b] = lados(f), r = [];
  if (a === m.izq || b === m.izq) r.push("izq");
  if ((a === m.der || b === m.der) && !(m.izq === m.der && r.length)) r.push("der");
  return r;
}
const puedeJugar = (m, s) => m.manos[s].some((f) => dondeEntra(m, f).length);

export function accionesPosibles(E, s) {
  if (E.fase === "fin" || s == null || s < 0) return [];
  const A = [];
  if (E.fase === "finMano") A.push({ t: "seguir" });
  else {
    const m = E.mano;
    if (m.turno === s) {
      for (const f of m.manos[s]) {
        if (m.obligada && f !== m.obligada) continue;
        for (const lado of dondeEntra(m, f)) A.push({ t: "jugar", f, lado });
      }
    }
  }
  A.push({ t: "reaccion", opciones: Object.keys(REACCIONES) });
  return A;
}

export function esperandoA(E) {
  if (E.fase !== "mano") return [];
  return E.mano.turno != null ? [E.mano.turno] : [];
}

function permitida(A, a) {
  return A.some((x) => x.t === a.t && (x.opciones ? x.opciones.includes(a.v) : (x.f ?? null) === (a.f ?? null) && (x.lado ?? null) === (a.lado ?? null)));
}

export function aplicar(E0, s, a) {
  const E = structuredClone(E0);
  if (!a || typeof a.t !== "string") throw new Error("Acción vacía");
  if (!permitida(accionesPosibles(E, s), a)) throw new Error("Ahora no puedes hacer eso");
  const m = E.mano;
  if (a.t === "seguir") { empezarMano(E); return E; }
  if (a.t === "reaccion") { logar(E, { k: "reaccion", s, v: a.v }); return E; }

  // Jugar una ficha
  const [x, y] = lados(a.f);
  const capicua = m.mesa.length > 0 && m.izq !== m.der && [x, y].includes(m.izq) && [x, y].includes(m.der);
  m.manos[s] = m.manos[s].filter((f) => f !== a.f);
  if (!m.mesa.length) { m.mesa.push({ f: a.f, a: x, b: y, s }); m.izq = x; m.der = y; }
  else if (a.lado === "izq") {
    const fuera = x === m.izq ? y : x; // la punta que queda libre
    m.mesa.unshift({ f: a.f, a: fuera, b: m.izq, s });
    m.izq = fuera;
  } else {
    const fuera = x === m.der ? y : x;
    m.mesa.push({ f: a.f, a: m.der, b: fuera, s });
    m.der = fuera;
  }
  m.obligada = null;
  m.ultima = { s, f: a.f, lado: a.lado };
  logar(E, { k: "juega", s, f: a.f, lado: a.lado });

  if (!m.manos[s].length) return finMano(E, "domino", s, capicua);

  // Siguiente turno, con pases automáticos; si nadie puede jugar, tranque
  let t = sig(s);
  for (let i = 0; i < 4; i++) {
    if (puedeJugar(m, t)) { m.turno = t; return E; }
    m.pases.push(t);
    logar(E, { k: "pasa", s: t });
    t = sig(t);
  }
  return finMano(E, "tranque", null, false);
}

function finMano(E, motivo, quien, capicua) {
  const m = E.mano;
  m.turno = null;
  const pts = [0, 1].map((e) => suma(m.manos[e]) + suma(m.manos[e + 2]));
  const items = [];
  let ganaEq = null, sale = null;
  if (motivo === "domino") {
    ganaEq = E.equipos[quien];
    items.push({ equipo: ganaEq, s: quien, pts: pts[1 - ganaEq], texto: "¡Dominó! Puntos de la pareja rival" });
    if (capicua && E.capicua) items.push({ equipo: ganaEq, s: quien, pts: 25, texto: "¡Capicúa!" });
    sale = quien;
  } else {
    // Tranque: gana la pareja con menos puntos; si empatan, nadie suma y sale el siguiente
    if (pts[0] !== pts[1]) {
      ganaEq = pts[0] < pts[1] ? 0 : 1;
      const miembros = [ganaEq, ganaEq + 2];
      sale = suma(m.manos[miembros[0]]) <= suma(m.manos[miembros[1]]) ? miembros[0] : miembros[1];
      items.push({ equipo: ganaEq, s: sale, pts: pts[1 - ganaEq], texto: `Tranque: ganan con ${pts[ganaEq]} contra ${pts[1 - ganaEq]}` });
    } else sale = sig(m.sale);
  }
  for (const it of items) {
    if (E.ganador != null) { it.sinContar = true; continue; }
    E.marcador[it.equipo] += it.pts;
    if (E.marcador[it.equipo] >= E.meta) E.ganador = it.equipo;
  }
  E.sale = sale;
  m.resultado = { motivo, quien, ganaEq, pts, items, manos: m.manos.map((h) => [...h]), marcador: [...E.marcador], capicua: !!(capicua && E.capicua) };
  E.historial.push({ num: m.num, motivo, ganaEq, puntos: items.map((i) => [i.equipo, i.pts]) });
  if (E.historial.length > 60) E.historial.shift();
  logar(E, { k: motivo, s: quien, ganaEq });
  E.fase = E.ganador != null ? "fin" : "finMano";
  return E;
}

export function vista(E, s = -1) {
  const m = E.mano, fin = E.fase !== "mano";
  const yo = s >= 0 && s < 4 ? s : -1;
  return {
    juego: "domino", n: 4, meta: E.meta, capicua: E.capicua, equipos: E.equipos, marcador: E.marcador,
    numMano: E.numMano, fase: E.fase, ganador: E.ganador, historial: E.historial.slice(-12),
    mano: {
      mesa: m.mesa, izq: m.izq, der: m.der, turno: m.turno, sale: m.sale, obligada: m.obligada,
      fichasEn: m.manos.map((h) => h.length), ultima: m.ultima,
      esperando: esperandoA(E), log: m.log.slice(-40), resultado: m.resultado,
      manos: fin ? m.manos : null,
    },
    yo: yo >= 0 ? { asiento: yo, fichas: m.manos[yo], acciones: accionesPosibles(E, yo), puntos: suma(m.manos[yo]) } : null,
  };
}

/** Bot sencillo: suelta primero las fichas que más pesan, prefiere dobles y no tapa a su compañero sin motivo. */
export function bot(E, s, rnd = Math.random) {
  const A = accionesPosibles(E, s).filter((a) => a.t !== "reaccion");
  if (!A.length) return null;
  if (A[0].t === "seguir") return A[0];
  const m = E.mano;
  const mias = m.manos[s];
  const valor = (a) => {
    const [x, y] = lados(a.f);
    const quedan = mias.filter((f) => f !== a.f);
    // número que queda en la punta tras jugar
    const libre = !m.mesa.length ? null : a.lado === "izq" ? (x === m.izq ? y : x) : (x === m.der ? y : x);
    const controlo = libre == null ? 0 : quedan.filter((f) => lados(f).includes(libre)).length;
    return puntosFicha(a.f) * 2 + (esDoble(a.f) ? 6 : 0) + controlo * 3 + rnd();
  };
  return A.reduce((best, a) => (valor(a) > valor(best) ? a : best));
}

export const nombreFicha = (f) => { const [a, b] = lados(f); return a === b ? `doble ${a}` : `${a}-${b}`; };
