-- =====================================================================================
-- 022 — Eliminar la cuenta desde la app (Android y web)
-- =====================================================================================
-- Por qué: Google Play exige que una app que permite crear cuentas permita eliminarlas
-- dentro de la app y desde una URL web (política "Account deletion" de User Data), y Apple
-- lo exige en la guía 5.1.1(v). Debe ser un borrado real, no una desactivación.
--
-- Qué hace public.delete_my_account() (solo el usuario autenticado, sobre sí mismo):
--   1. Inversiones donde es INVERSIONISTA: borra la línea y todo lo suyo (aportes, cuotas,
--      pagos, imputaciones, saldo a favor, cambios de tasa) y su auditoría.
--      Estas tablas bloquean el DELETE (011: "en inversiones no se borran registros"), así
--      que inv_block_delete() ahora deja pasar SOLO cuando esta función activa la marca
--      local de transacción finwat.deleting_account (los usuarios no pueden ponerla: la API
--      solo expone funciones del esquema public, no set_config).
--   2. Líneas de OTRAS personas donde figura como GESTOR: no se borran (son datos del otro
--      usuario); se le quita como gestor y su id se borra de la auditoría (actor = null).
--   3. Movimientos, cuentas, recordatorios, préstamos (con cuotas, pagos, historial y datos
--      bancarios), comentarios y perfil.
--   4. El usuario de auth (sesiones, identidades y metadatos: nombre, teléfono, foto).
--
-- Los comprobantes de inversiones (Storage) NO se pueden borrar con SQL (Supabase bloquea el
-- DELETE directo en storage.objects); la app los borra con la API de Storage ANTES de llamar
-- a esta función. Para eso se agrega una policy de DELETE limitada al inversionista de la
-- línea (el gestor no puede borrar comprobantes).
--
-- Idempotente y aditiva salvo el ajuste a inv_block_delete() (misma lógica + la excepción).
-- Tests: ../tests/022_tests.sql (begin … rollback).
-- =====================================================================================

-- 1) La excepción controlada al bloqueo de borrados de inversiones
create or replace function public.inv_block_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Solo delete_my_account() activa esta marca, y solo dentro de su transacción
  if current_setting('finwat.deleting_account', true) = 'on' then
    return coalesce(old, new);
  end if;
  raise exception 'En inversiones no se borran registros (%): se anulan.', tg_table_name
    using errcode = 'P0001';
end;
$$;

-- 2) Borrado completo de un usuario (interna: sin permisos para la API)
create or replace function public._delete_account(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lines uuid[];
begin
  if p_uid is null then
    raise exception 'No autenticado' using errcode = '42501';
  end if;

  perform set_config('finwat.deleting_account', 'on', true);
  perform set_config('finwat.actor', p_uid::text, true);

  -- Inversiones propias (como inversionista)
  select coalesce(array_agg(id), '{}') into v_lines
  from public.investment_lines where investor_user_id = p_uid;

  delete from public.payment_allocations      where line_id = any(v_lines);
  delete from public.credit_balance_movements where line_id = any(v_lines);
  delete from public.rate_changes             where line_id = any(v_lines);
  delete from public.interest_schedules       where line_id = any(v_lines);
  delete from public.contributions            where line_id = any(v_lines);
  delete from public.payments                 where line_id = any(v_lines);
  delete from public.investment_lines         where id = any(v_lines);
  delete from public.audit_log                where line_id = any(v_lines);

  -- Líneas de otras personas donde era gestor: se conservan, sin él
  update public.investment_lines set manager_user_id = null where manager_user_id = p_uid;
  update public.audit_log set actor = null where actor = p_uid;

  -- Finanzas personales (movimientos antes que cuentas: transactions.account_id no cascadea)
  delete from public.transactions where user_id = p_uid;
  delete from public.accounts     where user_id = p_uid;
  delete from public.reminders    where user_id = p_uid;
  delete from public.loans        where user_id = p_uid; -- cascadea cuotas, pagos, historial y datos bancarios
  delete from public.feedback     where user_id = p_uid;
  delete from public.profiles     where id = p_uid;

  -- Cuenta de acceso (cascadea sesiones e identidades)
  delete from auth.users where id = p_uid;
end;
$$;

revoke execute on function public._delete_account(uuid) from public, anon, authenticated;

-- 3) Lo que llama la app: siempre sobre el usuario de la sesión
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  select public._delete_account(auth.uid());
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant  execute on function public.delete_my_account() to authenticated;

-- 4) Comprobantes: el inversionista de la línea puede borrarlos (para eliminar su cuenta)
drop policy if exists "inv_vouchers_delete_owner" on storage.objects;
create policy "inv_vouchers_delete_owner" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'investment-vouchers'
    and exists (
      select 1 from public.investment_lines l
      where l.id = public.inv_try_uuid((storage.foldername(name))[1])
        and l.investor_user_id = auth.uid()
    )
  );
