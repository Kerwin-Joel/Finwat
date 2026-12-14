-- =====================================================================================
-- Tests de 025 — tarjetas de crédito: ciclo, transferencias, cuotas, pago y avisos
-- =====================================================================================
-- Todo dentro de una transacción que termina en ROLLBACK: no queda nada en la base.
-- Requiere 025 aplicada (en otra ejecución: el valor 'transfer' del enum debe estar confirmado).
-- Uso: SQL Editor → pegar todo → Run (como postgres).
-- Tarjeta de ejemplo: corte el 20, pago el 5 del mes siguiente, línea S/ 5,000.
-- =====================================================================================

begin;

create temp table cc_results (n int, name text, ok boolean, detail text) on commit drop;

do $tests$
declare
  U  constant uuid := 'c0000000-0000-4000-a000-00000000025a';
  U2 constant uuid := 'c0000000-0000-4000-a000-00000000025b';
  B uuid; C uuid; W uuid; X uuid; T1 uuid; T2 uuid; T3 uuid;
  r jsonb; s jsonb; cal jsonb; p jsonb;
  ok boolean; msg text; n integer; v numeric; v2 numeric;
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
    ('00000000-0000-0000-0000-000000000000', U,  'authenticated', 'authenticated', 'cc25@test.local',  '{}', '{}', now(), now()),
    ('00000000-0000-0000-0000-000000000000', U2, 'authenticated', 'authenticated', 'cc25b@test.local', '{}', '{}', now(), now());
  insert into public.profiles (id) values (U), (U2) on conflict (id) do nothing;
  delete from public.accounts where user_id in (U, U2);  -- por si el alta crea una cuenta por defecto

  insert into public.accounts (user_id, name, type, currency, is_default) values (U, 'Banco', 'bank', 'PEN', true) returning id into B;
  insert into public.accounts (user_id, name, type, currency, is_default) values (U, 'Billetera', 'wallet', 'PEN', false) returning id into W;
  insert into public.accounts (user_id, name, type, currency, is_default, card_kind, credit_limit, closing_day, payment_mode, payment_day)
    values (U, 'Visa', 'card', 'PEN', false, 'credito', 5000, 20, 'fixed_day', 5) returning id into C;
  insert into public.accounts (user_id, name, type, currency, is_default) values (U2, 'Ajena', 'bank', 'PEN', true) returning id into X;

  -- 1. Fechas del ciclo
  insert into cc_results values (1, 'fechas: corte, fin de mes y fecha de pago',
    public._card_close_for(20, '2027-01-10') = '2027-01-20' and public._card_close_for(20, '2027-01-21') = '2027-02-20'
    and public._card_close_for(31, '2027-02-10') = '2027-02-28' and public._card_close_shift(31, '2027-02-28', 1) = '2027-03-31'
    and public._card_due_for('fixed_day', 5, null, '2027-01-20') = '2027-02-05'
    and public._card_due_for('fixed_day', 28, null, '2027-01-05') = '2027-01-28'
    and public._card_due_for('after_close', null, 25, '2027-01-20') = '2027-02-14', null);

  -- 2. Gasto al contado en la tarjeta: saldo negativo (deuda) y entra al estado
  insert into public.transactions (user_id, account_id, type, amount, currency, category, transaction_date) values
    (U, B, 'income', 2000, 'PEN', 'TRABAJO', '2027-01-02'),
    (U, C, 'expense', 300, 'PEN', 'ALIMENTACION', '2027-01-10');
  s := public._card_statement(C, '2027-01-20');
  insert into cc_results values (2, 'compra al contado: deuda 300 y estado de enero 300',
    (select balance from public.accounts where id = C) = -300 and (s ->> 'billed')::numeric = 300 and (s ->> 'start')::date = '2026-12-21', s::text);

  -- 3. Transferencia banco → tarjeta: mueve saldos y NO es gasto
  insert into public.transactions (user_id, account_id, to_account_id, type, amount, currency, transaction_date)
    values (U, B, C, 'transfer', 300, 'PEN', '2027-01-25') returning id into T1;
  s := public._card_statement(C, '2027-01-20');
  insert into cc_results values (3, 'transferencia: banco 1,700, tarjeta 0, estado pagado y gastos sin cambio',
    (select balance from public.accounts where id = B) = 1700 and (select balance from public.accounts where id = C) = 0
    and (s ->> 'paid')::numeric = 300 and (s ->> 'pending')::numeric = 0
    and (select sum(amount) from public.transactions where user_id = U and type = 'expense') = 300, s::text);

  -- 4. Validaciones de transferencias
  ok := false;
  begin insert into public.transactions (user_id, account_id, to_account_id, type, amount, transaction_date) values (U, B, B, 'transfer', 10, '2027-01-25');
  exception when others then ok := true; msg := sqlerrm; end;
  v := 0;
  begin insert into public.transactions (user_id, account_id, to_account_id, type, amount, transaction_date) values (U, B, X, 'transfer', 10, '2027-01-25');
  exception when others then v := v + 1; end;
  begin insert into public.transactions (user_id, account_id, to_account_id, type, amount, transaction_date) values (U, B, C, 'expense', 10, '2027-01-25');
  exception when others then v := v + 1; end;
  begin insert into public.transactions (user_id, account_id, type, amount, transaction_date) values (U, B, 'transfer', 10, '2027-01-25');
  exception when others then v := v + 1; end;
  insert into cc_results values (4, 'rechaza misma cuenta, cuenta ajena, gasto con destino y transferencia sin destino', ok and v = 3, msg);

  -- 5. Cuotas sin intereses: 1,200 en 6 → 200 por estado, de enero a junio
  insert into public.transactions (user_id, account_id, type, amount, currency, category, description, transaction_date, installments)
    values (U, C, 'expense', 1200, 'PEN', 'OTROS', 'Televisor', '2027-01-15', 6) returning id into T2;
  select count(*), sum(amount) into n, v from public._card_installments(C) where transaction_id = T2;
  insert into cc_results values (5, 'cuotas sin intereses: 6 de 200, la última en el estado de junio',
    n = 6 and v = 1200
    and (select bool_and(amount = 200) from public._card_installments(C) where transaction_id = T2)
    and (select close_date from public._card_installments(C) where transaction_id = T2 and k = 6) = '2027-06-20'
    and (public._card_statement(C, '2027-01-20') ->> 'installments')::numeric = 200
    and (select balance from public.accounts where id = C) = -1200, null);

  -- 6. Cuotas con TEA 60 %: cuota fija, intereses > 0, capital exacto
  insert into public.transactions (user_id, account_id, type, amount, currency, category, description, transaction_date, installments, installment_tea)
    values (U, C, 'expense', 1000, 'PEN', 'OTROS', 'Celular', '2027-01-18', 3, 60) returning id into T3;
  select sum(principal), sum(interest) into v, v2 from public._card_installments(C) where transaction_id = T3;
  insert into cc_results values (6, 'cuotas con TEA 60 %: capital 1,000 e intereses ≈ 81',
    v = 1000 and v2 between 75 and 90
    and (select max(amount) - min(amount) from public._card_installments(C) where transaction_id = T3) < 0.05, 'interés=' || v2);

  -- 7. Resumen: ciclo actual, último estado y "si compras hoy"
  r := public._card_summary(U, C, '2027-01-21');
  s := public._card_summary(U, C, '2027-02-19');
  insert into cc_results values (7, 'resumen: compras el 21/01 pagas el 05/03 (verde); el 19/02 en 14 días (rojo)',
    (r -> 'current' ->> 'close')::date = '2027-02-20' and (r -> 'buy_today' ->> 'due')::date = '2027-03-05'
    and (r -> 'buy_today' ->> 'days')::int = 43 and r -> 'buy_today' ->> 'level' = 'verde'
    and (s -> 'buy_today' ->> 'days')::int = 14 and s -> 'buy_today' ->> 'level' = 'rojo'
    and (r ->> 'debt')::numeric = 2200 and (r ->> 'available')::numeric = 2800
    and (r -> 'last' ->> 'close')::date = '2027-01-20' and jsonb_array_length(r -> 'installment_purchases') = 2, r::text);

  -- 8. Estado de enero: 300 contado + 200 + cuota del celular; pagado 300; pendiente el resto
  s := public._card_statement(C, '2027-01-20');
  insert into cc_results values (8, 'estado de enero suma contado + cuotas y descuenta lo pagado',
    (s ->> 'billed')::numeric > 800 and (s ->> 'installments_interest')::numeric > 0
    and (s ->> 'pending')::numeric = (s ->> 'billed')::numeric - 300, s::text);

  -- 9. Pagar con card_pay: registra los intereses del estado una sola vez
  p := public._card_pay(U, C, B, 200, '2027-01-28', 'app');
  p := public._card_pay(U, C, B, 100, '2027-01-29', 'app');
  insert into cc_results values (9, 'card_pay: 2 transferencias y 1 solo gasto de intereses',
    (select count(*) from public.transactions where account_id = C and source_metadata ? 'card_interest') = 1
    and (select count(*) from public.transactions where to_account_id = C and type::text = 'transfer') = 3
    and (public._card_statement(C, '2027-01-20') ->> 'paid')::numeric = 600
    and (select balance from public.accounts where id = B) = 1400, p::text);

  -- 10. Mover un gasto a otra cuenta recalcula ambas
  v := (select balance from public.accounts where id = W);
  update public.transactions set account_id = W where id = (select id from public.transactions where account_id = C and amount = 300 and type = 'expense');
  insert into cc_results values (10, 'mover un gasto de cuenta corrige el saldo de las dos',
    (select balance from public.accounts where id = W) = v - 300
    and (select balance from public.accounts where id = C) = -(1200 + 1000 + (select amount from public.transactions where account_id = C and source_metadata ? 'card_interest')) + 600, null);

  -- 11. Calendario: cortes y pagos ordenados
  cal := public._card_calendar(U, '2027-02-01', 2);
  insert into cc_results values (11, 'calendario: pago 05/02, corte 20/02, pago 05/03, corte 20/03',
    jsonb_array_length(cal) = 4 and cal -> 0 ->> 'kind' = 'pago' and (cal -> 0 ->> 'date')::date = '2027-02-05'
    and cal -> 1 ->> 'kind' = 'corte' and (cal -> 3 ->> 'date')::date = '2027-03-20', cal::text);

  -- 12. Avisos: el estado de enero ya está pagado (sin aviso); el de febrero vence el 05/03
  --     con cuotas pendientes → aviso 3 días antes, sin repetir el mismo día
  select count(*) into n from public._card_due_reminders('2027-03-02') where account_id = C;
  update public.accounts set pay_reminded_on = '2027-03-02' where id = C;
  insert into cc_results values (12, 'aviso de pago 3 días antes, nada si está pagado y sin repetir',
    n = 1 and not exists (select 1 from public._card_due_reminders('2027-02-02') where account_id = C)
    and not exists (select 1 from public._card_due_reminders('2027-03-02') where account_id = C)
    and not exists (select 1 from public._card_due_reminders('2027-03-03') where account_id = C), 'n=' || n);

  -- 13. Borrar la cuenta destino no rompe: la transferencia queda sin destino
  delete from public.transactions where account_id = W;
  insert into public.transactions (user_id, account_id, to_account_id, type, amount, transaction_date) values (U, B, W, 'transfer', 50, '2027-02-01') returning id into T1;
  v := (select balance from public.accounts where id = B);
  ok := true;
  begin delete from public.accounts where id = W; exception when others then ok := false; msg := sqlerrm; end;
  insert into cc_results values (13, 'borrar la cuenta destino de una transferencia no falla (queda sin destino)',
    ok and (select to_account_id from public.transactions where id = T1) is null
    and (select balance from public.accounts where id = B) = v, msg);

  -- 14. Wrappers exigen sesión
  ok := false;
  begin perform public.card_summary(C); exception when others then ok := sqlstate = '42501'; end;
  insert into cc_results values (14, 'card_summary sin sesión → 42501', ok, null);
end
$tests$;

select n, name, case when ok then 'PASS' else 'FAIL' end as resultado, detail from cc_results order by n;

rollback;
