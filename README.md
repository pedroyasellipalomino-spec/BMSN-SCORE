# BMSN

Herramienta personal para anotar quién va a cada plan, quién puso casa y ver los promedios de cada persona. Incluye encuestas mensuales en las que se vota con un correo verificado (Gmail o cualquier otro), sin necesidad de cuenta de GitHub.

## Cómo está montado

- **Página**: HTML + JS estático (`index.html`, `app.js`, `styles.css`).
- **Base de datos y verificación de correos**: [Supabase](https://supabase.com) (plan gratis). Ejecuta en orden `supabase/esquema.sql`, `supabase/02_perfiles.sql` y `supabase/03_fotos_admin.sql`, `04_clave_grupo.sql`, `05_miembro_desde.sql`, `06_nominados.sql`, `07_tema.sql`, `08_jugador_del_mes.sql`, `09_mejoras.sql`, `10_solicitudes.sql`, `11_avisos.sql`, `12_jugadores_mes.sql` … `16_zaperoco.sql`, y despliega la función `supabase/functions/avisar` (secretos VAPID_PUBLICA, VAPID_PRIVADA, AVISOS_SECRETO).
- **Conexión**: `config.js` lleva la URL del proyecto y la clave pública `anon`. La seguridad la ponen las reglas RLS del esquema.

## Permisos

- **Admin** (solo tú): la primera cuenta que entra en la página queda como admin. Puede anotar planes, personas y encuestas, y ver quién votó qué.
- **Cualquiera con correo**: entra con un código de 6 dígitos que llega a su correo (o con la contraseña del grupo) y vota. Un voto por correo y encuesta (si vuelve a votar, cambia su voto). Solo se vota durante el mes de la encuesta (zona horaria `America/Lima`, se cambia en `esquema.sql` y en `app.js`).
- **Público**: ve los promedios y los resultados de las encuestas (solo conteos, nunca los correos).

## Perfiles

- Cada correo que entra elige quién es: si escribe un nombre que ya existe, su cuenta se une a ese perfil con todas sus estadísticas; si no, se crea uno nuevo.
- Cada miembro edita su propio perfil (nombre, emoji, color y frase). El admin puede editar cualquiera y soltar una cuenta de un perfil equivocado.
- El perfil muestra asistencia, veces que puso casa, racha, encuestas votadas y el historial de actividad. Qué votó cada uno solo lo ve esa persona (y el admin).

## Miembros: "Yo fui" y "Proponer plan"

- En un plan pasado, el miembro pulsa **🙋 Yo fui** y el admin lo aprueba desde su panel.
- Con el **＋** un miembro **propone** un plan completo; al aprobarlo entra al calendario y a las estadísticas.
- Los meses importados de la lista llevan la marca **≈**: los totales son exactos, pero quién fue a cada plan es aproximado.

## Logros y BMSN Wrapped

- **Logros** con niveles en cada perfil: planes, rachas, casas, meses perfectos, maratón, votos, Jugador del mes, cumpleaños y "De los de siempre".
- **BMSN Wrapped**: el resumen del año en pantallas tipo historia. Se publica el **29 de diciembre** y se puede ver hasta el 31 de enero (el admin lo ve antes como vista previa). En años con meses importados no incluye el "plan del año".

## Avisos push

Notificaciones al teléfono (Android, computadora e iPhone/iPad con BMSN instalada en la pantalla de inicio) cuando se abre el Jugador del mes, su final y al proclamarlo; al admin, además, por cada solicitud nueva. Se activan en el perfil (🔔 Activar avisos). Los envía la Edge Function `avisar`, llamada desde la base de datos con un secreto compartido.

## Mantenimiento y seguridad

- **Supabase no se pausa:** cada día Supabase hace una consulta a su propia API (pg_cron + pg_net) y, como respaldo, una GitHub Action (`mantener-activo.yml`) lo hace cada 3 días.
- **Copias de seguridad:** cada domingo se guarda una copia completa en la tabla privada `bmsn_copias` (se conservan 12). Desde el panel de admin se puede hacer una al momento y descargar cualquiera en JSON.
- **Contraseña del grupo:** una cuenta que ya entró con el código del correo solo puede volver a entrar con código, así nadie puede suplantarla con la contraseña del grupo.
- **Renombrar personas** actualiza sus opciones y votos en las encuestas del Jugador del mes.

## 🕹️ Arcade: Zaperoco, truco venezolano y dominó

La pestaña **Arcade** reúne tres juegos en línea (mesas con código, bots, práctica sin conexión y ranking por juego). Todas las partidas las arbitra la misma Edge Function `zaperoco`; las mesas guardan el juego en `opciones.juego`.

- **Truco venezolano clásico** (`zaperoco/motor.js` con `clasico: true`): 1 contra 1 o 2 contra 2, vira con perico y perica, envido y flor, truco 3 · retruco 6 · vale nueve 9 · vale juego, irse al mazo. A 24 (o 12). Sin reglas de la vira, Gallo, Cacería ni Ñapa.
- **Dominó venezolano 2 contra 2** (`zaperoco/domino.js`): doble seis, 7 fichas cada uno, sale la cochina en la primera mano y después quien ganó; dominó = puntos de la pareja rival; tranque = gana la pareja con menos puntos (empate: nadie suma). A 100 (o 75), capicúa +25 opcional.

## 🃏 Zaperoco (cartas en línea)

Truco venezolano para 2, 3 o 4 (con 4, en parejas), con las reglas del grupo: la vira manda (cada número trae su regla), el Gallo y la Cacería, la Ñapa, envido y flor (se puede mentir) y gritos hasta vale partido. Sección **Cartas** del menú.

- **Jugar en línea:** uno abre una mesa (código de 4 letras), los demás se sientan desde su teléfono o con el enlace. Los asientos libres se pueden llenar con bots. «📣 Avisar al grupo» manda un aviso push.
- **Practicar:** contra bots, sin conexión y sin cuenta.
- **Nadie puede hacer trampa:** todas las jugadas las valida la Edge Function `zaperoco` con el motor de reglas; cada jugador solo recibe sus propias cartas (tabla `zap_vistas` con RLS). La partida completa (`zap_estado`) solo la lee la función.
- **Mano a ciegas (vira 4):** nadie ve sus cartas, ni las propias; las tres bazas se juegan a ciegas.
- **Mano muda (vira 5):** no se pueden mandar mensajes. **Caballo desbocado (vira 11):** no se puede decir «no quiero» ni a los gritos ni al envido.
- **Cerrar mesas:** quien abre la mesa puede cerrarla cuando quiera. Las mesas sin ninguna jugada en 15 minutos se cierran solas (pg_cron cada 5 minutos).
- **Si alguien se va,** un bot juega por él (puede volver desde el menú ⋯). Quien abrió la mesa puede poner un bot en lugar de alguien que no responde.
- **Ranking:** victorias de las partidas sin bots.
- **Modo Loco 🌶️ (a 48):** dos viras en cada mano y una ruleta de caos que cambia las reglas de cada mano (15 reglas: el Atraco, Bolsillo roto, Mano del vecino, Pieza robada, Todo o nada, Truco obligatorio, Puntos al revés, Envido loco, Ruleta rusa, Ronda a la inversa, La Bomba, Comodín del Caos, Robin Hood, Duelo y Ñapa para todos), más el Golpe de Estado y la Votación picante. La Cacería empieza en 32 y la Ñapa a 15 puntos.
- **Cartas:** baraja española en estilo minimalista, dibujada en SVG (`zaperoco/naipes.js`).

Montaje: ejecutar `supabase/16_zaperoco.sql` y desplegar `supabase/functions/zaperoco` (sin verificación JWT en la puerta: `supabase functions deploy zaperoco --no-verify-jwt`). El motor vive en `zaperoco/motor.js`; tras cambiarlo, ejecutar `scripts/sincronizar-motor.sh` para copiarlo a la función. Pruebas: `node --test pruebas/zaperoco.test.mjs`.

## Temas

Cada miembro elige su tema con el botón 🎨: **Neón**, **Vice City**, **Escudo**, **Océano** o **Día** (claro). Con sesión iniciada se guarda en su perfil y le sigue en todos sus aparatos.

## Jugador del mes (automático, en dos fases)

El día 1 de cada mes se abre sola la votación del mes anterior; 2 días después, la final; y 2 días más tarde la final se cierra y se proclama al jugador del mes (pg_cron en Supabase; además la app lo comprueba al abrirse).


1. **Fase 1 · Nominados**: cada miembro vota a varias personas (por defecto hasta 3).
2. El admin pulsa **Cerrar nominados y crear la final**: los 3 más votados (con empates en el 3.º puesto incluidos) pasan a la final.
3. **Fase 2 · Final**: un voto por persona. Al cerrarla se proclama al **🏆 Jugador del mes**, que aparece en Encuestas, en Inicio y como insignia en su perfil.

## Calendario y panel de admin

- **Planes → Calendario**: cada día con plan aparece marcado. Si tu cuenta está unida a tu perfil, ves en verde los planes a los que fuiste, en naranja donde pusiste casa y con ✕ los que te perdiste. Con «Ver como» se mira a cualquier otra persona.
- **Panel de admin** (`#admin`): resumen, acciones rápidas, estado de las cuentas, gestión de admins y descarga de los planes en CSV.
- **Fotos de perfil**: se recortan y reducen en el navegador antes de subirse a Supabase Storage.

## Promedios

- % asistencia = planes a los que fue ÷ planes del periodo
- % casa = veces que puso casa ÷ planes a los que fue
- Promedio por mes = asistencias ÷ meses con planes

## Instalar como app

BMSN es una app instalable (PWA): icono propio, pantalla completa y abre sin señal con los últimos datos.

- **iPhone / iPad**: abrir el link en Safari → Compartir → *Añadir a pantalla de inicio*.
- **Android**: Chrome muestra *Instalar app* (o el botón *Instalar* dentro de BMSN).
- **Computadora**: icono *Instalar* en la barra de direcciones de Chrome o Edge.

Para entrar se usa un código de 6 dígitos que llega por correo (o la contraseña del grupo), así que funciona igual en Safari y en la app instalada.

## Probar sin tocar datos reales

Añade `?demo` a la dirección (`…/BMSN-SCORE/?demo`): carga datos inventados y nada se guarda.
