-- =====================================================================================
-- 020 — El registro ya no deja cuentas sin perfil cuando el teléfono está repetido
-- =====================================================================================
-- Problema (casos Vicka 2026-10-15 y 2026-11-24): `create_profile_on_signup` se tragaba
-- cualquier error. Si el teléfono ya estaba en otra cuenta (p. ej. un registro anterior con
-- el correo mal escrito), la cuenta nueva quedaba SIN fila en `profiles`: la app la veía
-- vacía y el bot seguía guardando los movimientos de WhatsApp en la cuenta vieja.
--
-- Ahora:
--   · El teléfono se normaliza (solo dígitos; 9 dígitos que empiezan en 9 → 51XXXXXXXXX,
--     el formato con el que llega de WhatsApp).
--   · Si ese número ya está en otro perfil (comparando normalizado), el registro FALLA y no
--     se crea la cuenta. La app muestra "Ese número ya está registrado en otra cuenta".
--   · Cualquier otro error al crear el perfil se sigue registrando en el log sin bloquear.
--   · `profiles.phone` se normaliza también al editar el perfil.
--
-- Toca objetos existentes: reemplaza la función `create_profile_on_signup` (el trigger
-- `on_auth_user_created_profile` sigue igual) y agrega un trigger de normalización en
-- `profiles`. No cambia datos existentes. Idempotente.
-- =====================================================================================

create or replace function public.normalize_pe_phone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when d = '' then null
           when d ~ '^9\d{8}$' then '51' || d
           else d
         end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) s
$$;

create or replace function public.create_profile_on_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_pe_phone(new.raw_user_meta_data->>'phone');
begin
  -- Teléfono ya usado por otra cuenta: se rechaza el registro (antes quedaba sin perfil)
  if v_phone is not null and exists (
    select 1 from public.profiles p
    where p.id <> new.id and public.normalize_pe_phone(p.phone) = v_phone
  ) then
    raise exception 'finwat_phone_taken'
      using errcode = '23505', hint = 'Ese número ya está registrado en otra cuenta Finwat.';
  end if;

  begin
    insert into public.profiles (id, full_name, phone, is_active)
    values (new.id, coalesce(nullif(new.raw_user_meta_data->>'name', ''), new.email), v_phone, true)
    on conflict (id) do nothing;
  exception
    when unique_violation then
      -- Carrera: otro registro tomó el número entre la validación y el insert
      raise exception 'finwat_phone_taken'
        using errcode = '23505', hint = 'Ese número ya está registrado en otra cuenta Finwat.';
    when others then
      raise log 'Error creating profile: %', sqlerrm;
  end;
  return new;
end $$;

revoke execute on function public.create_profile_on_signup() from public, anon, authenticated;

-- ------------------------------------------------------------------ normalizar al editar
create or replace function public.profiles_normalize_phone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.phone := public.normalize_pe_phone(new.phone);
  return new;
end $$;

revoke execute on function public.profiles_normalize_phone() from public, anon, authenticated;

drop trigger if exists profiles_normalize_phone on public.profiles;
create trigger profiles_normalize_phone
  before insert or update of phone on public.profiles
  for each row execute function public.profiles_normalize_phone();
