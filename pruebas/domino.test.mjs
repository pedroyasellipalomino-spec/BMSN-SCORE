// Pruebas del dominó venezolano por parejas: node --test pruebas/
import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../zaperoco/domino.js";

test("la primera mano sale con la cochina (doble seis)", () => {
  const E = D.nuevaPartida({ semilla: 3 });
  const s = E.mano.turno;
  assert.ok(E.mano.manos[s].includes("6-6"));
  const A = D.accionesPosibles(E, s).filter((a) => a.t === "jugar");
  assert.deepEqual(A.map((a) => a.f), ["6-6"]);
});

test("partidas completas entre bots: fichas, turnos y marcador", () => {
  for (let semilla = 1; semilla <= 150; semilla++) {
    let r = semilla;
    const azar = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    let E = D.nuevaPartida({ semilla, capicua: semilla % 2 === 0, meta: semilla % 3 ? 100 : 75 });
    let manos = 0;
    for (let paso = 0; paso < 20000 && E.fase !== "fin"; paso++) {
      if (E.fase === "finMano") { manos++; E = D.aplicar(E, 0, { t: "seguir" }); continue; }
      const m = E.mano;
      // Conservación: 28 fichas entre mesa y manos, sin repetir
      const todas = [...m.mesa.map((x) => x.f), ...m.manos.flat()];
      assert.equal(todas.length, 28);
      assert.equal(new Set(todas).size, 28);
      const [s] = D.esperandoA(E);
      E = D.aplicar(E, s, D.bot(E, s, azar));
      // La cadena es coherente: cada ficha toca a la siguiente por el mismo número
      const mesa = E.mano.mesa;
      for (let i = 1; i < mesa.length; i++) assert.equal(mesa[i - 1].b, mesa[i].a);
      JSON.stringify(D.vista(E, s));
    }
    assert.equal(E.fase, "fin", `la partida ${semilla} no terminó`);
    assert.ok(E.marcador[E.ganador] >= E.meta);
    assert.ok(manos > 0);
  }
});

test("dominó: la pareja ganadora cobra los puntos de la rival", () => {
  for (let semilla = 1; semilla < 400; semilla++) {
    let E = D.nuevaPartida({ semilla });
    while (E.fase === "mano") { const [s] = D.esperandoA(E); E = D.aplicar(E, s, D.bot(E, s)); }
    const R = E.mano.resultado;
    if (R.motivo !== "domino") continue;
    const rival = 1 - R.ganaEq;
    const esperado = [rival, rival + 2].flatMap((s) => R.manos[s]).reduce((t, f) => t + D.puntosFicha(f), 0);
    assert.equal(R.items[0].pts, esperado);
    assert.equal(E.sale, R.quien, "la siguiente la abre quien dominó");
    return;
  }
  throw new Error("no hubo dominó");
});

test("tranque: gana la pareja con menos puntos; si empatan nadie suma", () => {
  let vistos = 0;
  for (let semilla = 1; semilla < 3000 && vistos < 5; semilla++) {
    let E = D.nuevaPartida({ semilla });
    while (E.fase === "mano") { const [s] = D.esperandoA(E); E = D.aplicar(E, s, D.bot(E, s)); }
    const R = E.mano.resultado;
    if (R.motivo !== "tranque") continue;
    vistos++;
    if (R.pts[0] === R.pts[1]) assert.equal(R.items.length, 0);
    else {
      assert.equal(R.ganaEq, R.pts[0] < R.pts[1] ? 0 : 1);
      assert.equal(R.items[0].pts, R.pts[1 - R.ganaEq]);
    }
  }
  assert.ok(vistos > 0, "no salió ningún tranque");
});

test("no se ven las fichas de los demás", () => {
  const E = D.nuevaPartida({ semilla: 9 });
  const v = D.vista(E, 1);
  assert.equal(v.mano.manos, null);
  assert.deepEqual(v.yo.fichas, E.mano.manos[1]);
  assert.ok(!JSON.stringify(v).includes(JSON.stringify(E.mano.manos[0])));
});

test("la función de Supabase usa la misma copia del motor del dominó", async () => {
  const fs = await import("node:fs");
  const a = fs.readFileSync(new URL("../zaperoco/domino.js", import.meta.url), "utf8");
  const b = fs.readFileSync(new URL("../supabase/functions/zaperoco/domino.js", import.meta.url), "utf8");
  assert.equal(a, b, "Ejecuta scripts/sincronizar-motor.sh");
});
