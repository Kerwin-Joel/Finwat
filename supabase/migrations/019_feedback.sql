-- =====================================================================================
-- 019 — Feedback de usuarios (aditiva: tabla nueva, no toca nada existente)
-- =====================================================================================
-- Los usuarios envían ideas, problemas o elogios desde la app (web y Android) y ven el
-- estado de lo que enviaron y tu respuesta.
--
-- Qué puede hacer cada quien:
--   · Usuario (authenticated): INSERTAR solo sus propios mensajes y solo las columnas de
--     contenido (no puede poner estado ni respuesta) y LEER solo los suyos. No edita ni borra.
--   · Tú (Table Editor / service role): lees todo y respondes llenando `admin_reply` y
--     cambiando `status`. `replied_at` se pone solo al escribir la respuesta.
-- Límite anti-spam: 5 mensajes cada 10 minutos y 30 por día por usuario.
-- Idempotente: se puede volver a ejecutar sin efectos.
-- =====================================================================================

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null default 'idea' check (kind in ('idea', 'problema', 'elogio', 'otro')),
  rating      smallint check (rating between 1 and 5),
  message     text not null check (char_length(btrim(message)) between 3 and 2000),
  platform    text not null default 'web' check (platform in ('web', 'android', 'ios', 'whatsapp')),
  app_version text check (char_length(app_version) <= 40),
  page        text check (char_length(page) <= 120),
  device      text check (char_length(device) <= 300),
  status      text not null default 'nuevo' check (status in ('nuevo', 'visto', 'en_progreso', 'resuelto', 'descartado')),
  admin_reply text check (char_length(admin_reply) <= 2000),
  replied_at  timestamptz,
  created_at  timestamptz not null default now()
);

comment on table public.feedback is 'Feedback de usuarios desde la app. Responder llenando admin_reply y status.';

create index if not exists feedback_user_created_idx on public.feedback (user_id, created_at desc);
create index if not exists feedback_status_created_idx on public.feedback (status, created_at desc);

-- ------------------------------------------------------------------ permisos por columna
alter table public.feedback enable row level security;

revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (kind, rating, message, platform, app_version, page, device) on public.feedback to authenticated;

drop policy if exists feedback_insert_own on public.feedback;
create policy feedback_insert_own on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists feedback_select_own on public.feedback;
create policy feedback_select_own on public.feedback
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ------------------------------------------------------------------ límite anti-spam
create or replace function public.feedback_rate_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.message := btrim(new.message);
  if (select count(*) from public.feedback f
       where f.user_id = new.user_id and f.created_at > now() - interval '10 minutes') >= 5
     or (select count(*) from public.feedback f
          where f.user_id = new.user_id and f.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Enviaste muchos mensajes seguidos. Intenta de nuevo en unos minutos.'
      using errcode = 'P0001', hint = 'feedback_rate_limit';
  end if;
  return new;
end $$;

revoke all on function public.feedback_rate_limit() from public, anon, authenticated;

drop trigger if exists feedback_rate_limit on public.feedback;
create trigger feedback_rate_limit
  before insert on public.feedback
  for each row execute function public.feedback_rate_limit();

-- ------------------------------------------------------------------ fecha de respuesta
create or replace function public.feedback_set_replied_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.admin_reply is distinct from old.admin_reply then
    new.replied_at := case when nullif(btrim(new.admin_reply), '') is null then null else now() end;
    if new.replied_at is not null and new.status = 'nuevo' then
      new.status := 'visto';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.feedback_set_replied_at() from public, anon, authenticated;

drop trigger if exists feedback_set_replied_at on public.feedback;
create trigger feedback_set_replied_at
  before update on public.feedback
  for each row execute function public.feedback_set_replied_at();
