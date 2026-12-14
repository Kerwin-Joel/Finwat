-- =====================================================================================
-- Tests de 019 — feedback
-- =====================================================================================
-- Todo dentro de una transacción que termina en ROLLBACK: no queda nada en la base.
-- Requiere 019 aplicada. Al final muestra una fila por test con PASS/FAIL.
-- =====================================================================================

begin;

create temp table fb_results (n int, name text, ok boolean, detail text) on commit drop;
grant all on fb_results to authenticated, anon;

insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'f0000000-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'fb-a@test.local', '{}', '{}', now(), now()),
       ('00000000-0000-0000-0000-000000000000', 'f0000000-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'fb-b@test.local', '{}', '{}', now(), now());

-- ---------------------------------------------------------------- como usuario A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

do $$
declare v_id uuid; v_status text;
begin
  insert into public.feedback (kind, rating, message, platform) values ('idea', 5, '  Me encanta la app  ', 'web')
    returning id, status into v_id, v_status;
  insert into fb_results values (1, 'inserta el propio: estado nuevo, mensaje recortado, user_id propio',
    v_status = 'nuevo'
    and (select message from public.feedback where id = v_id) = 'Me encanta la app'
    and (select user_id from public.feedback where id = v_id) = 'f0000000-0000-0000-0000-00000000000a', null);
end $$;

do $$ begin
  insert into public.feedback (message, status) values ('hola mundo', 'resuelto');
  insert into fb_results values (2, 'no puede fijar status', false, 'se permitió');
exception when insufficient_privilege then
  insert into fb_results values (2, 'no puede fijar status', true, null);
end $$;

do $$ begin
  insert into public.feedback (message, user_id) values ('suplantando', 'f0000000-0000-0000-0000-00000000000b');
  insert into fb_results values (3, 'no puede elegir user_id', false, 'se permitió');
exception when insufficient_privilege then
  insert into fb_results values (3, 'no puede elegir user_id', true, null);
end $$;

do $$ begin
  insert into public.feedback (message) values ('  x ');
  insert into fb_results values (4, 'mensaje muy corto rechazado', false, 'se permitió');
exception when check_violation then
  insert into fb_results values (4, 'mensaje muy corto rechazado', true, null);
end $$;

do $$ begin
  update public.feedback set message = 'cambiado';
  insert into fb_results values (5, 'no puede editar', false, 'update permitido');
exception when insufficient_privilege then
  insert into fb_results values (5, 'no puede editar', true, null);
end $$;

do $$ begin
  delete from public.feedback;
  insert into fb_results values (6, 'no puede borrar', false, 'delete permitido');
exception when insufficient_privilege then
  insert into fb_results values (6, 'no puede borrar', true, null);
end $$;

-- Ya tiene 1 mensaje: 4 más pasan, el 6.º en 10 minutos se rechaza
do $$ begin
  for i in 1..4 loop
    insert into public.feedback (message) values ('mensaje número ' || i);
  end loop;
  begin
    insert into public.feedback (message) values ('uno de más');
    insert into fb_results values (7, 'límite anti-spam (5 cada 10 min)', false, 'se permitió el 6.º');
  exception when raise_exception then
    insert into fb_results values (7, 'límite anti-spam (5 cada 10 min)', true, null);
  end;
end $$;

-- ---------------------------------------------------------------- como usuario B
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);

do $$ begin
  insert into fb_results values (8, 'no ve mensajes ajenos', (select count(*) from public.feedback) = 0, null);
  insert into public.feedback (kind, message, platform) values ('problema', 'No carga el balance', 'android');
end $$;

-- ---------------------------------------------------------------- como admin
reset role;
update public.feedback set admin_reply = '¡Gracias! Ya lo corregimos'
 where user_id = 'f0000000-0000-0000-0000-00000000000b';
insert into fb_results
select 9, 'responder pone replied_at y pasa a visto', replied_at is not null and status = 'visto', null
  from public.feedback where user_id = 'f0000000-0000-0000-0000-00000000000b';

-- B ve su respuesta
set local role authenticated;
do $$ begin
  insert into fb_results values (10, 'el usuario ve la respuesta',
    (select admin_reply from public.feedback limit 1) = '¡Gracias! Ya lo corregimos', null);
end $$;

-- ---------------------------------------------------------------- anon
set local role anon;
do $$ begin
  perform 1 from public.feedback;
  insert into fb_results values (11, 'anon sin acceso', false, 'select permitido');
exception when insufficient_privilege then
  insert into fb_results values (11, 'anon sin acceso', true, null);
end $$;

reset role;
select n, name, case when ok then 'PASS' else 'FAIL' end as resultado, detail from fb_results order by n;

rollback;
