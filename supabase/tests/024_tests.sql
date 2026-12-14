-- =====================================================================================
-- Tests de 024 — simular y rehacer cuotas sobre el cronograma real (sin TEA, con gracia)
-- =====================================================================================
-- Todo dentro de una transacción que termina en ROLLBACK: no queda nada en la base.
-- Requiere 023 y 024 aplicadas. Uso: SQL Editor → pegar todo → Run (como postgres).
-- Préstamo de ejemplo: S/ 20,000 · 24 cuotas · 2 de gracia · interés por días (TEA ~20 %),
-- seguro sobre el saldo y SIN TEA guardada (como un cronograma recortado).
-- =====================================================================================

begin;

create temp table ln_results (n int, name text, ok boolean, detail text) on commit drop;

do $tests$
declare
  U constant uuid := 'c0000000-0000-4000-a000-00000000024a';
  L uuid; M uuid;
  bal numeric := 20000;
  prev date := '2027-01-01';
  due date; it numeric; cap numeric; ins numeric;
  sum_int numeric := 0;
  r jsonb; r_plazo jsonb; r_cuota jsonb; after jsonb;
  cnt integer; first_amt numeric; cap_pend numeric; cap1 numeric;
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', U, 'authenticated', 'authenticated', 'ln24@test.local', '{}', '{}', now(), now());
  insert into public.profiles (id) values (U) on conflict (id) do nothing;

  insert into public.loans (user_id, type, direction, entity_name, principal, balance_remaining, start_date, installments_total, installments_paid, installment_amount, interest_rate, amortization, schedule_source)
    values (U, 'bank', 'received', 'Banco de prueba', 20000, 0, '2027-01-01', 24, 0, 0, 0, 'frances', 'app') returning id into L;
  for k in 1..24 loop
    due := ('2027-02-01'::date + make_interval(months => k - 1))::date;
    it := round(bal * (power(1.199, (due - prev) / 360.0) - 1), 2);
    cap := case when k <= 2 then 0 when k = 24 then bal else round(least(1110 - it, bal), 2) end;
    ins := round(bal * 0.0008, 2);
    insert into public.loan_installments (loan_id, installment_number, due_date, amount, principal_amount, interest_amount, insurance_amount, status)
      values (L, k, due, cap + it + ins, cap, it, ins, 'pending');
    sum_int := sum_int + it; bal := bal - cap; prev := due;
  end loop;
  update public.loans set balance_remaining = (select sum(amount) from public.loan_installments where loan_id = L),
    installment_amount = (select amount from public.loan_installments where loan_id = L and installment_number = 3) where id = L;
  select amount into first_amt from public.loan_installments where loan_id = L and installment_number = 1;

  -- 1. Sin aportes reproduce el cronograma del banco
  r := public._loan_simulate(U, L, 0, 0, 'plazo');
  insert into ln_results values (1, 'base = cronograma (24 cuotas, mismo interés, saldo 20,000)',
    (r -> 'base' ->> 'months')::int = 24 and abs((r -> 'base' ->> 'interest')::numeric - sum_int) < 0.05
    and (r ->> 'outstanding')::numeric = 20000 and (r ->> 'saved_interest')::numeric = 0, r::text || ' interés real=' || sum_int);

  -- 2. Sin TEA igual informa una tasa mensual (≈ 1.5 %)
  insert into ln_results values (2, 'tasa mensual sacada del cronograma',
    (r ->> 'monthly_rate')::numeric between 0.013 and 0.017, r ->> 'monthly_rate');

  -- 3. Aporte único 3,000 reduciendo plazo: termina antes y ahorra
  r_plazo := public._loan_simulate(U, L, 3000, 0, 'plazo');
  insert into ln_results values (3, 'aporte 3,000 (plazo) ahorra y acorta',
    (r_plazo ->> 'saved_interest')::numeric > 300 and (r_plazo ->> 'months_saved')::int >= 2, r_plazo::text);

  -- 4. Mismo aporte reduciendo cuota: mismo plazo, cuota menor, ahorra menos
  r_cuota := public._loan_simulate(U, L, 3000, 0, 'cuota');
  insert into ln_results values (4, 'aporte 3,000 (cuota) mismo plazo y cuota menor',
    (r_cuota -> 'result' ->> 'months')::int = 24 and (r_cuota -> 'result' ->> 'installment')::numeric < first_amt
    and (r_cuota ->> 'saved_interest')::numeric > 0 and (r_cuota ->> 'saved_interest')::numeric < (r_plazo ->> 'saved_interest')::numeric, r_cuota::text);

  -- 5. 300 extra al mes
  r := public._loan_simulate(U, L, 0, 300, 'plazo');
  insert into ln_results values (5, '300 extra al mes termina antes',
    (r ->> 'months_saved')::int >= 3 and (r ->> 'saved_interest')::numeric > 0, r::text);

  -- 6. Aplicar el aporte de 3,000 (plazo): las cuotas nuevas son las que mostró el simulador
  r := public._loan_apply_prepayment(U, L, 3000, 'plazo', '2027-01-15', 'app');
  select count(*), sum(principal_amount) into cnt, cap_pend from public.loan_installments where loan_id = L and status <> 'paid';
  insert into ln_results values (6, 'aporte aplicado = simulado (cuotas, saldo, fechas del banco)',
    cnt = (r_plazo -> 'result' ->> 'months')::int and abs(cap_pend - 17000) < 0.05
    and (select min(installment_number) from public.loan_installments where loan_id = L and status <> 'paid') = 1
    and (select due_date from public.loan_installments where loan_id = L and installment_number = 1) = '2027-02-01',
    r::text || ' cuotas=' || cnt || ' capital=' || cap_pend);

  -- 7. Simular otra vez sobre lo aplicado da el mismo interés que se prometió
  after := public._loan_simulate(U, L, 0, 0, 'plazo');
  insert into ln_results values (7, 'simular después de aplicar = lo prometido',
    abs((after -> 'base' ->> 'interest')::numeric - (r_plazo -> 'result' ->> 'interest')::numeric) < 0.05, after::text);

  -- 8. Aporte reduciendo cuota: mismas cuotas, cuota menor
  r := public._loan_apply_prepayment(U, L, 2000, 'cuota', '2027-01-20', 'app');
  insert into ln_results values (8, 'aporte 2,000 (cuota) baja la cuota y mantiene el plazo',
    (r ->> 'remaining')::int = cnt and (select count(*) from public.loan_installments where loan_id = L and status <> 'paid') = cnt
    and abs((select sum(principal_amount) from public.loan_installments where loan_id = L and status <> 'paid') - 15000) < 0.05, r::text);

  -- 9. Pagar la cuota 1 con 500 extra: el extra va a capital
  select sum(principal_amount) into cap_pend from public.loan_installments where loan_id = L and status <> 'paid';
  select amount, principal_amount into first_amt, cap1 from public.loan_installments where loan_id = L and installment_number = 1;
  r := public._loan_pay_installment(U, L, first_amt + 500, '2027-02-01', 'whatsapp');
  insert into ln_results values (9, 'cuota 1 pagada + 500 a capital',
    (r ->> 'installment_number')::int = 1 and (r ->> 'extra_capital')::numeric = 500
    and abs((select sum(principal_amount) from public.loan_installments where loan_id = L and status <> 'paid') - (cap_pend - cap1 - 500)) < 0.05, r::text);

  -- 10. Préstamo manual sin cuotas: sigue el cálculo de 023 (tasa del préstamo)
  insert into public.loans (user_id, type, direction, entity_name, principal, balance_remaining, start_date, due_date, installments_total, installments_paid, installment_amount, interest_rate, interest_period)
    values (U, 'personal', 'received', 'Manual', 5000, 6000, '2027-01-01', '2027-02-01', 12, 0, 500, 2, 'monthly') returning id into M;
  r := public._loan_simulate(U, M, 0, 0, 'plazo');
  insert into ln_results values (10, 'préstamo sin cuotas usa la tasa (023)',
    (r -> 'base' ->> 'months')::int = 12 and (r ->> 'monthly_rate')::numeric = 0.02, r::text);
end
$tests$;

select n, name, case when ok then 'PASS' else 'FAIL' end as resultado, detail from ln_results order by n;

rollback;
