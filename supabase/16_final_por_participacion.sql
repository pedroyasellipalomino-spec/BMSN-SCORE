-- BMSN — la final del Jugador del mes ya no se abre sola a los 2 días.
-- Solo se puede crear cuando ha votado MÁS DEL 50% del grupo en los nominados.
-- Al llegar a ese punto se avisa al admin, que decide cuándo abrir la final.
-- Ejecutar después de 15_convocatorias.sql. Se puede ejecutar varias veces.

alter table public.encuestas add column if not exists aviso_mitad timestamptz;

-- Participación en unos nominados: cuántos votaron, de cuántos, y cuántos hacen falta (más de la mitad)
create or replace function public.bmsn_participacion(p_encuesta uuid)
returns table(votantes int, total int, necesarios int)
language sql stable security definer set search_path = public as $$
  select (select count(distinct user_id)::int from votos where encuesta_id = e.id),
         coalesce(array_length(e.opciones, 1), 0),
         coalesce(array_length(e.opciones, 1), 0) / 2 + 1
  from encuestas e where e.id = p_encuesta
$$;
revoke execute on function public.bmsn_participacion(uuid) from public;
grant execute on function public.bmsn_participacion(uuid) to anon, authenticated;

-- Al votar: si los nominados pasan del 50%, aviso (una sola vez) al admin
create or replace function public.bmsn_aviso_mitad() returns trigger
language plpgsql security definer set search_path = public as $$
declare e encuestas; p record;
begin
  select * into e from encuestas where id = new.encuesta_id;
  if e.tipo <> 'nominacion' or e.cerrada or e.aviso_mitad is not null then return null; end if;
  select * into p from bmsn_participacion(e.id);
  if p.votantes >= p.necesarios then
    update encuestas set aviso_mitad = now() where id = e.id;
    perform bmsn_avisar('🗳️ Nominados de ' || bmsn_nombre_mes(e.mes) || ': ya votó más de la mitad',
      p.votantes || ' de ' || p.total || ' han votado. Ya puedes abrir la votación final cuando quieras.', './#encuestas', true);
  end if;
  return null;
end $$;
revoke execute on function public.bmsn_aviso_mitad() from public, anon, authenticated;
drop trigger if exists votos_aviso_mitad on public.votos;
create trigger votos_aviso_mitad after insert on public.votos
  for each row execute function public.bmsn_aviso_mitad();

-- Candado: no se puede crear una final si sus nominados no pasan del 50% de participación
create or replace function public.bmsn_final_requiere_mitad() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if new.tipo = 'final' and new.padre is not null then
    select * into p from bmsn_participacion(new.padre);
    if p.votantes < p.necesarios then
      raise exception 'Aún no se puede crear la final: han votado % de % y hacen falta al menos % (más del 50%%)', p.votantes, p.total, p.necesarios;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.bmsn_final_requiere_mitad() from public, anon, authenticated;
drop trigger if exists encuestas_final_mitad on public.encuestas;
create trigger encuestas_final_mitad before insert on public.encuestas
  for each row execute function public.bmsn_final_requiere_mitad();

-- Automatización: crea los nominados el día 1 y cierra la final 2 días después de que el admin la abra.
-- Ya NO crea la final sola.
create or replace function public.automatizar_encuestas() returns text
language plpgsql security definer set search_path = public as $$
declare
  hoy date := (now() at time zone 'America/Lima')::date;
  fin_prev date := date_trunc('month', hoy)::date - 1;
  mes_prev text := to_char(fin_prev, 'YYYY-MM');
  nom encuestas; f encuestas; hecho text := 'nada'; gan text;
begin
  -- 1) Nominados del mes anterior (solo en los primeros días del mes)
  select * into nom from encuestas where tipo = 'nominacion' and mes = mes_prev order by creado limit 1;
  if not found and extract(day from hoy) <= 5 then
    insert into encuestas(mes, pregunta, opciones, tipo, max_votos)
      select mes_prev, 'Jugador del mes · ' || bmsn_nombre_mes(mes_prev), array_agg(nombre order by nombre), 'nominacion', 3
      from personas where desde is null or desde <= fin_prev
      having count(*) >= 2;
    if found then
      perform bmsn_avisar('🏆 ¡Vota al Jugador de ' || bmsn_nombre_mes(mes_prev) || '!', 'Elige hasta 3 personas. La final se abre cuando vote más de la mitad del grupo.', './#encuestas');
    end if;
    return 'nominados creados';
  end if;

  -- 2) La final se cierra sola 2 días después de abrirla (si alguien votó) y se proclama al jugador
  for f in select * from encuestas e where e.tipo = 'final' and not e.cerrada
           and hoy >= (e.creado at time zone 'America/Lima')::date + 2
           and exists (select 1 from votos v where v.encuesta_id = e.id) loop
    update encuestas set cerrada = true where id = f.id;
    select string_agg(opcion, ' y ' order by opcion) into gan from (
      select opcion, count(*) n, max(count(*)) over () m from votos where encuesta_id = f.id group by opcion) x where n = m;
    perform bmsn_avisar('🏆 ' || coalesce(gan, 'Tenemos') || ', Jugador de ' || bmsn_nombre_mes(f.mes), 'Mira los resultados en BMSN.', './#encuestas');
    hecho := 'jugador del mes proclamado';
  end loop;
  return hecho;
end $$;
grant execute on function public.automatizar_encuestas() to anon, authenticated;

-- Al abrir la final (la crea el admin), aviso a todos
create or replace function public.bmsn_aviso_final() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'final' then
    perform bmsn_avisar('🔥 ¡Final del Jugador de ' || bmsn_nombre_mes(new.mes) || '!', array_to_string(new.opciones, ', ') || '. Un voto, tienes 2 días.', './#encuestas');
  end if;
  return null;
end $$;
revoke execute on function public.bmsn_aviso_final() from public, anon, authenticated;
drop trigger if exists encuestas_aviso_final on public.encuestas;
create trigger encuestas_aviso_final after insert on public.encuestas
  for each row execute function public.bmsn_aviso_final();
