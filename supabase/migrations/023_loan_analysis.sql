-- =====================================================================================
-- 023 — Analizar préstamos: datos del cronograma, simulador de aportes a capital y pago de
-- cuotas (con aporte extra) para la app, la web y el bot de WhatsApp.
-- =====================================================================================
-- Un solo motor de cálculo en la base: la app, la web y el bot llaman a las mismas funciones,
-- así los números nunca difieren entre canales (y la IA solo explica, no calcula).
--
--   loan_simulate(loan, aporte_unico, aporte_mensual, modo)   → jsonb (solo lectura)
--   loan_pay_installment(loan, monto, fecha, origen)          → paga la siguiente cuota; lo que
--        sobre va a capital y rehace las cuotas pendientes (reduce plazo o cuota)
--   loan_apply_prepayment(loan, monto, modo, fecha, origen)   → aporte a capital sin cuota
--
-- Patrón de 013: funciones internas _loan_*(p_actor, …) SECURITY DEFINER que verifican que el
-- préstamo sea del actor; los wrappers públicos usan auth.uid(). El bot (service_role) llama a
-- las internas con el id del usuario.
--
-- Aditiva e idempotente: columnas nuevas opcionales; no cambia lo que ya existe.
-- Tests: ../tests/023_tests.sql (begin … rollback).
-- =====================================================================================

-- La TEA, TCEA, seguro y banco ya viven en loan_bank_details (una fila por préstamo).
alter table public.loans
  add column if not exists amortization text,           -- frances | aleman | americano | otro
  add column if not exists schedule_source text,        -- manual | app | whatsapp
  add column if not exists prepay_monthly numeric,      -- plan: aporte extra mensual
  add column if not exists prepay_mode text,            -- plan: plazo | cuota
  add column if not exists prepay_reminders boolean not null default false,
  add column if not exists prepay_reminded_on date;     -- último aviso de cuota enviado (no repetir)

alter table public.loan_payments
  add column if not exists extra_capital numeric not null default 0,
  add column if not exists installment_number integer,
  add column if not exists source text;

do $$ begin
  alter table public.loans add constraint loans_amortization_chk check (amortization is null or amortization in ('frances', 'aleman', 'americano', 'otro'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.loans add constraint loans_prepay_mode_chk check (prepay_mode is null or prepay_mode in ('plazo', 'cuota'));
exception when duplicate_object then null; end $$;

-- ------------------------------------------------------------------ tasa mensual
create or replace function public._loan_monthly_rate(p_tea numeric, p_rate numeric, p_period text)
returns numeric language sql immutable set search_path = '' as $$
  -- p_tea en % (28 = 28 %); si no hay, la tasa del préstamo según su periodo
  select case
    when p_tea is not null and p_tea > 0 then power(1 + p_tea / 100, 1.0 / 12) - 1
    when p_rate is null or p_rate <= 0 then 0
    when p_period = 'monthly' then p_rate / 100
    when p_period = 'annual' then power(1 + p_rate / 100, 1.0 / 12) - 1
    when p_period = 'semiannual' then power(1 + p_rate / 100, 1.0 / 6) - 1
    when p_period = 'quarterly' then power(1 + p_rate / 100, 1.0 / 3) - 1
    when p_period = 'bimonthly' then power(1 + p_rate / 100, 1.0 / 2) - 1
    when p_period = 'biweekly' then power(1 + p_rate / 100, 26.0 / 12) - 1
    when p_period = 'weekly' then power(1 + p_rate / 100, 52.0 / 12) - 1
    else p_rate / 100
  end
$$;

-- Cuota fija para saldo b, tasa i y n meses
create or replace function public._loan_annuity(b numeric, i numeric, n integer)
returns numeric language sql immutable set search_path = '' as $$
  select case when n <= 0 then b when i = 0 then b / n else b * i / (1 - power(1 + i, -n)) end
$$;

-- Simula el resto del préstamo: saldo b, cuota c (sin seguro), tasa i, n cuotas restantes,
-- aporte extra mensual y modo (plazo: misma cuota, menos meses; cuota: mismo plazo, cuota menor)
create or replace function public._loan_sim(b numeric, c numeric, i numeric, n integer, p_monthly numeric, p_mode text)
returns table (months integer, interest numeric, first_installment numeric)
language plpgsql immutable set search_path = '' as $$
declare
  bal numeric := greatest(b, 0);
  cuota numeric := case when p_mode = 'cuota' then public._loan_annuity(bal, i, n) else c end;
  rem integer := n;
  it numeric;
begin
  months := 0; interest := 0; first_installment := cuota;
  while bal > 0.005 and months < 600 loop
    it := bal * i;
    interest := interest + it;
    bal := bal + it - least(cuota, bal + it);
    months := months + 1; rem := rem - 1;
    if coalesce(p_monthly, 0) > 0 and bal > 0 then
      bal := greatest(bal - p_monthly, 0);
      if p_mode = 'cuota' and rem > 0 then cuota := public._loan_annuity(bal, i, rem); end if;
    end if;
  end loop;
  return next;
end $$;

-- Estado actual de un préstamo (del actor): saldo de capital, cuota, seguro, cuotas restantes
create or replace function public._loan_state(p_actor uuid, p_loan uuid)
returns table (loan_id uuid, rate numeric, outstanding numeric, installment numeric, insurance numeric, remaining integer, next_due date, next_number integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.loans;
  pend integer;
  v_tea numeric;
begin
  select * into l from public.loans where id = p_loan and user_id = p_actor;
  if not found then raise exception 'Préstamo no encontrado' using errcode = 'P0002'; end if;
  loan_id := l.id;
  select d.tea into v_tea from public.loan_bank_details d where d.loan_id = l.id order by d.created_at desc limit 1;
  rate := public._loan_monthly_rate(v_tea, l.interest_rate, l.interest_period::text);
  select count(*), min(due_date), min(installment_number) into pend, next_due, next_number
    from public.loan_installments where loan_installments.loan_id = l.id and status <> 'paid';
  if pend > 0 then
    remaining := pend;
    select coalesce(i.amount, 0) - coalesce(i.insurance_amount, 0), coalesce(i.insurance_amount, 0)
      into installment, insurance
      from public.loan_installments i where i.loan_id = l.id and i.status <> 'paid' order by i.installment_number limit 1;
    -- Capital pendiente: suma del capital de las cuotas que faltan (si el cronograma lo trae)
    select sum(principal_amount) into outstanding from public.loan_installments where loan_installments.loan_id = l.id and status <> 'paid';
    if outstanding is null or outstanding <= 0 then
      outstanding := case when rate > 0 then installment * (1 - power(1 + rate, -remaining)) / rate else installment * remaining end;
    end if;
  else
    remaining := greatest(coalesce(l.installments_total, 0) - coalesce(l.installments_paid, 0), 0);
    installment := coalesce(l.installment_amount, 0);
    insurance := 0;
    outstanding := case when remaining > 0 and rate > 0 then installment * (1 - power(1 + rate, -remaining)) / rate else coalesce(l.balance_remaining, 0) end;
    next_due := l.due_date;
    next_number := coalesce(l.installments_paid, 0) + 1;
  end if;
  return next;
end $$;

-- ------------------------------------------------------------------ simulador (solo lectura)
create or replace function public._loan_simulate(p_actor uuid, p_loan uuid, p_once numeric, p_monthly numeric, p_mode text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s record; base record; res record;
  m text := coalesce(nullif(p_mode, ''), 'plazo');
begin
  if m not in ('plazo', 'cuota') then raise exception 'Modo inválido' using errcode = '22023'; end if;
  select * into s from public._loan_state(p_actor, p_loan);
  select * into base from public._loan_sim(s.outstanding, s.installment, s.rate, s.remaining, 0, 'plazo');
  select * into res from public._loan_sim(s.outstanding - greatest(coalesce(p_once, 0), 0), s.installment, s.rate, s.remaining, greatest(coalesce(p_monthly, 0), 0), m);
  return jsonb_build_object(
    'outstanding', round(s.outstanding, 2), 'installment', round(s.installment + s.insurance, 2), 'insurance', round(s.insurance, 2),
    'monthly_rate', s.rate, 'remaining', s.remaining, 'next_due', s.next_due, 'next_number', s.next_number,
    'base', jsonb_build_object('months', base.months, 'interest', round(base.interest, 2),
      'end_date', (s.next_due + make_interval(months => greatest(base.months - 1, 0)))::date),
    'result', jsonb_build_object('mode', m, 'months', res.months, 'interest', round(res.interest, 2),
      'installment', round(res.first_installment + s.insurance, 2),
      'end_date', (s.next_due + make_interval(months => greatest(res.months - 1, 0)))::date),
    'saved_interest', round(base.interest - res.interest, 2),
    'months_saved', base.months - res.months);
end $$;

-- ------------------------------------------------------------------ rehacer cuotas pendientes
-- Tras un aporte a capital: borra las cuotas pendientes y las vuelve a generar con el nuevo saldo
create or replace function public._loan_rebuild(p_loan uuid, p_balance numeric, p_mode text, p_from date, p_from_number integer, p_rate numeric, p_installment numeric, p_insurance numeric, p_remaining integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  bal numeric := greatest(p_balance, 0);
  c numeric := case when p_mode = 'cuota' then public._loan_annuity(bal, p_rate, p_remaining) else p_installment end;
  k integer := 0; it numeric; cap numeric;
begin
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

-- ------------------------------------------------------------------ aporte a capital
create or replace function public._loan_apply_prepayment(p_actor uuid, p_loan uuid, p_amount numeric, p_mode text, p_date date, p_source text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s record; n integer;
  m text := coalesce(nullif(p_mode, ''), (select prepay_mode from public.loans where id = p_loan), 'plazo');
begin
  if coalesce(p_amount, 0) <= 0 then raise exception 'El aporte debe ser mayor a 0' using errcode = '22023'; end if;
  select * into s from public._loan_state(p_actor, p_loan);
  if s.remaining <= 0 then raise exception 'El préstamo no tiene cuotas pendientes' using errcode = 'P0001'; end if;
  n := public._loan_rebuild(p_loan, s.outstanding - p_amount, m, s.next_due, s.next_number, s.rate, s.installment, s.insurance, s.remaining);
  insert into public.loan_payments (loan_id, amount, payment_date, notes, extra_capital, source)
    values (p_loan, p_amount, coalesce(p_date, current_date), 'Aporte a capital (' || m || ')', p_amount, p_source);
  insert into public.loan_history (loan_id, field_changed, old_value, new_value)
    values (p_loan, 'aporte_capital', s.remaining::text || ' cuotas', n::text || ' cuotas');
  if n = 0 then update public.loans set status = 'paid', updated_at = now() where id = p_loan; end if;
  return jsonb_build_object('mode', m, 'remaining_before', s.remaining, 'remaining', n,
    'installment', (select installment_amount from public.loans where id = p_loan));
end $$;

-- ------------------------------------------------------------------ pagar la siguiente cuota
create or replace function public._loan_pay_installment(p_actor uuid, p_loan uuid, p_amount numeric, p_date date, p_source text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  inst public.loan_installments;
  extra numeric;
  pre jsonb;
  remaining integer;
  before integer;
begin
  perform 1 from public.loans where id = p_loan and user_id = p_actor;
  if not found then raise exception 'Préstamo no encontrado' using errcode = 'P0002'; end if;
  select * into inst from public.loan_installments where loan_id = p_loan and status <> 'paid' order by installment_number limit 1;
  if not found then raise exception 'El préstamo no tiene cuotas pendientes' using errcode = 'P0001'; end if;
  if p_amount < inst.amount - 1 then raise exception 'El monto es menor que la cuota' using errcode = '22023'; end if;
  extra := round(p_amount - inst.amount, 2);
  select count(*) into before from public.loan_installments where loan_id = p_loan and status <> 'paid';
  update public.loan_installments set status = 'paid', paid_at = coalesce(p_date::timestamptz, now()) where id = inst.id;
  update public.loans set installments_paid = coalesce(installments_paid, 0) + 1,
    balance_remaining = greatest(coalesce(balance_remaining, 0) - inst.amount, 0), updated_at = now() where id = p_loan;
  insert into public.loan_payments (loan_id, amount, payment_date, notes, extra_capital, installment_number, source)
    values (p_loan, inst.amount, coalesce(p_date, current_date), 'Cuota ' || inst.installment_number, 0, inst.installment_number, p_source);
  if extra > 1 then
    pre := public._loan_apply_prepayment(p_actor, p_loan, extra, null, p_date, p_source);
  end if;
  select count(*) into remaining from public.loan_installments where loan_id = p_loan and status <> 'paid';
  if remaining = 0 then update public.loans set status = 'paid', updated_at = now() where id = p_loan; end if;
  return jsonb_build_object('installment_number', inst.installment_number, 'installment', inst.amount,
    'extra_capital', greatest(extra, 0), 'remaining', remaining, 'remaining_without_extra', before - 1,
    'mode', coalesce(pre ->> 'mode', 'plazo'), 'new_installment', (select installment_amount from public.loans where id = p_loan),
    'total', (select installments_total from public.loans where id = p_loan));
end $$;

-- ------------------------------------------------------------------ permisos
revoke execute on function public._loan_state(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._loan_simulate(uuid, uuid, numeric, numeric, text) from public, anon, authenticated;
revoke execute on function public._loan_rebuild(uuid, numeric, text, date, integer, numeric, numeric, numeric, integer) from public, anon, authenticated;
revoke execute on function public._loan_apply_prepayment(uuid, uuid, numeric, text, date, text) from public, anon, authenticated;
revoke execute on function public._loan_pay_installment(uuid, uuid, numeric, date, text) from public, anon, authenticated;
grant execute on function public._loan_simulate(uuid, uuid, numeric, numeric, text) to service_role;
grant execute on function public._loan_apply_prepayment(uuid, uuid, numeric, text, date, text) to service_role;
grant execute on function public._loan_pay_installment(uuid, uuid, numeric, date, text) to service_role;

-- Lo que llaman la app y la web (siempre sobre el usuario de la sesión)
create or replace function public.loan_simulate(p_loan uuid, p_once numeric default 0, p_monthly numeric default 0, p_mode text default 'plazo')
returns jsonb language sql stable security definer set search_path = '' as $$
  select public._loan_simulate(auth.uid(), p_loan, p_once, p_monthly, p_mode)
$$;
create or replace function public.loan_apply_prepayment(p_loan uuid, p_amount numeric, p_mode text default null, p_date date default null)
returns jsonb language sql security definer set search_path = '' as $$
  select public._loan_apply_prepayment(auth.uid(), p_loan, p_amount, p_mode, p_date, 'app')
$$;
create or replace function public.loan_pay_installment(p_loan uuid, p_amount numeric, p_date date default null)
returns jsonb language sql security definer set search_path = '' as $$
  select public._loan_pay_installment(auth.uid(), p_loan, p_amount, p_date, 'app')
$$;
revoke execute on function public.loan_simulate(uuid, numeric, numeric, text) from public, anon;
revoke execute on function public.loan_apply_prepayment(uuid, numeric, text, date) from public, anon;
revoke execute on function public.loan_pay_installment(uuid, numeric, date) from public, anon;
grant execute on function public.loan_simulate(uuid, numeric, numeric, text) to authenticated;
grant execute on function public.loan_apply_prepayment(uuid, numeric, text, date) to authenticated;
grant execute on function public.loan_pay_installment(uuid, numeric, date) to authenticated;
