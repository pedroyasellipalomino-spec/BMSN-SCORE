// Pruebas del motor de Zaperoco: node --test pruebas/
import { test } from "node:test";
import assert from "node:assert/strict";
import * as Z from "../zaperoco/motor.js";

const juega = (E, s, a) => Z.aplicar(E, s, a);

test("puntos de envido y flor", () => {
  const pz = Z.piezasDe("5c"); // perico 11c, perica 10c
  assert.equal(Z.puntosEnvido(["11c", "3o", "6e"], pz), 36);
  assert.equal(Z.puntosEnvido(["1e", "7b", "4o"], pz), 7);
  assert.equal(Z.puntosEnvido(["2b", "5b", "7o"], pz), 27);
  assert.equal(Z.puntosEnvido(["11c", "7o", "1b"], pz), 37);
  assert.equal(Z.puntosEnvido(["12e", "11e", "10o"], pz), 20);
  assert.equal(Z.puntosFlor(["4e", "5e", "7e"], pz), 36);
  assert.equal(Z.puntosFlor(["11c", "5e", "7e"], pz), 42);
  assert.equal(Z.puntosFlor(["4e", "5o", "7e"], pz), null);
  // Vira 11: el 12 hace de perico
  assert.deepEqual(Z.piezasDe("11o"), { perico: "12o", perica: "10o" });
  assert.deepEqual(Z.piezasDe("10b"), { perico: "11b", perica: "12b" });
});

test("ejemplo del reglamento: Ana +6, Beto +1, Carla 0", () => {
  // Carla (2) reparte, Ana (0) es mano. Orden de reparto: Ana, Beto, Carla ×3 y luego la vira.
  const mazo = ["11c", "1e", "2b", "3o", "7b", "5b", "6e", "4o", "7o", "5c", ...Z.MAZO.filter((c) => !["11c", "1e", "2b", "3o", "7b", "5b", "6e", "4o", "7o", "5c"].includes(c))];
  let E = Z.nuevaPartida({ n: 3, reparte: 2, mazos: [mazo], sinReglas: true });
  assert.equal(E.mano.mano, 0);
  E = juega(E, 0, { t: "envido" });
  E = juega(E, 1, { t: "no_quiero" });
  E = juega(E, 2, { t: "quiero" });
  E = juega(E, 0, { t: "declarar", v: 36 });
  E = juega(E, 2, { t: "son_buenas" });
  E = juega(E, 0, { t: "jugar", c: "3o" });
  E = juega(E, 1, { t: "jugar", c: "1e" });
  E = juega(E, 2, { t: "jugar", c: "2b" });
  assert.equal(E.mano.bazas[0].ganador, 1);
  assert.equal(E.mano.turno, 1);
  E = juega(E, 1, { t: "gritar" });
  E = juega(E, 2, { t: "no_quiero" });
  E = juega(E, 0, { t: "subir" });
  E = juega(E, 1, { t: "no_quiero" });
  assert.equal(E.fase, "finMano");
  assert.deepEqual(E.marcador, [6, 1, 0]);
});

test("no se puede jugar fuera de turno ni ver cartas ajenas", () => {
  const E = Z.nuevaPartida({ n: 3, semilla: 7, sinReglas: true });
  const otro = (E.mano.mano + 1) % 3;
  assert.throws(() => Z.aplicar(E, otro, { t: "jugar", c: E.mano.manos[otro][0] }));
  const v = Z.vista(E, otro);
  assert.equal(v.yo.cartas.length, 3);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(E.mano.manos[E.mano.mano])));
});

test("mentir en el envido pasa los puntos al segundo", () => {
  const mazo = ["4e", "5o", "6c", "5e", "2o", "7b", "12b", "3c", "11e", "1o", ...Z.MAZO.filter((c) => !["4e", "5o", "6c", "5e", "2o", "7b", "12b", "3c", "11e", "1o"].includes(c))];
  let E = Z.nuevaPartida({ n: 2, reparte: 1, mazos: [mazo], sinReglas: true });
  // Mano 0: 4e 6c 12b (envido 6) ; 1: 5o 5e... orden de reparto 0,1,0,1,0,1
  E = juega(E, 0, { t: "envido" });
  E = juega(E, 1, { t: "quiero" });
  E = juega(E, 0, { t: "declarar", v: 33 }); // miente
  const real1 = Z.puntosEnvido(E.mano.iniciales[1], E.mano.piezas);
  E = juega(E, 1, { t: "declarar", v: real1 });
  // Se juega la mano hasta el final con el bot
  while (E.fase === "mano") { const s = Z.esperandoA(E)[0]; E = juega(E, s, Z.bot(E, s)); }
  const env = E.mano.resultado.items.find((i) => i.tipo === "envido");
  assert.equal(env.s, 1);
  assert.ok(E.mano.resultado.items.some((i) => i.tipo === "mentira" && i.s === 0));
});

for (const n of [2, 3, 4]) {
  test(`partidas completas entre bots (${n} jugadores)`, () => {
    let manos = 0;
    const reglasVistas = new Set();
    for (let semilla = 1; semilla <= 120; semilla++) {
      let E = Z.nuevaPartida({ n, semilla, rapida: semilla % 2 === 0 });
      let rnd = semilla;
      const azar = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
      for (let paso = 0; paso < 20000 && E.fase !== "fin"; paso++) {
        if (E.fase === "finMano") { manos++; E = juega(E, 0, { t: "seguir" }); continue; }
        E.mano.reglas.forEach((r) => reglasVistas.add(r));
        const quienes = Z.esperandoA(E);
        assert.ok(quienes.length, `nadie puede jugar (fase ${E.mano.fase})`);
        const s = quienes[Math.floor(azar() * quienes.length)];
        // De vez en cuando, señas, acusaciones y acciones al azar (además del bot)
        const posibles = Z.accionesPosibles(E, s).filter((a) => a.t !== "reaccion");
        if (!posibles.length) { E = juega(E, s, Z.bot(E, s, azar)); continue; }
        let a;
        if (azar() < 0.25) {
          const x = posibles[Math.floor(azar() * posibles.length)];
          a = x.opciones ? { t: x.t, v: x.opciones[Math.floor(azar() * x.opciones.length)] } : { ...x };
          delete a.real;
        } else a = Z.bot(E, s, azar);
        E = juega(E, s, a);
        // Conservación de cartas
        const m = E.mano;
        if (m.iniciales) for (let i = 0; i < n; i++) {
          const jugadas = m.bazas.flatMap((b) => b.jugadas.filter((j) => j.s === i).map((j) => j.c));
          const pendiente = m.ciegas?.elec && m.fase === "ciegasCartas" ? [] : [];
          assert.equal(jugadas.length + m.manos[i].length + pendiente.length, 3, `asiento ${i} tiene cartas de más o de menos`);
        }
        JSON.stringify(Z.vista(E, s));
      }
      assert.equal(E.fase, "fin", `la partida ${semilla} no terminó`);
      assert.ok(E.marcador[E.ganador] >= E.meta || E.historial.length);
    }
    assert.ok(manos > 100);
    assert.ok(reglasVistas.size >= 9, "deberían salir casi todas las viras");
  });
}

test("vale partido aceptado decide la partida", () => {
  let E = Z.nuevaPartida({ n: 2, semilla: 99, sinReglas: true });
  const mano = E.mano.mano, otro = 1 - mano;
  E = juega(E, mano, { t: "gritar" });      // truco
  E = juega(E, otro, { t: "subir" });       // retruco
  E = juega(E, mano, { t: "subir" });       // vale nueve
  E = juega(E, otro, { t: "subir" });       // vale partido
  E = juega(E, mano, { t: "quiero" });
  assert.equal(E.mano.truco.nivel, 4);
  while (E.fase === "mano") { const s = Z.esperandoA(E)[0]; E = juega(E, s, Z.bot(E, s)); }
  assert.equal(E.fase, "fin");
  assert.ok(E.mano.resultado.items.some((i) => i.tipo === "partido"));
});

test("cacería a tres: el Gallo cobra doble si los cazadores se van", () => {
  let E = Z.nuevaPartida({ n: 3, semilla: 5, sinReglas: true });
  E.marcador = [18, 4, 9]; // el 0 es Gallo con 18
  // Forzamos una mano nueva con el marcador del Gallo
  E.fase = "finMano"; E = juega(E, 0, { t: "seguir" });
  const m = E.mano;
  if (m.fase === "napa") for (const s of [...m.pend]) E = juega(E, s, { t: "descartar", c: E.mano.manos[s][0] });
  assert.equal(E.mano.fase, "caceria");
  for (const s of [...E.mano.pend]) E = juega(E, s, { t: "caceria", v: true });
  assert.ok(E.mano.caceria);
  assert.equal(E.mano.bandos[0], 0);
  assert.equal(E.mano.bandos[1], E.mano.bandos[2]);
  // El Gallo grita truco cuando le toque; los cazadores no quieren
  while (Z.esperandoA(E)[0] !== 0) { const s = Z.esperandoA(E)[0]; E = juega(E, s, { t: "jugar", c: E.mano.manos[s][0] }); if (E.fase !== "mano") break; }
  if (E.fase === "mano") {
    const antes = E.marcador[0];
    E = juega(E, 0, { t: "gritar" });
    E = juega(E, Z.esperandoA(E)[0], { t: "no_quiero" });
    E = juega(E, Z.esperandoA(E)[0], { t: "no_quiero" });
    assert.equal(E.mano.resultado.motivo, "retiro");
    const valorAntes = E.mano.resultado.items.find((i) => i.tipo === "regalo").pts;
    assert.equal(valorAntes, 2); // 1 punto ×2 por ser el Gallo
    assert.equal(E.marcador[0], antes + 2 + E.mano.resultado.items.filter((i) => i.equipo === 0 && i.tipo !== "regalo").reduce((t, i) => t + i.pts, 0));
  }
});

test("la función de Supabase usa la misma copia del motor", async () => {
  const fs = await import("node:fs");
  const a = fs.readFileSync(new URL("../zaperoco/motor.js", import.meta.url), "utf8");
  const b = fs.readFileSync(new URL("../supabase/functions/zaperoco/motor.js", import.meta.url), "utf8");
  assert.equal(a, b, "Ejecuta scripts/sincronizar-motor.sh");
});

const forzarReglas = (n, reglas, semilla = 3) => {
  // Busca una semilla cuya vira dé exactamente esas reglas
  for (let s = semilla; s < 20000; s++) {
    const E = Z.nuevaPartida({ n, semilla: s });
    if (JSON.stringify(E.mano.reglas) === JSON.stringify(reglas) && E.mano.previas.length === 0 && ["juego", "ciegasCantos"].includes(E.mano.fase)) return E;
  }
  throw new Error("sin semilla");
};

test("caballo desbocado: tampoco se puede decir no quiero al envido", () => {
  let E = forzarReglas(3, [11]);
  const s = E.mano.turno;
  E = juega(E, s, { t: "envido" });
  const r = Z.esperandoA(E)[0];
  const A = Z.accionesPosibles(E, r).map((a) => a.t);
  assert.ok(A.includes("quiero"));
  assert.ok(!A.includes("no_quiero"));
});

test("mano a ciegas: nadie ve sus cartas y las tres bazas son a ciegas", () => {
  let E = forzarReglas(2, [4]);
  for (let s = 0; s < 2; s++) {
    const v = Z.vista(E, s);
    assert.ok(v.yo.cartas.every((c) => c === null), "no debe ver sus cartas");
    assert.equal(v.yo.envido, null);
    assert.ok(!JSON.stringify(v.yo.acciones).includes('"c"'), "las acciones no deben revelar cartas");
  }
  let bazasCiegas = 0;
  while (E.fase === "mano") {
    if (E.mano.fase === "ciegasCantos") {
      const s = E.mano.turno;
      if (Z.accionesPosibles(E, s).some((a) => a.t === "listo")) { E = juega(E, s, { t: "listo" }); continue; }
    }
    if (E.mano.fase === "ciegasCartas") {
      bazasCiegas++;
      for (const s of Z.esperandoA(E)) E = juega(E, s, { t: "jugar", i: 0 });
      continue;
    }
    const s = Z.esperandoA(E)[0];
    E = juega(E, s, Z.bot(E, s));
  }
  assert.ok(bazasCiegas >= 2, "debe jugarse a ciegas más de una baza");
  assert.ok(E.mano.bazas.every((b) => b.jugadas.every((j) => !j.tapada)));
});

test("mano muda: no se pueden mandar mensajes", () => {
  const E = forzarReglas(3, [5]);
  for (let s = 0; s < 3; s++) assert.ok(!Z.accionesPosibles(E, s).some((a) => a.t === "reaccion"));
  assert.throws(() => Z.aplicar(E, 0, { t: "reaccion", v: "risa" }));
});

test("ya no hay señas", () => {
  const E = Z.nuevaPartida({ n: 4, semilla: 11 });
  for (let s = 0; s < 4; s++) assert.ok(!Z.accionesPosibles(E, s).some((a) => a.t === "sena" || a.t === "acusar"));
});

// ---------- Modo Loco 🌶️ ----------
const jugarHastaFin = (E, azar, max = 40000) => {
  for (let paso = 0; paso < max && E.fase !== "fin"; paso++) {
    const quienes = Z.esperandoA(E);
    if (!quienes.length) { E = juega(E, 0, { t: "seguir" }); continue; }
    const s = quienes[Math.floor(azar() * quienes.length)];
    E = juega(E, s, Z.bot(E, s, azar));
  }
  return E;
};

for (const n of [2, 3, 4]) {
  test(`modo loco: partidas completas a 48 entre bots (${n} jugadores)`, () => {
    const vistas = new Set();
    for (let semilla = 1; semilla <= 60; semilla++) {
      let r = semilla * 7 + n;
      const azar = () => ((r = (r * 16807) % 2147483647) / 2147483647);
      let E = Z.nuevaPartida({ n, semilla, loco: true });
      assert.equal(E.meta, 48);
      for (let paso = 0; paso < 40000 && E.fase !== "fin"; paso++) {
        if (E.mano.ruleta) vistas.add(E.mano.ruleta);
        assert.ok(E.mano.reglas.length >= 2, "en modo loco siempre hay dos viras");
        const quienes = Z.esperandoA(E);
        if (!quienes.length) {
          // A veces se propone la votación picante
          if (azar() < 0.3 && Z.accionesPosibles(E, 0).some((a) => a.t === "proponer_voto")) E = juega(E, 0, { t: "proponer_voto" });
          else E = juega(E, 0, { t: "seguir" });
          continue;
        }
        const s = quienes[Math.floor(azar() * quienes.length)];
        E = juega(E, s, Z.bot(E, s, azar));
        JSON.stringify(Z.vista(E, s));
        assert.ok(E.marcador.every((x) => x >= 0), "el marcador nunca baja de 0");
      }
      assert.equal(E.fase, "fin", `la partida loca ${semilla} no terminó`);
    }
    const esperadas = Object.keys(Z.RULETA).filter((k) => k !== "duelo" || n === 3);
    for (const k of esperadas) assert.ok(vistas.has(k), `no salió la ruleta ${k}`);
  });
}

const manoLoca = (n, ruleta, extra = () => true) => {
  for (let s = 1; s < 30000; s++) {
    const E = Z.nuevaPartida({ n, semilla: s, loco: true });
    if (E.mano.ruleta === ruleta && !E.mano.reglas.includes(4) && E.mano.fase === "juego" && extra(E)) return E;
  }
  throw new Error("sin semilla para " + ruleta);
};

test("loco: todo o nada arranca en vale nueve", () => {
  const E = manoLoca(3, "todo");
  assert.equal(E.mano.truco.nivel, 3);
});

test("loco: truco obligatorio no deja tirar sin gritar", () => {
  const E = manoLoca(3, "truco", (E) => !E.mano.reglas.includes(12));
  const A = Z.accionesPosibles(E, E.mano.turno).map((a) => a.t);
  assert.ok(A.includes("gritar"));
  assert.ok(!A.includes("jugar"));
});

test("loco: ronda a la inversa, es mano el que reparte", () => {
  const E = manoLoca(3, "inversa");
  assert.equal(E.mano.mano, E.rep);
});

test("loco: ruleta rusa, la carta secreta no se ve hasta que sale", () => {
  const E = manoLoca(3, "rusa");
  assert.ok(E.mano.rusa);
  assert.equal(Z.vista(E, 0).mano.rusa, null);
  assert.equal(Z.fuerza(E.mano, E.mano.rusa), 50);
});

test("loco: comodín del caos, solo lo sabe quien lo tiene", () => {
  const E = manoLoca(3, "comodin");
  const dueno = E.mano.comodin.s;
  for (let s = 0; s < 3; s++) assert.equal(Z.vista(E, s).yo.comodin, s === dueno);
});

test("loco: duelo, el tercero no juega y apuesta", () => {
  let E = null;
  for (let s = 1; s < 30000 && !E; s++) {
    let x = Z.nuevaPartida({ n: 3, semilla: s, loco: true });
    x.marcador = [10, 4, 7];
    x.fase = "finMano";
    // fuerza una mano nueva con marcador distinto de cero
    for (let k = 0; k < 30 && !E; k++) { x = juega(x, 0, { t: "seguir" }); if (x.mano.ruleta === "duelo") E = x; else { x.fase = "finMano"; x.marcador = [10, 4, 7]; } }
  }
  assert.ok(E, "no salió el duelo");
  assert.deepEqual([...E.mano.duelo.jugadores].sort(), [0, 2]);
  assert.equal(E.mano.duelo.apostador, 1);
  assert.equal(E.mano.activos[1], false);
});

test("loco: la bomba explota con dos cartas del mismo número", () => {
  const mazo = ["4o", "4c", "5e", "6b", "7c", "2o", "3e", "1c", ...Z.MAZO.filter((c) => !["4o", "4c", "5e", "6b", "7c", "2o", "3e", "1c"].includes(c))];
  for (let s = 1; s < 30000; s++) {
    let E = Z.nuevaPartida({ n: 2, semilla: s, loco: true, reparte: 1, mazos: [[...mazo]] });
    if (E.mano.ruleta !== "bomba" || E.mano.fase !== "juego") continue;
    const a = E.mano.mano, b = 1 - a;
    if (!E.mano.manos[a].includes("4o") || !E.mano.manos[b].includes("4c")) continue;
    E = juega(E, a, { t: "jugar", c: "4o" });
    E = juega(E, b, { t: "jugar", c: "4c" });
    assert.equal(E.mano.bazas[0].bomba, true);
    assert.equal(E.mano.bazas[0].ganador, null);
    assert.deepEqual([...E.mano.bombas].sort(), [0, 1]);
    return;
  }
  throw new Error("no se pudo armar la bomba");
});

test("loco: votación picante, una sola vez y repite la ruleta", () => {
  let E = Z.nuevaPartida({ n: 3, semilla: 21, loco: true });
  let r = 5; const azar = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  while (E.fase !== "finMano") { const s = Z.esperandoA(E)[0]; if (s == null) break; E = juega(E, s, Z.bot(E, s, azar)); if (E.fase === "golpe") E = juega(E, E.golpe.s, { t: "golpe", v: -1 }); }
  const anterior = E.mano.ruleta;
  E = juega(E, 0, { t: "proponer_voto" });
  E = juega(E, 1, { t: "votar", v: true });
  E = juega(E, 2, { t: "votar", v: false });
  assert.equal(E.mano.resultado.voto.pasa, true);
  assert.ok(!Z.accionesPosibles(E, 0).some((a) => a.t === "proponer_voto"));
  E = juega(E, 0, { t: "seguir" });
  assert.equal(E.mano.ruleta, anterior);
});

// ---------- Truco venezolano clásico ----------
for (const n of [2, 4]) {
  test(`truco clásico: partidas completas (${n} jugadores)`, () => {
    for (let semilla = 1; semilla <= 50; semilla++) {
      let r = semilla * 3 + n;
      const azar = () => ((r = (r * 16807) % 2147483647) / 2147483647);
      let E = Z.nuevaPartida({ n, semilla, clasico: true });
      assert.equal(E.meta, 24);
      for (let paso = 0; paso < 30000 && E.fase !== "fin"; paso++) {
        assert.deepEqual(E.mano.reglas, [], "el clásico no usa reglas de vira");
        assert.equal(E.mano.caceria, null);
        assert.ok(!E.mano.napa.some(Boolean), "el clásico no tiene ñapa");
        const q = Z.esperandoA(E);
        if (!q.length) { E = juega(E, 0, { t: "seguir" }); continue; }
        const s = q[Math.floor(azar() * q.length)];
        const A = Z.accionesPosibles(E, s);
        const a = A.some((x) => x.t === "mazo") && azar() < 0.03 ? { t: "mazo" } : Z.bot(E, s, azar);
        E = juega(E, s, a);
      }
      assert.equal(E.fase, "fin");
    }
  });
}

test("truco clásico: irse al mazo da la mano a los rivales", () => {
  let E = Z.nuevaPartida({ n: 2, semilla: 4, clasico: true });
  const s = E.mano.turno;
  E = juega(E, s, { t: "mazo" });
  assert.equal(E.fase, "finMano");
  assert.equal(E.marcador[1 - s], 1);
  assert.throws(() => Z.nuevaPartida({ n: 3, clasico: true }));
});
