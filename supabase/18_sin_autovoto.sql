-- BMSN — nadie puede votarse a sí mismo (en ninguna encuesta).
-- Ejecutar después de 17_final_por_participacion.sql. Se puede ejecutar varias veces.

create or replace function public.bmsn_sin_autovoto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from personas where user_id = new.user_id and nombre = new.opcion) then
    raise exception 'No puedes votarte a ti mismo';
  end if;
  return new;
end $$;
revoke execute on function public.bmsn_sin_autovoto() from public, anon, authenticated;
drop trigger if exists votos_sin_autovoto on public.votos;
create trigger votos_sin_autovoto before insert or update on public.votos
  for each row execute function public.bmsn_sin_autovoto();
