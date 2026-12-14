-- =====================================================================================
-- Tests de 022 — eliminar la cuenta
-- =====================================================================================
-- Todo dentro de una transacción que termina en ROLLBACK: no queda nada en la base.
-- Requiere 022 aplicada. Uso: SQL Editor → pegar todo → Run (como postgres).
-- Al final muestra una fila por test con PASS/FAIL.
-- Usuarios ficticios d0000000-…-0a (se elimina) y d0000000-…-0b (otro usuario).
-- =====================================================================================

begin;

create temp table del_results (n int, name text, ok boolean, detail text) on commit drop;

create function pg_temp.mk_user(p_id uuid, p_email text)
returns void language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          '{}'::jsonb, jsonb_build_object('name', 'Prueba'), now(), now());
$$;

create function pg_temp.as_user(p_id uuid)
returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

do $tests$
declare
  A  constant uuid := 'd0000000-0000-4000-a000-00000000000a';  -- se elimina
  B  constant uuid := 'd0000000-0000-4000-a000-00000000000b';  -- otro usuario
  LA uuid;  -- línea de A (inversionista)
  LB uuid;  -- línea de B donde A es gestor
  acc uuid; loan uuid; n bigint;
begin
  perform pg_temp.mk_user(A, 'del-a@test.local');
  perform pg_temp.mk_user(B, 'del-b@test.local');
  perform set_config('finwat.today', '2026-03-20', true);

  -- Datos de A
  insert into public.accounts (user_id, name) values (A, 'Efectivo') returning id into acc;
  insert into public.transactions (user_id, account_id, type, amount) values (A, acc, 'income', 100);
  insert into public.reminders (user_id, title, due_date) values (A, 'Luz', '2026-04-01');
  insert into public.loans (user_id, type, direction, entity_name, principal, balance_remaining, start_date)
    values (A, 'personal', 'given', 'Primo', 500, 500, '2026-01-10') returning id into loan;
  insert into public.loan_payments (loan_id, amount, payment_date) values (loan, 50, '2026-02-10');
  perform pg_temp.as_user(A);
  insert into public.feedback (message) values ('me gusta la app');
  perform set_config('request.jwt.claims', '', true);

  LA := public._inv_create_line(A, 'Juan', null, 'PEN', 500000, 0.10);
  perform public._inv_register_contribution(A, LA, 100000, '2026-01-15');
  perform public._inv_register_payment(A, LA, 10000, '2026-02-15 10:00-05', 'yape');

  -- B: su línea, con A como gestor
  LB := public._inv_create_line(B, 'Ana', null, 'PEN', 300000, 0.10);
  update public.investment_lines set manager_user_id = A where id = LB;
  perform public._inv_register_contribution(B, LB, 50000, '2026-01-20');

  -- 1. Sin la marca, las inversiones siguen sin poder borrarse
  begin
    delete from public.contributions where line_id = LB;
    insert into del_results values (1, 'inversiones siguen bloqueadas fuera de la eliminación', false, 'se borró');
  exception when others then
    insert into del_results values (1, 'inversiones siguen bloqueadas fuera de la eliminación', sqlerrm like '%no se borran%', sqlerrm);
  end;

  -- 2. Permisos: anon no puede, authenticated sí; la interna no está expuesta
  insert into del_results values (2, 'permisos de ejecución',
    not has_function_privilege('anon', 'public.delete_my_account()', 'execute')
    and has_function_privilege('authenticated', 'public.delete_my_account()', 'execute')
    and not has_function_privilege('authenticated', 'public._delete_account(uuid)', 'execute'), null);

  -- 3. Sin sesión, delete_my_account() no borra nada
  begin
    perform public.delete_my_account();
    insert into del_results values (3, 'sin sesión se rechaza', false, 'no falló');
  exception when others then
    insert into del_results values (3, 'sin sesión se rechaza', exists (select 1 from auth.users where id = A), sqlerrm);
  end;

  -- Eliminar a A como lo hace la app
  perform pg_temp.as_user(A);
  perform public.delete_my_account();
  perform set_config('request.jwt.claims', '', true);

  -- 4. No queda nada de A
  select (select count(*) from auth.users where id = A)
       + (select count(*) from public.profiles where id = A)
       + (select count(*) from public.accounts where user_id = A)
       + (select count(*) from public.transactions where user_id = A)
       + (select count(*) from public.reminders where user_id = A)
       + (select count(*) from public.loans where user_id = A)
       + (select count(*) from public.loan_payments where loan_id = loan)
       + (select count(*) from public.feedback where user_id = A)
    into n;
  insert into del_results values (4, 'finanzas, perfil y usuario de A eliminados', n = 0, n || ' filas');

  -- 5. Sus inversiones y su auditoría tampoco
  select (select count(*) from public.investment_lines where id = LA)
       + (select count(*) from public.contributions where line_id = LA)
       + (select count(*) from public.interest_schedules where line_id = LA)
       + (select count(*) from public.payments where line_id = LA)
       + (select count(*) from public.payment_allocations where line_id = LA)
       + (select count(*) from public.audit_log where line_id = LA)
       + (select count(*) from public.audit_log where actor = A)
    into n;
  insert into del_results values (5, 'inversiones y auditoría de A eliminadas', n = 0, n || ' filas');

  -- 6. La línea de B sigue entera, sin A como gestor
  insert into del_results values (6, 'línea de B intacta y sin gestor A',
    exists (select 1 from public.investment_lines where id = LB and manager_user_id is null)
    and (select count(*) from public.contributions where line_id = LB) = 1
    and exists (select 1 from auth.users where id = B), null);

  -- 7. Tras la eliminación, el bloqueo vuelve a aplicar en una transacción nueva
  perform set_config('finwat.deleting_account', '', true);
  begin
    delete from public.contributions where line_id = LB;
    insert into del_results values (7, 'bloqueo activo de nuevo', false, 'se borró');
  exception when others then
    insert into del_results values (7, 'bloqueo activo de nuevo', sqlerrm like '%no se borran%', sqlerrm);
  end;
end
$tests$;

select n, name, case when ok then 'PASS' else 'FAIL' end as resultado, detail
from del_results order by n;

rollback;
