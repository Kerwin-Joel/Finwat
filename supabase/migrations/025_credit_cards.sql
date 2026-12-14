-- =====================================================================================
-- 025 — Tarjetas de crédito: ciclo de facturación, transferencias y compras en cuotas
-- =====================================================================================
-- Qué agrega (todo opcional: el bot y las apps actuales siguen funcionando igual):
--   · accounts: día de corte y de pago (día fijo del mes o "N días después del corte"),
--     TEA de la tarjeta, avisos de pago.
--   · transactions: tipo 'transfer' (mueve saldo de una cuenta a otra y NO es gasto ni
--     ingreso: pagar la tarjeta desde el banco ya no cuenta doble), to_account_id, y compras
--     en cuotas (installments + installment_tea; 0 o null = sin intereses).
--   · sync_account_balance recalcula TODAS las cuentas tocadas (origen y destino, y la cuenta
--     anterior si se cambió). Antes, mover un movimiento de cuenta dejaba mal el saldo viejo.
--   · Validación: en una transferencia ambas cuentas son del usuario y distintas.
--   · Motor en la base (mismo patrón que préstamos): internas _card_* para el bot
--     (service_role) y wrappers con auth.uid() para la app y la web:
--       card_summary(cuenta)   → ciclo actual, último estado, "si compras hoy pagas el…",
--                                 cuotas vigentes, deuda y línea disponible
--       card_calendar(meses)   → cortes y pagos de todas las tarjetas de crédito
--       card_pay(tarjeta, desde, monto) → transferencia de pago (+ intereses de cuotas del
--                                 estado, una sola vez, como gasto en la tarjeta)
--   · _card_due_reminders(hoy) → tarjetas cuyo pago vence en 3 o 1 días (para el bot).
--
-- Convenciones del ciclo:
--   · Corte el día D: si el mes no tiene D, es el último día del mes (31 → 30 / 28).
--   · Periodo = día siguiente al corte anterior … corte.
--   · Pago "día fijo" = la primera fecha con ese día DESPUÉS del corte (corte 20, pago 5 →
--     el 5 del mes siguiente). Pago "después del corte" = corte + N días.
--   · Una compra en N cuotas: la cuota 1 se factura en el estado del periodo de la compra y
--     las siguientes en los N-1 estados siguientes. Con TEA: cuota fija (francés).
--   · Las fechas son referenciales: el banco puede mover el pago si cae feriado.
--   · Las comparaciones con el valor nuevo del enum usan type::text: 'transfer' no se puede
--     usar como literal del enum en la misma transacción en que se agrega.
--
-- Aditiva e idempotente. Toca objetos existentes: sync_account_balance (misma fórmula para
-- ingresos y gastos + transferencias) y el trigger trigger_sync_balance (se recrea igual).
-- Tests: ../tests/025_tests.sql (begin … rollback).
-- =====================================================================================

-- ------------------------------------------------------------------ esquema
alter type public.transaction_type add value if not exists 'transfer';

alter table public.accounts add column if not exists closing_day        smallint;  -- día de corte 1..31
alter table public.accounts add column if not exists payment_mode       text;      -- fixed_day | after_close
alter table public.accounts add column if not exists payment_day        smallint;  -- día fijo de pago 1..31
alter table public.accounts add column if not exists payment_days_after smallint;  -- días después del corte
alter table public.accounts add column if not exists card_tea           numeric;   -- TEA % de compras en cuotas
alter table public.accounts add column if not exists pay_reminders      boolean not null default true;
alter table public.accounts add column if not exists pay_reminded_on    date;      -- último aviso de pago (bot)

alter table public.transactions add column if not exists to_account_id   uuid references public.accounts(id) on delete set null;
alter table public.transactions add column if not exists installments    smallint;  -- null o 1 = al contado
alter table public.transactions add column if not exists installment_tea numeric;   -- TEA %; null o 0 = sin intereses

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'accounts_closing_day_check') then
    alter table public.accounts add constraint accounts_closing_day_check check (closing_day is null or closing_day between 1 and 31);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accounts_payment_mode_check') then
    alter table public.accounts add constraint accounts_payment_mode_check check (payment_mode is null or payment_mode in ('fixed_day','after_close'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accounts_payment_day_check') then
    alter table public.accounts add constraint accounts_payment_day_check check (payment_day is null or payment_day between 1 and 31);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accounts_payment_days_after_check') then
    alter table public.accounts add constraint accounts_payment_days_after_check check (payment_days_after is null or payment_days_after between 1 and 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'accounts_card_tea_check') then
    alter table public.accounts add constraint accounts_card_tea_check check (card_tea is null or card_tea between 0 and 1000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'transactions_installments_check') then
    alter table public.transactions add constraint transactions_installments_check check (installments is null or installments between 1 and 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'transactions_installment_tea_check') then
    alter table public.transactions add constraint transactions_installment_tea_check check (installment_tea is null or installment_tea between 0 and 1000);
  end if;
end $$;

create index if not exists transactions_to_account_idx on public.transactions (to_account_id) where to_account_id is not null;
create index if not exists transactions_account_date_idx on public.transactions (account_id, transaction_date);

-- ------------------------------------------------------------------ validación de transferencias y cuotas
create or replace function public.validate_transaction_accounts()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.type::text = 'transfer' then
    -- Al crearla (o al volverla transferencia) necesita origen y destino. Si después se borra
    -- una de las cuentas, el FK la deja en null y la transferencia sigue existiendo.
    if (tg_op = 'INSERT' or old.type::text <> 'transfer') and (new.account_id is null or new.to_account_id is null) then
      raise exception 'Una transferencia necesita cuenta de origen y de destino' using errcode = '23514';
    end if;
    if new.account_id = new.to_account_id then
      raise exception 'Elige dos cuentas distintas' using errcode = '23514';
    end if;
    if new.account_id is not null and not exists (select 1 from public.accounts where id = new.account_id and user_id = new.user_id) then
      raise exception 'Cuenta de origen no encontrada' using errcode = '42501';
    end if;
    if new.to_account_id is not null and not exists (select 1 from public.accounts where id = new.to_account_id and user_id = new.user_id) then
      raise exception 'Cuenta de destino no encontrada' using errcode = '42501';
    end if;
    new.installments := null; new.installment_tea := null;
  elsif new.to_account_id is not null then
    raise exception 'Solo las transferencias tienen cuenta de destino' using errcode = '23514';
  end if;
  if new.type::text <> 'expense' then
    new.installments := null; new.installment_tea := null;
  elsif coalesce(new.installments, 1) <= 1 then
    new.installments := null; new.installment_tea := null;
  end if;
  return new;
end $$;

drop trigger if exists validate_transaction_accounts on public.transactions;
create trigger validate_transaction_accounts
  before insert or update of type, account_id, to_account_id, user_id, installments, installment_tea on public.transactions
  for each row execute function public.validate_transaction_accounts();

-- ------------------------------------------------------------------ saldos (origen y destino)
create or replace function public._recalc_account_balance(p_account uuid)
returns void language sql security definer set search_path = '' as $$
  update public.accounts a set balance = coalesce((
      select sum(case when t.account_id = p_account and t.type::text = 'income'   then t.amount
                      when t.account_id = p_account and t.type::text = 'expense'  then -t.amount
                      when t.account_id = p_account and t.type::text = 'transfer' then -t.amount
                      when t.to_account_id = p_account and t.type::text = 'transfer' then t.amount
                      else 0 end)
        from public.transactions t
       where (t.account_id = p_account or t.to_account_id = p_account) and t.status = 'completed'), 0),
    updated_at = now()
  where a.id = p_account
$$;

create or replace function public.sync_account_balance()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in
    select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.account_id end,
      case when tg_op <> 'INSERT' then old.to_account_id end,
      case when tg_op <> 'DELETE' then new.account_id end,
      case when tg_op <> 'DELETE' then new.to_account_id end]) x
    where x is not null
  loop
    perform public._recalc_account_balance(v);
  end loop;
  return coalesce(new, old);
end $$;

drop trigger if exists trigger_sync_balance on public.transactions;
create trigger trigger_sync_balance
  after insert or update or delete on public.transactions
  for each row execute function public.sync_account_balance();

-- ------------------------------------------------------------------ fechas del ciclo
-- Día p_day del mes de p_month (si el mes es más corto, su último día)
create or replace function public._card_day_in_month(p_day integer, p_month date)
returns date language sql immutable set search_path = '' as $$
  select make_date(extract(year from p_month)::int, extract(month from p_month)::int,
    least(greatest(p_day, 1), extract(day from (date_trunc('month', p_month) + interval '1 month - 1 day'))::int))
$$;

-- Corte del periodo al que pertenece p_date
create or replace function public._card_close_for(p_closing integer, p_date date)
returns date language sql immutable set search_path = '' as $$
  select case when p_date <= public._card_day_in_month(p_closing, p_date) then public._card_day_in_month(p_closing, p_date)
              else public._card_day_in_month(p_closing, (date_trunc('month', p_date) + interval '1 month')::date) end
$$;

-- Corte desplazado p_k meses (p_k negativo = hacia atrás)
create or replace function public._card_close_shift(p_closing integer, p_close date, p_k integer)
returns date language sql immutable set search_path = '' as $$
  select public._card_day_in_month(p_closing, (date_trunc('month', p_close) + make_interval(months => p_k))::date)
$$;

-- Fecha de pago del estado que cierra en p_close
create or replace function public._card_due_for(p_mode text, p_pay_day integer, p_after integer, p_close date)
returns date language sql immutable set search_path = '' as $$
  select case
    when p_mode = 'after_close' then p_close + coalesce(p_after, 20)
    when public._card_day_in_month(coalesce(p_pay_day, 5), p_close) > p_close then public._card_day_in_month(coalesce(p_pay_day, 5), p_close)
    else public._card_day_in_month(coalesce(p_pay_day, 5), (date_trunc('month', p_close) + interval '1 month')::date)
  end
$$;

-- ------------------------------------------------------------------ cuotas
create or replace function public._card_installments(p_account uuid)
returns table (transaction_id uuid, description text, purchase_date date, purchase_amount numeric,
               k integer, n integer, close_date date, due_date date, principal numeric, interest numeric, amount numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  a record; t record;
  i numeric; cuota numeric; bal numeric; c1 date; it numeric; cap numeric;
begin
  select * into a from public.accounts where id = p_account;
  if not found or a.closing_day is null then return; end if;
  for t in
    select x.* from public.transactions x
     where x.account_id = p_account and x.type::text = 'expense' and x.status = 'completed' and coalesce(x.installments, 1) > 1
     order by x.transaction_date, x.created_at
  loop
    n := t.installments;
    i := case when coalesce(t.installment_tea, 0) > 0 then power(1 + t.installment_tea / 100.0, 1.0 / 12) - 1 else 0 end;
    cuota := case when i > 0 then round(t.amount * i / (1 - power(1 + i, -n)), 2) else round(t.amount / n, 2) end;
    bal := t.amount;
    c1 := public._card_close_for(a.closing_day, t.transaction_date);
    for kk in 1..n loop
      it := round(bal * i, 2);
      cap := case when kk = n then bal else least(greatest(cuota - it, 0), bal) end;
      bal := bal - cap;
      transaction_id := t.id; description := t.description; purchase_date := t.transaction_date; purchase_amount := t.amount;
      k := kk;
      close_date := public._card_close_shift(a.closing_day, c1, kk - 1);
      due_date := public._card_due_for(a.payment_mode, a.payment_day, a.payment_days_after, close_date);
      principal := cap; interest := it; amount := cap + it;
      return next;
    end loop;
  end loop;
end $$;

-- ------------------------------------------------------------------ un estado de cuenta (cierra en p_close)
create or replace function public._card_statement(p_account uuid, p_close date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  s date; nxt date; due date;
  v_contado numeric; v_cuotas numeric; v_interest numeric; v_abonos numeric; v_paid numeric; v_billed numeric;
begin
  select * into a from public.accounts where id = p_account;
  s := public._card_close_shift(a.closing_day, p_close, -1) + 1;
  nxt := public._card_close_shift(a.closing_day, p_close, 1);
  due := public._card_due_for(a.payment_mode, a.payment_day, a.payment_days_after, p_close);

  select coalesce(sum(amount), 0) into v_contado from public.transactions
   where account_id = p_account and type::text = 'expense' and status = 'completed'
     and coalesce(installments, 1) <= 1 and transaction_date between s and p_close
     and not coalesce(source_metadata ? 'card_interest', false);
  select coalesce(sum(i.amount), 0), coalesce(sum(i.interest), 0) into v_cuotas, v_interest
    from public._card_installments(p_account) i where i.close_date = p_close;
  select coalesce(sum(amount), 0) into v_abonos from public.transactions
   where account_id = p_account and type::text = 'income' and status = 'completed' and transaction_date between s and p_close;
  -- Pagos de este estado: transferencias a la tarjeta después del corte y hasta el corte siguiente
  select coalesce(sum(amount), 0) into v_paid from public.transactions
   where to_account_id = p_account and type::text = 'transfer' and status = 'completed'
     and transaction_date > p_close and transaction_date <= nxt;

  v_billed := greatest(v_contado + v_cuotas - v_abonos, 0);
  return jsonb_build_object(
    'start', s, 'close', p_close, 'due', due,
    'purchases', round(v_contado, 2), 'installments', round(v_cuotas, 2), 'installments_interest', round(v_interest, 2),
    'credits', round(v_abonos, 2), 'billed', round(v_billed, 2), 'paid', round(v_paid, 2),
    'pending', round(greatest(v_billed - v_paid, 0), 2));
end $$;

-- ------------------------------------------------------------------ resumen de una tarjeta
create or replace function public._card_summary(p_actor uuid, p_account uuid, p_ref date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  cur_close date; cur_start date; last_close date;
  cur jsonb; lst jsonb;
  v_debt numeric; v_avail numeric;
  buy_due date; buy_days integer; max_days integer; ratio numeric; lvl text;
  best_day date; best_due date;
  v_inst jsonb;
begin
  select * into a from public.accounts where id = p_account and user_id = p_actor;
  if not found then raise exception 'Tarjeta no encontrada' using errcode = 'P0002'; end if;

  v_debt := greatest(-coalesce(a.balance, 0), 0);
  v_avail := case when a.credit_limit is not null then a.credit_limit - v_debt end;

  if a.closing_day is null then
    return jsonb_build_object('account_id', a.id, 'name', a.name, 'configured', false,
      'credit_limit', a.credit_limit, 'debt', round(v_debt, 2), 'available', round(v_avail, 2));
  end if;

  cur_close := public._card_close_for(a.closing_day, p_ref);
  cur_start := public._card_close_shift(a.closing_day, cur_close, -1) + 1;
  last_close := cur_start - 1;
  cur := public._card_statement(p_account, cur_close);
  lst := public._card_statement(p_account, last_close);

  -- Si compras hoy: se factura en el estado actual y se paga en su fecha de pago
  buy_due := (cur ->> 'due')::date;
  buy_days := buy_due - p_ref;
  max_days := buy_due - cur_start;
  ratio := case when max_days > 0 then buy_days::numeric / max_days else 0 end;
  lvl := case when ratio >= 0.66 then 'verde' when ratio >= 0.33 then 'ambar' else 'rojo' end;
  best_day := cur_close + 1;
  best_due := public._card_due_for(a.payment_mode, a.payment_day, a.payment_days_after, public._card_close_shift(a.closing_day, cur_close, 1));

  -- Compras en cuotas con cuotas por facturar (desde el estado actual)
  select coalesce(jsonb_agg(x order by x.purchase_date), '[]'::jsonb) into v_inst from (
    select i.transaction_id, max(i.description) as description, max(i.purchase_date) as purchase_date,
           max(i.purchase_amount) as amount, max(i.n) as installments,
           count(*) filter (where i.close_date < cur_close) as billed,
           (array_agg(i.amount order by i.k) filter (where i.close_date >= cur_close))[1] as next_amount,
           min(i.due_date) filter (where i.close_date >= cur_close) as next_due,
           round(sum(i.amount) filter (where i.close_date >= cur_close), 2) as remaining,
           round(sum(i.interest), 2) as total_interest
      from public._card_installments(p_account) i
     group by i.transaction_id
    having max(i.close_date) >= cur_close) x;

  return jsonb_build_object(
    'account_id', a.id, 'name', a.name, 'configured', true,
    'closing_day', a.closing_day, 'payment_mode', coalesce(a.payment_mode, 'fixed_day'),
    'payment_day', a.payment_day, 'payment_days_after', a.payment_days_after, 'card_tea', a.card_tea,
    'credit_limit', a.credit_limit, 'debt', round(v_debt, 2), 'available', round(v_avail, 2),
    'today', p_ref,
    'current', cur || jsonb_build_object('days_to_close', cur_close - p_ref),
    'last', lst || jsonb_build_object('days_to_due', (lst ->> 'due')::date - p_ref,
       'status', case when (lst ->> 'pending')::numeric <= 0 then 'pagado'
                      when p_ref > (lst ->> 'due')::date then 'vencido' else 'pendiente' end),
    'buy_today', jsonb_build_object('due', buy_due, 'days', buy_days, 'max_days', max_days, 'level', lvl,
       'best_day', best_day, 'best_due', best_due, 'best_days', best_due - best_day),
    'installment_purchases', v_inst);
end $$;

-- ------------------------------------------------------------------ calendario de cortes y pagos
create or replace function public._card_calendar(p_actor uuid, p_from date, p_months integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a record; c date; due date; st jsonb;
  v_to date := (p_from + make_interval(months => greatest(least(coalesce(p_months, 3), 12), 1)))::date;
  ev jsonb := '[]'::jsonb;
begin
  for a in
    select * from public.accounts
     where user_id = p_actor and is_active is not false and closing_day is not null
       and (card_kind = 'credito' or (card_kind is null and type::text = 'card'))
  loop
    -- desde el corte anterior a p_from (su pago puede caer dentro del rango)
    c := public._card_close_shift(a.closing_day, public._card_close_for(a.closing_day, p_from), -1);
    while c < v_to loop
      due := public._card_due_for(a.payment_mode, a.payment_day, a.payment_days_after, c);
      if c >= p_from then
        ev := ev || jsonb_build_object('date', c, 'kind', 'corte', 'account_id', a.id, 'name', a.name, 'last4', a.last4);
      end if;
      if due >= p_from and due < v_to then
        st := public._card_statement(a.id, c);
        ev := ev || jsonb_build_object('date', due, 'kind', 'pago', 'account_id', a.id, 'name', a.name, 'last4', a.last4,
          'close', c, 'amount', st -> 'billed', 'pending', st -> 'pending');
      end if;
      c := public._card_close_shift(a.closing_day, c, 1);
    end loop;
  end loop;
  return coalesce((select jsonb_agg(e order by (e ->> 'date')::date, e ->> 'kind') from jsonb_array_elements(ev) e), '[]'::jsonb);
end $$;

-- ------------------------------------------------------------------ pagar la tarjeta
-- Transferencia desde p_from a la tarjeta. Si el estado que se está pagando tiene intereses de
-- cuotas y aún no se registraron, se agregan una sola vez como gasto en la tarjeta (así la
-- deuda de la tarjeta cuadra con lo que cobra el banco).
create or replace function public._card_pay(p_actor uuid, p_card uuid, p_from uuid, p_amount numeric, p_date date, p_source text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  card record; src record;
  last_close date; v_interest numeric; v_int_id uuid; v_tx uuid;
begin
  if coalesce(p_amount, 0) <= 0 then raise exception 'El monto debe ser mayor a 0' using errcode = '22023'; end if;
  select * into card from public.accounts where id = p_card and user_id = p_actor;
  if not found then raise exception 'Tarjeta no encontrada' using errcode = 'P0002'; end if;
  select * into src from public.accounts where id = p_from and user_id = p_actor;
  if not found then raise exception 'Cuenta de origen no encontrada' using errcode = 'P0002'; end if;
  if p_card = p_from then raise exception 'Elige dos cuentas distintas' using errcode = '22023'; end if;

  if card.closing_day is not null then
    last_close := public._card_close_shift(card.closing_day, public._card_close_for(card.closing_day, p_date), -1);
    select coalesce(sum(i.interest), 0) into v_interest from public._card_installments(p_card) i where i.close_date = last_close;
    if v_interest > 0 and not exists (
      select 1 from public.transactions where account_id = p_card and source_metadata ->> 'card_interest' = last_close::text) then
      insert into public.transactions (user_id, account_id, type, amount, currency, category, description, transaction_date, source, source_metadata, status)
        values (p_actor, p_card, 'expense', round(v_interest, 2), coalesce(card.currency, 'PEN'), 'OTROS',
                'Intereses de cuotas · ' || card.name, p_date, p_source::public.transaction_source,
                jsonb_build_object('card_interest', last_close), 'completed')
        returning id into v_int_id;
    end if;
  end if;

  insert into public.transactions (user_id, account_id, to_account_id, type, amount, currency, category, description, transaction_date, source, source_metadata, status)
    values (p_actor, p_from, p_card, 'transfer'::text::public.transaction_type, round(p_amount, 2), coalesce(src.currency, 'PEN'), 'OTROS',
            'Pago de tarjeta · ' || card.name, p_date, p_source::public.transaction_source,
            jsonb_build_object('card_payment', true), 'completed')
    returning id into v_tx;

  return jsonb_build_object('transfer_id', v_tx, 'interest_id', v_int_id, 'interest', coalesce(v_interest, 0),
    'summary', public._card_summary(p_actor, p_card, p_date));
end $$;

-- ------------------------------------------------------------------ avisos de pago (bot)
-- Tarjetas con pago pendiente que vence en 3 o 1 días (o hoy), sin aviso enviado hoy.
create or replace function public._card_due_reminders(p_today date)
returns table (user_id uuid, account_id uuid, name text, last4 text, due date, days integer, pending numeric, billed numeric)
language plpgsql stable security definer set search_path = '' as $$
declare a record; c date; st jsonb; d date;
begin
  for a in
    select * from public.accounts
     where closing_day is not null and pay_reminders and is_active is not false
       and (card_kind = 'credito' or (card_kind is null and type::text = 'card'))
       and (pay_reminded_on is null or pay_reminded_on < p_today)
  loop
    -- el estado vigente es el del último corte antes de hoy
    c := public._card_close_shift(a.closing_day, public._card_close_for(a.closing_day, p_today), -1);
    if c = p_today then c := public._card_close_shift(a.closing_day, c, -1); end if;
    d := public._card_due_for(a.payment_mode, a.payment_day, a.payment_days_after, c);
    if d - p_today in (3, 1, 0) then
      st := public._card_statement(a.id, c);
      if (st ->> 'pending')::numeric > 0 then
        user_id := a.user_id; account_id := a.id; name := a.name; last4 := a.last4;
        due := d; days := d - p_today; pending := (st ->> 'pending')::numeric; billed := (st ->> 'billed')::numeric;
        return next;
      end if;
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------------ wrappers para la app y la web
create or replace function public._lima_today()
returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Lima')::date $$;

create or replace function public.card_summary(p_account uuid, p_ref date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión' using errcode = '42501'; end if;
  return public._card_summary(auth.uid(), p_account, coalesce(p_ref, public._lima_today()));
end $$;

create or replace function public.card_calendar(p_months integer default 3)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión' using errcode = '42501'; end if;
  return public._card_calendar(auth.uid(), date_trunc('month', public._lima_today())::date, p_months);
end $$;

create or replace function public.card_pay(p_card uuid, p_from uuid, p_amount numeric, p_date date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Necesitas iniciar sesión' using errcode = '42501'; end if;
  return public._card_pay(auth.uid(), p_card, p_from, p_amount, coalesce(p_date, public._lima_today()), 'app');
end $$;

-- ------------------------------------------------------------------ permisos
revoke execute on function public._recalc_account_balance(uuid) from public, anon, authenticated;
revoke execute on function public._card_installments(uuid) from public, anon, authenticated;
revoke execute on function public._card_statement(uuid, date) from public, anon, authenticated;
revoke execute on function public._card_summary(uuid, uuid, date) from public, anon, authenticated;
revoke execute on function public._card_calendar(uuid, date, integer) from public, anon, authenticated;
revoke execute on function public._card_pay(uuid, uuid, uuid, numeric, date, text) from public, anon, authenticated;
revoke execute on function public._card_due_reminders(date) from public, anon, authenticated;
grant execute on function public._card_summary(uuid, uuid, date) to service_role;
grant execute on function public._card_calendar(uuid, date, integer) to service_role;
grant execute on function public._card_pay(uuid, uuid, uuid, numeric, date, text) to service_role;
grant execute on function public._card_due_reminders(date) to service_role;
revoke execute on function public.card_summary(uuid, date) from public, anon;
revoke execute on function public.card_calendar(integer) from public, anon;
revoke execute on function public.card_pay(uuid, uuid, numeric, date) from public, anon;
grant execute on function public.card_summary(uuid, date) to authenticated;
grant execute on function public.card_calendar(integer) to authenticated;
grant execute on function public.card_pay(uuid, uuid, numeric, date) to authenticated;
