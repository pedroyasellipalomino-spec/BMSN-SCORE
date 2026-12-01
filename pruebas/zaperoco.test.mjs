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
