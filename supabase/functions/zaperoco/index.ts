// BMSN — 🃏 Zaperoco: árbitro de las partidas en línea.
// La app llama a esta función con la sesión del jugador. Aquí se validan las reglas con el motor
// (motor.js, copia de zaperoco/motor.js) y se guarda lo que ve cada uno. Nadie ve cartas ajenas.
// Desplegar sin verificación de JWT en la puerta (la verificamos aquí con getUser):
//   supabase functions deploy zaperoco --no-verify-jwt
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import * as Z from "./motor.js";
import * as D from "./domino.js";

// Arcade: tres juegos sobre las mismas mesas. Zaperoco y truco clásico usan el motor del truco; el dominó, el suyo.
type Juego = "zaperoco" | "truco" | "domino";
// deno-lint-ignore no-explicit-any
type Motor = any;
const motorDe = (sala: { opciones: { juego?: Juego } }): Motor => (sala.opciones.juego === "domino" ? D : Z);

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status, headers: CORS });
class Fallo extends Error {}

type Asiento = { persona_id: string | null; user_id?: string | null; nombre: string; bot?: boolean; emoji?: string; foto?: string | null; color?: number | null } | null;
type Sala = { id: string; codigo: string; creador: string; estado: string; opciones: { n: number; juego?: Juego; rapida?: boolean; loco?: boolean; meta?: number; capicua?: boolean }; asientos: Asiento[]; avisada: string | null };
type Persona = { id: string; nombre: string; user_id: string; emoji?: string; foto?: string | null; color?: number | null };

const NOMBRES_BOT = ["Bot Perico", "Bot Perica", "Bot Gallo", "Bot Ñapa"];
const LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

async function cargar(salaId: string) {
  const [{ data: sala, error: e1 }, { data: est, error: e2 }] = await Promise.all([
    sb.from("zap_salas").select("*").eq("id", salaId).single(),
    sb.from("zap_estado").select("*").eq("sala_id", salaId).single(),
  ]);
  if (e1 || e2 || !sala) throw new Fallo("Esa mesa ya no existe");
  return { sala: sala as Sala, estado: est.estado as Record<string, unknown> | null, version: est.version as number };
}

function vistas(sala: Sala, E: ReturnType<typeof Z.nuevaPartida> | null) {
  return sala.asientos
    .map((a, s) => (a && !a.bot && a.user_id ? { asiento: s, user_id: a.user_id, vista: { sala: sala.id, asientos: sala.asientos, ...(E ? motorDe(sala).vista(E, s) : {}) } } : null))
    .filter(Boolean);
}

async function guardar(sala: Sala, version: number, E: unknown, cambios: Record<string, unknown>) {
  const pub = E ? { asientos: sala.asientos, ...motorDe(sala).vista(E as never, -1) } : null;
  const { data, error } = await sb.rpc("zap_guardar", {
    p_sala: sala.id, p_version: version, p_estado: E,
    p_sala_cambios: { asientos: sala.asientos, publico: pub, ...cambios },
    p_vistas: vistas(sala, E as never),
  });
  if (error) throw new Error(error.message);
  return data === true;
}

/** Juegan los bots (y quien esté marcado como bot) hasta que le toque a una persona. */
function turnoBots(sala: Sala, E: ReturnType<typeof Z.nuevaPartida>) {
  for (let i = 0; i < 400 && E.fase !== "fin"; i++) {
    const M = motorDe(sala);
    const bots = M.esperandoA(E).filter((s: number) => sala.asientos[s]?.bot);
    if (!bots.length) break;
    const s = bots[0];
    const a = M.bot(E, s);
    if (!a) break;
    E = M.aplicar(E, s, a);
  }
  return E;
}

function resultadoFinal(sala: Sala, E: ReturnType<typeof Z.nuevaPartida>) {
  const personas = sala.asientos.map((a) => (a && !a.bot ? a.persona_id : null));
  return {
    n: E.n,
    juego: sala.opciones.juego || "zaperoco",
    jugadores: personas.filter(Boolean),
    ganadores: personas.filter((p, s) => p && E.equipos[s] === E.ganador),
    marcador: E.marcador,
    manos: E.numMano,
    con_bots: sala.asientos.some((a) => a?.bot),
  };
}

const asientoDe = (persona: Persona) => ({ persona_id: persona.id, user_id: persona.user_id, nombre: persona.nombre, emoji: persona.emoji || "", foto: persona.foto || null, color: persona.color ?? null });

async function accion(persona: Persona, body: Record<string, unknown>) {
  const tipo = String(body.accion || "");

  if (tipo === "crear") {
    const juego: Juego = ["truco", "domino"].includes(String(body.juego)) ? body.juego as Juego : "zaperoco";
    const n = juego === "domino" ? 4 : Number(body.n);
    if (![2, 3, 4].includes(n)) throw new Fallo("Elige 2, 3 o 4 jugadores");
    if (juego === "truco" && n === 3) throw new Fallo("El truco clásico se juega de 2 o de 4");
    const meta = juego === "domino" ? (Number(body.meta) === 75 ? 75 : 100) : juego === "truco" ? (Number(body.meta) === 12 ? 12 : 24) : undefined;
    const asientos: Asiento[] = Array(n).fill(null);
    asientos[0] = asientoDe(persona);
    for (let intento = 0; intento < 6; intento++) {
      const codigo = Array.from({ length: 4 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join("");
      const { data, error } = await sb.from("zap_salas").insert({ codigo, creador: persona.id, opciones: juego === "zaperoco" ? { juego, n, rapida: !body.loco && !!body.rapida, loco: !!body.loco } : { juego, n, meta, ...(juego === "domino" ? { capicua: !!body.capicua } : {}) }, asientos }).select("*").single();
      if (error) { if (/duplicate/.test(error.message)) continue; throw new Error(error.message); }
      await sb.from("zap_estado").insert({ sala_id: data.id, estado: null, version: 0 });
      await guardar(data as Sala, 0, null, {});
      return { sala: data.id, codigo };
    }
    throw new Error("No se pudo crear la mesa");
  }

  let salaId = String(body.sala || "");
  if (!salaId && body.codigo) {
    const { data } = await sb.from("zap_salas").select("id").eq("codigo", String(body.codigo).toUpperCase().trim()).maybeSingle();
    if (!data) throw new Fallo("No hay ninguna mesa con ese código");
    salaId = data.id;
  }
  if (!salaId) throw new Fallo("Falta la mesa");

  // Reintenta si otro jugador guardó en medio
  for (let intento = 0; intento < 5; intento++) {
    const { sala, estado, version } = await cargar(salaId);
    let E = estado as ReturnType<typeof Z.nuevaPartida> | null;
    const mio = sala.asientos.findIndex((a) => a && !a.bot && a.persona_id === persona.id);
    const esCreador = sala.creador === persona.id;
    const cambios: Record<string, unknown> = {};
    let extra: Record<string, unknown> = {};

    switch (tipo) {
      case "unirse": {
        if (mio >= 0) return { sala: sala.id, asiento: mio };
        if (sala.estado !== "espera") throw new Fallo("Esa partida ya empezó");
        let s = Number.isInteger(body.asiento) ? Number(body.asiento) : sala.asientos.findIndex((a) => !a);
        if (s < 0 || s >= sala.asientos.length) throw new Fallo("La mesa está llena");
        if (sala.asientos[s] && !sala.asientos[s]!.bot) throw new Fallo("Ese asiento está ocupado");
        if (sala.asientos[s]?.bot && !esCreador) s = sala.asientos.findIndex((a) => !a);
        if (s < 0) throw new Fallo("La mesa está llena");
        sala.asientos[s] = asientoDe(persona);
        extra = { asiento: s };
        break;
      }
      case "sentar": { // cambiarse de asiento (para elegir pareja con 4)
        if (sala.estado !== "espera" || mio < 0) throw new Fallo("Ahora no puedes cambiarte de asiento");
        const s = Number(body.asiento);
        if (!(s >= 0 && s < sala.asientos.length) || (sala.asientos[s] && !sala.asientos[s]!.bot)) throw new Fallo("Ese asiento está ocupado");
        const aqui = sala.asientos[mio];
        sala.asientos[mio] = sala.asientos[s];
        sala.asientos[s] = aqui;
        break;
      }
      case "bot": case "quitar": {
        if (!esCreador) throw new Fallo("Solo quien abrió la mesa puede hacer esto");
        if (sala.estado !== "espera") throw new Fallo("La partida ya empezó");
        const s = Number(body.asiento);
        if (!(s >= 0 && s < sala.asientos.length) || s === mio) throw new Fallo("Asiento no válido");
        if (tipo === "bot") {
          if (sala.asientos[s]) throw new Fallo("Ese asiento está ocupado");
          const usados = sala.asientos.map((a) => a?.nombre);
          sala.asientos[s] = { persona_id: null, nombre: NOMBRES_BOT.find((x) => !usados.includes(x)) || "Bot", bot: true, emoji: "🤖" };
        } else sala.asientos[s] = null;
        break;
      }
      case "salir": {
        if (mio < 0) return { ok: true };
        if (sala.estado === "espera") {
          sala.asientos[mio] = null;
          if (!sala.asientos.some((a) => a && !a.bot)) cambios.estado = "cancelada";
        } else if (sala.estado === "jugando") {
          // Nadie se va gratis: un bot toma su lugar
          const a = sala.asientos[mio]!;
          sala.asientos[mio] = { persona_id: null, nombre: `Bot de ${a.nombre}`, bot: true, emoji: "🤖", antes: a.persona_id } as Asiento;
          if (!sala.asientos.some((x) => x && !x.bot)) cambios.estado = "cancelada";
          else E = turnoBots(sala, E!);
        }
        break;
      }
      case "volver": { // quien se fue y lo reemplazó un bot recupera su asiento
        if (sala.estado !== "jugando") throw new Fallo("La partida no está en juego");
        const s = sala.asientos.findIndex((a) => a?.bot && (a as { antes?: string }).antes === persona.id);
        if (s < 0) throw new Fallo("No tienes asiento en esta mesa");
        sala.asientos[s] = asientoDe(persona);
        break;
      }
      case "a_bot": { // quien abrió la mesa cambia por un bot a alguien que no responde
        if (!esCreador || sala.estado !== "jugando") throw new Fallo("Solo quien abrió la mesa, durante la partida");
        const s = Number(body.asiento);
        const a = sala.asientos[s];
        if (!a || a.bot || s === mio) throw new Fallo("Asiento no válido");
        sala.asientos[s] = { persona_id: null, nombre: `Bot de ${a.nombre}`, bot: true, emoji: "🤖", antes: a.persona_id } as Asiento;
        E = turnoBots(sala, E!);
        break;
      }
      case "empezar": case "otra": {
        if (!esCreador) throw new Fallo("Solo quien abrió la mesa puede empezar");
        if (tipo === "empezar" && sala.estado !== "espera") throw new Fallo("La partida ya empezó");
        if (tipo === "otra" && sala.estado !== "terminada") throw new Fallo("La partida no ha terminado");
        if (sala.asientos.some((a) => !a)) throw new Fallo("Faltan jugadores: siéntalos o pon bots");
        let napaInicial: number[] = [];
        if (tipo === "otra" && body.revancha && E) {
          const min = Math.min(...E.marcador);
          napaInicial = E.marcador.map((v: number, i: number) => (v === min ? i : -1)).filter((i: number) => i >= 0);
        }
        const o = sala.opciones;
        E = o.juego === "domino" ? D.nuevaPartida({ meta: o.meta, capicua: !!o.capicua })
          : o.juego === "truco" ? Z.nuevaPartida({ n: o.n, clasico: true, meta: o.meta, napaInicial: [] })
          : Z.nuevaPartida({ n: o.n, rapida: !!o.rapida, loco: !!o.loco, napaInicial });
        E = turnoBots(sala, E);
        cambios.estado = "jugando";
        break;
      }
      case "cancelar": {
        if (!esCreador) throw new Fallo("Solo quien abrió la mesa puede cerrarla");
        cambios.estado = "cancelada";
        break;
      }
      case "avisar": {
        if (mio < 0 || sala.estado !== "espera") throw new Fallo("Solo se avisa con la mesa esperando");
        if (sala.avisada && Date.now() - Date.parse(sala.avisada) < 10 * 60 * 1000) throw new Fallo("Ya se avisó hace poco. Espera unos minutos.");
        const faltan = sala.asientos.filter((a) => !a).length;
        if (!faltan) throw new Fallo("La mesa ya está completa");
        const NOMBRE: Record<Juego, string> = { zaperoco: "🃏 ¿Un Zaperoco?", truco: "🃏 ¿Un truco?", domino: "🁫 ¿Un dominó?" };
        await sb.rpc("zap_avisar", { p_titulo: NOMBRE[sala.opciones.juego || "zaperoco"], p_cuerpo: `${persona.nombre} abrió una mesa (código ${sala.codigo}). Falta${faltan > 1 ? "n" : ""} ${faltan}.` });
        cambios.avisada = true;
        break;
      }
      case "jugar": {
        if (sala.estado !== "jugando" || !E) throw new Fallo("La partida no está en juego");
        if (mio < 0) throw new Fallo("No estás sentado en esta mesa");
        const a = body.a as { t: string };
        try { E = motorDe(sala).aplicar(E, mio, a); } catch (e) { throw new Fallo((e as Error).message); }
        E = turnoBots(sala, E);
        break;
      }
      case "ver": return { ok: true };
      default: throw new Fallo("Acción desconocida");
    }

    if (E && E.fase === "fin" && sala.estado === "jugando" && cambios.estado !== "cancelada") {
      cambios.estado = "terminada";
      cambios.resultado = resultadoFinal(sala, E);
    }
    if (await guardar(sala, version, E, cambios)) return { ok: true, sala: sala.id, ...extra };
  }
  throw new Fallo("Hay mucho movimiento en la mesa. Vuelve a intentarlo.");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder({ error: "Método no permitido" }, 405);
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(token);
    if (!u?.user) return responder({ error: "Entra en BMSN para jugar" }, 401);
    const { data: persona } = await sb.from("personas").select("*").eq("user_id", u.user.id).maybeSingle();
    if (!persona) return responder({ error: "Tu cuenta aún no está unida a tu perfil (¿Quién eres?)" }, 403);
    const body = await req.json();
    return responder(await accion(persona as Persona, body));
  } catch (e) {
    const esperado = e instanceof Fallo;
    if (!esperado) console.error(e);
    return responder({ error: (e as Error).message || "Error" }, esperado ? 400 : 500);
  }
});
