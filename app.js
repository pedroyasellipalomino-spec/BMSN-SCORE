/* BMSN — app móvil sobre Supabase. Añade ?demo a la URL para probar con datos inventados. */
(() => {
  "use strict";

  // ---------- Utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const TZ = "America/Lima"; // igual que bmsn_mes_actual() en supabase/esquema.sql
  const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  const mesActual = () => hoy().slice(0, 7);
  const sumarDias = (f, n) => { const d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const nombreMes = (m) => `${MESES[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
  const diaSemana = (f) => DIAS[new Date(f + "T12:00:00Z").getUTCDay()];
  const fechaCorta = (f) => `${+f.slice(8)} ${MESES[+f.slice(5, 7) - 1].slice(0, 3)}`;
  const pct = (x) => (isFinite(x) ? Math.round(x * 100) + "%" : "—");
  const dec = (x) => (isFinite(x) ? (Math.round(x * 10) / 10).toString().replace(".", ",") : "—");
  const iniciales = (n) => n.trim().split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  const tono = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const normalizarClave = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const hue = (p) => (Number.isInteger(p.color) ? p.color : tono(p.nombre));
  const avatar = (p, cls = "") => {
    if (!p) return "";
    if (p.foto) return `<span class="av ${cls} foto" style="--h:${hue(p)};background-image:url('${esc(p.foto.replace(/'/g, "%27"))}')" role="img" aria-label="${esc(p.nombre)}"></span>`;
    return `<span class="av ${cls} ${p.emoji ? "emoji" : ""}" style="--h:${hue(p)}">${p.emoji ? esc(p.emoji) : esc(iniciales(p.nombre))}</span>`;
  };
  const EMOJIS = ["😎", "🔥", "🍻", "🍕", "🎮", "⚽", "🎸", "🎧", "🌮", "🍷", "🏀", "🎲", "🦁", "🐺", "🦊", "🐸", "👑", "💀", "🚀", "🌈", "⚡", "🍀", "🎯", "🃏"];
  const COLORES = [80, 140, 180, 210, 260, 300, 340, 15, 40];
  const ICON = {
    cerrar: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    izq: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
    der: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  };

  // ---------- Temas ----------
  const TEMAS = [
    { id: "neon", nombre: "Neón", desc: "Negro y verde lima", bg: "#0b0b0c", c1: "#c8ff2e", c2: "#ff5c2b", ink: "#f4f4ef" },
    { id: "vice", nombre: "Vice City", desc: "Atardecer de Miami", bg: "linear-gradient(160deg,#2a0d45,#140821 55%,#3b1430)", c1: "#ff3ea5", c2: "#23e5d6", ink: "#fff3f8" },
    { id: "escudo", nombre: "Escudo", desc: "Dorado y plata", bg: "#0b0f16", c1: "#e6c46b", c2: "#9fb8d9", ink: "#f1f3f6" },
    { id: "oceano", nombre: "Océano", desc: "Cian y coral", bg: "#04121f", c1: "#2ee6ff", c2: "#ff7a59", ink: "#eaf6ff" },
    { id: "dia", nombre: "Día", desc: "Claro", bg: "#f5f3ee", c1: "#ff4d2e", c2: "#2b59ff", ink: "#141414" },
  ];
  const FONDO_META = { neon: "#0b0b0c", vice: "#140821", escudo: "#0b0f16", oceano: "#04121f", dia: "#f5f3ee" };
  function aplicarTema(id) {
    if (!TEMAS.some((t) => t.id === id)) id = "neon";
    if (id === "neon") delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = id;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", FONDO_META[id]);
    try { localStorage.setItem("bmsn-tema", id); } catch {}
    return id;
  }
  const temaActual = () => document.documentElement.dataset.tema || "neon";

  let toastTimer;
  function toast(msg, error = false) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast ver" + (error ? " error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = "toast"), error ? 4200 : 2400);
  }
  const msgError = (e) => {
    const m = e?.message || String(e);
    if (/permission denied/i.test(m)) return "Sin permiso en la base de datos (faltan los GRANT del esquema).";
    if (/duplicate key.*nombre/i.test(m)) return "Ya existe alguien con ese nombre.";
    if (/rate limit/i.test(m)) return "Demasiados correos seguidos. Espera unos minutos.";
    if (/bucket not found/i.test(m)) return "Las fotos aún no están activadas (falta 03_fotos_admin.sql).";
    if (/row-level security|unauthorized/i.test(m)) return "No tienes permiso para hacer esto.";
    if (/duplicate key.*admins/i.test(m)) return "Ese correo ya es admin.";
    if (/invalid login credentials/i.test(m)) return "No se pudo entrar. Revisa el correo y la contraseña.";
    if (/email address not authorized|email_address_not_authorized/i.test(m)) return "Supabase no deja enviar correos a esa dirección. Entra con la contraseña del grupo.";
    if (/over_email_send_rate_limit|email rate limit/i.test(m)) return "Se alcanzó el límite de correos por hora. Entra con la contraseña del grupo.";
    return m;
  };

  // ---------- Estado ----------
  const S = {
    personas: [], planes: [], encuestas: [], resultados: [], misVotos: {}, votosAdmin: [],
    user: null, admin: false, cargado: false, errorCarga: null,
    periodo: { tipo: "anio", valor: hoy().slice(0, 4) },
    metrica: "asistencia",
    vistaPlanes: "cal", calMes: null, calPersona: undefined, calDia: null,
  };

  // ---------- Capa de datos ----------
  const DEMO = new URLSearchParams(location.search).has("demo");
  const api = DEMO ? crearDemo() : crearSupabase();

  function crearSupabase() {
    const cfg = window.BMSN_CONFIG || {};
    if (!cfg.supabaseUrl || !cfg.supabaseKey) return null;
    if (!window.supabase) {
      // Sin la librería (sin conexión la primera vez): modo lectura con lo último guardado
      const sinRed = () => Promise.reject(new Error("Failed to fetch"));
      return new Proxy({ alCambiarSesion: (fn) => setTimeout(() => fn(null), 0), automatizar: async () => "nada" }, { get: (o, k) => (k in o ? o[k] : sinRed) });
    }
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
    const q = async (p) => { const { data, error } = await p; if (error) throw error; return data; };
    return {
      sb, // lo usa el juego de cartas (cartas.js)
      async cargar() {
        let migracion = true, fotos = true;
        let conDesde = true, conTema = false;
        const personasQ = sb.from("personas").select("*").order("nombre").then((r) => {
          const f = r.data?.[0];
          if (f) { migracion = "user_id" in f; fotos = "foto" in f; conDesde = "desde" in f; conTema = "tema" in f; }
          return r;
        });
        const opcional = (p) => p.then((r) => r.data || []);
        const [personas, planes, asist, encuestas, resultados, participacion, admins, claveGrupo, votantes, nominados] = await Promise.all([
          q(personasQ),
          q(sb.from("planes").select("*").order("fecha", { ascending: false }).order("creado", { ascending: false })),
          q(sb.from("asistencias").select("plan_id,persona_id")),
          q(sb.from("encuestas").select("*").order("mes", { ascending: false }).order("creado", { ascending: false })),
          q(sb.rpc("resultados")),
          opcional(sb.rpc("participacion")),
          opcional(sb.rpc("personas_admin")),
          sb.rpc("clave_grupo_activa").then((r) => (r.error ? null : !!r.data)),
          opcional(sb.rpc("votantes")),
          sb.from("encuestas").select("tipo").limit(1).then((r) => !r.error),
        ]);
        const votos = S.user ? await q(sb.from("votos").select("encuesta_id,user_id,email,opcion,fecha")) : [];
        const jugadoresMes = await opcional(sb.from("jugadores_mes").select("mes,persona_id"));
        const vivos = await opcional(sb.from("planes_vivo").select("*").or(`fin.is.null,fin.gt.${new Date(Date.now() - 864e5).toISOString()}`).order("inicio", { ascending: false }).limit(5));
        const presentesVivo = vivos.length ? await opcional(sb.from("presentes_vivo").select("vivo_id,persona_id,llegada").in("vivo_id", vivos.map((v) => v.id))) : [];
        const convs = await opcional(sb.from("convocatorias").select("*").eq("cancelada", false).is("vivo_id", null).gt("cuando", new Date(Date.now() - 6 * 36e5).toISOString()).order("cuando").limit(10));
        const respConv = convs.length ? await opcional(sb.from("respuestas_conv").select("conv_id,persona_id,respuesta,fecha").in("conv_id", convs.map((c) => c.id))) : [];
        const [valResumen, valoraciones] = await Promise.all([
          opcional(sb.rpc("valoraciones_resumen")),
          S.user ? opcional(sb.from("valoraciones").select("plan_id,persona_id,estrellas,comentario,editado")) : [],
        ]);
        const solicitudes = S.user ? await opcional(sb.from("solicitudes").select("*").order("creado", { ascending: false }).limit(200)) : [];
        const emailsAdmin = S.admin ? await opcional(sb.from("admins").select("email")) : [];
        return { personas, planes, asist, encuestas, resultados, votos, participacion, admins: admins.map((a) => a.persona_id), migracion, fotos, emailsAdmin: emailsAdmin.map((a) => a.email), claveGrupo, conDesde, votantes, nominados, conTema, solicitudes, jugadoresMes, valResumen, valoraciones, vivos, presentesVivo, convs, respConv };
      },
      reclamarAdmin: () => q(sb.rpc("reclamar_admin")),
      guardarPlan: (p) => q(sb.rpc("guardar_plan", { p_id: p.id || null, p_fecha: p.fecha, p_titulo: p.titulo, p_anfitrion: p.anfitrion, p_asistentes: p.asistentes, p_notas: p.notas || "" })),
      borrarPlan: (id) => q(sb.from("planes").delete().eq("id", id)),
      crearPersona: (nombre) => q(sb.from("personas").insert({ nombre })),
      vincular: (id, nombre) => q(sb.rpc("vincular", { p_persona: id || null, p_nombre: nombre || "" })),
      editarPerfil: (id, d, propio) => propio && !S.admin
        ? q(sb.rpc("editar_perfil", { p_nombre: d.nombre, p_bio: d.bio, p_emoji: d.emoji, p_color: d.color }))
        : q(sb.from("personas").update({ nombre: d.nombre, bio: d.bio, emoji: d.emoji, color: d.color, ...(S.conDesde ? { desde: d.desde || null } : {}) }).eq("id", id)),
      desvincular: (id) => q(sb.rpc("desvincular", { p_persona: id })),
      async subirFoto(id, blob) {
        const ruta = `${id}.jpg`;
        const { error } = await sb.storage.from("avatares").upload(ruta, blob, { upsert: true, contentType: "image/jpeg", cacheControl: "3600" });
        if (error) throw error;
        const url = sb.storage.from("avatares").getPublicUrl(ruta).data.publicUrl + "?v=" + Date.now();
        await q(sb.rpc("poner_foto", { p_persona: id, p_url: url }));
      },
      quitarFoto: (id) => q(sb.rpc("poner_foto", { p_persona: id, p_url: null })),
      agregarAdmin: (email) => q(sb.from("admins").insert({ email: email.toLowerCase() })),
      quitarAdmin: (email) => q(sb.from("admins").delete().eq("email", email)),
      borrarPersona: (id) => q(sb.from("personas").delete().eq("id", id)),
      crearEncuesta: (e) => q(sb.from("encuestas").insert(e)),
      borrarEncuesta: (id) => q(sb.from("encuestas").delete().eq("id", id)),
      votar: (id, opcion) => q(sb.rpc("votar", { p_encuesta: id, p_opcion: opcion })),
      ponerTema: (tema) => q(sb.rpc("poner_tema", { p_tema: tema })),
      pedirAsistencia: (plan) => q(sb.rpc("pedir_asistencia", { p_plan: plan })),
      proponerPlan: (p) => q(sb.rpc("proponer_plan", { p_fecha: p.fecha, p_titulo: p.titulo, p_anfitrion: p.anfitrion, p_asistentes: p.asistentes, p_notas: p.notas || "" })),
      resolverSolicitud: (id, ok) => q(sb.rpc("resolver_solicitud", { p_id: id, p_aprobar: ok })),
      guardarSuscripcion: (j) => q(sb.rpc("guardar_suscripcion", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth })),
      borrarSuscripcion: (endpoint) => q(sb.rpc("borrar_suscripcion", { p_endpoint: endpoint })),
      probarAviso: () => q(sb.rpc("probar_aviso")),
      hacerCopia: () => q(sb.rpc("hacer_copia")),
      listarCopias: () => q(sb.rpc("listar_copias")),
      descargarCopia: (id) => q(sb.rpc("descargar_copia", { p_id: id ?? null })),
      automatizar: () => sb.rpc("automatizar_encuestas").then((r) => (r.error ? "nada" : r.data)),
      convocar: (d) => q(sb.rpc("convocar_plan", { p_titulo: d.titulo, p_anfitrion: d.anfitrion || null, p_lugar: d.lugar || "", p_cuando: d.cuando, p_notas: d.notas || "" })),
      responderConv: (id, r) => q(sb.rpc("responder_convocatoria", { p_conv: id, p_respuesta: r })),
      cancelarConv: (id) => q(sb.rpc("cancelar_convocatoria", { p_conv: id })),
      empezarConv: (id) => q(sb.rpc("empezar_convocatoria", { p_conv: id })),
      empezarVivo: (d) => q(sb.rpc("empezar_plan_vivo", { p_titulo: d.titulo, p_anfitrion: d.anfitrion || null, p_notas: d.notas || "" })),
      editarVivo: (id, d) => q(sb.rpc("editar_plan_vivo", { p_vivo: id, p_titulo: d.titulo, p_anfitrion: d.anfitrion || null, p_notas: d.notas || "" })),
      estoyAqui: (id, persona) => q(sb.rpc("estoy_aqui", { p_vivo: id, p_persona: persona || null })),
      quitarPresente: (id, persona) => q(sb.rpc("quitar_presente", { p_vivo: id, p_persona: persona || null })),
      terminarVivo: (id) => q(sb.rpc("terminar_plan_vivo", { p_vivo: id })),
      borrarVivo: (id) => q(sb.rpc("borrar_plan_vivo", { p_vivo: id })),
      valorar: (plan, estrellas, comentario) => q(sb.rpc("valorar_plan", { p_plan: plan, p_estrellas: estrellas, p_comentario: comentario || "" })),
      ponerJugadorMes: (mes, persona) => q(sb.from("jugadores_mes").upsert({ mes, persona_id: persona })),
      quitarJugadorMes: (mes) => q(sb.from("jugadores_mes").delete().eq("mes", mes)),
      votarVarios: (id, opciones) => q(sb.rpc("votar_varios", { p_encuesta: id, p_opciones: opciones })),
      cerrarEncuesta: (id) => q(sb.from("encuestas").update({ cerrada: true }).eq("id", id)),
      entrar: async (email) => { const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) throw error; },
      async entrarConCodigo(email, codigo) {
        const { error } = await sb.auth.verifyOtp({ email, token: codigo, type: "email" });
        if (error) throw new Error(/expired|invalid/i.test(error.message) ? "Código incorrecto o vencido. Pide uno nuevo." : error.message);
        await sb.rpc("asegurar_cuenta");
      },
      salir: () => sb.auth.signOut(),
      alCambiarSesion: (fn) => sb.auth.onAuthStateChange((ev, s) => setTimeout(() => fn(s?.user ?? null), 0)),
    };
  }

  function crearDemo() {
    const uid = () => Math.random().toString(36).slice(2, 10);
    const personas = ["Ana", "Luis", "Pedro", "Camila", "Diego", "Valeria", "Mateo", "Sofía"].map((n, i) => ({ id: uid(), nombre: n, user_id: i % 3 === 1 ? "otro" + i : null, bio: i === 1 ? "El que nunca falta al asado" : "", emoji: i === 4 ? "🔥" : "", color: null, desde: i === 6 ? sumarDias(hoy(), -70) : null }));
    const titulos = ["Asado", "Noche de pelis", "Cumple", "Juegos de mesa", "Fútbol", "Karaoke", "Cena", "Playa"];
    const planes = [], asist = [];
    let f = hoy();
    for (let i = 0; i < 26; i++) {
      f = sumarDias(f, -(3 + (i * 7) % 9));
      const id = uid();
      const van = personas.filter((p, j) => (i + j * 3) % 5 !== 0 && (j + i) % 7 !== 3);
      planes.push({ id, fecha: f, titulo: titulos[i % titulos.length], anfitrion: i % 4 === 3 ? null : van[(i * 5) % van.length].id, notas: "", importado: i > 6 });
      van.forEach((p) => asist.push({ plan_id: id, persona_id: p.id }));
    }
    const m = mesActual(), ant = sumarDias(m + "-01", -1).slice(0, 7);
    const nombresDemo = personas.map((p) => p.nombre).sort((a, b) => a.localeCompare(b));
    const encuestas = [
      { id: "n1", mes: m, tipo: "nominacion", max_votos: 3, cerrada: false, creado: new Date().toISOString(), pregunta: `Jugador del mes · ${MESES[+m.slice(5) - 1]}`, opciones: nombresDemo },
      { id: "e1", mes: m, tipo: "simple", max_votos: 1, cerrada: false, pregunta: "¿Cuál fue el mejor plan del mes?", opciones: ["Asado", "Karaoke", "Noche de pelis", "Playa"] },
      { id: "n0", mes: ant, tipo: "nominacion", max_votos: 3, cerrada: true, pregunta: `Jugador del mes · ${MESES[+ant.slice(5) - 1]}`, opciones: nombresDemo },
      { id: "f0", mes: ant, tipo: "final", max_votos: 1, cerrada: true, padre: "n0", pregunta: `¿Quién es el jugador de ${MESES[+ant.slice(5) - 1]}?`, opciones: ["Diego", "Luis", "Camila"] },
    ];
    const votos = { n1: { Ana: 4, Diego: 3, Luis: 3, Sofía: 2, Mateo: 1 }, e1: { Asado: 4, Karaoke: 2, "Noche de pelis": 1 },
      n0: { Diego: 6, Luis: 5, Camila: 4, Ana: 2 }, f0: { Diego: 5, Luis: 3, Camila: 1 } };
    const mio = {};
    let user = null, listener = () => {};
    const emailsAdmin = [];
    const solicitudes = [];
    const jugMes = [];
    const vivos = [], presVivo = [];
    const convs = [{ id: "c1", titulo: "Pichanga + parrilla", anfitrion: null, lugar: "Cancha de siempre", cuando: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 11) + "23:00:00Z", notas: "Llevad camiseta oscura", creado_por: personas[1].id, creado: new Date(Date.now() - 3 * 36e5).toISOString(), cancelada: false, vivo_id: null }];
    const respConv = [{ conv_id: "c1", persona_id: personas[1].id, respuesta: "voy" }, { conv_id: "c1", persona_id: personas[4].id, respuesta: "voy" }, { conv_id: "c1", persona_id: personas[3].id, respuesta: "quizas" }, { conv_id: "c1", persona_id: personas[7].id, respuesta: "no" }];
    // Valoraciones de ejemplo en los planes recientes
    const vals = [];
    [...planes].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8).forEach((pl, i) => asist.filter((a) => a.plan_id === pl.id).forEach((a, j) => {
      if ((i + j) % 3 !== 2) vals.push({ plan_id: pl.id, persona_id: a.persona_id, estrellas: [5, 4, 4, 3, 5, 2, 4, 5][(i * 3 + j) % 8], comentario: j === 0 ? ["Épico", "Muy bien", "Faltó comida", ""][i % 4] : "", editado: new Date().toISOString() });
    }));
    const copias = [{ id: 1, creada: sumarDias(hoy(), -3) + "T08:15:00Z", planes: 26, personas: 8, votos: 21 }];
    const pausa = () => new Promise((r) => setTimeout(r, 120));
    return {
      async cargar() {
        await pausa();
        return {
          personas: [...personas].sort((a, b) => a.nombre.localeCompare(b.nombre)),
          planes: [...planes].sort((a, b) => b.fecha.localeCompare(a.fecha)),
          asist: [...asist], encuestas: [...encuestas],
          resultados: Object.entries(votos).flatMap(([e, o]) => Object.entries(o).map(([opcion, n]) => ({ encuesta_id: e, opcion, votos: n }))),
          votos: user ? Object.entries(mio).flatMap(([e, o]) => o.opciones.map((opcion) => ({ encuesta_id: e, user_id: user.id, email: user.email, opcion, fecha: o.fecha }))) : [],
          votantes: Object.entries(votos).map(([e, o]) => ({ encuesta_id: e, n: Math.max(0, ...Object.values(o)) + (mio[e] ? 1 : 0) })), nominados: true,
          participacion: personas.map((p, i) => ({ persona_id: p.id, votos: p.user_id === "demo" ? Object.keys(mio).length : (i % 3) + 1 })),
          admins: personas.filter((p) => p.user_id === "demo").map((p) => p.id),
          migracion: true, fotos: true, claveGrupo: true, conDesde: true, conTema: true, solicitudes: [...solicitudes], jugadoresMes: [...jugMes],
          convs: convs.filter((c) => !c.cancelada && !c.vivo_id && Date.parse(c.cuando) > Date.now() - 6 * 36e5).sort((a, b) => a.cuando.localeCompare(b.cuando)).map((c) => ({ ...c })), respConv: respConv.map((r) => ({ ...r })),
          vivos: vivos.map((v) => ({ ...v })), presentesVivo: presVivo.map((x) => ({ ...x })),
          valResumen: Object.values(vals.filter((v) => asist.some((a) => a.plan_id === v.plan_id && a.persona_id === v.persona_id)).reduce((o, v) => {
            const r = (o[v.plan_id] ??= { plan_id: v.plan_id, suma: 0, n: 0 }); r.suma += v.estrellas; r.n++; return o; }, {})).map((r) => ({ plan_id: r.plan_id, media: r.suma / r.n, n: r.n })),
          valoraciones: !user ? [] : /^miembro/i.test(user.email) ? vals.filter((v) => v.persona_id === personas.find((x) => x.user_id === user.id)?.id).map((v) => ({ ...v })) : vals.map((v) => ({ ...v })), emailsAdmin: user ? [user.email, ...emailsAdmin] : [],
        };
      },
      reclamarAdmin: async () => !/^miembro/i.test(user?.email || ""), // demo: "miembro…@" entra como miembro
      async guardarPlan(p) {
        let pl = planes.find((x) => x.id === p.id);
        if (!pl) { pl = { id: uid() }; planes.push(pl); }
        Object.assign(pl, { fecha: p.fecha, titulo: p.titulo, anfitrion: p.anfitrion, notas: p.notas || "" });
        for (let i = asist.length - 1; i >= 0; i--) if (asist[i].plan_id === pl.id) asist.splice(i, 1);
        new Set([...p.asistentes, p.anfitrion].filter(Boolean)).forEach((x) => asist.push({ plan_id: pl.id, persona_id: x }));
      },
      async borrarPlan(id) { planes.splice(planes.findIndex((x) => x.id === id), 1); },
      async crearPersona(nombre) {
        if (personas.some((p) => p.nombre.toLowerCase() === nombre.toLowerCase())) throw new Error("duplicate key nombre");
        personas.push({ id: uid(), nombre });
      },
      async vincular(id, nombre) {
        if (personas.some((p) => p.user_id === user.id)) return;
        let p = id ? personas.find((x) => x.id === id) : personas.find((x) => x.nombre.toLowerCase() === nombre.trim().toLowerCase());
        if (p && p.user_id) throw new Error("Ese perfil ya pertenece a otra cuenta");
        if (!p) { p = { id: uid(), nombre: nombre.trim() }; personas.push(p); }
        Object.assign(p, { user_id: user.id, vinculado: new Date().toISOString() });
      },
      async editarPerfil(id, d) { Object.assign(personas.find((p) => p.id === id), d); },
      async desvincular(id) { Object.assign(personas.find((p) => p.id === id), { user_id: null, vinculado: null }); },
      async subirFoto(id, blob) { personas.find((p) => p.id === id).foto = URL.createObjectURL(blob); },
      async quitarFoto(id) { personas.find((p) => p.id === id).foto = null; },
      async agregarAdmin(email) { emailsAdmin.push(email.toLowerCase()); },
      async quitarAdmin(email) { emailsAdmin.splice(emailsAdmin.indexOf(email), 1); },
      async borrarPersona(id) { personas.splice(personas.findIndex((x) => x.id === id), 1); },
      async crearEncuesta(e) { const id = uid(); encuestas.unshift({ id, tipo: "simple", max_votos: 1, cerrada: false, ...e }); votos[id] = {}; },
      async borrarEncuesta(id) { encuestas.splice(encuestas.findIndex((x) => x.id === id), 1); },
      async votarVarios(id, opciones) {
        votos[id] ??= {};
        (mio[id]?.opciones || []).forEach((o) => votos[id][o]--);
        opciones.forEach((o) => (votos[id][o] = (votos[id][o] || 0) + 1));
        mio[id] = { opciones, fecha: new Date().toISOString() };
      },
      async votar(id, opcion) { return this.votarVarios(id, [opcion]); },
      async ponerTema() {},
      async convocar(d) {
        const yo = personas.find((x) => x.user_id === user?.id)?.id;
        const id = uid();
        convs.push({ id, titulo: d.titulo, anfitrion: d.anfitrion || null, lugar: d.anfitrion ? "" : d.lugar || "", cuando: d.cuando, notas: d.notas || "", creado_por: yo, creado: new Date().toISOString(), cancelada: false, vivo_id: null });
        respConv.push({ conv_id: id, persona_id: yo, respuesta: "voy" });
      },
      async responderConv(id, r) {
        const yo = personas.find((x) => x.user_id === user?.id)?.id;
        const i = respConv.findIndex((x) => x.conv_id === id && x.persona_id === yo); if (i >= 0) respConv.splice(i, 1);
        if (r) respConv.push({ conv_id: id, persona_id: yo, respuesta: r });
      },
      async cancelarConv(id) { convs.find((c) => c.id === id).cancelada = true; },
      async empezarConv(id) {
        const c = convs.find((x) => x.id === id);
        await this.empezarVivo({ titulo: c.titulo, anfitrion: c.anfitrion, notas: [c.lugar, c.notas].filter(Boolean).join(" · ") });
        c.vivo_id = vivos[0].id;
      },
      async empezarVivo(d) {
        if (vivos.some((v) => !v.fin)) throw new Error("Ya hay un plan en vivo. Únete con «Estoy aquí».");
        const yo = personas.find((x) => x.user_id === user?.id)?.id;
        const v = { id: uid(), titulo: d.titulo, anfitrion: d.anfitrion || null, notas: d.notas || "", iniciado_por: yo, inicio: new Date().toISOString(), fin: null, plan_id: null };
        vivos.unshift(v);
        [...new Set([yo, d.anfitrion].filter(Boolean))].forEach((x) => presVivo.push({ vivo_id: v.id, persona_id: x, llegada: v.inicio }));
      },
      async editarVivo(id, d) { Object.assign(vivos.find((v) => v.id === id), { titulo: d.titulo, anfitrion: d.anfitrion || null, notas: d.notas || "" }); },
      async estoyAqui(id, persona) {
        const q2 = persona || personas.find((x) => x.user_id === user?.id)?.id;
        if (!presVivo.some((x) => x.vivo_id === id && x.persona_id === q2)) presVivo.push({ vivo_id: id, persona_id: q2, llegada: new Date().toISOString() });
      },
      async quitarPresente(id, persona) {
        const q2 = persona || personas.find((x) => x.user_id === user?.id)?.id;
        const i = presVivo.findIndex((x) => x.vivo_id === id && x.persona_id === q2); if (i >= 0) presVivo.splice(i, 1);
      },
      async terminarVivo(id) {
        const v = vivos.find((x) => x.id === id);
        const gente = presVivo.filter((x) => x.vivo_id === id).map((x) => x.persona_id);
        v.fin = new Date().toISOString();
        if (!gente.length) return;
        const pl = { id: uid(), fecha: hoy(), titulo: v.titulo, anfitrion: v.anfitrion, notas: v.notas };
        planes.push(pl); v.plan_id = pl.id;
        const directo = !/^miembro/i.test(user?.email || "");
        gente.forEach((g) => (directo ? asist.push({ plan_id: pl.id, persona_id: g })
          : solicitudes.unshift({ id: uid(), tipo: "asistencia", persona_id: g, plan_id: pl.id, estado: "pendiente", creado: v.fin, datos: {} })));
      },
      async borrarVivo(id) { vivos.splice(vivos.findIndex((v) => v.id === id), 1); },
      async valorar(plan, estrellas, comentario) {
        const yo = personas.find((x) => x.user_id === user?.id)?.id;
        const i = vals.findIndex((v) => v.plan_id === plan && v.persona_id === yo);
        if (i >= 0) vals.splice(i, 1);
        if (estrellas) vals.push({ plan_id: plan, persona_id: yo, estrellas, comentario: (comentario || "").trim().slice(0, 200), editado: new Date().toISOString() });
      },
      async ponerJugadorMes(mes, persona) { const i = jugMes.findIndex((j) => j.mes === mes); if (i >= 0) jugMes.splice(i, 1); jugMes.push({ mes, persona_id: persona }); },
      async quitarJugadorMes(mes) { const i = jugMes.findIndex((j) => j.mes === mes); if (i >= 0) jugMes.splice(i, 1); },
      async automatizar() { return "nada"; },
      async pedirAsistencia(plan) { solicitudes.unshift({ id: uid(), tipo: "asistencia", persona_id: personas.find((p) => p.user_id === user?.id)?.id, plan_id: plan, estado: "pendiente", creado: new Date().toISOString(), datos: {} }); },
      async proponerPlan(pp) { solicitudes.unshift({ id: uid(), tipo: "plan", persona_id: personas.find((p) => p.user_id === user?.id)?.id, estado: "pendiente", creado: new Date().toISOString(), datos: pp }); },
      async resolverSolicitud(id, ok) {
        const so = solicitudes.find((x) => x.id === id); so.estado = ok ? "aprobada" : "rechazada";
        if (!ok) return;
        if (so.tipo === "asistencia") asist.push({ plan_id: so.plan_id, persona_id: so.persona_id });
        else await this.guardarPlan({ ...so.datos, id: null });
      },
      async guardarSuscripcion() {}, async borrarSuscripcion() {}, async probarAviso() {},
      async hacerCopia() { copias.unshift({ id: copias.length + 1, creada: new Date().toISOString(), planes: planes.length, personas: personas.length, votos: 0 }); },
      async listarCopias() { return copias; },
      async descargarCopia() { return { version: 1, fecha: new Date().toISOString(), personas, planes, asistencias: asist, encuestas }; },
      async cerrarEncuesta(id) { encuestas.find((e) => e.id === id).cerrada = true; },
      async entrar() { await pausa(); },
      async salir() { user = null; listener(null); },
      async entrarConClave(email, clave) {
        if (normalizarClave(clave) !== "demo bmsn") throw new Error("Contraseña del grupo incorrecta");
        user = { id: "demo", email }; setTimeout(() => listener(user), 200);
      },
      async ponerClaveGrupo() {},
      async entrarConCodigo(email, codigo) {
        if (codigo !== "123456") throw new Error("Código incorrecto o vencido. En la demo el código es 123456.");
        user = { id: "demo", email }; setTimeout(() => listener(user), 200);
      },
      alCambiarSesion(fn) { listener = fn; fn(null); },
    };
  }

  async function cargar() {
    try {
      let d;
      try {
        d = await api.cargar();
        S.sinConexion = null;
        if (!DEMO) guardar("bmsn-cache", JSON.stringify({ t: Date.now(), personas: d.personas, planes: d.planes, asist: d.asist, encuestas: d.encuestas,
          resultados: d.resultados, votantes: d.votantes, participacion: d.participacion, admins: d.admins, jugadoresMes: d.jugadoresMes, valResumen: d.valResumen }));
      } catch (e) {
        // Sin conexión: se muestra lo último guardado en este aparato (solo datos públicos del grupo)
        const cache = JSON.parse(leer("bmsn-cache") || "null");
        if (!cache || navigator.onLine !== false && !/fetch|network|load failed/i.test(e?.message || "")) throw e;
        d = { ...cache, votos: [], solicitudes: [], valoraciones: [], emailsAdmin: [], migracion: true, fotos: true, nominados: true, conDesde: true, conTema: true, claveGrupo: null };
        S.sinConexion = cache.t;
      }
      S.ultimaCarga = Date.now();
      const porPlan = {};
      d.asist.forEach((a) => (porPlan[a.plan_id] ??= []).push(a.persona_id));
      S.personas = d.personas;
      S.planes = d.planes.map((p) => ({ ...p, asistentes: porPlan[p.id] || [] }));
      S.encuestas = d.encuestas;
      S.resultados = d.resultados;
      S.misVotos = {};
      S.misVotosLista = d.votos.filter((v) => v.user_id === S.user?.id);
      S.misVotosLista.forEach((v) => (S.misVotos[v.encuesta_id] ??= []).push(v.opcion));
      S.votantes = Object.fromEntries((d.votantes || []).map((x) => [x.encuesta_id, Number(x.n)]));
      S.nominados = d.nominados !== false;
      S.participacion = Object.fromEntries((d.participacion || []).map((x) => [x.persona_id, Number(x.votos)]));
      S.adminIds = new Set(d.admins || []);
      S.migracion = d.migracion !== false;
      S.fotos = d.fotos !== false;
      S.emailsAdmin = d.emailsAdmin || [];
      S.solicitudes = d.solicitudes || [];
      S.jugadoresMes = d.jugadoresMes || [];
      S.valMedia = Object.fromEntries((d.valResumen || []).map((x) => [x.plan_id, { media: Number(x.media), n: Number(x.n) }]));
      S.valoraciones = d.valoraciones || [];
      S.convs = (d.convs || []).map((c) => ({ ...c, resp: (d.respConv || []).filter((r) => r.conv_id === c.id) }));
      S.vivos = (d.vivos || []).map((v) => ({ ...v, presentes: (d.presentesVivo || []).filter((x) => x.vivo_id === v.id).sort((a, b) => a.llegada.localeCompare(b.llegada)).map((x) => x.persona_id) }));
      S.conDesde = d.conDesde !== false;
      S.conTema = !!d.conTema;
      S.claveGrupo = d.claveGrupo ?? null; // null = aún no se ejecutó 04_clave_grupo.sql
      S.yo = S.user ? S.personas.find((p) => p.user_id && p.user_id === S.user.id) || null : null;
      if (S.yo?.tema && S.yo.tema !== temaActual()) aplicarTema(S.yo.tema);
      S.votosAdmin = S.admin ? d.votos : [];
      S.errorCarga = null;
    } catch (e) {
      S.errorCarga = msgError(e);
    }
    S.cargado = true;
    render();
  }

  // ---------- Cálculos ----------
  const persona = (id) => S.personas.find((p) => p.id === id);

  function planesPeriodo() {
    const { tipo, valor } = S.periodo;
    return tipo === "todo" ? S.planes : S.planes.filter((p) => p.fecha.startsWith(valor));
  }

  const esMiembroEn = (pe, fecha) => !pe?.desde || fecha >= pe.desde;

  function stats(planesTodos) {
    const ordenTodos = [...planesTodos].sort((a, b) => b.fecha.localeCompare(a.fecha));
    return S.personas.map((pe) => {
      const orden = ordenTodos.filter((p) => esMiembroEn(pe, p.fecha) || p.asistentes.includes(pe.id));
      const planes = orden;
      const meses = new Set(planes.map((p) => p.fecha.slice(0, 7))).size;
      const fue = orden.filter((p) => p.asistentes.includes(pe.id));
      const casas = planes.filter((p) => p.anfitrion === pe.id).length;
      let racha = 0;
      for (const p of orden) { if (p.asistentes.includes(pe.id)) racha++; else break; }
      return {
        p: pe, asistencias: fue.length, casas, racha, total: planes.length,
        pctAsistencia: planes.length ? fue.length / planes.length : NaN,
        pctCasa: fue.length ? casas / fue.length : NaN,
        promMes: meses ? fue.length / meses : NaN,
        ultimo: fue[0]?.fecha,
      };
    });
  }

  function ranking(planes) {
    const k = S.metrica === "casas" ? (r) => [r.casas, r.pctCasa || 0] : (r) => [r.pctAsistencia || 0, r.asistencias];
    return stats(planes).sort((a, b) => { const [a1, a2] = k(a), [b1, b2] = k(b); return b1 - a1 || b2 - a2 || a.p.nombre.localeCompare(b.p.nombre); });
  }

  function periodosDisponibles(tipo) {
    const s = new Set(S.planes.map((p) => p.fecha.slice(0, tipo === "mes" ? 7 : 4)));
    s.add(tipo === "mes" ? mesActual() : hoy().slice(0, 4));
    return [...s].sort();
  }

  // ---------- Vistas ----------
  const vistaActual = () => {
    let v = (location.hash.slice(1).match(/^(inicio|planes|encuestas|gente|admin|cartas|arcade)(?=\/|$)/) || ["inicio"])[0];
    if (v === "arcade") v = "cartas"; // el Arcade (Zaperoco, truco y dominó) vive en cartas.js
    return v === "admin" && !S.admin ? "inicio" : v;
  };

  function render() {
    const v = vistaActual();
    $$(".nav a").forEach((a) => a.classList.toggle("activo", a.dataset.nav === v));
    $('.nav a[data-nav="inicio"]')?.classList.toggle("en-vivo", !!(S.cargado && vivoActivo()));
    renderCuenta();
    if (!api) { $("#vista").innerHTML = bannerError("BMSN no está conectado a la base de datos (falta config.js)."); return; }
    if (!S.cargado) return;
    const err = S.errorCarga ? bannerError("No se pudieron cargar los datos: " + esc(S.errorCarga)) : "";
    const demo = DEMO ? `<div class="banner"><span>Modo demo: datos inventados, nada se guarda.</span></div>` : "";
    const mig = !S.migracion && S.admin ? bannerError("Falta activar los perfiles: ejecuta <b>supabase/02_perfiles.sql</b> en Supabase.") : "";
    const sinPerfil = S.user && S.migracion && !S.yo && S.cargado ? `<div class="banner"><span>Tu correo aún no está unido a tu perfil.</span><button class="btn chico" data-a="quien-soy">¿Quién eres?</button></div>` : "";
    const inst = v === "inicio" ? bannerInstalar() || bannerAvisos() : "";
    if (v !== "cartas") window.Cartas?.desmontar();
    const off = S.sinConexion ? `<div class="banner"><span>📡 Sin conexión: mostrando lo guardado el ${fechaCorta(new Date(S.sinConexion).toLocaleDateString("en-CA", { timeZone: TZ }))}. Se actualizará al volver la señal.</span></div>` : "";
    if (v === "cartas") {
      // 🃏 Zaperoco vive en cartas.js (módulo aparte); aquí solo se le da su sitio
      $("#vista").innerHTML = off + demo + err + `<div id="cartas-raiz"><div class="cargando">Cargando…</div></div>`;
      window.Cartas?.montar($("#cartas-raiz"));
      document.body.classList.toggle("es-admin", S.admin);
      return;
    }
    queueMicrotask(tickCuenta);
    $("#vista").innerHTML = off + demo + mig + err + sinPerfil + inst + { inicio: vInicio, planes: vPlanes, encuestas: vEncuestas, gente: vGente, admin: vAdmin }[v]();
    document.body.classList.toggle("es-admin", S.admin);
    const nPend = S.admin ? (S.solicitudes || []).filter((x) => x.estado === "pendiente").length : 0;
    $$(".btn-admin-top, .nav-admin").forEach((el) => (nPend ? el.setAttribute("data-pend", nPend) : el.removeAttribute("data-pend")));
    if (v === "admin") pintarCopias();
    document.body.classList.toggle("miembro", !!S.user && !S.admin);
    document.body.classList.toggle("sin-perfil", !!S.user && !S.admin && !S.yo);
  }

  const bannerError = (m) => `<div class="banner error">${m}</div>`;

  function bannerSesion(texto) {
    if (S.admin) return "";
    if (!S.user) return `<div class="banner"><span>${texto}</span><button class="btn chico" data-a="login">Entrar</button></div>`;
    return `<div class="banner"><span>Puedes votar, editar tu perfil y proponer planes con ＋. El admin los aprueba.</span></div>`;
  }

  function renderCuenta() {
    const b = $("#btn-cuenta");
    if (!S.user) { b.innerHTML = `<span class="txt">Entrar</span>`; return; }
    const yo = S.yo || { nombre: S.user.email.split("@")[0] };
    b.innerHTML = `${avatar(yo, "sm")}<span class="txt">${esc(yo.nombre)}</span>${S.admin ? '<span class="insignia mini">Admin</span>' : ""}`;
  }

  function selectorPeriodo() {
    const { tipo, valor } = S.periodo;
    let flechas = "";
    if (tipo !== "todo") {
      const lista = periodosDisponibles(tipo);
      const i = lista.indexOf(valor);
      flechas = `<div class="flechas">
        <button data-a="per-mover" data-v="-1" ${i <= 0 ? "disabled" : ""} aria-label="Anterior">${ICON.izq}</button>
        <span class="lbl">${tipo === "mes" ? nombreMes(valor) : valor}</span>
        <button data-a="per-mover" data-v="1" ${i >= lista.length - 1 ? "disabled" : ""} aria-label="Siguiente">${ICON.der}</button>
      </div>`;
    }
    return `<div class="periodo">
      <div class="seg">${[["mes", "Mes"], ["anio", "Año"], ["todo", "Todo"]].map(([k, l]) => `<button class="${tipo === k ? "on" : ""}" data-a="per-tipo" data-v="${k}">${l}</button>`).join("")}</div>
      ${flechas}
    </div>`;
  }

  function vInicio() {
    if (!S.personas.length) {
      return bannerSesion("Entra con tu correo para empezar a anotar.") + `<div class="vacio">
        <div class="h2">Bienvenido a BMSN</div>
        <p>Primero añade a la gente del grupo.<br>Después anota cada plan con el botón ＋.</p>
        <button class="btn solo-gestion" data-a="nueva-persona">Añadir personas</button>
      </div>`;
    }
    const planes = planesPeriodo();
    const rk = ranking(planes);
    const casas = planes.filter((p) => p.anfitrion).length;
    const prom = planes.length ? planes.reduce((a, p) => a + p.asistentes.length, 0) / planes.length : NaN;
    const { tipo, valor } = S.periodo;
    const etiqueta = tipo === "todo" ? "en total" : tipo === "mes" ? `en ${MESES[+valor.slice(5) - 1]}` : `en ${valor}`;
    const val = (r) => (S.metrica === "casas" ? r.casas : pct(r.pctAsistencia));
    const top = rk.slice(0, 3);
    const podio = top.length === 3 ? `<div class="podio">
        ${[[top[1], "dos", 2], [top[0], "uno", 1], [top[2], "tres", 3]].map(([r, c, n]) => `
          <div class="p ${c}" data-a="perfil" data-id="${r.p.id}">
            ${avatar(r.p)}<div class="nom">${esc(r.p.nombre)}</div><div class="val">${val(r)}</div>
            <div class="base">${n}</div>
          </div>`).join("")}
      </div>` : "";
    const max = Math.max(1, ...rk.map((r) => r.casas));
    const resto = top.length === 3 ? rk.slice(3) : rk;
    const g = ganadores()[0];
    const cartel = g && g.mes >= sumarDias(mesActual() + "-01", -45).slice(0, 7) ? `<button class="ganador-cartel mini" ${accionGanador(g)}>${g.nombres.map((n) => avatar(personaPorNombre(n) || { nombre: n })).join("")}<div><span class="eyebrow">🏆 Jugador de ${MESES[+g.mes.slice(5) - 1]}</span><div class="h3">${esc(g.nombres.join(" y "))}</div></div></button>` : "";
    const dispW = wrappedDisponible();
    const anioW = dispW?.anio;
    const nW = dispW ? S.planes.filter((x) => x.fecha.startsWith(anioW)).length : 0;
    const tarjetaW = nW >= 5 ? `<button class="wrapped-tarjeta" data-a="wrapped" data-v="${anioW}"><span class="wt-ic">🎁</span><span><span class="eyebrow">${dispW?.publico ? "Ya disponible" : "Vista previa · solo admin · sale el 29 dic"}</span><b>BMSN Wrapped ${anioW}</b><span class="sub">Tu año en planes, en 1 minuto</span></span><span class="wt-flecha">→</span></button>` : "";
    const pv = planPorValorar();
    const tarjetaV = pv ? `<button class="wrapped-tarjeta val-aviso" data-a="ver-plan" data-id="${pv.id}"><span class="wt-ic">⭐</span><span><span class="eyebrow">Pendiente de valorar · ${diaSemana(pv.fecha)} ${fechaCorta(pv.fecha)}</span><b>${esc(pv.titulo)}</b><span class="sub">¿Qué tal estuvo? Ponle estrellas</span></span><span class="wt-flecha">→</span></button>` : "";
    window.Cartas?.precargar();
    const tarjetaZ = window.Cartas ? window.Cartas.tarjetaInicio() : "";
    return cuentaAtras() + tarjetaVivo() + cartel + tarjetaW + tarjetaV + tarjetaZ + `<div class="inicio-grid"><div class="col-a">
      ${selectorPeriodo()}
      <div class="hero">
        <div><div class="display">${planes.length}</div><div class="sub">plan${planes.length === 1 ? "" : "es"} ${etiqueta}</div></div>
        <div class="mini"><b>${dec(prom)}</b><span class="sub">personas por plan</span><b style="margin-top:10px">${casas}</b><span class="sub">en casa de alguien</span></div>
      </div>
      ${resumenMeses()}
      </div><div class="col-b seccion">
        <div class="cab"><span class="eyebrow">Ranking</span>
          <div class="seg">${[["asistencia", "Asistencia"], ["casas", "Puso casa"]].map(([k, l]) => `<button class="${S.metrica === k ? "on" : ""}" data-a="metrica" data-v="${k}">${l}</button>`).join("")}</div>
        </div>
        ${planes.length ? podio + (resto.length ? `<div class="lista">${resto.map((r, i) => `
          <button class="fila" data-a="perfil" data-id="${r.p.id}">
            <span class="pos">${i + 1 + (rk.length - resto.length)}</span>${avatar(r.p)}
            <span class="cuerpo"><div class="nom">${esc(r.p.nombre)}</div>
              <div class="det">${r.asistencias} de ${r.total} planes · 🏠 ${r.casas}</div>
              <div class="barrita"><i style="width:${S.metrica === "casas" ? (r.casas / max) * 100 : (r.pctAsistencia || 0) * 100}%"></i></div>
            </span>
            <span class="der"><div class="big">${val(r)}</div></span>
          </button>`).join("")}</div>` : "")
        : `<div class="vacio"><p>No hay planes en este periodo.</p><button class="btn solo-gestion" data-a="nuevo-plan">＋ Anotar un plan</button></div>`}
      </div></div>${masEstadisticas(planes)}`;
  }


  // ---------- Más estadísticas ----------
  const DIAS_L = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const diaIdx = (f) => (new Date(f + "T12:00:00Z").getUTCDay() + 6) % 7; // 0 = lunes

  function periodoAnterior() {
    const { tipo, valor } = S.periodo;
    if (tipo === "mes") return { valor: sumarDias(valor + "-01", -1).slice(0, 7), etiqueta: nombreMes(sumarDias(valor + "-01", -1).slice(0, 7)) };
    if (tipo === "anio") return { valor: String(+valor - 1), etiqueta: String(+valor - 1) };
    return null;
  }
  function resumen(planes) {
    const gente = new Set(planes.flatMap((x) => x.asistentes));
    return {
      planes: planes.length,
      prom: planes.length ? planes.reduce((a, x) => a + x.asistentes.length, 0) / planes.length : 0,
      casas: planes.filter((x) => x.anfitrion).length,
      gente: gente.size,
    };
  }
  function duplas(planes, limite = 5) {
    const c = {};
    planes.forEach((x) => {
      const a = [...x.asistentes].sort();
      for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const k = a[i] + "|" + a[j]; c[k] = (c[k] || 0) + 1; }
    });
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, limite).map(([k, n]) => ({ a: persona(k.split("|")[0]), b: persona(k.split("|")[1]), n }))
      .filter((d) => d.a && d.b);
  }

  function masEstadisticas(planes) {
    if (!planes.length) return "";
    const aprox = planes.some((x) => x.importado);
    const notaAprox = aprox ? `<p class="ayuda" style="margin:10px 0 0">≈ Incluye meses importados: aproximado.</p>` : "";

    // Días de la semana (las fechas son exactas, también en los importados)
    const dias = Array(7).fill(0); planes.forEach((x) => dias[diaIdx(x.fecha)]++);
    const maxD = Math.max(1, ...dias), topD = dias.indexOf(Math.max(...dias));
    const cDias = `<div class="est-card"><div class="cab"><span class="eyebrow">Días de la semana</span><span class="sub">más: ${DIAS_L[topD].toLowerCase()}</span></div>
      <div class="est-dias">${dias.map((n, i) => `<div class="est-dia ${i === topD ? "maximo" : ""}"><span class="n">${n || ""}</span><i style="height:${(n / maxD) * 100}%"></i><span class="d">${DIAS_L[i].slice(0, 1)}</span></div>`).join("")}</div></div>`;

    // Dónde se hace
    const casas = {}; let fuera = 0;
    planes.forEach((x) => (x.anfitrion ? (casas[x.anfitrion] = (casas[x.anfitrion] || 0) + 1) : fuera++));
    const lista = Object.entries(casas).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ p: persona(id), n })).filter((x) => x.p);
    const top = lista.slice(0, 5), resto = lista.slice(5).reduce((a, x) => a + x.n, 0);
    const PALETA = ["var(--neon)", "var(--accent)", "#7c6cff", "#ffb02e", "#ff5c9e"];
    const segs = [...top.map((x, i) => ({ nombre: x.p.nombre, n: x.n, c: PALETA[i] })), ...(resto ? [{ nombre: "Otras casas", n: resto, c: "var(--borde-2)" }] : []), ...(fuera ? [{ nombre: "Fuera de casa", n: fuera, c: "var(--barra)" }] : [])];
    const color = (x) => x;
    const cCasas = `<div class="est-card"><div class="cab"><span class="eyebrow">Dónde se hace</span><span class="sub">${planes.length} planes</span></div>
      <div class="est-barra">${segs.map((x) => `<i style="flex:${x.n};background:${color(x.c)}" title="${esc(x.nombre)}: ${x.n}"></i>`).join("")}</div>
      <div class="est-leyenda">${segs.map((x) => `<span><i style="background:${color(x.c)}"></i>${esc(x.nombre)} <b>${Math.round((x.n / planes.length) * 100)}%</b></span>`).join("")}</div></div>`;

    // Duplas
    const ds = duplas(planes);
    const cDuplas = ds.length ? `<div class="est-card"><div class="cab"><span class="eyebrow">Las duplas</span><span class="sub">planes juntos</span></div>
      <div class="est-duplas">${ds.map((d, i) => `<div class="est-dupla"><span class="pos">${i + 1}</span><span class="pila">${avatar(d.a, "sm")}${avatar(d.b, "sm")}</span>
        <span class="nom">${esc(d.a.nombre.split(" ")[0])} & ${esc(d.b.nombre.split(" ")[0])}</span><b>${d.n}</b></div>`).join("")}</div>${notaAprox}</div>` : "";

    // Comparativa con el periodo anterior
    let cComp = "";
    const ant = periodoAnterior();
    const planesAnt = ant ? S.planes.filter((x) => x.fecha.startsWith(ant.valor)) : [];
    if (ant && planesAnt.length) {
      const a = resumen(planes), b = resumen(planesAnt);
      const fila = (et, x, y, fmt = (v) => v) => {
        const d = x - y; const cls = d > 0.05 ? "sube" : d < -0.05 ? "baja" : "igual";
        return `<div class="est-comp-fila"><span>${et}</span><b>${fmt(x)}</b><span class="delta ${cls}">${cls === "sube" ? "▲" : cls === "baja" ? "▼" : "="} ${y ? fmt(y) : "—"}</span></div>`;
      };
      cComp = `<div class="est-card"><div class="cab"><span class="eyebrow">Frente a ${esc(ant.etiqueta)}</span></div>
        ${fila("Planes", a.planes, b.planes)}${fila("Personas por plan", a.prom, b.prom, dec)}${fila("En casa de alguien", a.casas, b.casas)}${fila("Gente distinta", a.gente, b.gente)}</div>`;
    }
    // Mejor valorados (con al menos 2 votos)
    const val = planes.filter((x) => valDe(x)?.n >= 2).sort((a, b) => valDe(b).media - valDe(a).media || valDe(b).n - valDe(a).n).slice(0, 5);
    const cVal = val.length ? `<div class="est-card"><div class="cab"><span class="eyebrow">Mejor valorados</span><span class="sub">mín. 2 votos</span></div>
      <div class="est-val">${val.map((x, i) => `<button class="est-val-fila" data-a="ver-plan" data-id="${x.id}"><span class="pos">${i + 1}</span><span class="nom">${esc(x.titulo)}<span class="sub">${fechaCorta(x.fecha)}</span></span>${estrellas(valDe(x).media)}<b>${dec(valDe(x).media)}</b></button>`).join("")}</div></div>` : "";
    return `<div class="seccion"><div class="cab"><span class="eyebrow">Más estadísticas</span></div><div class="est-grid">${cComp}${cVal}${cDias}${cCasas}${cDuplas}</div></div>`;
  }

  // Gráfico mes a mes, mejor compañía y día favorito en el perfil
  function estadisticasPerfil(p) {
    const meses = [...new Set(S.planes.map((x) => x.fecha.slice(0, 7)))].sort().slice(-12);
    if (!meses.length) return "";
    const filas = meses.map((m) => {
      const del = S.planes.filter((x) => x.fecha.startsWith(m) && (esMiembroEn(p, x.fecha) || x.asistentes.includes(p.id)));
      return { m, total: del.length, fue: del.filter((x) => x.asistentes.includes(p.id)).length };
    });
    const max = Math.max(1, ...filas.map((f) => f.total));
    const mios = S.planes.filter((x) => x.asistentes.includes(p.id));
    const comp = {};
    mios.forEach((x) => x.asistentes.forEach((o) => { if (o !== p.id) comp[o] = (comp[o] || 0) + 1; }));
    const top = Object.entries(comp).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => ({ q: persona(id), n })).filter((x) => x.q);
    const dias = Array(7).fill(0); mios.forEach((x) => dias[diaIdx(x.fecha)]++);
    const fav = mios.length ? dias.indexOf(Math.max(...dias)) : -1;
    const aprox = mios.some((x) => x.importado);
    return `<div class="seccion" style="margin-top:24px"><div class="cab"><span class="eyebrow">Mes a mes</span><span class="sub">fue / planes</span></div>
      <div class="est-meses">${filas.map((f) => `<div class="est-mes" title="${nombreMes(f.m)}: ${f.fue} de ${f.total}">
        <span class="n">${f.total ? f.fue : ""}</span><span class="col"><i class="tot" style="height:${(f.total / max) * 100}%"></i><i class="fue" style="height:${(f.fue / max) * 100}%"></i></span>
        <span class="d">${MESES[+f.m.slice(5) - 1].slice(0, 1).toUpperCase()}</span></div>`).join("")}</div>
      <div class="est-perfil-extra">
        ${top.length ? `<div><span class="eyebrow">Mejor compañía</span><div class="est-comp">${top.map((x) => `<span>${avatar(x.q, "sm")}<b>${esc(x.q.nombre.split(" ")[0])}</b><span class="sub">${x.n}</span></span>`).join("")}</div></div>` : ""}
        ${fav >= 0 ? `<div><span class="eyebrow">Día favorito</span><div class="est-fav">${["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"][fav]}</div></div>` : ""}
      </div>${aprox ? `<p class="ayuda" style="margin:10px 0 0">≈ Con meses importados, la compañía es aproximada.</p>` : ""}</div>`;
  }

  function resumenMeses() {
    const { tipo, valor } = S.periodo;
    if (tipo === "mes") return "";
    const anio = tipo === "anio" ? valor : null;
    const meses = anio ? Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`)
      : [...new Set(S.planes.map((p) => p.fecha.slice(0, 7)))].sort().slice(-12);
    if (!meses.length) return "";
    const n = meses.map((m) => S.planes.filter((p) => p.fecha.startsWith(m)).length);
    const max = Math.max(1, ...n);
    return `<div class="seccion meses"><div class="cab"><span class="eyebrow">Planes por mes</span></div>
      <div class="barras">${meses.map((m, i) => `<button class="barra-mes ${m === mesActual() ? "actual" : ""}" data-a="ir-mes" data-v="${m}" title="${nombreMes(m)}: ${n[i]} planes">
        <span class="n">${n[i] || ""}</span><i style="height:${(n[i] / max) * 100}%"></i><span class="m">${MESES[+m.slice(5) - 1].slice(0, 1).toUpperCase()}</span></button>`).join("")}</div></div>`;
  }

  function vPlanes() {
    const head = `<div class="titulo-vista"><h1 class="h2">Planes</h1>
      <div class="seg">${[["cal", "Calendario"], ["lista", "Lista"]].map(([k, l]) => `<button class="${S.vistaPlanes === k ? "on" : ""}" data-a="vista-planes" data-v="${k}">${l}</button>`).join("")}</div></div>`;
    if (S.vistaPlanes === "cal") return head + vCalendario();
    if (!S.planes.length) {
      return head + bannerSesion("Entra con tu correo para anotar planes.") + `<div class="vacio">
        <p>Todavía no hay planes anotados.</p>
        <button class="btn solo-gestion" data-a="nuevo-plan">＋ Anotar el primero</button></div>`;
    }
    const grupos = {};
    S.planes.forEach((p) => (grupos[p.fecha.slice(0, 7)] ??= []).push(p));
    return head + Object.entries(grupos).map(([m, ps]) => `
      <div class="mes-cab"><span>${nombreMes(m)}</span><span>${ps.length}</span></div>
      <div class="rejilla">${ps.map((p) => tarjetaPlan(p, S.yo?.id)).join("")}</div>`).join("");
  }


  // ---------- Calendario ----------
  function vCalendario() {
    const mes = S.calMes || mesActual();
    const [y, m] = mes.split("-").map(Number);
    const pid = S.calPersona === undefined ? S.yo?.id ?? null : S.calPersona;
    const quien = pid ? persona(pid) : null;
    const delMes = S.planes.filter((p) => p.fecha.startsWith(mes));
    const porDia = {};
    delMes.forEach((p) => (porDia[p.fecha] ??= []).push(p));
    const fue = quien ? delMes.filter((p) => p.asistentes.includes(pid)).length : 0;
    const delMesMiembro = quien ? delMes.filter((p) => esMiembroEn(quien, p.fecha) || p.asistentes.includes(pid)) : delMes;
    const casa = quien ? delMes.filter((p) => p.anfitrion === pid).length : 0;

    const primero = new Date(Date.UTC(y, m - 1, 1));
    const offset = (primero.getUTCDay() + 6) % 7; // lunes primero
    const dias = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const celdas = [];
    for (let i = 0; i < offset; i++) celdas.push(`<span class="dia vacio-dia"></span>`);
    for (let d = 1; d <= dias; d++) {
      const f = `${mes}-${String(d).padStart(2, "0")}`;
      const ps = porDia[f] || [];
      let cls = "", marca = "";
      if (ps.length) {
        if (!quien) cls = "plan";
        else if (ps.some((p) => p.anfitrion === pid)) { cls = "casa"; marca = "🏠"; }
        else if (ps.some((p) => p.asistentes.includes(pid))) { cls = "fue"; marca = "✓"; }
        else if (ps.some((p) => esMiembroEn(quien, p.fecha))) { cls = "falto"; marca = "✕"; }
        else cls = "plan antes";
      }
      celdas.push(`<button class="dia ${cls} ${f === hoy() ? "hoy" : ""} ${f === S.calDia ? "sel" : ""}" data-a="cal-dia" data-v="${f}" aria-label="${d} de ${MESES[m - 1]}${ps.length ? `, ${ps.length} plan` : ""}">
        <span class="num">${d}</span>${marca ? `<span class="mk">${marca}</span>` : ps.length ? `<span class="pt"></span>` : ""}${ps.length > 1 ? `<span class="cnt">${ps.length}</span>` : ""}</button>`);
    }

    const dia = S.calDia && S.calDia.startsWith(mes) ? S.calDia : null;
    const planesDia = dia ? porDia[dia] || [] : [];
    const opciones = [`<option value="">Todo el grupo</option>`, ...S.personas.map((p) => `<option value="${p.id}" ${p.id === pid ? "selected" : ""}>${esc(p.nombre)}${S.yo?.id === p.id ? " (tú)" : ""}</option>`)].join("");

    return `<div class="cal-wrap"><div class="cal-col">
      <div class="cal-cab">
        <div class="flechas"><button data-a="cal-mover" data-v="-1" aria-label="Mes anterior">${ICON.izq}</button>
          <span class="lbl cal-mes">${MESES[m - 1]} ${y}</span>
          <button data-a="cal-mover" data-v="1" aria-label="Mes siguiente">${ICON.der}</button></div>
        <label class="ver-como"><span>Ver como</span><select id="cal-persona">${opciones}</select></label>
      </div>
      <div class="cal-resumen">
        ${quien ? `${avatar(quien, "sm")}<span><b>${esc(quien.nombre)}</b> fue a <b class="neon">${fue}</b> de ${delMesMiembro.length} plan${delMesMiembro.length === 1 ? "" : "es"}${casa ? ` · puso casa <b class="naranja">${casa}</b>` : ""}${quien.desde && quien.desde > mes + "-01" && quien.desde <= mes + "-31" ? ` · <span class="sub">miembro desde el ${+quien.desde.slice(8)}</span>` : ""}</span>`
          : `<span><b class="neon">${delMes.length}</b> plan${delMes.length === 1 ? "" : "es"} en ${MESES[m - 1]}</span>`}
      </div>
      <div class="cal">
        ${["L", "M", "X", "J", "V", "S", "D"].map((d) => `<span class="cal-sem">${d}</span>`).join("")}
        ${celdas.join("")}
      </div>
      ${delMes.some((p) => p.importado) ? `<p class="ayuda" style="margin:12px 0 0">≈ Este mes se importó de tu lista: los totales son exactos, pero qué día fue cada uno es aproximado.</p>` : ""}
      <div class="leyenda">${quien ? `<span><i class="lg fue"></i>Fue</span><span><i class="lg casa"></i>Puso casa</span><span><i class="lg falto"></i>No fue</span>` : `<span><i class="lg plan"></i>Hubo plan</span>`}<span><i class="lg hoy"></i>Hoy</span></div>
      </div>
      <div class="cal-col cal-detalle">
        ${dia ? `<div class="mes-cab" style="margin-top:0"><span>${diaSemana(dia)} ${+dia.slice(8)} de ${MESES[+dia.slice(5, 7) - 1]}</span><span>${planesDia.length || ""}</span></div>
          ${planesDia.length ? planesDia.map((p) => tarjetaPlan(p, pid)).join("") : `<div class="vacio" style="padding:24px 0"><p>No hubo plan este día.</p></div>`}
          ${S.admin || S.yo ? `<button class="btn ${planesDia.length ? "sec" : ""} full" data-a="nuevo-plan-dia" data-v="${dia}">＋ ${S.admin ? "Anotar" : "Proponer"} plan este día</button>` : ""}`
        : `<div class="vacio cal-pista"><p>Toca un día para ver sus planes.</p></div>`}
      </div></div>`;
  }

  // ---------- Plan en vivo ----------
  const vivoActivo = () => (S.vivos || []).find((v) => !v.fin) || null;
  const vivosRecientes = () => (S.vivos || []).filter((v) => v.fin && v.plan_id && Date.now() - Date.parse(v.fin) < 864e5 && S.planes.some((p) => p.id === v.plan_id));
  const gestionaVivo = (v) => S.admin || (!!S.yo && v.iniciado_por === S.yo.id);
  const horaDe = (t) => new Date(t).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
  function haceCuanto(t) {
    const min = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000));
    if (min < 1) return "ahora mismo";
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    return `hace ${h} h${m && h < 5 ? ` ${m} min` : ""}`;
  }
  const casaVivo = (v) => { const a = persona(v.anfitrion); return a ? `🏠 En casa de <b>${esc(a.nombre)}</b>` : "📍 Fuera de casa"; };
  const genteVivo = (ids) => `<div class="vivo-gente">${ids.map(persona).filter(Boolean).map((g) => `<button class="vivo-chip" data-a="perfil" data-id="${g.id}">${avatar(g, "sm")}<span>${esc(g.nombre.split(" ")[0])}</span></button>`).join("")}</div>`;

  // ---------- Convocatorias («📣 Hay plan») ----------
  const fechaLima = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
  function cuandoTxt(t) {
    const f = fechaLima(t), h = horaDe(t);
    if (f === hoy()) return `Hoy a las ${h}`;
    if (f === sumarDias(hoy(), 1)) return `Mañana a las ${h}`;
    return `${diaSemana(f)} ${fechaCorta(f)} a las ${h}`;
  }
  function faltaTxt(t) {
    const min = Math.round((Date.parse(t) - Date.now()) / 60000);
    if (min <= 0) return min > -2 ? "empieza ya" : `empezó ${haceCuanto(t)}`;
    if (min < 60) return `en ${min} min`;
    if (min < 36 * 60) { const h = Math.floor(min / 60), m = min % 60; return `en ${h} h${m && h < 5 ? ` ${m} min` : ""}`; }
    return `en ${Math.round(min / 1440)} días`;
  }
  const RESP = [["voy", "✅ Voy"], ["quizas", "🤔 Quizás"], ["no", "❌ No voy"]];

  function tarjetaConv(c) {
    const quien = persona(c.creado_por), anf = persona(c.anfitrion);
    const mia = S.yo ? c.resp.find((r) => r.persona_id === S.yo.id)?.respuesta : null;
    const de = (k) => c.resp.filter((r) => r.respuesta === k).map((r) => persona(r.persona_id)).filter(Boolean);
    const van = de("voy"), quiz = de("quizas"), no = de("no");
    const gest = S.admin || (S.yo && c.creado_por === S.yo.id);
    const cerca = Date.parse(c.cuando) - Date.now() < 3 * 36e5;
    const nombres = (l) => l.map((x) => esc(x.nombre.split(" ")[0])).join(", ");
    return `<section class="vivo conv" aria-label="Convocatoria">
      <div class="vivo-cab"><span class="eyebrow">📣 ${quien ? `${esc(quien.nombre.split(" ")[0])} convoca` : "Convocatoria"}</span><span class="sub">${faltaTxt(c.cuando)}</span></div>
      <div class="vivo-tit">${esc(c.titulo)}</div>
      <div class="conv-cuando">🕘 <b>${cuandoTxt(c.cuando)}</b></div>
      <div class="vivo-casa">${anf ? `🏠 En casa de <b>${esc(anf.nombre)}</b>` : `📍 ${c.lugar ? esc(c.lugar) : "Fuera de casa"}`}</div>
      ${c.notas ? `<p class="vivo-notas">${esc(c.notas)}</p>` : ""}
      <div class="vivo-sub"><b>${van.length}</b> ${van.length === 1 ? "va" : "van"}${quiz.length ? ` · ${quiz.length} quizás` : ""}${no.length ? ` · ${no.length} no` : ""}</div>
      ${van.length ? genteVivo(van.map((x) => x.id)) : ""}
      ${quiz.length || no.length ? `<p class="conv-otros">${quiz.length ? `🤔 ${nombres(quiz)}` : ""}${quiz.length && no.length ? "<br>" : ""}${no.length ? `❌ ${nombres(no)}` : ""}</p>` : ""}
      ${!S.user ? `<div class="vivo-acc"><button class="btn" data-a="login">Entrar para responder</button></div>` : !S.yo ? `<div class="vivo-acc"><button class="btn" data-a="quien-soy">¿Quién eres?</button></div>`
        : `<div class="seg conv-seg" role="group" aria-label="Tu respuesta">${RESP.map(([k, l]) => `<button class="${mia === k ? "on" : ""}" data-a="conv-resp" data-id="${c.id}" data-v="${k}" aria-pressed="${mia === k}">${l}</button>`).join("")}</div>`}
      ${(cerca && S.yo && !vivoActivo()) || gest ? `<div class="vivo-acc">
        ${cerca && S.yo && !vivoActivo() ? `<button class="btn" data-a="conv-empezar" data-id="${c.id}">🔴 Empezar en vivo</button>` : ""}
        ${gest ? `<button class="btn peligro" data-a="conv-cancelar" data-id="${c.id}">Cancelar plan</button>` : ""}</div>` : ""}
    </section>`;
  }

  function hojaConv() {
    // Por defecto: hoy a las 21:00 (o en una hora si ya es tarde), en la hora del aparato
    const d = new Date();
    if (d.getHours() >= 20) { d.setHours(d.getHours() + 1, d.getMinutes() < 30 ? 30 : 60, 0, 0); } else d.setHours(21, 0, 0, 0);
    const local = (x) => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    abrirHoja(`${cabHoja("📣 Hay plan", "Avisa a todo el grupo")}
      <form id="f-conv">
        <label class="campo"><span>¿Qué plan es?</span><input name="titulo" required maxlength="80" placeholder="Asado, pelis, pichanga…"></label>
        <label class="campo"><span>¿Cuándo?</span><input type="datetime-local" name="cuando" required value="${local(d)}" min="${local(new Date())}"></label>
        <label class="campo"><span>¿Dónde?</span><select name="anfitrion"><option value="">Fuera de casa</option>${S.personas.map((p) => `<option value="${p.id}" ${S.yo?.id === p.id ? "" : ""}>En casa de ${esc(p.nombre)}</option>`).join("")}</select></label>
        <label class="campo" id="campo-lugar"><span>Lugar (opcional)</span><input name="lugar" maxlength="80" placeholder="Bar, cancha, playa…"></label>
        <label class="campo"><span>Nota (opcional)</span><input name="notas" maxlength="200" placeholder="Traed hielo, cada uno pone 20…"></label>
        <p class="ayuda">Llega una notificación a todos los que tienen los avisos activados y sale en Inicio para que respondan Voy / Quizás / No voy.</p>
        <div class="pie-hoja"><button class="btn full" type="submit">📣 Avisar a todos</button></div>
      </form>`);
  }

  function tarjetaVivo() {
    const v = vivoActivo();
    let html = "";
    if (v) {
      const estoy = S.yo && v.presentes.includes(S.yo.id), gest = gestionaVivo(v);
      html += `<section class="vivo" aria-label="Plan en vivo">
        <div class="vivo-cab"><span class="vivo-pulso" aria-hidden="true"></span><span class="eyebrow">En vivo · desde las ${horaDe(v.inicio)}</span><span class="sub">${haceCuanto(v.inicio)}</span></div>
        <div class="vivo-tit">${esc(v.titulo)}</div>
        <div class="vivo-casa">${casaVivo(v)}</div>
        ${v.notas ? `<p class="vivo-notas">${esc(v.notas)}</p>` : ""}
        <div class="vivo-sub"><b>${v.presentes.length}</b> ${v.presentes.length === 1 ? "persona está" : "personas están"} aquí</div>
        ${genteVivo(v.presentes)}
        <div class="vivo-acc">
          ${!S.user ? `<button class="btn" data-a="login">Entrar para apuntarme</button>` : !S.yo ? `<button class="btn" data-a="quien-soy">¿Quién eres?</button>`
            : estoy ? `<button class="btn sec" data-a="vivo-me-voy" data-id="${v.id}">Ya no estoy</button>` : `<button class="btn" data-a="vivo-estoy" data-id="${v.id}">🙋 Estoy aquí</button>`}
          ${gest ? `<button class="btn sec" data-a="vivo-gente" data-id="${v.id}">＋ Gente</button><button class="btn sec" data-a="vivo-editar" data-id="${v.id}">Editar</button><button class="btn peligro" data-a="vivo-terminar" data-id="${v.id}">Terminar</button>` : ""}
        </div>
      </section>`;
    }
    if (S.yo || S.admin) {
      html += `<div class="botones-plan">
        <button class="vivo-empezar conv-btn" data-a="conv-nueva"><span class="bp-ic" aria-hidden="true">📣</span><span><b>Hay plan</b><span class="sub">Avisa al grupo</span></span></button>
        ${v ? "" : `<button class="vivo-empezar" data-a="vivo-nuevo"><span class="vivo-pulso apagado" aria-hidden="true"></span><span><b>Plan en vivo</b><span class="sub">Ya estáis de plan</span></span></button>`}
      </div>`;
    }
    html += (S.convs || []).map(tarjetaConv).join("");
    for (const r of vivosRecientes()) {
      const p = S.planes.find((x) => x.id === r.plan_id);
      const pend = S.admin ? (S.solicitudes || []).filter((x) => x.plan_id === p.id && x.estado === "pendiente").length : 0;
      const gente = [...new Set([...p.asistentes, ...r.presentes])];
      html += `<section class="vivo terminado" aria-label="Plan terminado">
        <div class="vivo-cab"><span class="eyebrow">✓ Terminado ${haceCuanto(r.fin)}</span><span class="sub">${horaDe(r.inicio)}–${horaDe(r.fin)}</span></div>
        <div class="vivo-tit">${esc(p.titulo)}</div>
        <div class="vivo-casa">${casaVivo(p)} · ${gente.length} persona${gente.length === 1 ? "" : "s"}</div>
        ${genteVivo(gente)}
        ${seccionValoracion(p).replace('class="seccion val-seccion"', 'class="val-seccion vivo-val"')}
        <div class="vivo-acc">
          <button class="btn sec" data-a="ver-plan" data-id="${p.id}">Ver plan</button>
          ${pend ? `<a class="btn" href="#admin">Revisar ${pend} asistencia${pend === 1 ? "" : "s"}</a>` : ""}
        </div>
        <p class="ayuda" style="margin:10px 0 0">Se queda aquí hasta mañana a las ${horaDe(Date.parse(r.fin) + 864e5)} para que lo valoréis.</p>
      </section>`;
    }
    return html;
  }

  function hojaVivo(v) {
    const ed = v || {};
    abrirHoja(`${cabHoja(v ? "Editar plan en vivo" : "Plan en vivo", v ? "" : "Para que el grupo vea dónde estáis")}
      <form id="f-vivo" ${v ? `data-id="${v.id}"` : ""}>
        <label class="campo"><span>¿Qué plan es?</span><input name="titulo" required maxlength="80" value="${esc(ed.titulo || "")}" placeholder="Asado, pelis, previa…"></label>
        <label class="campo"><span>¿Dónde?</span><select name="anfitrion"><option value="">Fuera de casa</option>${S.personas.map((p) => `<option value="${p.id}" ${ed.anfitrion === p.id ? "selected" : ""}>En casa de ${esc(p.nombre)}</option>`).join("")}</select></label>
        <label class="campo"><span>Nota (opcional)</span><input name="notas" maxlength="200" value="${esc(ed.notas || "")}" placeholder="Traed hielo, se juega FIFA…"></label>
        ${v ? "" : `<p class="ayuda">Quedarás apuntado tú${S.yo ? "" : ""} y quien pone la casa. Cada uno pulsa «Estoy aquí» desde su móvil. Al terminar, el admin confirma quién fue.</p>`}
        <div class="pie-hoja">${v && S.admin ? `<button type="button" class="btn peligro" data-a="vivo-borrar" data-id="${v.id}">Borrar</button>` : ""}<button class="btn full" type="submit">${v ? "Guardar" : "🔴 Empezar plan en vivo"}</button></div>
      </form>`);
  }

  function hojaGenteVivo(v) {
    if (!v) return cerrarHoja();
    const fuera = S.personas.filter((p) => !v.presentes.includes(p.id));
    abrirHoja(`${cabHoja("¿Quién está?", esc(v.titulo))}
      <p class="sub" style="margin:-8px 0 14px">Para apuntar a quien no tiene la app a mano. Al terminar, el admin confirma la asistencia.</p>
      <span class="eyebrow">Aquí · ${v.presentes.length}</span>
      <div class="lista" style="margin:8px 0 18px">${v.presentes.map(persona).filter(Boolean).map((g) => `<div class="fila">${avatar(g)}<span class="cuerpo"><div class="nom">${esc(g.nombre)}</div></span><button class="btn peligro chico" data-a="vivo-quitar" data-id="${v.id}" data-p="${g.id}" aria-label="Quitar a ${esc(g.nombre)}">✕</button></div>`).join("") || `<div class="fila"><span class="cuerpo"><div class="det">Nadie todavía.</div></span></div>`}</div>
      <span class="eyebrow">Añadir</span>
      <div class="lista" style="margin-top:8px">${fuera.map((g) => `<button class="fila" data-a="vivo-anadir" data-id="${v.id}" data-p="${g.id}">${avatar(g)}<span class="cuerpo"><div class="nom">${esc(g.nombre)}</div></span><span class="btn chico">＋</span></button>`).join("")}</div>`);
  }

  // ---------- Valoraciones ----------
  const valDe = (p) => S.valMedia?.[p.id] || null;
  const miValoracion = (p) => (S.yo ? (S.valoraciones || []).find((v) => v.plan_id === p.id && v.persona_id === S.yo.id) || null : null);
  const asistenciaPendiente = (p) => !!S.yo && (S.solicitudes || []).some((x) => x.tipo === "asistencia" && x.plan_id === p.id && x.persona_id === S.yo.id && x.estado === "pendiente");
  const puedeValorar = (p) => !!S.yo && p.fecha <= hoy() && (p.asistentes.includes(S.yo.id) || asistenciaPendiente(p));
  const estrellas = (media, cls = "") => `<span class="estrellas ${cls}" role="img" aria-label="${dec(media)} de 5 estrellas"><span class="e-base">★★★★★</span><span class="e-lleno" style="width:${Math.max(0, Math.min(5, media)) * 20}%">★★★★★</span></span>`;
  // El plan más reciente al que fui (últimas 2 semanas) y que aún no he valorado
  function planPorValorar() {
    if (!S.yo) return null;
    const desde = sumarDias(hoy(), -14);
    const enVivo = new Set(vivosRecientes().map((v) => v.plan_id));
    return S.planes.find((p) => p.fecha >= desde && !enVivo.has(p.id) && puedeValorar(p) && !miValoracion(p)) || null;
  }

  function seccionValoracion(p) {
    if (p.fecha > hoy()) return "";
    const r = valDe(p), mia = miValoracion(p), puede = puedeValorar(p);
    const detalle = S.admin ? (S.valoraciones || []).filter((v) => v.plan_id === p.id && p.asistentes.includes(v.persona_id))
      .sort((a, b) => b.estrellas - a.estrellas) : [];
    if (!r && !puede && !detalle.length) return "";
    const resumen = r
      ? `<div class="val-resumen"><b class="val-media">${dec(r.media)}</b><span class="val-col">${estrellas(r.media, "grande")}<span class="sub">${r.n} de ${p.asistentes.length} valoraron</span></span></div>`
      : `<p class="sub" style="margin:0 0 12px">Aún nadie lo ha valorado.</p>`;
    const form = puede ? `<form id="f-valorar" class="val-form" data-id="${p.id}">
        <span class="eyebrow">${mia ? "Tu valoración" : "¿Qué tal estuvo?"}</span>
        <div class="val-picker" role="radiogroup" aria-label="Estrellas">${[1, 2, 3, 4, 5].map((n) => `<label title="${n} estrella${n === 1 ? "" : "s"}"><input type="radio" name="estrellas" value="${n}" ${mia?.estrellas === n ? "checked" : ""}><span>★</span></label>`).join("")}</div>
        <input name="comentario" maxlength="200" value="${esc(mia?.comentario || "")}" placeholder="Comentario (opcional)">
        <div class="val-botones"><button class="btn chico" type="submit">${mia ? "Actualizar" : "Valorar"}</button>${mia ? `<button type="button" class="btn sec chico" data-a="quitar-valoracion" data-id="${p.id}">Quitar</button>` : ""}</div>
        <p class="ayuda" style="margin:8px 0 0">${!p.asistentes.includes(S.yo.id) ? "Tu voto contará cuando el admin confirme que fuiste. " : ""}Todos ven la media. Tus estrellas y tu comentario solo los ve el admin.</p>
      </form>` : "";
    const lista = detalle.length ? `<div class="lista val-detalle">${detalle.map((v) => { const q = persona(v.persona_id); return `<div class="fila">${avatar(q, "sm")}<span class="cuerpo"><div class="nom">${esc(q?.nombre || "?")}</div>${v.comentario ? `<div class="det">“${esc(v.comentario)}”</div>` : ""}</span>${estrellas(v.estrellas)}</div>`; }).join("")}</div>
      <p class="ayuda" style="margin:8px 0 0">🔒 El detalle solo lo ves tú como admin.</p>` : "";
    return `<div class="seccion val-seccion"><div class="cab"><span class="eyebrow">⭐ Valoración</span></div>${resumen}${form}${lista}</div>`;
  }

  function tarjetaPlan(p, pid = null) {
    const anf = persona(p.anfitrion);
    const gente = p.asistentes.map(persona).filter(Boolean);
    const estado = !pid ? "" : p.anfitrion === pid ? `<span class="estado-plan casa">🏠 Puso casa</span>` : p.asistentes.includes(pid) ? `<span class="estado-plan fue">✓ Fue</span>` : esMiembroEn(persona(pid), p.fecha) ? `<span class="estado-plan falto">✕ No fue</span>` : `<span class="estado-plan">Aún no era miembro</span>`;
    return `<button class="plan" data-a="ver-plan" data-id="${p.id}">
      <span class="fecha-bloque"><b>${+p.fecha.slice(8)}</b><span>${diaSemana(p.fecha)}</span></span>
      <span class="cuerpo">
        <div class="tit">${esc(p.titulo)}${p.importado ? ' <span class="tag-importado" title="Asistentes aproximados">≈</span>' : ""}</div>
        <div class="casa">${anf ? `en casa de <em>${esc(anf.nombre)}</em>` : "fuera de casa"} · ${gente.length} personas${valDe(p) ? ` · <span class="val-mini">★ ${dec(valDe(p).media)}</span>` : ""}</div>
        <div class="pila">${gente.slice(0, 6).map((g) => avatar(g, "sm")).join("")}${gente.length > 6 ? `<span class="av sm mas">+${gente.length - 6}</span>` : ""}</div>
        ${estado}
      </span>
    </button>`;
  }

  // ---------- Panel de admin ----------
  function vAdmin() {
    const conCuenta = S.personas.filter((p) => p.user_id);
    const sinCuenta = S.personas.filter((p) => !p.user_id);
    const yoEmail = S.user?.email?.toLowerCase();
    const pendientes = (S.solicitudes || []).filter((x) => x.estado === "pendiente");
    return `<div class="titulo-vista"><h1 class="h2">Panel de admin</h1><span class="insignia">Admin</span></div>${bannerFinalLista()}
      ${pendientes.length ? `<div class="seccion" style="margin-top:0"><div class="cab"><span class="eyebrow">Solicitudes pendientes · ${pendientes.length}</span>${pendientes.filter((x) => x.tipo === "asistencia").length > 1 ? `<button class="btn chico" data-a="sol-todas">✓ Aprobar asistencias</button>` : ""}</div>
        <div class="lista">${pendientes.map(filaSolicitud).join("")}</div></div>` : ""}
      ${!S.migracion ? bannerError("Falta ejecutar <b>supabase/02_perfiles.sql</b> en Supabase.") : !S.fotos ? `<div class="banner"><span>Para activar las fotos de perfil ejecuta <b>supabase/03_fotos_admin.sql</b> en Supabase.</span></div>` : ""}
      <div class="stats admin-stats">
        <div class="stat"><b>${S.personas.length}</b><span>personas</span></div>
        <div class="stat"><b>${conCuenta.length}</b><span>con cuenta</span></div>
        <div class="stat"><b>${S.planes.length}</b><span>planes</span></div>
        <div class="stat"><b>${S.encuestas.length}</b><span>encuestas</span></div>
      </div>
      <div class="seccion"><div class="cab"><span class="eyebrow">Acciones rápidas</span></div>
        <div class="acciones-admin">
          <button class="accion" data-a="nuevo-plan"><span class="ai">＋</span>Anotar plan</button>
          <button class="accion" data-a="nueva-persona"><span class="ai">👤</span>Añadir personas</button>
          <button class="accion" data-a="nueva-encuesta"><span class="ai">☑</span>Nueva encuesta</button>
          <button class="accion" data-a="csv"><span class="ai">⬇</span>Descargar datos</button>
        </div></div>
      <div class="admin-grid">
        <div class="seccion"><div class="cab"><span class="eyebrow">Cuentas · ${conCuenta.length} de ${S.personas.length}</span></div>
          <p class="sub" style="margin:-4px 0 12px">Cuando alguien entra con su correo y elige su nombre, su perfil queda unido a su cuenta.</p>
          <div class="lista">${[...conCuenta, ...sinCuenta].map((p) => `<button class="fila" data-a="perfil" data-id="${p.id}">${avatar(p)}
            <span class="cuerpo"><div class="nom">${esc(p.nombre)}${insignias(p, true)}</div>
            <div class="det">${p.user_id ? `Con cuenta desde ${p.vinculado ? fechaCorta(p.vinculado.slice(0, 10)) : "—"}` : "Sin cuenta todavía"}</div></span>
            <span class="estado-cuenta ${p.user_id ? "si" : ""}">${p.user_id ? "✓" : "—"}</span></button>`).join("") || `<div class="vacio"><p>Aún no hay personas.</p></div>`}</div>
        </div>
        <div>
        <div class="seccion"><div class="cab"><span class="eyebrow">Contraseña del grupo</span>
          <span class="estado ${S.claveGrupo ? "" : "cerrada"}">${S.claveGrupo ? "Activa" : S.claveGrupo === false ? "Sin poner" : "Falta SQL"}</span></div>
          ${S.claveGrupo === null ? `<p class="sub">Ejecuta <b>supabase/04_clave_grupo.sql</b> en Supabase para activarla.</p>` : `
          <p class="sub" style="margin:-4px 0 12px">Quien la sepa entra con su correo sin verificarlo. Tu correo de admin siempre entra con código.</p>
          <form id="f-clave-grupo" class="form-linea" autocomplete="off">
            <input type="text" name="clave" placeholder="${S.claveGrupo ? "Nueva contraseña" : "Contraseña del grupo"}" required>
            <button class="btn chico" type="submit">${S.claveGrupo ? "Cambiar" : "Guardar"}</button>
          </form>`}
        </div>
        <div class="seccion"><div class="cab"><span class="eyebrow">🏆 Jugadores del mes</span></div>
          <p class="sub" style="margin:-4px 0 12px">Los nuevos salen solos de las votaciones. Aquí puedes añadir o corregir uno a mano.</p>
          <div class="lista">${ganadores().map((g) => `<div class="fila">${avatar(personaPorNombre(g.nombres[0]))}<span class="cuerpo">
            <div class="nom">${esc(g.nombres.join(" y "))}</div><div class="det" style="text-transform:capitalize">${nombreMes(g.mes)}${g.e ? " · por votación" : ""}</div></span>
            ${g.e ? "" : `<button class="btn peligro chico" data-a="quitar-jugador" data-v="${g.mes}" aria-label="Quitar">✕</button>`}</div>`).join("") || `<div class="fila"><span class="cuerpo"><div class="det">Aún no hay.</div></span></div>`}</div>
          <form id="f-jugador" class="form-linea" style="margin-top:12px">
            <input type="month" name="mes" max="${mesActual()}" required style="max-width:170px">
            <select name="persona" required><option value="">¿Quién?</option>${S.personas.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join("")}</select>
            <button class="btn chico" type="submit">Guardar</button>
          </form>
        </div>
        <div class="seccion"><div class="cab"><span class="eyebrow">Avisos</span></div>
          <p class="sub" style="margin:-4px 0 12px">Se envían solos al abrir el Jugador del mes, su final y al proclamarlo. A ti también te llegan las solicitudes nuevas.</p>
          <div class="acciones-pie" style="margin-top:0">${botonAvisos("btn sec")}<button class="btn linea" data-a="probar-aviso">Enviar aviso de prueba</button></div>
        </div>
        <div class="seccion"><div class="cab"><span class="eyebrow">Copias de seguridad</span><button class="link" data-a="hacer-copia">Hacer una ahora</button></div>
          <p class="sub" style="margin:-4px 0 12px">Cada domingo se guarda sola una copia completa (se conservan las 12 últimas). Descarga una de vez en cuando y guárdala en tu iCloud o tu computadora.</p>
          <button class="btn full" data-a="descargar-copia" data-id="">⬇ Descargar copia completa (ahora)</button>
          <div class="lista" id="lista-copias" style="margin-top:12px"><div class="fila"><span class="cuerpo"><div class="det">Cargando copias…</div></span></div></div>
        </div>
        <div class="seccion"><div class="cab"><span class="eyebrow">Admins</span></div>
          <div class="lista">${S.emailsAdmin.map((e) => `<div class="fila"><span class="cuerpo"><div class="nom" style="text-transform:none">${esc(e)}</div>
            <div class="det">${e === yoEmail ? "Tú" : "Admin"}</div></span>
            ${e !== yoEmail ? `<button class="btn peligro chico" data-a="quitar-admin" data-v="${esc(e)}">Quitar</button>` : ""}</div>`).join("")}</div>
          <form id="f-admin" class="form-linea" style="margin-top:12px" autocomplete="off">
            <input type="email" name="email" placeholder="correo@gmail.com" required>
            <button class="btn chico" type="submit">Hacer admin</button>
          </form>
          <p class="sub" style="font-size:12.5px;margin-top:8px">Esa persona podrá anotar planes, gente y encuestas.</p>
        </div>
        </div>
      </div>`;
  }

  function textoSolicitud(x) {
    const quien = persona(x.persona_id)?.nombre || "Alguien";
    if (x.tipo === "asistencia") {
      const pl = S.planes.find((p) => p.id === x.plan_id);
      return { quien, titulo: `Dice que fue a <b>${esc(pl?.titulo || "un plan")}</b>`, det: pl ? `${diaSemana(pl.fecha)} ${fechaCorta(pl.fecha)}` : "" };
    }
    const dd = x.datos || {};
    const anf = persona(dd.anfitrion);
    return { quien, titulo: `Propone <b>${esc(dd.titulo || "un plan")}</b>`,
      det: `${dd.fecha ? `${diaSemana(dd.fecha)} ${fechaCorta(dd.fecha)} · ` : ""}${anf ? `en casa de ${esc(anf.nombre)}` : "fuera de casa"} · ${(dd.asistentes || []).length} personas` };
  }
  function filaSolicitud(x) {
    const t = textoSolicitud(x);
    return `<div class="fila solicitud">${avatar(persona(x.persona_id))}
      <span class="cuerpo"><div class="nom" style="text-transform:none">${esc(t.quien)} · <span style="font-weight:500">${t.titulo}</span></div><div class="det">${t.det}</div></span>
      <span class="sol-acc">${x.tipo === "plan" ? `<button class="btn sec chico" data-a="sol-ver" data-id="${x.id}">Ver</button>` : ""}
        <button class="btn chico" data-a="sol-ok" data-id="${x.id}" aria-label="Aprobar">✓</button>
        <button class="btn peligro chico" data-a="sol-no" data-id="${x.id}" aria-label="Rechazar">✕</button></span></div>`;
  }
  function hojaSolicitud(id) {
    const x = (S.solicitudes || []).find((s) => s.id === id);
    if (!x) return;
    const dd = x.datos || {}, t = textoSolicitud(x);
    const gente = (dd.asistentes || []).map(persona).filter(Boolean);
    abrirHoja(`${cabHoja(esc(dd.titulo || "Propuesta"), `Propuesta de ${esc(t.quien)}`)}
      <p class="sub" style="margin:-8px 0 16px">${t.det}</p>
      ${dd.notas ? `<p style="margin:0 0 16px">${esc(dd.notas)}</p>` : ""}
      <div class="lista">${gente.map((g) => `<div class="fila">${avatar(g)}<span class="cuerpo"><div class="nom">${esc(g.nombre)}</div></span>${g.id === dd.anfitrion ? "<span>🏠</span>" : ""}</div>`).join("")}</div>
      <div class="acciones-pie"><button class="btn" data-a="sol-ok" data-id="${x.id}">✓ Aprobar</button><button class="btn peligro" data-a="sol-no" data-id="${x.id}">Rechazar</button></div>`);
  }

  async function pintarCopias() {
    const caja = $("#lista-copias");
    if (!caja) return;
    try {
      const l = await api.listarCopias();
      if (!$("#lista-copias")) return;
      $("#lista-copias").innerHTML = l.length ? l.map((c) => {
        const f = new Date(c.creada);
        const d = f.toLocaleDateString("en-CA", { timeZone: TZ });
        return `<button class="fila" data-a="descargar-copia" data-id="${c.id}"><span class="cuerpo">
          <div class="nom" style="text-transform:none">${diaSemana(d)} ${fechaCorta(d)} ${d.slice(0, 4)}</div>
          <div class="det">${c.planes} planes · ${c.personas} personas · ${c.votos} votos</div></span><span class="der">⬇</span></button>`;
      }).join("") : `<div class="fila"><span class="cuerpo"><div class="det">Aún no hay copias automáticas: la primera se hace el domingo.</div></span></div>`;
    } catch (e) {
      if ($("#lista-copias")) $("#lista-copias").innerHTML = `<div class="fila"><span class="cuerpo"><div class="det">${esc(msgError(e))}</div></span></div>`;
    }
  }

  function descargarArchivo(nombre, contenido, tipo) {
    const blob = new Blob([contenido], { type: tipo });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: nombre });
    document.body.append(a); a.click(); a.remove();
  }


  // ---------- BMSN Wrapped ----------
  function datosWrapped(anio) {
    const planes = S.planes.filter((p) => p.fecha.startsWith(anio)).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const st = stats(planes).filter((r) => r.asistencias > 0);
    const porMes = {};
    planes.forEach((p) => (porMes[p.fecha.slice(5, 7)] = (porMes[p.fecha.slice(5, 7)] || 0) + 1));
    const mesTop = Object.entries(porMes).sort((a, b) => b[1] - a[1])[0];
    const fieles = [...st].sort((a, b) => b.asistencias - a.asistencias || (b.pctAsistencia || 0) - (a.pctAsistencia || 0)).slice(0, 3);
    const anfitriones = [...st].filter((r) => r.casas).sort((a, b) => b.casas - a.casas).slice(0, 3);
    const rachas = S.personas.map((pe) => {
      let r = 0, m = 0;
      for (const x of planes) { if (!esMiembroEn(pe, x.fecha) && !x.asistentes.includes(pe.id)) continue; r = x.asistentes.includes(pe.id) ? r + 1 : 0; m = Math.max(m, r); }
      return { p: pe, n: m };
    }).sort((a, b) => b.n - a.n);
    const masGente = [...planes].sort((a, b) => b.asistentes.length - a.asistentes.length)[0];
    const jugadores = ganadores().filter((g) => g.mes.startsWith(anio)).sort((a, b) => a.mes.localeCompare(b.mes));
    let yo = null;
    if (S.yo) {
      const r = stats(planes).find((x) => x.p.id === S.yo.id);
      const ranking = [...st].sort((a, b) => b.asistencias - a.asistencias);
      const juntos = {};
      planes.filter((x) => x.asistentes.includes(S.yo.id)).forEach((x) => x.asistentes.forEach((o) => { if (o !== S.yo.id) juntos[o] = (juntos[o] || 0) + 1; }));
      const comp = Object.entries(juntos).sort((a, b) => b[1] - a[1])[0];
      yo = { r, puesto: ranking.findIndex((x) => x.p.id === S.yo.id) + 1, de: ranking.length,
             racha: rachas.find((x) => x.p.id === S.yo.id)?.n || 0, compa: comp ? { p: persona(comp[0]), n: comp[1] } : null,
             logros: logros(S.yo).filter((l) => l.ok).length };
    }
    return { anio, planes, mesTop, fieles, anfitriones, racha: rachas[0], masGente, jugadores, yo, meses: Object.keys(porMes).length };
  }

  function pantallasWrapped(d) {
    const nm = (m) => MESES[+m - 1];
    const podio = (lista, valor) => `<div class="w-podio">${lista.map((r, i) => `<div class="w-pos p${i + 1}">${avatar(r.p, i ? "" : "xl")}<b>${esc(r.p.nombre)}</b><span>${valor(r)}</span></div>`).join("")}</div>`;
    const P = [];
    const nota = d.planes.some((x) => x.importado) ? `<div class="w-nota">≈ Incluye meses importados: dato aproximado</div>` : "";
    P.push(`<div class="w-pant w-portada"><img src="icons/logo.png" alt="" class="w-logo"><div class="w-eyebrow">Tu año en planes</div>
      <div class="w-titulo">BMSN<br>Wrapped<br><span class="w-neon">${d.anio}</span></div><div class="w-pista">Toca para avanzar →</div></div>`);
    P.push(`<div class="w-pant"><div class="w-eyebrow">En ${d.anio} hicimos</div><div class="w-numero">${d.planes.length}</div><div class="w-sub">planes en ${d.meses} meses</div>
      ${d.mesTop ? `<div class="w-frase">El mes más movido fue <b>${nm(d.mesTop[0])}</b>, con <b>${d.mesTop[1]} planes</b>.</div>` : ""}</div>`);
    if (d.fieles.length) P.push(`<div class="w-pant"><div class="w-eyebrow">Los que nunca fallan</div><div class="w-titulo chico">Los más fieles</div>
      ${podio(d.fieles, (r) => `${r.asistencias} planes · ${pct(r.pctAsistencia)}`)}</div>`);
    if (d.anfitriones.length) P.push(`<div class="w-pant w-acento"><div class="w-eyebrow">Gracias por abrir la puerta</div><div class="w-titulo chico">Anfitriones del año</div>
      ${podio(d.anfitriones, (r) => `🏠 ${r.casas} ${r.casas === 1 ? "casa" : "casas"}`)}</div>`);
    if (d.racha?.n) P.push(`<div class="w-pant"><div class="w-eyebrow">La racha más larga</div>${avatar(d.racha.p, "xl w-av")}<div class="w-numero">${d.racha.n}</div>
      <div class="w-sub">planes seguidos sin fallar</div><div class="w-frase"><b>${esc(d.racha.p.nombre)}</b> no se perdió ni uno.</div>${nota}</div>`);
    if (d.masGente && !d.planes.some((x) => x.importado)) P.push(`<div class="w-pant w-acento"><div class="w-eyebrow">El plan del año</div><div class="w-titulo chico">${esc(d.masGente.titulo)}</div>
      <div class="w-numero">${d.masGente.asistentes.length}</div><div class="w-sub">personas · ${diaSemana(d.masGente.fecha)} ${fechaCorta(d.masGente.fecha)}</div>
      <div class="pila w-pila">${d.masGente.asistentes.map(persona).filter(Boolean).slice(0, 10).map((g) => avatar(g)).join("")}</div>${nota}</div>`);
    if (d.jugadores.length) P.push(`<div class="w-pant"><div class="w-eyebrow">🏆 Jugadores del mes</div><div class="w-lista">${d.jugadores.map((g) =>
      `<div class="w-fila"><span>${nm(g.mes.slice(5))}</span><b>${esc(g.nombres.join(" y "))}</b></div>`).join("")}</div></div>`);
    if (d.yo?.r) P.push(`<div class="w-pant w-tuyo"><div class="w-eyebrow">Tu ${d.anio}</div>${avatar(S.yo, "xl w-av")}<div class="w-titulo chico">${esc(S.yo.nombre)}</div>
      <div class="w-grid">
        <div><b>${d.yo.r.asistencias}</b><span>planes</span></div>
        <div><b>${pct(d.yo.r.pctAsistencia)}</b><span>asistencia</span></div>
        <div><b>#${d.yo.puesto}</b><span>de ${d.yo.de} en el ranking</span></div>
        <div><b>${d.yo.r.casas}</b><span>veces pusiste casa</span></div>
        <div><b>${d.yo.racha}</b><span>tu mejor racha</span></div>
        <div><b>${d.yo.logros}</b><span>logros</span></div>
      </div>
      ${d.yo.compa ? `<div class="w-frase">Tu compañero de planes: <b>${esc(d.yo.compa.p.nombre)}</b> (${d.yo.compa.n} planes juntos)</div>` : ""}${nota}</div>`);
    P.push(`<div class="w-pant w-portada"><img src="icons/logo.png" alt="" class="w-logo"><div class="w-titulo">Nos vemos<br>en <span class="w-neon">${+d.anio + 1}</span></div>
      <button class="btn" data-a="cerrar-wrapped" style="margin-top:28px">Cerrar</button></div>`);
    return P;
  }

  // ¿Qué Wrapped hay disponible hoy? { anio, publico } o null. El admin puede verlo antes como vista previa.
  function wrappedDisponible() {
    const h = hoy(), anio = h.slice(0, 4), md = h.slice(5);
    if (md >= "12-29") return { anio, publico: true };
    if (md <= "01-31") return { anio: String(+anio - 1), publico: true };
    if (S.admin) return { anio, publico: false };
    return null;
  }

  // ---------- Cuenta atrás en grande para la ceremonia (29 dic, 7 PM de Lima) ----------
  const CEREMONIA = Date.parse("2026-12-29T19:00:00-05:00");
  function cuentaAtras() {
    const meta = CEREMONIA, falta = meta - Date.now();
    if (falta > 40 * 864e5 || falta < -6 * 36e5) return "";
    if (falta <= 0) return `<section class="cuenta-atras ya" aria-label="Ceremonia">
      <div class="ca-cab"><span class="eyebrow">🏆 Ceremonia BMSN 2026</span><span class="ca-fecha">29 dic · 7:00 PM</span></div>
      <div class="ca-ya">¡Empezó la ceremonia!</div>
    </section>`;
    const celda = (k, l) => `<div class="ca-celda"><b data-ca="${k}">00</b><span>${l}</span></div>`;
    return `<section class="cuenta-atras" data-meta="${meta}" aria-label="Cuenta atrás">
      <div class="ca-cab"><span class="eyebrow">🏆 Ceremonia BMSN 2026</span><span class="ca-fecha">29 dic · 7:00 PM</span></div>
      <div class="ca-reloj" role="timer" aria-live="off">${celda("d", "días")}<i>:</i>${celda("h", "horas")}<i>:</i>${celda("m", "min")}<i>:</i>${celda("s", "seg")}</div>
      <p class="ca-sub">Lo que falta para la ceremonia.</p>
    </section>`;
  }
  function tickCuenta() {
    const el = document.querySelector(".cuenta-atras:not(.ya)");
    if (!el) return;
    const falta = Math.max(0, +el.dataset.meta - Date.now());
    if (!falta) { render(); return; }
    const t = Math.floor(falta / 1000), v = { d: Math.floor(t / 86400), h: Math.floor(t / 3600) % 24, m: Math.floor(t / 60) % 60, s: t % 60 };
    for (const k in v) { const b = el.querySelector(`[data-ca="${k}"]`); const txt = String(v[k]).padStart(2, "0"); if (b && b.textContent !== txt) b.textContent = txt; }
  }
  setInterval(tickCuenta, 1000);

  let wrapped = null;
  function abrirWrapped(anio) {
    const disp = wrappedDisponible();
    if (!disp) return toast("El BMSN Wrapped sale el 29 de diciembre 🎁");
    anio = anio || disp.anio;
    const d = datosWrapped(anio);
    if (!d.planes.length) return toast(`No hay planes en ${anio}`, true);
    wrapped = { pantallas: pantallasWrapped(d), i: 0 };
    let el = $("#wrapped");
    if (!el) { el = document.createElement("div"); el.id = "wrapped"; document.body.append(el); }
    document.body.classList.add("con-wrapped");
    pintarWrapped();
  }
  function pintarWrapped() {
    const el = $("#wrapped");
    if (!el || !wrapped) return;
    const { pantallas, i } = wrapped;
    el.innerHTML = `<div class="w-barras">${pantallas.map((_, k) => `<i class="${k < i ? "hecha" : k === i ? "actual" : ""}"></i>`).join("")}</div>
      <button class="w-cerrar" data-a="cerrar-wrapped" aria-label="Cerrar">${ICON.cerrar}</button>
      <div class="w-zona izq" data-a="w-ant"></div><div class="w-zona der" data-a="w-sig"></div>
      <div class="w-escena w-${i % 4}">${pantallas[i]}</div>`;
  }
  function cerrarWrapped() {
    wrapped = null; $("#wrapped")?.remove(); document.body.classList.remove("con-wrapped");
    if (location.hash === "#wrapped") history.replaceState(null, "", location.pathname + location.search + "#inicio");
  }

  function descargarCSV() {
    const c = (t) => `"${String(t ?? "").replace(/"/g, '""')}"`;
    const filas = [["fecha", "plan", "puso casa", "asistentes", "nº asistentes", "notas"].map(c).join(",")];
    [...S.planes].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach((p) => {
      filas.push([p.fecha, p.titulo, persona(p.anfitrion)?.nombre || "", p.asistentes.map((x) => persona(x)?.nombre).filter(Boolean).join("; "), p.asistentes.length, p.notas].map(c).join(","));
    });
    const blob = new Blob(["﻿" + filas.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `bmsn-planes-${hoy()}.csv` });
    document.body.append(a); a.click(); a.remove();
    toast("Descargado");
  }

  function conteo(e) {
    const res = S.resultados.filter((r) => r.encuesta_id === e.id);
    const c = e.opciones.map((o) => ({ o, n: Number(res.find((r) => r.opcion === o)?.votos || 0) }));
    const votos = c.reduce((a, x) => a + x.n, 0);
    const personas = S.votantes?.[e.id] ?? votos;
    return { c, total: votos, personas, max: Math.max(0, ...c.map((x) => x.n)) };
  }
  const tipoDe = (e) => e.tipo || "simple";
  const abierta = (e) => !e.cerrada && (tipoDe(e) === "simple" ? e.mes === mesActual() : e.mes <= mesActual());
  const finalDe = (nom) => S.encuestas.find((x) => x.padre === nom.id);
  // Participación en los nominados: la final solo se puede abrir si vota MÁS de la mitad del grupo
  function participacionNom(e) {
    const total = (e.opciones || []).length, votantes = Number(S.votantes?.[e.id] || 0), necesarios = Math.floor(total / 2) + 1;
    return { votantes, total, necesarios, ok: votantes >= necesarios, faltan: Math.max(0, necesarios - votantes) };
  }
  // Nominados que ya pasaron el 50% y esperan a que el admin abra la final
  const nominadosListos = () => S.encuestas.filter((e) => tipoDe(e) === "nominacion" && !e.cerrada && !finalDe(e) && participacionNom(e).ok);
  function barraParticipacion(e) {
    const pa = participacionNom(e);
    return `<div class="part ${pa.ok ? "ok" : ""}">
      <div class="part-cab"><span class="eyebrow">Participación</span><b>${pa.votantes} de ${pa.total}</b></div>
      <div class="part-barra"><i style="width:${pa.total ? Math.min(100, (pa.votantes / pa.total) * 100) : 0}%"></i><span class="part-meta" style="left:${pa.total ? (pa.necesarios / pa.total) * 100 : 50}%" title="Más del 50%"></span></div>
      <p class="part-txt">${pa.ok ? (S.admin ? "✅ Ya votó más de la mitad. Puedes abrir la final cuando quieras." : "✅ Ya votó más de la mitad. El admin abrirá la final pronto.")
        : `Para la final tiene que votar <b>más de la mitad</b> del grupo: ${pa.faltan === 1 ? "falta" : "faltan"} <b>${pa.faltan}</b> voto${pa.faltan === 1 ? "" : "s"}.`}</p>
    </div>`;
  }
  // Top 3 de los nominados (si hay empate en el 3.º puesto, entran todos los empatados)
  function topNominados(e) {
    const c = conteo(e).c.filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.o.localeCompare(b.o));
    if (c.length <= 3) return c.map((x) => x.o);
    const corte = c[2].n;
    return c.filter((x) => x.n >= corte).map((x) => x.o);
  }
  // Ganadores del mes: finales cerradas → nombres con más votos
  function ganadores() {
    const manual = (S.jugadoresMes || []).map((j) => ({ e: null, mes: j.mes, nombres: [persona(j.persona_id)?.nombre].filter(Boolean) })).filter((g) => g.nombres.length);
    const meses = new Set(manual.map((g) => g.mes));
    const votados = S.encuestas.filter((e) => tipoDe(e) === "final" && e.cerrada && !meses.has(e.mes)).map((e) => {
      const { c, max } = conteo(e);
      return { e, mes: e.mes, nombres: max ? c.filter((x) => x.n === max).map((x) => x.o) : [] };
    }).filter((g) => g.nombres.length);
    return [...manual, ...votados].sort((a, b) => b.mes.localeCompare(a.mes));
  }
  // Abrir un jugador del mes: su encuesta si la hay; si no, su perfil
  const accionGanador = (g) => (g.e ? `data-a="ver-encuesta" data-id="${g.e.id}"` : `data-a="perfil" data-id="${personaPorNombre(g.nombres[0])?.id || ""}"`);
  const personaPorNombre = (n) => S.personas.find((p) => p.nombre === n);
  // "5/5 noviembre · 🏠 2": asistencia y casas de esa persona en el mes de la votación
  function datosMes(nombre, mes) {
    const pe = personaPorNombre(nombre);
    if (!pe) return "";
    const delMes = S.planes.filter((x) => x.fecha.startsWith(mes) && (esMiembroEn(pe, x.fecha) || x.asistentes.includes(pe.id)));
    const fue = delMes.filter((x) => x.asistentes.includes(pe.id)).length;
    const casas = delMes.filter((x) => x.anfitrion === pe.id).length;
    return `${fue}/${delMes.length} ${MESES[+mes.slice(5) - 1]}${casas ? ` · 🏠 ${casas} casa${casas === 1 ? "" : "s"}` : ""}`;
  }

  // ---------- Votos (solo admin): quién votó a quién y cuándo ----------
  const votanteDe = (v) => S.personas.find((p) => p.user_id && p.user_id === v.user_id) || null;
  const nombreVotante = (v) => votanteDe(v)?.nombre || v.email || "?";
  const cuandoVoto = (f) => { const d = new Date(f); return `${fechaCorta(d.toLocaleDateString("en-CA", { timeZone: TZ }))} · ${horaDe(f)}`; };
  function votosDetalle(votantes) {
    const porPersona = Object.values(votantes.reduce((a, v) => { const k = v.user_id || v.email; (a[k] ??= { v, ops: [], f: v.fecha }).ops.push(v.opcion); if (v.fecha > a[k].f) a[k].f = v.fecha; return a; }, {}))
      .sort((a, b) => (b.f || "").localeCompare(a.f || ""));
    return `<details class="votos-admin"><summary>🔍 Quién votó a quién · ${porPersona.length} persona${porPersona.length === 1 ? "" : "s"} <span class="sub">(solo tú lo ves)</span></summary>
      <div class="lista">${porPersona.map(({ v, ops, f }) => { const q = votanteDe(v); const auto = q && ops.includes(q.nombre);
        return `<div class="fila">${avatar(q || { nombre: v.email || "?" }, "sm")}<span class="cuerpo"><div class="nom">${esc(nombreVotante(v))}${auto ? ' <span class="insignia mini" title="Votó por sí mismo (antes del bloqueo)">⚠️ se votó</span>' : ""}</div>
          <div class="det">→ ${esc(ops.join(", "))}</div></span><span class="sub votos-hora">${f ? cuandoVoto(f) : ""}</span></div>`; }).join("")}</div></details>`;
  }

  let seleccionNom = {};
  function tarjetaEncuesta(e) {
    const tipo = tipoDe(e), ab = abierta(e);
    const mios = S.misVotos[e.id] || [];
    const { c, total, personas, max } = conteo(e);
    const verRes = !ab || mios.length > 0 || S.admin;
    const votantes = S.votosAdmin.filter((v) => v.encuesta_id === e.id);
    const multi = tipo === "nominacion";
    const sel = multi ? (seleccionNom[e.id] ??= new Set(mios.filter((o) => o !== S.yo?.nombre))) : null;
    const fin = multi ? finalDe(e) : null;
    const top = multi && verRes ? new Set(topNominados(e)) : new Set();
    const estado = e.cerrada ? "Cerrada" : ab ? "Abierta" : e.mes > mesActual() ? "Próxima" : "Cerrada";
    const etiqueta = tipo === "nominacion" ? "Fase 1 · Nominados" : tipo === "final" ? "Fase 2 · Final" : nombreMes(e.mes);
    const gan = tipo === "final" && e.cerrada && max ? c.filter((x) => x.n === max).map((x) => x.o) : [];
    const orden = multi && verRes ? [...c].sort((a, b) => b.n - a.n || a.o.localeCompare(b.o)) : c;
    return `<div class="encuesta ${tipo}">
      <div class="pasada"><span class="eyebrow">${etiqueta}${tipo !== "simple" ? ` · ${nombreMes(e.mes)}` : ""}</span><span class="estado ${ab ? "" : "cerrada"}">${estado}</span></div>
      <div class="pregunta">${esc(e.pregunta)}</div>
      ${gan.length ? `<div class="ganador">${gan.map((n) => `${avatar(personaPorNombre(n) || { nombre: n })}<span><span class="eyebrow">🏆 Jugador del mes</span><b>${esc(n)}</b></span>`).join("")}</div>` : ""}
      ${tipo === "final" && ab && e.creado ? `<p class="ayuda" style="margin:-8px 0 12px">Un voto. Se cierra sola el <b>${fechaCorta(sumarDias(new Date(e.creado).toLocaleDateString("en-CA", { timeZone: TZ }), 2))}</b> y se proclama al jugador del mes.</p>` : ""}
      ${multi && ab ? `<p class="ayuda" style="margin:-8px 0 12px">Elige hasta <b>${e.max_votos}</b>. Los 3 más votados pasan a la final.</p>${!fin ? barraParticipacion(e) : ""}` : ""}
      ${orden.map((x) => {
        const w = verRes && max ? (x.n / (multi ? max : total || 1)) * 100 : 0;
        const marcado = multi ? sel.has(x.o) : mios.includes(x.o);
        const yoMismo = !!S.yo && x.o === S.yo.nombre;
        const quienes = S.admin ? votantes.filter((v) => v.opcion === x.o).map((v) => nombreVotante(v).split(" ")[0]) : [];
        return `<button class="opc ${marcado ? "mia" : ""} ${yoMismo ? "yo-mismo" : ""} ${verRes && x.n && (multi ? top.has(x.o) : x.n === max) ? "gana" : ""}" data-a="${multi ? "nom-toggle" : "votar"}" data-id="${e.id}" data-v="${esc(x.o)}" ${ab && !yoMismo ? "" : "disabled"} ${yoMismo ? 'title="No puedes votarte a ti mismo"' : ""}>
          <i class="relleno" style="width:${w}%"></i>
          <span>${marcado ? '<span class="check">✓</span>' : ""}${esc(x.o)}${multi && verRes && top.has(x.o) ? ' <span class="insignia mini">Top</span>' : ""}${yoMismo ? ' <span class="insignia mini">Tú</span>' : ""}${tipo !== "simple" && datosMes(x.o, e.mes) ? `<small class="opc-datos">${datosMes(x.o, e.mes)}</small>` : ""}${quienes.length ? `<small class="opc-quienes">🔍 ${esc(quienes.join(", "))}</small>` : ""}</span>
          <span class="pct">${verRes ? (multi ? `${x.n} voto${x.n === 1 ? "" : "s"}` : Math.round(total ? (x.n / total) * 100 : 0) + "%") : ""}</span>
        </button>`;
      }).join("")}
      ${multi && ab ? `<button class="btn full" style="margin-top:6px" data-a="nom-enviar" data-id="${e.id}" ${sel.size ? "" : "disabled"}>${mios.length ? "Cambiar mis nominados" : "Enviar mis nominados"} (${sel.size}/${e.max_votos})</button>` : ""}
      <div class="pie-enc">
        <span>${personas} persona${personas === 1 ? "" : "s"} votaron${ab && !multi ? (mios.length ? " · toca otra para cambiar" : " · toca una opción para votar") : ""}</span>
        ${S.admin ? `<button class="link" data-a="admin-encuesta" data-id="${e.id}">Opciones</button>` : ""}
      </div>
      ${S.admin && multi && !fin && !e.cerrada ? (participacionNom(e).ok
        ? `<button class="btn full" style="margin-top:12px" data-a="crear-final" data-id="${e.id}">🔥 Cerrar nominados y abrir la votación final →</button>`
        : `<button class="btn sec full" style="margin-top:12px" disabled>🔒 Final bloqueada · ${participacionNom(e).votantes}/${participacionNom(e).necesarios} votos necesarios</button>`) : ""}
      ${S.admin && tipo === "final" && !e.cerrada ? `<button class="btn sec full" style="margin-top:12px" data-a="cerrar-encuesta" data-id="${e.id}">🏆 Cerrar y proclamar al jugador del mes</button>` : ""}
      ${S.admin && votantes.length ? votosDetalle(votantes) : ""}
    </div>`;
  }

  function bannerFinalLista() {
    if (!S.admin) return "";
    return nominadosListos().map((e) => { const pa = participacionNom(e); return `<div class="banner final-lista"><span>🗳️ <b>Nominados de ${nombreMes(e.mes)}</b>: ya votó más de la mitad (${pa.votantes} de ${pa.total}). Tú decides cuándo abrir la final.</span><button class="btn chico" data-a="crear-final" data-id="${e.id}">Abrir final</button></div>`; }).join("");
  }
  function vEncuestas() {
    const activas = S.encuestas.filter((e) => abierta(e) || e.mes > mesActual() || (e.mes === mesActual() && tipoDe(e) !== "simple"))
      .sort((a, b) => a.mes.localeCompare(b.mes) || ({ nominacion: 0, final: 1, simple: 2 }[tipoDe(a)] - { nominacion: 0, final: 1, simple: 2 }[tipoDe(b)]));
    const idsActivas = new Set(activas.map((e) => e.id));
    const pasadas = S.encuestas.filter((e) => !idsActivas.has(e.id));
    const g = ganadores()[0];
    const head = `<div class="titulo-vista"><h1 class="h2">Encuestas</h1>${S.admin ? `<button class="btn chico" data-a="nueva-encuesta">＋ Nueva</button>` : ""}</div>${bannerFinalLista()}`;
    const login = !S.user ? `<div class="banner"><span>Para votar, entra con tu correo.</span><button class="btn chico" data-a="login">Entrar</button></div>` : "";
    const cartel = g ? `<div class="ganador-cartel">${g.nombres.map((n) => avatar(personaPorNombre(n) || { nombre: n }, "xl")).join("")}<div><span class="eyebrow">🏆 Jugador de ${MESES[+g.mes.slice(5) - 1]}</span><div class="h2">${esc(g.nombres.join(" y "))}</div></div></div>` : "";
    return head + login + cartel +
      (activas.length ? `<div class="rejilla enc">${activas.map(tarjetaEncuesta).join("")}</div>`
        : `<div class="vacio"><p>No hay encuestas abiertas.</p>${S.admin ? `<button class="btn" data-a="nueva-encuesta">Crear la de ${MESES[+mesActual().slice(5) - 1]}</button>` : ""}</div>`) +
      (pasadas.length ? `<div class="seccion"><div class="cab"><span class="eyebrow">Anteriores</span></div><div class="lista">
        ${pasadas.map((e) => {
          const { c, max, personas } = conteo(e);
          const t = tipoDe(e);
          const res = t === "nominacion" ? topNominados(e).join(", ") || "Sin votos" : c.filter((x) => x.n === max && max > 0).map((x) => x.o).join(" / ") || "Sin votos";
          return `<button class="fila" data-a="ver-encuesta" data-id="${e.id}"><span class="cuerpo">
            <div class="det">${nombreMes(e.mes)} · ${t === "nominacion" ? "Nominados" : t === "final" ? "Final" : "Encuesta"} · ${personas} votaron</div><div class="nom">${esc(e.pregunta)}</div></span>
            <span class="der"><div class="gan-txt">${t === "final" ? "🏆 " : ""}${esc(res)}</div></span></button>`;
        }).join("")}</div></div>` : "");
  }

  function vGente() {
    const st = Object.fromEntries(stats(S.planes).map((r) => [r.p.id, r]));
    const head = `<div class="titulo-vista"><h1 class="h2">Gente</h1>${S.admin ? `<button class="btn chico" data-a="nueva-persona">＋ Añadir</button>` : ""}</div>`;
    if (!S.personas.length) {
      return head + bannerSesion("Entra con tu correo para añadir gente.") + `<div class="vacio"><p>Aún no hay nadie.</p><button class="btn solo-gestion" data-a="nueva-persona">Añadir personas</button></div>`;
    }
    const orden = S.yo ? [S.yo, ...S.personas.filter((p) => p.id !== S.yo.id)] : S.personas;
    return head + bannerSesion("Entra con tu correo para editar.") + `<div class="lista gente">${orden.map((p) => {
      const r = st[p.id];
      return `<button class="fila ${S.yo?.id === p.id ? "yo" : ""}" data-a="perfil" data-id="${p.id}">${avatar(p)}
        <span class="cuerpo"><div class="nom">${esc(p.nombre)}${insignias(p, true)}</div><div class="det">${p.bio ? esc(p.bio) : `${r.asistencias} planes · 🏠 ${r.casas}`} · 🏅 ${logros(p).filter((x) => x.ok).length}</div></span>
        <span class="der"><div class="big">${pct(r.pctAsistencia)}</div></span></button>`;
    }).join("")}</div>`;
  }

  // ---------- Hoja inferior ----------
  const hoja = $("#hoja");
  function abrirHoja(html) {
    $("#hoja-contenido").innerHTML = html;
    if (!hoja.open) hoja.showModal();
    hoja.scrollTop = 0;
  }
  const cerrarHoja = () => hoja.open && hoja.close();
  hoja.addEventListener("click", (e) => { if (e.target === hoja) cerrarHoja(); });
  const cabHoja = (t, sub = "") => `<div class="hoja-cab"><div>${sub ? `<div class="eyebrow">${sub}</div>` : ""}<div class="h2">${t}</div></div><button class="cerrar" data-a="cerrar" aria-label="Cerrar">${ICON.cerrar}</button></div>`;

  let modoLogin = null;
  function hojaLogin(motivo = "", modo) {
    const conClave = S.claveGrupo === true;
    modoLogin = modo || modoLogin || "codigo";
    if (!conClave) modoLogin = "codigo";
    const correo = esc(leer("bmsn-correo") || "");
    abrirHoja(`${cabHoja("Entrar")}
      ${motivo ? `<p class="sub" style="margin:-6px 0 16px">${motivo}</p>` : ""}
      ${conClave ? `<div class="seg seg-full" style="margin-bottom:18px">
        <button class="${modoLogin === "codigo" ? "on" : ""}" data-a="modo-login" data-v="codigo">Código por correo</button>
        <button class="${modoLogin === "clave" ? "on" : ""}" data-a="modo-login" data-v="clave">Contraseña del grupo</button></div>` : ""}
      ${modoLogin === "clave" ? `
      <form id="f-clave" autocomplete="on">
        <p class="sub" style="margin:0 0 16px">Escribe tu correo y la contraseña del grupo. Entras al momento, sin verificar nada.</p>
        <label class="campo"><span>Tu correo</span><input type="email" name="email" required autocomplete="username" placeholder="nombre@gmail.com" value="${correo}"></label>
        <label class="campo"><span>Contraseña del grupo</span><div class="pass"><input type="password" name="clave" required autocomplete="current-password" placeholder="La que te pasaron en el grupo"><button type="button" class="ver-pass" data-a="ver-pass" aria-label="Mostrar contraseña">👁</button></div></label>
        <p class="ayuda" style="margin:-8px 0 16px">Da igual mayúsculas, tildes o espacios. Si ya entraste alguna vez con código, usa «Código por correo».</p>
        <button class="btn full" type="submit">Entrar</button>
      </form>` : `
      <p class="sub" style="margin:0 0 16px">Te enviamos a tu correo un código de 6 dígitos. Sin contraseñas.</p>
      <form id="f-login">
        <label class="campo"><span>Tu correo</span><input type="email" name="email" required autocomplete="email" placeholder="nombre@gmail.com" value="${correo}"></label>
        <button class="btn full" type="submit">Enviarme el código</button>
      </form>`}`);
    setTimeout(() => $(modoLogin === "clave" && correo ? "#hoja [name=clave]" : "#hoja [name=email]")?.focus(), 250);
  }

  // Pantalla del código: 6 cajas, se envía solo al completar, reenvío con cuenta atrás.
  let reenvioTimer;
  function hojaCodigo(email) {
    abrirHoja(`${cabHoja("Revisa tu correo")}
      <p class="sub" style="margin:-6px 0 20px">Escribe el código de 6 dígitos que enviamos a <b style="color:var(--ink)">${esc(email)}</b>.</p>
      <form id="f-codigo" data-email="${esc(email)}" autocomplete="off">
        <label class="codigo-cajas" aria-label="Código de 6 dígitos">
          <input name="codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required>
          ${"<span></span>".repeat(6)}
        </label>
        <button class="btn full" type="submit">Entrar</button>
      </form>
      <p class="sub" style="font-size:13px;text-align:center;margin:16px 0 10px">¿No llega? Mira en spam. El código caduca en una hora.</p>
      <div class="acciones-pie" style="margin-top:0">
        <button class="btn sec" data-a="reenviar" data-v="${esc(email)}" id="btn-reenviar" disabled>Reenviar</button>
        <button class="btn linea" data-a="login">Otro correo</button>
      </div>`);
    pintarCajas();
    setTimeout(() => $("#f-codigo [name=codigo]")?.focus(), 250);
    let n = 60;
    clearInterval(reenvioTimer);
    const tick = () => {
      const b = $("#btn-reenviar");
      if (!b) return clearInterval(reenvioTimer);
      b.disabled = n > 0; b.textContent = n > 0 ? `Reenviar (${n}s)` : "Reenviar código";
      if (n-- <= 0) clearInterval(reenvioTimer);
    };
    tick(); reenvioTimer = setInterval(tick, 1000);
  }
  function pintarCajas() {
    const i = $("#f-codigo [name=codigo]");
    if (!i) return;
    const v = i.value;
    $$("#f-codigo .codigo-cajas span").forEach((s, k) => {
      s.textContent = v[k] || "";
      s.classList.toggle("activa", document.activeElement === i && k === Math.min(v.length, 5));
    });
  }

  // ---------- App instalable ----------
  const APP = {
    standalone: matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
    ios: /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
    android: /android/i.test(navigator.userAgent),
    aviso: null,
  };
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); APP.aviso = e; render(); });
  window.addEventListener("appinstalled", () => { APP.aviso = null; toast("BMSN instalada ✓"); render(); });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
  const puedeInstalar = () => !APP.standalone;
  const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

  function bannerInstalar() {
    if (!puedeInstalar() || leer("bmsn-sin-banner") || !(APP.ios || APP.android || APP.aviso)) return "";
    return `<div class="banner instalar"><span class="ico-app"></span><span><b>Instala BMSN</b><br><span class="sub">Ábrela desde tu pantalla de inicio, como una app.</span></span>
      <button class="btn chico" data-a="instalar">Instalar</button><button class="cerrar chico" data-a="no-banner" aria-label="Ocultar">${ICON.cerrar}</button></div>`;
  }

  async function instalar() {
    if (APP.aviso) {
      APP.aviso.prompt();
      const r = await APP.aviso.userChoice.catch(() => null);
      APP.aviso = null;
      if (r?.outcome === "accepted") guardar("bmsn-sin-banner", "1");
      return render();
    }
    const compartir = `<svg viewBox="0 0 24 24" class="ico-inline"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>`;
    const pasos = APP.ios
      ? [[compartir, `Toca <b>Compartir</b> en la barra de Safari${navigator.maxTouchPoints > 1 && !/iphone/i.test(navigator.userAgent) ? " (arriba a la derecha en iPad)" : " (abajo)"}.`],
         ["＋", `Elige <b>Añadir a pantalla de inicio</b>. Si no aparece, desliza la lista hacia abajo.`],
         ["✓", `Pulsa <b>Añadir</b>. BMSN aparecerá con su icono junto a tus apps.`]]
      : APP.android
        ? [["⋮", "Abre el menú <b>⋮</b> de Chrome (arriba a la derecha)."], ["＋", "Toca <b>Instalar app</b> o <b>Añadir a pantalla de inicio</b>."], ["✓", "Confirma. BMSN quedará en tu cajón de apps."]]
        : [["⊕", "En Chrome o Edge, pulsa el icono <b>Instalar</b> al final de la barra de direcciones."], ["✓", "Confirma. BMSN se abrirá en su propia ventana."]];
    abrirHoja(`${cabHoja("Instalar BMSN")}
      <div class="instalar-cab"><img src="icons/icon-192.png" alt="" width="72" height="72"><div><div class="h3">BMSN</div><div class="sub">Gratis · sin tienda de apps · se actualiza sola</div></div></div>
      ${APP.ios && !/safari/i.test(navigator.userAgent.replace(/crios|fxios|edgios/i, "x")) ? `<div class="banner error" style="margin-bottom:14px"><span>En iPhone y iPad hay que abrir este link en <b>Safari</b> para poder instalarla.</span></div>` : ""}
      <ol class="pasos">${pasos.map(([i, t], n) => `<li><span class="paso-n">${i}</span><span>${t}</span></li>`).join("")}</ol>
      ${APP.ios ? `<p class="sub" style="font-size:13px">Al abrirla por primera vez tendrás que entrar con tu correo otra vez (la app y Safari no comparten la sesión).</p>` : ""}
      <button class="btn full" data-a="cerrar">Entendido</button>`);
  }

  function hojaTemas() {
    const actual = temaActual();
    abrirHoja(`${cabHoja("Tema", "Cada uno elige el suyo")}
      <p class="sub" style="margin:-6px 0 18px">${S.yo && S.conTema ? "Se guarda en tu perfil: lo verás igual en todos tus aparatos." : "Se guarda en este aparato."}</p>
      <div class="temas">${TEMAS.map((t) => `<button class="tema-op ${t.id === actual ? "on" : ""}" data-a="tema" data-v="${t.id}">
        <span class="tema-muestra" style="background:${t.bg}"><span class="num" style="color:${t.c1}">26</span>
          <span class="bola" style="background:${t.c1}"></span><span class="bola" style="background:${t.c2}"></span><span class="bola" style="background:${t.ink}"></span></span>
        <span class="info"><b>${t.nombre}</b><span>${t.desc}</span></span><span class="ok">✓</span></button>`).join("")}</div>
      <div style="height:16px"></div><button class="btn full" data-a="cerrar">Listo</button>`);
  }


  // ---------- Avisos push ----------
  const AVISOS = { estado: "?" }; // "no" (sin soporte) · "instalar" (iOS sin instalar) · "denegado" · "on" · "off"
  const b64aBytes = (b) => { const p = "=".repeat((4 - (b.length % 4)) % 4); const r = atob((b + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
  async function estadoAvisos() {
    const cfg = window.BMSN_CONFIG || {};
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || !cfg.vapidPublica) {
      AVISOS.estado = APP.ios && !APP.standalone ? "instalar" : "no";
    } else if (Notification.permission === "denied") AVISOS.estado = "denegado";
    else {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && (await reg.pushManager.getSubscription());
      AVISOS.estado = sub ? "on" : "off";
      if (sub && S.user) api.guardarSuscripcion(sub.toJSON()).catch(() => {}); // refresca a qué cuenta pertenece
    }
    return AVISOS.estado;
  }
  async function activarAvisos() {
    if (!S.user) return hojaLogin("Entra con tu correo para recibir avisos.");
    if (AVISOS.estado === "instalar") return instalar();
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { AVISOS.estado = perm === "denied" ? "denegado" : "off"; toast("Sin permiso para avisos", true); return render(); }
      const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register("sw.js"));
      await navigator.serviceWorker.ready;
      let sub;
      try {
        sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(window.BMSN_CONFIG.vapidPublica) }));
      } catch {
        throw new Error(APP.ios ? "No se pudo activar. Abre BMSN desde el icono de la pantalla de inicio e inténtalo otra vez." : "El navegador no pudo activar los avisos. Inténtalo de nuevo en un momento.");
      }
      await api.guardarSuscripcion(sub.toJSON());
      AVISOS.estado = "on"; guardar("bmsn-sin-avisos", "1");
      toast("🔔 Avisos activados");
    } catch (e) { toast(msgError(e), true); }
    render(); if (hoja.open && S.yo) hojaPerfil(S.yo.id);
  }
  async function desactivarAvisos() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && (await reg.pushManager.getSubscription());
      if (sub) { await api.borrarSuscripcion(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
      AVISOS.estado = "off"; toast("Avisos desactivados");
    } catch (e) { toast(msgError(e), true); }
    if (hoja.open && S.yo) hojaPerfil(S.yo.id);
  }
  function botonAvisos(clase = "btn linea full") {
    const e = AVISOS.estado;
    if (e === "no" || e === "?") return "";
    if (e === "on") return `<button class="${clase}" data-a="avisos-off">🔔 Avisos activados · desactivar</button>`;
    if (e === "denegado") return `<p class="ayuda" style="text-align:center">🔕 Bloqueaste los avisos. Actívalos en los ajustes del teléfono para BMSN.</p>`;
    if (e === "instalar") return `<button class="${clase}" data-a="instalar">🔔 Instala BMSN para recibir avisos</button>`;
    return `<button class="${clase}" data-a="avisos-on">🔔 Activar avisos</button>`;
  }
  function bannerAvisos() {
    if (!S.user || DEMO || AVISOS.estado !== "off" || leer("bmsn-sin-avisos")) return "";
    return `<div class="banner instalar"><span class="ico-app"></span><span><b>Activa los avisos</b><br><span class="sub">Te avisamos cuando se vota al Jugador del mes.</span></span>
      <button class="btn chico" data-a="avisos-on">Activar</button><button class="cerrar chico" data-a="no-avisos" aria-label="Ocultar">${ICON.cerrar}</button></div>`;
  }

  function hojaCuenta() {
    if (S.yo) return hojaPerfil(S.yo.id);
    abrirHoja(`${cabHoja("Tu cuenta")}
      <div class="perfil-cab">${avatar({ nombre: S.user.email }, "xl")}<div><div class="h3">${esc(S.user.email)}</div>
      <div class="sub">${S.admin ? "Admin de BMSN" : "Miembro"} · sin perfil todavía</div></div></div>
      ${S.migracion ? `<button class="btn full" data-a="quien-soy">Elegir mi perfil</button><div style="height:10px"></div>` : ""}
      ${S.admin ? `<button class="btn sec full" data-a="ir-admin">⚙ Panel de admin</button><div style="height:10px"></div>` : ""}
      <button class="btn linea full" data-a="temas">🎨 Cambiar tema</button><div style="height:10px"></div>
      ${puedeInstalar() ? `<button class="btn linea full" data-a="instalar">📲 Instalar BMSN como app</button><div style="height:10px"></div>` : ""}
      <button class="btn linea full" data-a="salir">Cerrar sesión</button>`);
  }

  // "¿Quién eres?": une el correo a una persona de BMSN
  const claveNombre = (t) => normalizarClave(t).replace(/(.)\1+/g, "$1").replace(/[^a-z0-9 ]/g, "");
  function distancia(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  function perfilParecido(texto) {
    const k = claveNombre(texto);
    if (k.length < 3) return null;
    const libres = S.personas.filter((p) => !p.user_id);
    const pts = libres.map((p) => {
      const kp = claveNombre(p.nombre);
      const nombreSolo = kp.split(" ")[0];
      const dist = Math.min(distancia(k, kp), k.includes(" ") ? 99 : distancia(k, nombreSolo) + 1);
      return { p, dist };
    }).filter((x) => x.dist <= Math.max(1, Math.floor(k.length / 6))).sort((a, b) => a.dist - b.dist);
    return pts.length && (pts.length === 1 || pts[0].dist < pts[1].dist) ? pts[0].p : null;
  }

  function hojaQuienSoy() {
    const libres = S.personas.filter((p) => !p.user_id);
    abrirHoja(`${cabHoja("¿Quién eres?", "Bienvenido a BMSN")}
      <p class="sub" style="margin:-6px 0 18px">Escribe tu nombre. Si ya estás en BMSN, tu correo se une a tu perfil con todas tus estadísticas.</p>
      <form id="f-quien" autocomplete="off">
        <input class="input-grande" name="nombre" maxlength="40" placeholder="Tu nombre" required>
        <p class="ayuda" id="quien-pista" style="margin-top:10px">&nbsp;</p>
        ${libres.length ? `<div class="campo"><span>O toca tu perfil</span><div class="gente-grid">${libres.map((p) => `
          <button type="button" class="persona-sel" data-a="soy" data-id="${p.id}">${avatar(p)}<span>${esc(p.nombre)}</span></button>`).join("")}</div></div>` : ""}
        <div class="pie-hoja"><button class="btn full" type="submit">Este soy yo</button></div>
      </form>`);
    setTimeout(() => $("#f-quien [name=nombre]")?.focus(), 250);
  }

  function insignias(p, compactas = false) {
    const b = [];
    const copas = ganadores().filter((g) => g.nombres.includes(p.nombre)).length;
    if (copas) b.push(`<span class="insignia copa">🏆${copas > 1 ? ` ×${copas}` : ""}</span>`);
    if (S.adminIds?.has(p.id)) b.push('<span class="insignia">Admin</span>');
    if (S.yo?.id === p.id) b.push('<span class="insignia tu">Tú</span>');
    else if (p.user_id && !compactas) b.push('<span class="insignia gris">Cuenta verificada</span>');
    return b.length ? ` ${b.join(" ")}` : "";
  }

  function actividad(p) {
    const ev = [];
    S.planes.forEach((x) => {
      if (x.anfitrion === p.id) ev.push({ f: x.fecha, i: "🏠", t: `Puso casa: <b>${esc(x.titulo)}</b>`, a: "ver-plan", id: x.id });
      else if (x.asistentes.includes(p.id)) ev.push({ f: x.fecha, i: "✓", t: `Fue a <b>${esc(x.titulo)}</b>`, a: "ver-plan", id: x.id });
    });
    if (S.yo?.id === p.id) {
      (S.misVotosLista || []).forEach((v) => {
        const e = S.encuestas.find((x) => x.id === v.encuesta_id);
        if (e) ev.push({ f: (v.fecha || e.mes + "-01").slice(0, 10), i: "☑", t: `Votó <b>${esc(v.opcion)}</b> en «${esc(e.pregunta)}»`, a: "ver-encuesta", id: e.id });
      });
    }
    if (p.vinculado) ev.push({ f: p.vinculado.slice(0, 10), i: "★", t: "Se unió a BMSN con su correo" });
    ganadores().filter((g) => g.nombres.includes(p.nombre)).forEach((g) => ev.push({ f: `${g.mes}-28`, i: "🏆", t: `<b>Jugador de ${MESES[+g.mes.slice(5) - 1]}</b>`, ...(g.e ? { a: "ver-encuesta", id: g.e.id } : {}) }));
    return ev.sort((a, b) => b.f.localeCompare(a.f));
  }


  // ---------- Logros ----------
  // Cada logro tiene niveles; se muestra el más alto conseguido y el progreso hacia el siguiente.
  const NIVELES = {
    planes:   { icono: "📅", niveles: [[1, "Primer plan"], [25, "Habitual"], [50, "Veterano"], [75, "Leyenda"]], desc: (n) => `${n} planes` },
    racha:    { icono: "🔥", niveles: [[5, "En racha"], [10, "Imparable"], [20, "Inquebrantable"]], desc: (n) => `${n} planes seguidos sin fallar` },
    casa:     { icono: "🏠", niveles: [[1, "Abre su casa"], [5, "Anfitrión"], [15, "Casa abierta"]], desc: (n) => `Puso casa ${n} ${n === 1 ? "vez" : "veces"}` },
    mes:      { icono: "💯", niveles: [[1, "Mes perfecto"], [3, "Perfeccionista"]], desc: (n) => `${n} ${n === 1 ? "mes" : "meses"} sin faltar a ningún plan` },
    maraton:  { icono: "⚡", niveles: [[3, "Maratón"], [5, "Sin descanso"]], desc: (n) => (n === 1 ? "1 día de plan" : `${n} días seguidos de plan`) },
    votos:    { icono: "🗳️", niveles: [[1, "Ciudadano"], [3, "Votante fiel"], [10, "Siempre opina"]], desc: (n) => `Votó en ${n} encuesta${n === 1 ? "" : "s"}` },
    copas:    { icono: "🏆", niveles: [[1, "Jugador del mes"], [3, "Dinastía"]], desc: (n) => `Jugador del mes ${n} ${n === 1 ? "vez" : "veces"}` },
  };
  const ESPECIALES = [
    { id: "cumples", icono: "🎂", nombre: "Nunca falla un cumple", desc: "Fue a todos los cumpleaños del grupo (mín. 3)" },
    { id: "fundador", icono: "🛡️", nombre: "De los de siempre", desc: "Estuvo en el primer plan de BMSN" },
  ];

  function medidas(p) {
    const orden = [...S.planes].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const mios = orden.filter((x) => esMiembroEn(p, x.fecha) || x.asistentes.includes(p.id));
    const fue = (x) => x.asistentes.includes(p.id);
    let racha = 0, mejor = 0;
    for (const x of mios) { racha = fue(x) ? racha + 1 : 0; mejor = Math.max(mejor, racha); }
    const porMes = {};
    mios.forEach((x) => (porMes[x.fecha.slice(0, 7)] ??= []).push(x));
    const mesesPerfectos = Object.values(porMes).filter((l) => l.length >= 3 && l.every(fue)).length;
    const dias = [...new Set(mios.filter(fue).map((x) => x.fecha))].sort();
    let seguidos = dias.length ? 1 : 0, maxSeguidos = seguidos;
    for (let i = 1; i < dias.length; i++) { seguidos = sumarDias(dias[i - 1], 1) === dias[i] ? seguidos + 1 : 1; maxSeguidos = Math.max(maxSeguidos, seguidos); }
    const cumples = mios.filter((x) => /cumple/i.test(x.titulo));
    const votos = S.yo?.id === p.id ? new Set((S.misVotosLista || []).map((v) => v.encuesta_id)).size : S.participacion?.[p.id] || 0;
    return {
      planes: mios.filter(fue).length, racha: mejor, casa: mios.filter((x) => x.anfitrion === p.id).length,
      mes: mesesPerfectos, maraton: maxSeguidos, votos, copas: ganadores().filter((g) => g.nombres.includes(p.nombre)).length,
      cumples: cumples.length >= 3 && cumples.every(fue), fundador: !!orden[0] && fue(orden[0]),
    };
  }

  function logros(p) {
    const m = medidas(p);
    const lista = Object.entries(NIVELES).map(([id, def]) => {
      const n = m[id];
      const hechos = def.niveles.filter(([meta]) => n >= meta);
      const actual = hechos[hechos.length - 1];
      const sig = def.niveles.find(([meta]) => n < meta);
      return { id, icono: def.icono, ok: !!actual, nombre: actual ? actual[1] : def.niveles[0][1], desc: def.desc(n),
               nivel: hechos.length, maxNivel: def.niveles.length, sig, valor: n };
    });
    ESPECIALES.forEach((e) => lista.push({ ...e, ok: m[e.id], nivel: m[e.id] ? 1 : 0, maxNivel: 1 }));
    return lista;
  }

  function seccionLogros(p) {
    const l = logros(p);
    const ok = l.filter((x) => x.ok).length;
    return `<div class="seccion" style="margin-top:24px"><div class="cab"><span class="eyebrow">Logros</span><span class="sub">${ok} de ${l.length}</span></div>
      <div class="logros">${l.sort((a, b) => b.ok - a.ok).map((x) => `<div class="logro ${x.ok ? "ok" : ""}" title="${esc(x.desc)}">
        <span class="logro-ic">${x.icono}</span>
        <span class="logro-tx"><b>${esc(x.nombre)}</b><span>${esc(x.desc)}</span>
          ${x.sig ? `<span class="logro-barra"><i style="width:${Math.min(100, (x.valor / x.sig[0]) * 100)}%"></i></span><span class="logro-sig">Siguiente: ${esc(x.sig[1])} (${x.valor}/${x.sig[0]})</span>` : x.maxNivel > 1 && x.ok ? `<span class="logro-sig">Nivel máximo ✓</span>` : ""}</span>
        ${x.maxNivel > 1 && x.nivel ? `<span class="logro-nivel">${"★".repeat(x.nivel)}</span>` : ""}
      </div>`).join("")}</div></div>`;
  }

  function hojaPerfil(id, todo = false) {
    const p = persona(id);
    if (!p) return;
    const r = stats(S.planes).find((x) => x.p.id === id);
    const votos = S.yo?.id === id ? (S.misVotosLista || []).length : S.participacion?.[id] || 0;
    const propio = S.yo?.id === id;
    const ev = actividad(p);
    const lista = todo ? ev : ev.slice(0, 8);
    abrirHoja(`<div class="hoja-cab"><span></span><button class="cerrar" data-a="cerrar" aria-label="Cerrar">${ICON.cerrar}</button></div>
      <div class="perfil-cab" style="margin-top:-28px">${avatar(p, "xl")}<div style="min-width:0">
        <div class="h2">${esc(p.nombre)}</div>
        <div class="insignias">${insignias(p)}</div>
        ${p.desde ? `<div class="sub" style="font-size:13px;margin-top:4px">Miembro desde el ${+p.desde.slice(8)} de ${MESES[+p.desde.slice(5, 7) - 1]} de ${p.desde.slice(0, 4)}</div>` : ""}
        ${p.bio ? `<div class="bio">${esc(p.bio)}</div>` : propio ? `<div class="sub">Añade una frase en Editar perfil</div>` : ""}
      </div></div>
      <div class="stats">
        <div class="stat"><b>${pct(r.pctAsistencia)}</b><span>asistencia · ${r.asistencias} de ${r.total}</span></div>
        <div class="stat"><b>${r.casas}</b><span>puso casa · ${pct(r.pctCasa)}</span></div>
        <div class="stat"><b>${r.racha}</b><span>racha actual</span></div>
        <div class="stat"><b>${votos}</b><span>${votos === 1 ? "encuesta votada" : "encuestas votadas"}</span></div>
      </div>
      ${estadisticasPerfil(p)}
      ${seccionLogros(p)}
      <div class="seccion" style="margin-top:24px"><div class="cab"><span class="eyebrow">Actividad</span><span class="sub">${dec(r.promMes)} planes/mes</span></div>
        ${lista.length ? `<div class="timeline">${lista.map((x) => `<${x.a ? `button data-a="${x.a}" data-id="${x.id}"` : "div"} class="ev">
          <span class="ic">${x.i}</span><span class="tx">${x.t}</span><span class="fe">${fechaCorta(x.f)}</span></${x.a ? "button" : "div"}>`).join("")}</div>
          ${!todo && ev.length > lista.length ? `<button class="link" style="margin-top:12px" data-a="perfil-todo" data-id="${id}">Ver toda la actividad (${ev.length})</button>` : ""}`
        : `<p class="sub">Todavía sin actividad.</p>`}
      </div>
      <div class="acciones-pie">
        ${propio || S.admin ? `<button class="btn" data-a="editar-perfil" data-id="${id}">Editar perfil</button>` : ""}
        ${propio ? `<button class="btn linea" data-a="salir">Cerrar sesión</button>` : ""}
      </div>
      ${propio && S.admin ? `<button class="btn sec full" style="margin-top:10px" data-a="ir-admin">⚙ Panel de admin</button>` : ""}
      ${propio && botonAvisos() ? `<div style="margin-top:10px">${botonAvisos()}</div>` : ""}
      ${propio && wrappedDisponible() ? `<button class="btn linea full" style="margin-top:10px" data-a="wrapped">🎁 ${wrappedDisponible().publico ? "Ver mi BMSN Wrapped" : "Vista previa del Wrapped (sale el 29 dic)"}</button>` : ""}
      ${propio ? `<button class="btn linea full" style="margin-top:10px" data-a="temas">🎨 Cambiar tema</button>` : ""}
      ${propio && puedeInstalar() ? `<button class="btn linea full" style="margin-top:10px" data-a="instalar">📲 Instalar BMSN como app</button>` : ""}
      ${S.admin && !propio ? `<div class="acciones-pie" style="margin-top:10px">
        ${p.user_id ? `<button class="btn sec" data-a="desvincular" data-id="${id}">Soltar cuenta</button>` : ""}
        <button class="btn peligro" data-a="borrar-persona" data-id="${id}">Borrar</button></div>` : ""}`);
  }

  // Recorta al centro y reduce a 480×480 JPEG antes de subir.
  async function reducirImagen(file) {
    if (!file.type.startsWith("image/")) throw new Error("Elige una imagen");
    const img = await new Promise((ok, mal) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error("No se pudo leer la imagen"));
      i.src = URL.createObjectURL(file);
    });
    const lado = Math.min(img.naturalWidth, img.naturalHeight), T = 480;
    const c = Object.assign(document.createElement("canvas"), { width: T, height: T });
    c.getContext("2d").drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, T, T);
    URL.revokeObjectURL(img.src);
    return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  }

  let edicion = null;
  function hojaEditarPerfil(id) {
    const p = persona(id);
    edicion ??= { id, nombre: p.nombre, bio: p.bio || "", emoji: p.emoji || "", color: Number.isInteger(p.color) ? p.color : null, foto: p.foto || null, desde: p.desde || "" };
    const e = edicion;
    const vista = { nombre: e.nombre || "?", emoji: e.emoji, color: e.color ?? tono(p.nombre), foto: e.foto };
    abrirHoja(`${cabHoja(S.yo?.id === id ? "Tu perfil" : "Editar perfil")}
      <form id="f-perfil" autocomplete="off">
        <div class="perfil-cab">${avatar(vista, "xl")}<div style="flex:1;min-width:0">
          <input class="input-grande" name="nombre" maxlength="40" value="${esc(e.nombre)}" placeholder="Nombre" required></div></div>
        ${S.fotos ? `<div class="campo"><span>Foto de perfil</span><div class="foto-acc">
          <button type="button" class="btn sec chico" data-a="subir-foto">📷 ${e.foto ? "Cambiar foto" : "Subir foto"}</button>
          ${e.foto ? `<button type="button" class="btn peligro chico" data-a="quitar-foto" data-id="${id}">Quitar</button>` : ""}
          <input type="file" id="input-foto" accept="image/*" hidden></div>
          <p class="ayuda" style="margin:8px 0 0">${e.foto ? "La foto se muestra en lugar del emoji." : "Si no subes foto, se usa el emoji o tus iniciales."}</p></div>` : ""}
        ${S.admin && S.conDesde ? `<label class="campo"><span>Miembro desde (solo admin)</span><input type="date" name="desde" value="${esc(e.desde)}">
          <span class="ayuda" style="margin:4px 0 0">Vacío = desde siempre. Su % de asistencia solo cuenta los planes desde esta fecha.</span></label>` : ""}
        <label class="campo"><span>Tu frase</span><input name="bio" maxlength="140" value="${esc(e.bio)}" placeholder="Ej: el que siempre pone la música"></label>
        <div class="campo"><span>Avatar</span><div class="emojis">
          <button type="button" class="emo ${!e.emoji ? "on" : ""}" data-a="emo" data-v="">${esc(iniciales(e.nombre || "?"))}</button>
          ${EMOJIS.map((x) => `<button type="button" class="emo ${e.emoji === x ? "on" : ""}" data-a="emo" data-v="${x}">${x}</button>`).join("")}</div></div>
        <div class="campo"><span>Color</span><div class="colores">
          ${COLORES.map((h) => `<button type="button" class="col ${e.color === h ? "on" : ""}" data-a="col" data-v="${h}" style="--h:${h}" aria-label="Color"></button>`).join("")}</div></div>
        <div class="pie-hoja"><button class="btn full" type="submit">Guardar perfil</button></div>
      </form>`);
  }
  function guardarEdicion() {
    const f = $("#f-perfil");
    if (f && edicion) { edicion.nombre = f.nombre.value; edicion.bio = f.bio.value; if (f.desde) edicion.desde = f.desde.value; }
  }
  function repintarEdicion() { const y = hoja.scrollTop; hojaEditarPerfil(edicion.id); hoja.scrollTop = y; }

  // Formulario rápido de plan
  let borrador = null;
  function nuevoBorrador(plan, fecha) {
    const titulos = [...new Set(S.planes.map((p) => p.titulo))].slice(0, 6);
    borrador = plan
      ? { id: plan.id, titulo: plan.titulo, fecha: plan.fecha, notas: plan.notas || "", asistentes: new Set(plan.asistentes), anfitrion: plan.anfitrion, titulos }
      : { id: null, titulo: "", fecha: fecha || hoy(), notas: "", asistentes: new Set(), anfitrion: null, titulos };
  }

  function hojaPlan() {
    const b = borrador;
    const ayer = sumarDias(hoy(), -1);
    const esOtra = b.fecha !== hoy() && b.fecha !== ayer;
    const n = b.asistentes.size;
    const propuesta = !S.admin;
    abrirHoja(`${cabHoja(b.id ? "Editar plan" : propuesta ? "Proponer plan" : "Nuevo plan")}
      ${propuesta ? `<p class="sub" style="margin:-8px 0 16px">El admin lo revisará y, si lo aprueba, entra al calendario y a las estadísticas.</p>` : ""}
      <form id="f-plan" autocomplete="off">
        <input class="input-grande" name="titulo" maxlength="80" placeholder="¿Qué hicieron?" value="${esc(b.titulo)}">
        ${b.titulos.length && !b.id ? `<div class="chips" style="margin:12px 0 4px">${b.titulos.map((t) => `<button type="button" class="chip ${b.titulo === t ? "on" : ""}" data-a="tit-sug" data-v="${esc(t)}">${esc(t)}</button>`).join("")}</div>` : ""}
        <div class="campo" style="margin-top:22px"><span>Cuándo</span>
          <div class="chips">
            <button type="button" class="chip ${b.fecha === hoy() ? "on" : ""}" data-a="fecha" data-v="${hoy()}">Hoy</button>
            <button type="button" class="chip ${b.fecha === ayer ? "on" : ""}" data-a="fecha" data-v="${ayer}">Ayer</button>
            <label class="chip ${esOtra ? "on" : ""}" style="position:relative">${esOtra ? `${diaSemana(b.fecha)} ${fechaCorta(b.fecha)}` : "Otra fecha"}
              <input type="date" name="fecha" value="${b.fecha}" max="${hoy()}" style="position:absolute;inset:0;opacity:0;cursor:pointer;padding:0">
            </label>
          </div>
        </div>
        <div class="fila-acc"><span class="h3">¿Quién fue?${n ? ` <span class="sub">· ${n}</span>` : ""}</span>
          <button type="button" class="link" data-a="todos">${n === S.personas.length ? "Quitar todos" : "Todos"}</button></div>
        <p class="ayuda">Un toque: asistió ✓ · Otro toque: puso casa 🏠 · Otro: quitar</p>
        <div class="gente-grid">${S.personas.map((p) => {
          const on = b.asistentes.has(p.id), casa = b.anfitrion === p.id;
          return `<button type="button" class="persona-sel ${on ? "on" : ""} ${casa ? "casa" : ""}" data-a="sel" data-id="${p.id}">
            ${avatar(p)}<i class="marca">${casa ? "🏠" : "✓"}</i><span>${esc(p.nombre)}</span></button>`;
        }).join("")}
          ${propuesta ? "" : `<button type="button" class="persona-sel" data-a="nueva-persona-rapida"><span class="av" style="background:var(--soft);color:var(--ink-2)">＋</span><span>Añadir</span></button>`}
        </div>
        <div class="campo" style="margin-top:22px"><span>¿Dónde fue?</span>
          <div class="chips">
            <button type="button" class="chip ${!b.anfitrion ? "on" : ""}" data-a="casa" data-id="">Fuera de casa</button>
            ${[...b.asistentes].map(persona).filter(Boolean).map((p) => `<button type="button" class="chip casa ${b.anfitrion === p.id ? "on" : ""}" data-a="casa" data-id="${p.id}">🏠 ${esc(p.nombre)}</button>`).join("")}
          </div>
        </div>
        <label class="campo"><span>Nota (opcional)</span><input name="notas" maxlength="200" value="${esc(b.notas)}" placeholder="Algo para recordar"></label>
        <div class="pie-hoja"><button class="btn full" type="submit" ${n ? "" : "disabled"}>${n ? `${propuesta ? "Enviar propuesta" : "Guardar"} · ${n} persona${n === 1 ? "" : "s"}` : "Marca quién fue"}</button></div>
      </form>`);
  }

  function hojaVerPlan(p) {
    if (!p) return;
    const anf = persona(p.anfitrion);
    const gente = p.asistentes.map(persona).filter(Boolean);
    const [y, m, d] = p.fecha.split("-");
    abrirHoja(`${cabHoja(esc(p.titulo), `${diaSemana(p.fecha)} ${+d} de ${MESES[+m - 1]} ${y}`)}
      <p class="sub" style="margin:-8px 0 18px">${anf ? `En casa de <b style="color:var(--accent)">${esc(anf.nombre)}</b>` : "Fuera de casa"} · ${gente.length} personas</p>
      ${p.importado ? `<div class="banner aviso-importado"><span>≈ Plan importado: los totales de cada persona son exactos, pero quién fue a este plan en concreto es <b>aproximado</b>.</span></div>` : ""}
      ${p.notas ? `<p style="margin:0 0 18px">${esc(p.notas)}</p>` : ""}
      <div class="lista">${gente.map((g) => `<button class="fila" data-a="perfil" data-id="${g.id}">${avatar(g)}<span class="cuerpo"><div class="nom">${esc(g.nombre)}</div></span>${g.id === p.anfitrion ? "<span>🏠</span>" : ""}</button>`).join("")}</div>
      ${seccionValoracion(p)}
      ${botonYoFui(p)}
      ${S.admin ? `<div class="acciones-pie"><button class="btn sec" data-a="editar-plan" data-id="${p.id}">Editar</button><button class="btn peligro" data-a="borrar-plan" data-id="${p.id}">Borrar</button></div>` : ""}`);
  }

  function botonYoFui(p) {
    if (!S.yo || p.asistentes.includes(S.yo.id) || p.fecha > hoy()) return "";
    if (S.admin) return `<button class="btn sec full" style="margin-top:14px" data-a="admin-me-apunto" data-id="${p.id}">✓ Apuntarme a este plan</button>`;
    const pend = (S.solicitudes || []).find((x) => x.tipo === "asistencia" && x.plan_id === p.id && x.persona_id === S.yo.id && x.estado === "pendiente");
    if (pend) return `<div class="banner" style="margin-top:14px"><span>⏳ Pediste que te apunten. El admin lo revisará.</span></div>`;
    return `<button class="btn full" style="margin-top:14px" data-a="yo-fui" data-id="${p.id}">🙋 Yo fui</button>
      <p class="ayuda" style="text-align:center;margin-top:8px">El admin confirmará tu asistencia.</p>`;
  }


  function hojaNuevaPersona(volverAPlan = false) {
    abrirHoja(`${cabHoja("Añadir gente")}
      <p class="sub" style="margin:-6px 0 18px">Escribe un nombre y pulsa Añadir. Puedes añadir varios seguidos.</p>
      <form id="f-persona" data-volver="${volverAPlan ? 1 : ""}" autocomplete="off">
        <input class="input-grande" name="nombre" maxlength="40" placeholder="Nombre" required>
        <div class="chips" id="recien" style="margin:14px 0"></div>
        <div class="pie-hoja" style="display:flex;gap:10px">
          <button class="btn full" type="submit">Añadir</button>
          <button class="btn sec full" type="button" data-a="${volverAPlan ? "volver-plan" : "cerrar"}">Listo</button>
        </div>
      </form>`);
    setTimeout(() => $("#f-persona [name=nombre]")?.focus(), 250);
  }

  let tipoNueva = "nominacion";
  function hojaNuevaEncuesta(opciones = ["", ""], preg = "", mes = mesActual()) {
    if (!S.nominados) tipoNueva = "simple";
    const nombreM = MESES[+mes.slice(5) - 1];
    abrirHoja(`${cabHoja("Nueva encuesta")}
      ${S.nominados ? `<div class="seg seg-full" style="margin-bottom:18px">
        <button class="${tipoNueva === "nominacion" ? "on" : ""}" data-a="tipo-encuesta" data-v="nominacion">🏆 Jugador del mes</button>
        <button class="${tipoNueva === "simple" ? "on" : ""}" data-a="tipo-encuesta" data-v="simple">Encuesta normal</button></div>` : ""}
      <form id="f-encuesta" autocomplete="off">
      ${tipoNueva === "nominacion" ? `
        <p class="sub" style="margin:0 0 16px">Se crea <b style="color:var(--ink)">sola el día 1 de cada mes</b> para el mes anterior, y la final <b style="color:var(--ink)">2 días después</b>. Usa esto solo si quieres abrir una a mano.</p>
        <label class="campo"><span>Mes</span><input type="month" name="mes" value="${mes}" required></label>
        <label class="campo"><span>Título</span><input name="pregunta" maxlength="120" value="${esc(preg || `Jugador del mes · ${nombreM}`)}" required></label>
        <input type="hidden" name="max" value="3">
        <p class="ayuda">Nominables: las ${S.personas.length} personas de BMSN.</p>
        <div class="pie-hoja"><button class="btn full" type="submit">Abrir nominaciones</button></div>` : `
        <input class="input-grande" name="pregunta" maxlength="120" placeholder="¿Cuál fue el mejor plan?" value="${esc(preg)}" required>
        <label class="campo" style="margin-top:20px"><span>Mes</span><input type="month" name="mes" value="${mes}" min="${mesActual()}" required></label>
        <div class="fila-acc"><span class="h3">Opciones</span></div>
        <div class="chips" style="margin-bottom:12px">
          <button type="button" class="chip" data-a="op-gente">👥 Usar la gente</button>
          <button type="button" class="chip" data-a="op-planes">📅 Planes recientes</button>
        </div>
        <div class="opciones-edit" id="ops">${opciones.map((o, i) => `<div class="o"><input name="op" maxlength="60" value="${esc(o)}" placeholder="Opción ${i + 1}"><button type="button" data-a="op-quitar" aria-label="Quitar">−</button></div>`).join("")}</div>
        <button type="button" class="link" data-a="op-mas">＋ Añadir opción</button>
        <div class="pie-hoja"><button class="btn full" type="submit">Crear encuesta</button></div>`}
      </form>`);
  }

  // ---------- Acciones ----------
  async function hacer(fn, ok) {
    try { await fn(); if (ok) toast(ok); await cargar(); return true; }
    catch (e) { toast(msgError(e), true); return false; }
  }

  // Admin anota directamente; un miembro con perfil propone; el resto, a entrar
  function puedeAnotar() {
    if (S.admin || S.yo) return true;
    if (!S.user) hojaLogin("Entra con tu correo para anotar o proponer planes.");
    else hojaQuienSoy();
    return false;
  }

  function exigirAdmin(motivo) {
    if (S.admin) return true;
    if (!S.user) hojaLogin(motivo);
    else toast("Solo el admin puede hacer esto.", true);
    return false;
  }

  const recogerOpciones = () => $$("#ops [name=op]").map((i) => i.value);
  function rehacerEncuesta(opciones) {
    const f = $("#f-encuesta");
    hojaNuevaEncuesta(opciones, f.pregunta.value, f.mes.value);
  }
  function guardarCampos() {
    const f = $("#f-plan");
    if (!f || !borrador) return;
    borrador.titulo = f.titulo.value;
    borrador.notas = f.notas.value;
  }
  function repintarPlan() { const y = hoja.scrollTop; hojaPlan(); hoja.scrollTop = y; }

  const acciones = {
    cerrar: cerrarHoja,
    login: () => hojaLogin(),
    salir: async () => { cerrarHoja(); await api.salir(); toast("Sesión cerrada"); },
    "per-tipo": (d) => {
      const t = d.v, p = S.periodo;
      let valor = "";
      if (t === "mes") valor = p.tipo === "anio" && p.valor !== hoy().slice(0, 4) ? periodosDisponibles("mes").filter((m) => m.startsWith(p.valor)).pop() : mesActual();
      if (t === "anio") valor = (p.valor || hoy()).slice(0, 4);
      S.periodo = { tipo: t, valor };
      render();
    },
    "per-mover": (d) => {
      const l = periodosDisponibles(S.periodo.tipo);
      S.periodo.valor = l[Math.min(l.length - 1, Math.max(0, l.indexOf(S.periodo.valor) + Number(d.v)))];
      render();
    },
    metrica: (d) => { S.metrica = d.v; render(); },
    "ir-mes": (d) => { S.periodo = { tipo: "mes", valor: d.v }; render(); },
    perfil: (d) => hojaPerfil(d.id),
    "ver-plan": (d) => hojaVerPlan(S.planes.find((p) => p.id === d.id)),
    "nuevo-plan": () => {
      if (!puedeAnotar()) return;
      nuevoBorrador();
      if (!S.personas.length) { toast("Primero añade a la gente"); return hojaNuevaPersona(true); }
      hojaPlan();
    },
    "editar-plan": (d) => { nuevoBorrador(S.planes.find((p) => p.id === d.id)); hojaPlan(); },
    "borrar-plan": async (d) => { if (confirm("¿Borrar este plan?")) { cerrarHoja(); await hacer(() => api.borrarPlan(d.id), "Plan borrado"); } },
    "tit-sug": (d) => { guardarCampos(); borrador.titulo = d.v; repintarPlan(); },
    fecha: (d) => { guardarCampos(); borrador.fecha = d.v; repintarPlan(); },
    sel: (d) => {
      guardarCampos();
      const b = borrador;
      if (!b.asistentes.has(d.id)) b.asistentes.add(d.id);
      else if (b.anfitrion !== d.id) b.anfitrion = d.id;
      else { b.anfitrion = null; b.asistentes.delete(d.id); }
      repintarPlan();
    },
    casa: (d) => { guardarCampos(); borrador.anfitrion = d.id || null; repintarPlan(); },
    todos: () => {
      guardarCampos();
      if (borrador.asistentes.size === S.personas.length) { borrador.asistentes.clear(); borrador.anfitrion = null; }
      else S.personas.forEach((p) => borrador.asistentes.add(p.id));
      repintarPlan();
    },
    "nueva-persona": () => { if (exigirAdmin("Entra con tu correo de admin para añadir gente.")) hojaNuevaPersona(); },
    "nueva-persona-rapida": () => { guardarCampos(); hojaNuevaPersona(true); },
    "volver-plan": () => { if (!borrador) nuevoBorrador(); if (S.personas.length) hojaPlan(); else cerrarHoja(); },
    "quien-soy": () => hojaQuienSoy(),
    instalar: () => instalar(),
    "avisos-on": () => activarAvisos(),
    "avisos-off": () => desactivarAvisos(),
    "no-avisos": () => { guardar("bmsn-sin-avisos", "1"); render(); },
    "quitar-jugador": async (d) => { if (confirm(`¿Quitar el Jugador de ${nombreMes(d.v)}?`)) await hacer(() => api.quitarJugadorMes(d.v), "Quitado"); },
    "probar-aviso": async () => { try { await api.probarAviso(); toast("Aviso enviado: debería llegarte en unos segundos"); } catch (e) { toast(msgError(e), true); } },
    temas: () => hojaTemas(),
    tema: async (d) => {
      const id = aplicarTema(d.v);
      const y = hoja.scrollTop; hojaTemas(); hoja.scrollTop = y;
      if (S.yo && S.conTema) {
        try { await api.ponerTema(id); S.yo.tema = id; } catch (e) { toast(msgError(e), true); }
      }
    },
    "modo-login": (d) => hojaLogin("", d.v),
    reenviar: async (d) => {
      try { await api.entrar(d.v); toast("Código nuevo enviado"); hojaCodigo(d.v); }
      catch (e) { toast(msgError(e), true); }
    },
    "ver-pass": (d, el) => { const i = el.previousElementSibling; i.type = i.type === "password" ? "text" : "password"; },
    "no-banner": () => { guardar("bmsn-sin-banner", "1"); render(); },
    "vista-planes": (d) => { S.vistaPlanes = d.v; render(); },
    "cal-mover": (d) => {
      const [y, m] = (S.calMes || mesActual()).split("-").map(Number);
      const t = new Date(Date.UTC(y, m - 1 + Number(d.v), 1));
      S.calMes = t.toISOString().slice(0, 7); S.calDia = null; render();
    },
    "cal-dia": (d) => {
      S.calDia = S.calDia === d.v ? null : d.v; render();
      if (S.calDia && innerWidth < 1024) setTimeout(() => $(".cal-detalle")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    },
    "nuevo-plan-dia": (d) => {
      if (!puedeAnotar()) return;
      nuevoBorrador(null, d.v); hojaPlan();
    },
    "ir-admin": () => { cerrarHoja(); location.hash = "#admin"; },
    wrapped: (d) => { cerrarHoja(); abrirWrapped(d.v || undefined); },
    "cerrar-wrapped": () => cerrarWrapped(),
    "w-sig": () => { if (wrapped.i < wrapped.pantallas.length - 1) { wrapped.i++; pintarWrapped(); } else cerrarWrapped(); },
    "w-ant": () => { if (wrapped.i > 0) { wrapped.i--; pintarWrapped(); } },
    "conv-nueva": () => { if (!S.yo) { if (puedeAnotar()) toast("Primero elige tu perfil", true); return; } hojaConv(); },
    "conv-resp": async (d) => { await hacer(() => api.responderConv(d.id, d.v), { voy: "¡Apuntado! ✅", quizas: "Anotado: quizás 🤔", no: "Anotado: no vas" }[d.v]); },
    "conv-cancelar": async (d) => { if (confirm("¿Cancelar este plan? Se avisará a todos.")) await hacer(() => api.cancelarConv(d.id), "Plan cancelado"); },
    "conv-empezar": async (d) => { await hacer(() => api.empezarConv(d.id), "🔴 ¡Plan en vivo! Pulsad «Estoy aquí»"); },
    "vivo-nuevo": () => { if (puedeAnotar()) hojaVivo(null); },
    "vivo-editar": (d) => hojaVivo(S.vivos.find((v) => v.id === d.id)),
    "vivo-gente": (d) => hojaGenteVivo(S.vivos.find((v) => v.id === d.id)),
    "vivo-estoy": async (d) => { await hacer(() => api.estoyAqui(d.id), "¡Apuntado! 🙋"); },
    "vivo-me-voy": async (d) => { if (confirm("¿Ya no estás en el plan?")) await hacer(() => api.quitarPresente(d.id), "Quitado del plan"); },
    "vivo-anadir": async (d) => { if (await hacer(() => api.estoyAqui(d.id, d.p), `${persona(d.p)?.nombre.split(" ")[0] || "Persona"} apuntado`)) hojaGenteVivo(S.vivos.find((v) => v.id === d.id)); },
    "vivo-quitar": async (d) => { if (await hacer(() => api.quitarPresente(d.id, d.p), "Quitado")) hojaGenteVivo(S.vivos.find((v) => v.id === d.id)); },
    "vivo-terminar": async (d) => {
      const msg = S.admin ? "¿Terminar el plan? Se guardará con la gente que está apuntada y contará como asistencia."
        : "¿Terminar el plan? Se guardará y el admin confirmará la asistencia de cada uno.";
      if (confirm(msg)) await hacer(() => api.terminarVivo(d.id), "Plan terminado. ¡Ahora a valorarlo! ⭐");
    },
    "vivo-borrar": async (d) => { if (confirm("¿Borrar este plan en vivo? (No borra planes ya guardados)")) { cerrarHoja(); await hacer(() => api.borrarVivo(d.id), "Borrado"); } },
    "sol-todas": async () => {
      const ps = (S.solicitudes || []).filter((x) => x.estado === "pendiente" && x.tipo === "asistencia");
      if (!ps.length || !confirm(`¿Aprobar las ${ps.length} asistencias pendientes?`)) return;
      await hacer(async () => { for (const x of ps) await api.resolverSolicitud(x.id, true); }, `${ps.length} asistencias aprobadas ✓`);
    },
    "quitar-valoracion": async (d, el) => { const enHoja = !!el.closest("#hoja"); if (await hacer(() => api.valorar(d.id, null, ""), "Valoración quitada") && enHoja) hojaVerPlan(S.planes.find((p) => p.id === d.id)); },
    "yo-fui": async (d) => { if (await hacer(() => api.pedirAsistencia(d.id), "Enviado: el admin lo revisará")) hojaVerPlan(S.planes.find((p) => p.id === d.id)); },
    "admin-me-apunto": async (d) => {
      const p = S.planes.find((x) => x.id === d.id);
      if (await hacer(() => api.guardarPlan({ ...p, asistentes: [...p.asistentes, S.yo.id] }), "Apuntado ✓")) hojaVerPlan(S.planes.find((x) => x.id === d.id));
    },
    "sol-ok": async (d) => { cerrarHoja(); await hacer(() => api.resolverSolicitud(d.id, true), "Aprobada ✓"); },
    "sol-no": async (d) => { if (confirm("¿Rechazar esta solicitud?")) await hacer(() => api.resolverSolicitud(d.id, false), "Rechazada"); },
    "sol-ver": (d) => hojaSolicitud(d.id),
    csv: () => descargarCSV(),
    "hacer-copia": async () => { if (await hacer(() => api.hacerCopia(), "Copia guardada")) pintarCopias(); },
    "descargar-copia": async (d) => {
      try {
        toast("Preparando copia…");
        const datos = await api.descargarCopia(d.id ? Number(d.id) : null);
        const fecha = (datos?.fecha || new Date().toISOString()).slice(0, 10);
        descargarArchivo(`bmsn-copia-${fecha}.json`, JSON.stringify(datos, null, 2), "application/json");
        toast("Copia descargada");
      } catch (e) { toast(msgError(e), true); }
    },
    "quitar-admin": async (d) => { if (confirm(`¿Quitar a ${d.v} como admin?`)) await hacer(() => api.quitarAdmin(d.v), "Admin quitado"); },
    "subir-foto": () => $("#input-foto")?.click(),
    "quitar-foto": async (d) => { if (await hacer(() => api.quitarFoto(d.id), "Foto quitada")) { edicion.foto = null; repintarEdicion(); } },
    soy: async (d) => {
      const p = persona(d.id);
      if (!confirm(`¿Eres ${p.nombre}? Tu correo quedará unido a este perfil.`)) return;
      if (await hacer(() => api.vincular(d.id, null), `¡Hola, ${p.nombre}!`)) hojaPerfil(d.id);
    },
    "perfil-todo": (d) => hojaPerfil(d.id, true),
    "editar-perfil": (d) => { edicion = null; hojaEditarPerfil(d.id); },
    emo: (d) => { guardarEdicion(); edicion.emoji = d.v; repintarEdicion(); },
    col: (d) => { guardarEdicion(); edicion.color = Number(d.v); repintarEdicion(); },
    desvincular: async (d) => {
      if (confirm(`¿Soltar la cuenta de ${persona(d.id).nombre}? Su correo tendrá que elegir perfil otra vez.`) && await hacer(() => api.desvincular(d.id), "Cuenta soltada")) hojaPerfil(d.id);
    },
    "borrar-persona": async (d) => {
      if (confirm(`¿Borrar a ${persona(d.id).nombre}? Desaparecerá de todos los planes.`)) { cerrarHoja(); await hacer(() => api.borrarPersona(d.id), "Persona borrada"); }
    },
    votar: async (d) => {
      if (!S.user) return hojaLogin("Entra con tu correo para votar. Se cuenta un voto por correo.");
      if (S.yo && d.v === S.yo.nombre) return toast("No puedes votarte a ti mismo", true);
      const mios = S.misVotos[d.id] || [];
      if (mios.length === 1 && mios[0] === d.v) return;
      const enHoja = hoja.open;
      await hacer(() => (S.nominados ? api.votarVarios(d.id, [d.v]) : api.votar(d.id, d.v)), mios.length ? "Voto cambiado" : "¡Voto registrado!");
      if (enHoja) acciones["ver-encuesta"](d);
    },
    "nom-toggle": (d) => {
      if (!S.user) return hojaLogin("Entra con tu correo para nominar.");
      if (S.yo && d.v === S.yo.nombre) return toast("No puedes votarte a ti mismo", true);
      const e = S.encuestas.find((x) => x.id === d.id);
      const sel = (seleccionNom[d.id] ??= new Set(S.misVotos[d.id] || []));
      if (sel.has(d.v)) sel.delete(d.v);
      else if (sel.size >= e.max_votos) return toast(`Puedes nominar como máximo a ${e.max_votos}`, true);
      else sel.add(d.v);
      const y = scrollY; render(); scrollTo(0, y);
    },
    "nom-enviar": async (d) => {
      const sel = [...(seleccionNom[d.id] || [])];
      if (!sel.length) return;
      const habia = (S.misVotos[d.id] || []).length;
      if (await hacer(() => api.votarVarios(d.id, sel), habia ? "Nominados cambiados" : "¡Nominados enviados!")) delete seleccionNom[d.id];
    },
    "crear-final": async (d) => {
      const e = S.encuestas.find((x) => x.id === d.id);
      const pa = participacionNom(e);
      if (!pa.ok) return toast(`Aún no: han votado ${pa.votantes} de ${pa.total} y hacen falta ${pa.necesarios}`, true);
      const top = topNominados(e);
      if (top.length < 2) return toast("Hacen falta al menos 2 nominados con votos", true);
      if (!confirm(`Se cierran los nominados y pasan a la final:\n\n${top.join("\n")}\n\n¿Continuar?`)) return;
      await hacer(async () => {
        await api.crearEncuesta({ mes: e.mes, tipo: "final", max_votos: 1, padre: e.id, opciones: top, pregunta: `¿Quién es el jugador de ${MESES[+e.mes.slice(5) - 1]}?` });
        await api.cerrarEncuesta(e.id);
      }, "¡Final creada! Ya se puede votar");
    },
    "cerrar-encuesta": async (d) => {
      if (confirm("¿Cerrar la votación? Se proclamará al jugador del mes y ya no se podrá votar.")) await hacer(() => api.cerrarEncuesta(d.id), "🏆 ¡Tenemos jugador del mes!");
    },
    "tipo-encuesta": (d) => { tipoNueva = d.v; hojaNuevaEncuesta(); },
    "ver-encuesta": (d) => {
      const e = S.encuestas.find((x) => x.id === d.id);
      if (e) abrirHoja(`<div class="hoja-cab"><span></span><button class="cerrar" data-a="cerrar" aria-label="Cerrar">${ICON.cerrar}</button></div>${tarjetaEncuesta(e)}`);
    },
    "admin-encuesta": (d) => {
      const e = S.encuestas.find((x) => x.id === d.id);
      abrirHoja(`${cabHoja(esc(e.pregunta), nombreMes(e.mes))}
        <p class="sub">Borrar la encuesta elimina también sus votos.</p>
        <button class="btn peligro full" data-a="borrar-encuesta" data-id="${e.id}">Borrar encuesta</button>`);
    },
    "borrar-encuesta": async (d) => { if (confirm("¿Borrar la encuesta y sus votos?")) { cerrarHoja(); await hacer(() => api.borrarEncuesta(d.id), "Encuesta borrada"); } },
    "nueva-encuesta": () => { if (exigirAdmin("Entra con tu correo de admin para crear encuestas.")) hojaNuevaEncuesta(); },
    "op-mas": () => rehacerEncuesta([...recogerOpciones(), ""]),
    "op-quitar": (d, el) => { const o = recogerOpciones(); o.splice($$("#ops [data-a=op-quitar]").indexOf(el), 1); rehacerEncuesta(o.length ? o : [""]); },
    "op-gente": () => rehacerEncuesta(S.personas.map((p) => p.nombre)),
    "op-planes": () => {
      const m = $("#f-encuesta [name=mes]").value;
      const prev = sumarDias(m + "-01", -1).slice(0, 7);
      let t = [...new Set(S.planes.filter((p) => p.fecha.startsWith(m)).map((p) => p.titulo))];
      if (t.length < 2) t = [...new Set(S.planes.filter((p) => p.fecha.startsWith(prev)).map((p) => p.titulo))];
      if (t.length < 2) return toast("No hay suficientes planes recientes", true);
      rehacerEncuesta(t);
    },
  };

  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-a]");
    if (!el || el.disabled) return;
    const fn = acciones[el.dataset.a];
    if (fn) { ev.preventDefault(); fn(el.dataset, el); }
  });

  document.addEventListener("input", (ev) => {
    if (ev.target.matches("#f-codigo [name=codigo]")) {
      ev.target.value = ev.target.value.replace(/\D/g, "").slice(0, 6);
      pintarCajas();
      if (ev.target.value.length === 6) ev.target.form.requestSubmit();
      return;
    }
    if (!ev.target.matches("#f-quien [name=nombre]")) return;
    const n = ev.target.value.trim().toLowerCase();
    const p = n && S.personas.find((x) => x.nombre.toLowerCase() === n);
    const parecido = !p && n ? perfilParecido(n) : null;
    $("#quien-pista").innerHTML = !n ? "&nbsp;" : p ? (p.user_id ? "⚠️ Ese perfil ya pertenece a otra cuenta." : `✓ Te unirás al perfil de <b>${esc(p.nombre)}</b> con sus estadísticas.`)
      : parecido ? `🤔 ¿Eres <b>${esc(parecido.nombre)}</b>? <button type="button" class="link" data-a="soy" data-id="${parecido.id}">Sí, soy yo</button>`
      : "Se creará un perfil nuevo con ese nombre.";
  });

  document.addEventListener("focusin", pintarCajas);
  document.addEventListener("focusout", () => setTimeout(pintarCajas, 0));

  document.addEventListener("change", async (ev) => {
    if (ev.target.id === "cal-persona") { S.calPersona = ev.target.value || null; render(); return; }
    if (ev.target.id === "input-foto" && ev.target.files[0]) {
      const id = edicion?.id;
      try {
        toast("Subiendo foto…");
        const blob = await reducirImagen(ev.target.files[0]);
        await api.subirFoto(id, blob);
        toast("Foto actualizada");
        await cargar();
        guardarEdicion(); edicion.foto = persona(id)?.foto; repintarEdicion();
      } catch (e) { toast(msgError(e), true); }
      return;
    }
    if (ev.target.matches("#f-conv [name=anfitrion]")) { $("#campo-lugar").style.display = ev.target.value ? "none" : ""; return; }
    if (ev.target.matches("#f-plan [name=fecha]") && ev.target.value) { guardarCampos(); borrador.fecha = ev.target.value; repintarPlan(); }
  });

  document.addEventListener("submit", async (ev) => {
    const f = ev.target;
    ev.preventDefault();
    const btn = f.querySelector("[type=submit]");
    if (f.id === "f-login") {
      const email = f.email.value.trim().toLowerCase();
      btn.disabled = true; btn.textContent = "Enviando…";
      try { await api.entrar(email); guardar("bmsn-correo", email); if (!S.user) hojaCodigo(email); }
      catch (e) { toast(msgError(e), true); btn.disabled = false; btn.textContent = "Enviarme el código"; }
    }
    if (f.id === "f-plan") {
      guardarCampos();
      const b = borrador;
      if (!b.titulo.trim()) { toast("Ponle un nombre al plan", true); f.titulo.focus(); return; }
      btn.disabled = true; btn.textContent = "Guardando…";
      const datosPlan = { id: b.id, fecha: b.fecha, titulo: b.titulo.trim(), anfitrion: b.anfitrion, asistentes: [...b.asistentes], notas: b.notas.trim() };
      const ok = S.admin
        ? await hacer(() => api.guardarPlan(datosPlan), b.id ? "Plan actualizado" : "Plan anotado ✓")
        : await hacer(() => api.proponerPlan(datosPlan), "Propuesta enviada al admin ✓");
      if (ok) { borrador = null; cerrarHoja(); }
      else { btn.disabled = false; btn.textContent = "Guardar"; }
    }
    if (f.id === "f-persona") {
      const nombre = f.nombre.value.trim().replace(/\s+/g, " ");
      if (!nombre) return;
      btn.disabled = true;
      if (await hacer(() => api.crearPersona(nombre), `${nombre} añadido`)) {
        const p = S.personas.find((x) => x.nombre === nombre);
        if (f.dataset.volver && borrador && p) borrador.asistentes.add(p.id);
        f.nombre.value = "";
        $("#recien").insertAdjacentHTML("beforeend", `<span class="chip on">✓ ${esc(nombre)}</span>`);
      }
      btn.disabled = false; f.nombre.focus();
    }
    if (f.id === "f-codigo") {
      const codigo = f.codigo.value.replace(/\D/g, "");
      if (codigo.length !== 6) return toast("El código tiene 6 dígitos", true);
      if (btn.disabled) return;
      btn.disabled = true; btn.textContent = "Comprobando…";
      try { await api.entrarConCodigo(f.dataset.email, codigo); }
      catch (e) {
        toast(msgError(e), true); btn.disabled = false; btn.textContent = "Entrar";
        f.codigo.value = ""; pintarCajas(); f.codigo.focus();
      }
      return;
    }
    if (f.id === "f-clave") {
      const email = f.email.value.trim().toLowerCase();
      btn.disabled = true; btn.textContent = "Entrando…";
      try { await api.entrarConClave(email, f.clave.value); guardar("bmsn-correo", email); }
      catch (e) { toast(msgError(e), true); btn.disabled = false; btn.textContent = "Entrar"; }
      return;
    }
    if (f.id === "f-clave-grupo") {
      const clave = f.clave.value;
      if (normalizarClave(clave).length < 6) return toast("Mínimo 6 caracteres", true);
      btn.disabled = true;
      if (await hacer(() => api.ponerClaveGrupo(clave), "Contraseña del grupo guardada")) f.reset();
      btn.disabled = false;
      return;
    }
    if (f.id === "f-conv") {
      const t = new Date(f.cuando.value);
      const d = { titulo: f.titulo.value.trim(), anfitrion: f.anfitrion.value || null, lugar: f.lugar.value.trim(), notas: f.notas.value.trim(), cuando: isNaN(t) ? null : t.toISOString() };
      if (!d.titulo) return toast("Ponle un nombre al plan", true);
      if (!d.cuando) return toast("Elige cuándo es", true);
      btn.disabled = true;
      if (await hacer(() => api.convocar(d), "📣 ¡Aviso enviado al grupo!")) { cerrarHoja(); location.hash = "#inicio"; }
      else btn.disabled = false;
      return;
    }
    if (f.id === "f-vivo") {
      const d = { titulo: f.titulo.value.trim(), anfitrion: f.anfitrion.value || null, notas: f.notas.value.trim() };
      if (!d.titulo) return toast("Ponle un nombre al plan", true);
      btn.disabled = true;
      const id = f.dataset.id;
      if (await hacer(() => (id ? api.editarVivo(id, d) : api.empezarVivo(d)), id ? "Guardado" : "🔴 ¡Plan en vivo! Ya sale en Inicio")) { cerrarHoja(); if (!id) location.hash = "#inicio"; }
      else btn.disabled = false;
      return;
    }
    if (f.id === "f-valorar") {
      const n = +(f.querySelector("[name=estrellas]:checked")?.value || 0);
      if (!n) return toast("Elige de 1 a 5 estrellas", true);
      btn.disabled = true;
      const id = f.dataset.id;
      const enHoja = !!f.closest("#hoja");
      if (await hacer(() => api.valorar(id, n, f.comentario.value.trim()), "¡Gracias por valorar!")) { if (enHoja) hojaVerPlan(S.planes.find((p) => p.id === id)); }
      else btn.disabled = false;
      return;
    }
    if (f.id === "f-jugador") {
      if (!f.mes.value || !f.persona.value) return;
      btn.disabled = true;
      await hacer(() => api.ponerJugadorMes(f.mes.value, f.persona.value), `Jugador de ${nombreMes(f.mes.value)} guardado`);
      return;
    }
    if (f.id === "f-admin") {
      const email = f.email.value.trim().toLowerCase();
      if (S.emailsAdmin.includes(email)) return toast("Ya es admin", true);
      btn.disabled = true;
      await hacer(() => api.agregarAdmin(email), `${email} ahora es admin`);
      return;
    }
    if (f.id === "f-quien") {
      const nombre = f.nombre.value.trim().replace(/\s+/g, " ");
      if (!nombre) return;
      const existe = S.personas.find((p) => p.nombre.toLowerCase() === nombre.toLowerCase());
      if (existe && existe.user_id) return toast("Ese nombre ya pertenece a otra cuenta", true);
      const parecido = !existe && perfilParecido(nombre);
      if (parecido) return acciones.soy({ id: parecido.id }); // pregunta "¿Eres X?" antes de crear un perfil nuevo
      btn.disabled = true;
      if (await hacer(() => api.vincular(null, nombre), existe ? `¡Hola, ${existe.nombre}! Tu perfil ya tiene tus datos` : `¡Bienvenido, ${nombre}!`)) {
        if (S.yo) hojaPerfil(S.yo.id); else cerrarHoja();
      } else btn.disabled = false;
    }
    if (f.id === "f-perfil") {
      guardarEdicion();
      const e = edicion;
      const nombre = e.nombre.trim().replace(/\s+/g, " ");
      if (!nombre) return toast("Pon un nombre", true);
      btn.disabled = true;
      const propio = S.yo?.id === e.id;
      if (await hacer(() => api.editarPerfil(e.id, { nombre, bio: e.bio.trim(), emoji: e.emoji, color: e.color, desde: e.desde || null }, propio), "Perfil guardado")) {
        edicion = null; hojaPerfil(e.id);
      } else btn.disabled = false;
    }
    if (f.id === "f-encuesta" && f.max) {
      const opciones = S.personas.map((p) => p.nombre);
      if (opciones.length < 2) return toast("Hacen falta al menos 2 personas", true);
      btn.disabled = true;
      if (await hacer(() => api.crearEncuesta({ mes: f.mes.value, pregunta: f.pregunta.value.trim(), opciones, tipo: "nominacion", max_votos: Number(f.max.value) }), "Nominaciones abiertas")) {
        cerrarHoja(); location.hash = "#encuestas";
      } else btn.disabled = false;
      return;
    }
    if (f.id === "f-encuesta") {
      const opciones = [...new Set(recogerOpciones().map((s) => s.trim()).filter(Boolean))];
      if (opciones.length < 2) return toast("Pon al menos dos opciones", true);
      btn.disabled = true;
      if (await hacer(() => api.crearEncuesta({ mes: f.mes.value, pregunta: f.pregunta.value.trim(), opciones }), "Encuesta creada")) {
        cerrarHoja(); location.hash = "#encuestas";
      } else btn.disabled = false;
    }
  });

  $("#btn-nuevo").addEventListener("click", () => acciones["nuevo-plan"]());
  document.addEventListener("keydown", (ev) => {
    if (wrapped) {
      if (ev.key === "ArrowRight" || ev.key === " ") { ev.preventDefault(); acciones["w-sig"](); }
      if (ev.key === "ArrowLeft") acciones["w-ant"]();
      if (ev.key === "Escape") cerrarWrapped();
      return;
    }
    if (ev.metaKey || ev.ctrlKey || ev.altKey || hoja.open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const k = ev.key.toLowerCase();
    if (k === "n") { ev.preventDefault(); acciones["nuevo-plan"](); }
    if (document.body.classList.contains("en-mesa")) return;
    const rutas = { 1: "inicio", 2: "planes", 3: "encuestas", 4: "gente", 5: "admin" };
    if (rutas[k]) location.hash = "#" + rutas[k];
  });
  $("#btn-cuenta").addEventListener("click", () => (S.user ? hojaCuenta() : hojaLogin()));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && S.cargado && !hoja.open && !wrapped && Date.now() - (S.ultimaCarga || 0) > 60000) cargar();
  });
  window.addEventListener("online", () => { if (S.cargado) cargar(); });
  setInterval(() => {
    if (S.cargado && vivoActivo() && document.visibilityState === "visible" && !hoja.open && !wrapped && vistaActual() === "inicio" && !document.activeElement?.closest("form")) cargar();
  }, 45000);
  window.addEventListener("hashchange", () => { if (location.hash === "#wrapped") { if (S.cargado) abrirWrapped(); return; } render(); window.scrollTo(0, 0); });

  // Lo que necesita el juego de cartas (cartas.js) de la app
  window.BMSN = {
    get S() { return S; }, get sb() { return api?.sb; }, DEMO,
    toast, esc, avatar, abrirHoja, cerrarHoja, cabHoja, msgError,
    rerender: () => { if (S.cargado && ["cartas", "inicio"].includes(vistaActual())) render(); },
  };

  // ---------- Arranque ----------
  if (!api) return render();
  let ultimo = "inicial", automatizado = false;
  api.alCambiarSesion(async (user) => {
    if ((user?.id ?? null) === ultimo) return;
    const habia = ultimo !== "inicial";
    ultimo = user?.id ?? null;
    S.user = user;
    S.admin = false;
    if (user) {
      try { S.admin = !!(await api.reclamarAdmin()); } catch { S.admin = false; }
      if (hoja.open && $("#f-login, #f-clave, #f-codigo")) cerrarHoja();
      if (/access_token|error_description/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
      if (habia || DEMO) toast(S.admin ? "Entraste como admin" : "Sesión iniciada");
    }
    await cargar();
    if (AVISOS.estado === "?" || user) { await estadoAvisos(); render(); }
    if (!automatizado && S.nominados) {
      automatizado = true;
      try { if ((await api.automatizar()) !== "nada") await cargar(); } catch {}
    }
    if (location.hash === "#wrapped" && !wrapped) abrirWrapped();
    if (S.user && S.migracion && !S.yo && !S.errorCarga) hojaQuienSoy();
    else if (new URLSearchParams(location.search).get("accion") === "nuevo") {
      const q = new URLSearchParams(location.search); q.delete("accion");
      history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
      acciones["nuevo-plan"]();
    }
  });
})();
