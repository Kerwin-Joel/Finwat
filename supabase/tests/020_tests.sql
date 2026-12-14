-- =====================================================================================
-- Tests de 020 — teléfono repetido en el registro
-- =====================================================================================
-- Todo dentro de una transacción que termina en ROLLBACK: no queda nada en la base.
-- Requiere 020 aplicada. Al final muestra una fila por test con PASS/FAIL.
-- Usa números ficticios 5190000000X que no existen en la base.
-- =====================================================================================

begin;

create temp table ph_results (n int, name text, ok boolean, detail text) on commit drop;

create function pg_temp.signup(p_id uuid, p_phone text, p_name text default 'Prueba')
returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_id || '@test.local',
          '{}'::jsonb, jsonb_strip_nulls(jsonb_build_object('name', p_name, 'phone', p_phone)), now(), now());
$$;

do $$ begin
  insert into ph_results values (1, 'normaliza 9 dígitos y +51 con espacios',
    public.normalize_pe_phone('900000001') = '51900000001'
    and public.normalize_pe_phone('+51 900 000 001') = '51900000001'
    and public.normalize_pe_phone('') is null and public.normalize_pe_phone(null) is null, null);
end $$;

-- 2. Registro normal: se crea el perfil con el teléfono normalizado
do $$ begin
  perform pg_temp.signup('e0000000-0000-0000-0000-000000000001', '900000001');
  insert into ph_results values (2, 'registro crea perfil con 51…',
    (select phone from public.profiles where id = 'e0000000-0000-0000-0000-000000000001') = '51900000001', null);
end $$;

-- 3. Mismo número con otro formato: el registro se rechaza y no queda usuario
do $$ begin
  begin
    perform pg_temp.signup('e0000000-0000-0000-0000-000000000002', '+51 900 000 001');
    insert into ph_results values (3, 'teléfono repetido rechaza el registro', false, 'se creó');
  exception when unique_violation then
    insert into ph_results values (3, 'teléfono repetido rechaza el registro',
      not exists (select 1 from auth.users where id = 'e0000000-0000-0000-0000-000000000002'), sqlerrm);
  end;
end $$;

-- 4. Perfil viejo guardado SIN 51 también cuenta como repetido
do $$ begin
  perform pg_temp.signup('e0000000-0000-0000-0000-000000000003', '51900000003');
  alter table public.profiles disable trigger profiles_normalize_phone;
  update public.profiles set phone = '900000003' where id = 'e0000000-0000-0000-0000-000000000003';
  alter table public.profiles enable trigger profiles_normalize_phone;
  begin
    perform pg_temp.signup('e0000000-0000-0000-0000-000000000004', '51900000003');
    insert into ph_results values (4, 'perfil viejo sin 51 cuenta como repetido', false, 'se creó');
  exception when unique_violation then
    insert into ph_results values (4, 'perfil viejo sin 51 cuenta como repetido', true, null);
  end;
end $$;

-- 5. Registro sin teléfono: perfil sin teléfono (no bloquea)
do $$ begin
  perform pg_temp.signup('e0000000-0000-0000-0000-000000000005', null);
  insert into ph_results values (5, 'registro sin teléfono crea perfil',
    exists (select 1 from public.profiles where id = 'e0000000-0000-0000-0000-000000000005' and phone is null), null);
end $$;

-- 6. Editar el perfil con 9 dígitos guarda 51…
do $$ begin
  update public.profiles set phone = '900000006' where id = 'e0000000-0000-0000-0000-000000000005';
  insert into ph_results values (6, 'editar con 9 dígitos guarda 51…',
    (select phone from public.profiles where id = 'e0000000-0000-0000-0000-000000000005') = '51900000006', null);
end $$;

-- 7. Nombre vacío → usa el correo (como antes)
do $$ begin
  perform pg_temp.signup('e0000000-0000-0000-0000-000000000007', '900000007', '');
  insert into ph_results values (7, 'sin nombre usa el correo',
    (select full_name from public.profiles where id = 'e0000000-0000-0000-0000-000000000007') like '%@test.local', null);
end $$;

select n, name, case when ok then 'PASS' else 'FAIL' end as resultado, detail from ph_results order by n;

rollback;
