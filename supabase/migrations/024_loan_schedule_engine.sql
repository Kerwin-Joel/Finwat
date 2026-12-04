-- =====================================================================================
-- 024 — Analizar préstamos: simular y rehacer cuotas sobre el cronograma REAL del banco.
-- =====================================================================================
-- En 023 el simulador usaba una tasa fija (TEA) y una cuota constante. Falla cuando:
--   · el cronograma no trae la TEA (el usuario recortó esa parte) → tasa 0, ahorro 0;
--   · hay periodo de gracia, meses de 28/30/31 días o seguro que cambia cada mes.
-- Ahora, si el préstamo tiene cuotas pendientes con capital, se recorre el cronograma cuota por
-- cuota: la tasa de cada mes sale de esa misma cuota (interés ÷ saldo según el cronograma), así
-- que sin aportes reproduce el cronograma del banco y no necesita la TEA.
--   · plazo: se paga la misma cuota total; lo que baja el interés y el seguro va a capital y se termina antes.
--   · cuota: mismo plazo; cada cuota se escala por (saldo real ÷ saldo del cronograma).
-- Simular y aplicar usan la misma proyección (_loan_project): los números siempre coinciden.
-- Sin cuotas (préstamos manuales) se mantiene el cálculo de 023 con la tasa del préstamo.
--
-- Aditiva e idempotente (create or replace, mismas firmas). Requiere 023.
-- Tests: ../tests/024_tests.sql (begin … rollback).
-- =====================================================================================

-- ------------------------------------------------------------------ proyección sobre el cronograma
create or replace function public._loan_project(p_loan uuid, p_balance numeric, p_monthly numeric, p_mode text)
returns table (k integer, installment_number integer, due_date date, amount numeric, principal_amount numeric, interest_amount numeric, insurance_amount numeric, balance numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
  sched numeric;                              -- saldo según el cronograma antes de la cuota
  bal numeric := round(greatest(coalesce(p_balance, 0), 0), 2);
  last_n integer;
  rate numeric; ratio numeric; pay numeric; it numeric; cap numeric; ins numeric;
  last_rate numeric := 0;
begin
  select coalesce(sum(i.principal_amount), 0), max(i.installment_number) into sched, last_n
    from public.loan_installments i where i.loan_id = p_loan and i.status <> 'paid';
  k := 0;
  for r in select i.* from public.loan_installments i where i.loan_id = p_loan and i.status <> 'paid' order by i.installment_number loop
    exit when bal <= 0.005;
    rate := case when sched > 0.005 then coalesce(r.interest_amount, 0) / sched else last_rate end;
    last_rate := rate;
    ratio := case when sched > 0.005 then bal / sched else 1 end;
    it := round(bal * rate, 2);
    ins := round(coalesce(r.insurance_amount, 0) * least(ratio, 1), 2);
    -- plazo: se paga la misma cuota total del banco (lo que baja el interés y el seguro va a capital)
    -- cuota: la cuota sin seguro se escala con el saldo → mismo plazo, cuota menor
    if p_mode = 'cuota' then pay := (coalesce(r.amount, 0) - coalesce(r.insurance_amount, 0)) * ratio;
    else pay := coalesce(r.amount, 0) - ins; end if;
    cap := round(least(greatest(pay - it, 0), bal), 2);
    if r.installment_number = last_n then cap := bal; end if;          -- la última liquida el saldo
    sched := sched - coalesce(r.principal_amount, 0);
    bal := round(bal - cap, 2);
    if coalesce(p_monthly, 0) > 0 and bal > 0 then bal := round(greatest(bal - p_monthly, 0), 2); end if;
    k := k + 1;
    installment_number := r.installment_number; due_date := r.due_date;
    principal_amount := cap; interest_amount := it; insurance_amount := ins; amount := cap + it + ins; balance := bal;
    return next;
  end loop;
end $$;

-- ¿Se puede proyectar sobre el cronograma? (cuotas pendientes con capital)
create or replace function public._loan_has_schedule(p_loan uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(sum(principal_amount), 0) > 0 from public.loan_installments where loan_id = p_loan and status <> 'paid'
$$;

-- ------------------------------------------------------------------ simulador (solo lectura)
create or replace function public._loan_simulate(p_actor uuid, p_loan uuid, p_once numeric, p_monthly numeric, p_mode text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s record; base record; res record;
  m text := coalesce(nullif(p_mode, ''), 'plazo');
  b_months integer; b_interest numeric; b_end date;
  r_months integer; r_interest numeric; r_end date; r_inst numeric;
  v_rate numeric;
begin
  if m not in ('plazo', 'cuota') then raise exception 'Modo inválido' using errcode = '22023'; end if;
  select * into s from public._loan_state(p_actor, p_loan);
  v_rate := s.rate;
  if public._loan_has_schedule(p_loan) then
    select count(*), coalesce(sum(p.interest_amount), 0), max(p.due_date) into b_months, b_interest, b_end
      from public._loan_project(p_loan, s.outstanding, 0, 'plazo') p;
    select count(*), coalesce(sum(p.interest_amount), 0), max(p.due_date) into r_months, r_interest, r_end
      from public._loan_project(p_loan, s.outstanding - greatest(coalesce(p_once, 0), 0), greatest(coalesce(p_monthly, 0), 0), m) p;
    select p.amount into r_inst from public._loan_project(p_loan, s.outstanding - greatest(coalesce(p_once, 0), 0), greatest(coalesce(p_monthly, 0), 0), m) p order by p.k limit 1;
    -- Sin TEA: tasa mensual promedio que muestra el propio cronograma (para explicarla)
    if coalesce(v_rate, 0) = 0 then
      select sum(x.interest_amount) / nullif(sum(x.sched), 0) into v_rate from (
        select i.interest_amount,
               sum(i.principal_amount) over (order by i.installment_number rows between current row and unbounded following) as sched
          from public.loan_installments i where i.loan_id = p_loan and i.status <> 'paid' and i.principal_amount > 0) x;
    end if;
  else
    select * into base from public._loan_sim(s.outstanding, s.installment, s.rate, s.remaining, 0, 'plazo');
    select * into res from public._loan_sim(s.outstanding - greatest(coalesce(p_once, 0), 0), s.installment, s.rate, s.remaining, greatest(coalesce(p_monthly, 0), 0), m);
    b_months := base.months; b_interest := base.interest; b_end := (s.next_due + make_interval(months => greatest(base.months - 1, 0)))::date;
    r_months := res.months; r_interest := res.interest; r_end := (s.next_due + make_interval(months => greatest(res.months - 1, 0)))::date;
    r_inst := res.first_installment + s.insurance;
  end if;
  return jsonb_build_object(
    'outstanding', round(s.outstanding, 2), 'installment', round(s.installment + s.insurance, 2), 'insurance', round(s.insurance, 2),
    'monthly_rate', coalesce(v_rate, 0), 'remaining', s.remaining, 'next_due', s.next_due, 'next_number', s.next_number,
    'base', jsonb_build_object('months', b_months, 'interest', round(b_interest, 2), 'end_date', b_end),
    'result', jsonb_build_object('mode', m, 'months', r_months, 'interest', round(r_interest, 2),
      'installment', round(coalesce(r_inst, 0), 2), 'end_date', r_end),
    'saved_interest', round(b_interest - r_interest, 2),
    'months_saved', b_months - r_months);
end $$;

-- ------------------------------------------------------------------ rehacer cuotas pendientes
-- Misma firma que 023. Con cronograma: reemplaza las cuotas pendientes por la proyección (mismos
-- números y fechas del banco). Sin cronograma: el cálculo de 023 con tasa fija.
create or replace function public._loan_rebuild(p_loan uuid, p_balance numeric, p_mode text, p_from date, p_from_number integer, p_rate numeric, p_installment numeric, p_insurance numeric, p_remaining integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  bal numeric := greatest(p_balance, 0);
  c numeric := case when p_mode = 'cuota' then public._loan_annuity(bal, p_rate, p_remaining) else p_installment end;
  k integer := 0; it numeric; cap numeric;
  v_rows jsonb;
begin
  if public._loan_has_schedule(p_loan) then
    select coalesce(jsonb_agg(to_jsonb(p) order by p.k), '[]'::jsonb) into v_rows from public._loan_project(p_loan, bal, 0, p_mode) p;
    delete from public.loan_installments where loan_id = p_loan and status <> 'paid';
    insert into public.loan_installments (loan_id, installment_number, due_date, amount, principal_amount, interest_amount, insurance_amount, status)
      select p_loan, x.installment_number, x.due_date, x.amount, x.principal_amount, x.interest_amount, x.insurance_amount, 'pending'
        from jsonb_to_recordset(v_rows) as x(installment_number integer, due_date date, amount numeric, principal_amount numeric, interest_amount numeric, insurance_amount numeric);
    k := jsonb_array_length(v_rows);
    update public.loans l set
      installments_total = coalesce(l.installments_paid, 0) + k,
      installment_amount = coalesce((v_rows -> 0 ->> 'amount')::numeric, 0),
      balance_remaining = (select coalesce(sum(amount), 0) from public.loan_installments where loan_id = p_loan and status <> 'paid'),
      due_date = coalesce((select max(due_date) from public.loan_installments where loan_id = p_loan), l.due_date),
      updated_at = now()
    where l.id = p_loan;
    return k;
  end if;

  delete from public.loan_installments where loan_id = p_loan and status <> 'paid';
  while bal > 0.005 and k < 600 loop
    it := round(bal * p_rate, 2);
    cap := round(least(c - it, bal), 2);
    if k >= p_remaining - 1 and p_mode = 'cuota' then cap := round(bal, 2); end if;
    if cap <= 0 then cap := round(bal, 2); end if;
    bal := round(bal - cap, 2);
    insert into public.loan_installments (loan_id, installment_number, due_date, amount, principal_amount, interest_amount, insurance_amount, status)
      values (p_loan, p_from_number + k, (p_from + make_interval(months => k))::date, cap + it + p_insurance, cap, it, p_insurance, 'pending');
    k := k + 1;
  end loop;
  update public.loans l set
    installments_total = coalesce(l.installments_paid, 0) + k,
    installment_amount = round(c + p_insurance, 2),
    balance_remaining = (select coalesce(sum(amount), 0) from public.loan_installments where loan_id = p_loan and status <> 'paid'),
    due_date = (select max(due_date) from public.loan_installments where loan_id = p_loan),
    updated_at = now()
  where l.id = p_loan;
  return k;
end $$;

-- ------------------------------------------------------------------ permisos (internas)
revoke execute on function public._loan_project(uuid, numeric, numeric, text) from public, anon, authenticated;
revoke execute on function public._loan_has_schedule(uuid) from public, anon, authenticated;
revoke execute on function public._loan_simulate(uuid, uuid, numeric, numeric, text) from public, anon, authenticated;
revoke execute on function public._loan_rebuild(uuid, numeric, text, date, integer, numeric, numeric, numeric, integer) from public, anon, authenticated;
grant execute on function public._loan_simulate(uuid, uuid, numeric, numeric, text) to service_role;
