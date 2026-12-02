-- BMSN — 🃏 Zaperoco en línea (truco venezolano para 2, 3 o 4).
-- Ejecutar después de 15_convocatorias.sql. Se puede ejecutar varias veces.
--
-- Cómo funciona:
--   · Todas las jugadas pasan por la Edge Function `zaperoco`, que valida las reglas con el motor
--     (zaperoco/motor.js) y guarda el resultado con zap_guardar(). Nadie escribe estas tablas desde la app.
--   · zap_estado guarda la partida completa (con todas las cartas): no la puede leer nadie, solo la función.
--   · zap_vistas guarda lo que ve cada jugador (sus cartas y lo público): cada uno lee solo su fila.
--   · zap_salas es la mesa pública (quién está sentado y lo que ve un espectador).

create table if not exists public.zap_salas (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  creada timestamptz not null default now(),
  actualizada timestamptz not null default now(),
  creador uuid references public.personas(id) on delete set null,
  estado text not null default 'espera' check (estado in ('espera', 'jugando', 'terminada', 'cancelada')),
  opciones jsonb not null default '{}'::jsonb,
  asientos jsonb not null default '[]'::jsonb,
  publico jsonb,
  version int not null default 0,
  avisada timestamptz
);
create index if not exists zap_salas_estado on public.zap_salas (estado, actualizada desc);

create table if not exists public.zap_estado (
  sala_id uuid primary key references public.zap_salas(id) on delete cascade,
  estado jsonb,
  version int not null default 0
);

create table if not exists public.zap_vistas (
  sala_id uuid not null references public.zap_salas(id) on delete cascade,
  asiento int not null,
  user_id uuid not null,
  vista jsonb not null,
  version int not null default 0,
  primary key (sala_id, asiento)
);
create index if not exists zap_vistas_user on public.zap_vistas (user_id);

create table if not exists public.zap_resultados (
  id bigint generated always as identity primary key,
  sala_id uuid references public.zap_salas(id) on delete set null,
  fecha timestamptz not null default now(),
  n int not null,
  jugadores uuid[] not null,          -- personas que jugaron (sin bots)
  ganadores uuid[] not null,          -- personas que ganaron (la pareja con 4)
  marcador jsonb not null,
  manos int not null default 0,
  con_bots boolean not null default false
);
create index if not exists zap_resultados_fecha on public.zap_resultados (fecha desc);

alter table public.zap_salas enable row level security;
alter table public.zap_estado enable row level security;
alter table public.zap_vistas enable row level security;
alter table public.zap_resultados enable row level security;

drop policy if exists "ver salas" on public.zap_salas;
create policy "ver salas" on public.zap_salas for select to anon, authenticated using (true);
drop policy if exists "ver mi vista" on public.zap_vistas;
create policy "ver mi vista" on public.zap_vistas for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "ver resultados" on public.zap_resultados;
create policy "ver resultados" on public.zap_resultados for select to anon, authenticated using (true);
-- zap_estado: sin políticas → solo la función (service_role) la lee y la escribe.

grant select on public.zap_salas, public.zap_resultados to anon, authenticated;
grant select on public.zap_vistas to authenticated;
revoke insert, update, delete on public.zap_salas, public.zap_vistas, public.zap_resultados, public.zap_estado from anon, authenticated;
-- La función `zaperoco` usa la cuenta de servicio: en este proyecto no tiene permisos automáticos sobre las tablas
grant select, insert, update, delete on public.zap_salas, public.zap_estado, public.zap_vistas, public.zap_resultados to service_role;
grant select on public.personas to service_role;

-- Guardado atómico de una jugada: solo si nadie jugó en medio (versión), y en una sola transacción.
create or replace function public.zap_guardar(p_sala uuid, p_version int, p_estado jsonb, p_sala_cambios jsonb, p_vistas jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare r jsonb := p_sala_cambios -> 'resultado';
begin
  update zap_estado set estado = p_estado, version = version + 1 where sala_id = p_sala and version = p_version;
  if not found then return false; end if;

  update zap_salas set
    publico = case when p_sala_cambios ? 'publico' then p_sala_cambios -> 'publico' else publico end,
    estado = coalesce(p_sala_cambios ->> 'estado', estado),
    asientos = coalesce(p_sala_cambios -> 'asientos', asientos),
    opciones = coalesce(p_sala_cambios -> 'opciones', opciones),
    avisada = case when p_sala_cambios ? 'avisada' then now() else avisada end,
    version = p_version + 1,
    actualizada = now()
  where id = p_sala;

  delete from zap_vistas v where v.sala_id = p_sala
    and not exists (select 1 from jsonb_array_elements(p_vistas) x where (x ->> 'asiento')::int = v.asiento and (x ->> 'user_id')::uuid = v.user_id);
  insert into zap_vistas (sala_id, asiento, user_id, vista, version)
    select p_sala, (x ->> 'asiento')::int, (x ->> 'user_id')::uuid, x -> 'vista', p_version + 1 from jsonb_array_elements(p_vistas) x
  on conflict (sala_id, asiento) do update set user_id = excluded.user_id, vista = excluded.vista, version = excluded.version;

  if r is not null then
    insert into zap_resultados (sala_id, n, jugadores, ganadores, marcador, manos, con_bots)
    values (p_sala, (r ->> 'n')::int,
      array(select jsonb_array_elements_text(r -> 'jugadores'))::uuid[],
      array(select jsonb_array_elements_text(r -> 'ganadores'))::uuid[],
      r -> 'marcador', coalesce((r ->> 'manos')::int, 0), coalesce((r ->> 'con_bots')::boolean, false));
  end if;
  return true;
end $$;
revoke execute on function public.zap_guardar(uuid, int, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.zap_guardar(uuid, int, jsonb, jsonb, jsonb) to service_role;

-- Aviso push al grupo para completar una mesa (lo llama la función, como mucho cada 10 minutos por mesa)
create or replace function public.zap_avisar(p_titulo text, p_cuerpo text) returns void
language sql security definer set search_path = public as $$ select bmsn_avisar(p_titulo, p_cuerpo, './#cartas') $$;
revoke execute on function public.zap_avisar(text, text) from public, anon, authenticated;
grant execute on function public.zap_avisar(text, text) to service_role;

-- Ranking de Zaperoco (solo partidas sin bots cuentan para las victorias)
create or replace function public.zap_ranking()
returns table(persona_id uuid, jugadas bigint, ganadas bigint, ultima timestamptz)
language sql stable security definer set search_path = public as $$
  select p, count(*), count(*) filter (where p = any(r.ganadores)), max(r.fecha)
  from zap_resultados r, unnest(r.jugadores) p
  where not r.con_bots
  group by p
$$;
grant execute on function public.zap_ranking() to anon, authenticated;

-- Mesas inactivas: si nadie juega en 15 minutos (esperando o en juego), la mesa se cierra sola.
-- Se ejecuta cada 5 minutos con pg_cron. Las cerradas se borran a los 30 días.
create or replace function public.zap_limpiar() returns void
language sql security definer set search_path = public as $$
  update zap_salas set estado = 'cancelada', actualizada = now()
    where estado in ('espera', 'jugando') and actualizada < now() - interval '15 minutes';
  delete from zap_salas where estado = 'cancelada' and actualizada < now() - interval '30 days';
$$;
revoke execute on function public.zap_limpiar() from public, anon, authenticated;
do $$ begin
  perform cron.schedule('zap-limpiar', '*/5 * * * *', 'select public.zap_limpiar()');
exception when others then raise notice 'pg_cron no disponible: la limpieza de mesas no se programó';
end $$;

-- Tiempo real: la app escucha cambios en las mesas y en su propia vista
do $$ begin
  alter publication supabase_realtime add table public.zap_salas;
exception when duplicate_object then null; when undefined_object then raise notice 'Sin publicación supabase_realtime';
end $$;
do $$ begin
  alter publication supabase_realtime add table public.zap_vistas;
exception when duplicate_object then null; when undefined_object then null;
end $$;

-- ---------- Arcade (17): truco clásico y dominó en las mismas mesas ----------
-- opciones.juego de zap_salas: 'zaperoco' (por defecto), 'truco' o 'domino'.
alter table public.zap_resultados add column if not exists juego text not null default 'zaperoco';

create or replace function public.zap_guardar(p_sala uuid, p_version int, p_estado jsonb, p_sala_cambios jsonb, p_vistas jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare r jsonb := p_sala_cambios -> 'resultado';
begin
  update zap_estado set estado = p_estado, version = version + 1 where sala_id = p_sala and version = p_version;
  if not found then return false; end if;

  update zap_salas set
    publico = case when p_sala_cambios ? 'publico' then p_sala_cambios -> 'publico' else publico end,
    estado = coalesce(p_sala_cambios ->> 'estado', estado),
    asientos = coalesce(p_sala_cambios -> 'asientos', asientos),
    opciones = coalesce(p_sala_cambios -> 'opciones', opciones),
    avisada = case when p_sala_cambios ? 'avisada' then now() else avisada end,
    version = p_version + 1,
    actualizada = now()
  where id = p_sala;

  delete from zap_vistas v where v.sala_id = p_sala
    and not exists (select 1 from jsonb_array_elements(p_vistas) x where (x ->> 'asiento')::int = v.asiento and (x ->> 'user_id')::uuid = v.user_id);
  insert into zap_vistas (sala_id, asiento, user_id, vista, version)
    select p_sala, (x ->> 'asiento')::int, (x ->> 'user_id')::uuid, x -> 'vista', p_version + 1 from jsonb_array_elements(p_vistas) x
  on conflict (sala_id, asiento) do update set user_id = excluded.user_id, vista = excluded.vista, version = excluded.version;

  if r is not null then
    insert into zap_resultados (sala_id, n, jugadores, ganadores, marcador, manos, con_bots, juego)
    values (p_sala, (r ->> 'n')::int,
      array(select jsonb_array_elements_text(r -> 'jugadores'))::uuid[],
      array(select jsonb_array_elements_text(r -> 'ganadores'))::uuid[],
      r -> 'marcador', coalesce((r ->> 'manos')::int, 0), coalesce((r ->> 'con_bots')::boolean, false),
      coalesce(r ->> 'juego', 'zaperoco'));
  end if;
  return true;
end $$;
revoke execute on function public.zap_guardar(uuid, int, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.zap_guardar(uuid, int, jsonb, jsonb, jsonb) to service_role;

-- Ranking por juego (solo partidas sin bots)
drop function if exists public.zap_ranking();
create or replace function public.zap_ranking()
returns table(juego text, persona_id uuid, jugadas bigint, ganadas bigint, ultima timestamptz)
language sql stable security definer set search_path = public as $$
  select r.juego, p, count(*), count(*) filter (where p = any(r.ganadores)), max(r.fecha)
  from zap_resultados r, unnest(r.jugadores) p
  where not r.con_bots
  group by r.juego, p
$$;
grant execute on function public.zap_ranking() to anon, authenticated;
