-- =====================================================================================
-- Tests de 023 — analizar préstamos (simulador, pago de cuota con aporte, aporte a capital)
-- =====================================================================================
-- Todo dentro de una transacción que termina en ROLLBACK: no queda nada en la base.
-- Requiere 023 aplicada. Uso: SQL Editor → pegar todo → Run (como postgres).
-- Préstamo de ejemplo: S/ 15,000 · TEA 28 % · 36 cuotas fijas · 10 pagadas.
-- =====================================================================================

begin;

create temp table ln_results (n int, name text, ok boolean, detail text) on commit drop;

do $tests$
declare
  U constant uuid := 'c0000000-0000-4000-a000-00000000000a';
  O constant uuid := 'c0000000-0000-4000-a000-00000000000b';
  L uuid;
  i numeric := power(1.28, 1.0 / 12) - 1;
  c numeric;
  bal numeric := 15000;
  it numeric;
  r jsonb; r2 jsonb;
  cnt integer;
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', U, 'authenticated', 'authenticated', 'ln-a@test.local', '{}', '{}', now(), now()),
           ('00000000-0000-0000-0000-000000000000', O, 'authenticated', 'authenticated', 'ln-b@test.local', '{}', '{}', now(), now());
  insert into public.profiles (id) values (U), (O) on conflict (id) do nothing;

  c := 15000 * i / (1 - power(1 + i, -36));
  insert into public.loans (user_id, type, direction, entity_name, principal, balance_remaining, start_date, installments_total, installments_paid, installment_amount, amortization)
    values (U, 'bank', 'received', 'Banco de prueba', 15000, round(c * 26, 2), '2026-01-15', 36, 10, round(c, 2), 'frances') returning id into L;
  insert into public.loan_bank_details (loan_id, bank_name, tea, tcea) values (L, 'Banco de prueba', 28, 31.4);
  for k in 1..36 loop
    it := round(bal * i, 2);
    insert into public.loan_installments (loan_id, installment_number, due_date, amount, principal_amount, interest_amount, insurance_amount, status, paid_at)
      values (L, k, ('2026-02-15'::date + make_interval(months => k - 1))::date, round(c, 2), round(c - it, 2), it, 0,
              case when k <= 10 then 'paid'::public.installment_status else 'pending'::public.installment_status end, case when k <= 10 then now() end);
    bal := bal - round(c - it, 2);
  end loop;

  -- 1. Estado base: 26 cuotas, saldo ≈ 11,877
  r := public._loan_simulate(U, L, 0, 0, 'plazo');
  insert into ln_results values (1, 'base: 26 cuotas y saldo ≈ 11,877',
    (r -> 'base' ->> 'months')::int = 26 and abs((r ->> 'outstanding')::numeric - 11877.2) < 2, r::text);

  -- 2. Aporte único de 3,000 reduciendo plazo: menos meses, ahorra intereses
  r := public._loan_simulate(U, L, 3000, 0, 'plazo');
  insert into ln_results values (2, 'aporte 3,000 (plazo) termina antes y ahorra',
    (r ->> 'months_saved')::int >= 6 and (r ->> 'saved_interest')::numeric > 500 and abs((r -> 'result' ->> 'installment')::numeric - c) < 0.02, r::text);

  -- 3. Mismo aporte reduciendo cuota: mismo plazo, cuota menor, ahorra menos que plazo
  r2 := public._loan_simulate(U, L, 3000, 0, 'cuota');
  insert into ln_results values (3, 'aporte 3,000 (cuota) mismo plazo y cuota menor',
    (r2 -> 'result' ->> 'months')::int = 26 and (r2 -> 'result' ->> 'installment')::numeric < c - 100
    and (r2 ->> 'saved_interest')::numeric < (r ->> 'saved_interest')::numeric, r2::text);

  -- 4. Extra mensual de 200 (plazo)
  r := public._loan_simulate(U, L, 0, 200, 'plazo');
  insert into ln_results values (4, '200 extra al mes termina antes',
    (r ->> 'months_saved')::int >= 4, r::text);

  -- 5. Otro usuario no puede ver el préstamo
  begin
    perform public._loan_simulate(O, L, 0, 0, 'plazo');
    insert into ln_results values (5, 'préstamo ajeno rechazado', false, 'no falló');
  exception when others then
    insert into ln_results values (5, 'préstamo ajeno rechazado', sqlerrm like '%no encontrado%', sqlerrm);
  end;

  -- 6. Pagar cuota 11 con S/ 1,000 extra: cuota pagada y el extra va a capital (reduce plazo)
  r := public._loan_pay_installment(U, L, round(c, 2) + 1000, '2026-12-15', 'whatsapp');
  select count(*) into cnt from public.loan_installments where loan_id = L and status <> 'paid';
  insert into ln_results values (6, 'cuota 11 pagada + 1,000 a capital (menos cuotas)',
    (r ->> 'installment_number')::int = 11 and (r ->> 'extra_capital')::numeric = 1000
    and cnt = (r ->> 'remaining')::int and cnt < 25
    and (select count(*) from public.loan_payments where loan_id = L) = 2
    and (select installments_paid from public.loans where id = L) = 11, r::text || ' pendientes=' || cnt);

  -- 7. Las cuotas rehechas suman el saldo de capital y siguen numeradas desde la 12
  insert into ln_results values (7, 'cronograma rehecho coherente',
    (select min(installment_number) from public.loan_installments where loan_id = L and status <> 'paid') = 12
    and abs((select sum(principal_amount) from public.loan_installments where loan_id = L and status <> 'paid')
        - ((public._loan_simulate(U, L, 0, 0, 'plazo')) ->> 'outstanding')::numeric) < 0.05, null);

  -- 8. Aporte a capital reduciendo cuota: mismas cuotas, cuota menor
  select count(*) into cnt from public.loan_installments where loan_id = L and status <> 'paid';
  r := public._loan_apply_prepayment(U, L, 1000, 'cuota', '2026-12-20', 'app');
  insert into ln_results values (8, 'aporte 1,000 (cuota) baja la cuota',
    (r ->> 'remaining')::int = cnt and (r ->> 'installment')::numeric < c, r::text);

  -- 9. Monto menor que la cuota: rechazado
  begin
    perform public._loan_pay_installment(U, L, 10, null, 'app');
    insert into ln_results values (9, 'monto menor que la cuota rechazado', false, 'no falló');
  exception when others then
    insert into ln_results values (9, 'monto menor que la cuota rechazado', sqlerrm like '%menor que la cuota%', sqlerrm);
  end;

  -- 10. Permisos
  insert into ln_results values (10, 'permisos de ejecución',
    has_function_privilege('authenticated', 'public.loan_simulate(uuid, numeric, numeric, text)', 'execute')
    and not has_function_privilege('anon', 'public.loan_simulate(uuid, numeric, numeric, text)', 'execute')
    and not has_function_privilege('authenticated', 'public._loan_pay_installment(uuid, uuid, numeric, date, text)', 'execute')
    and has_function_privilege('service_role', 'public._loan_pay_installment(uuid, uuid, numeric, date, text)', 'execute'), null);
end
$tests$;

select n, name, case when ok then 'PASS' else 'FAIL' end as resultado, detail from ln_results order by n;

rollback;
