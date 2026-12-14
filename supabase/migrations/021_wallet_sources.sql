-- =====================================================================================
-- 021 — Orígenes "yape" y "plin" para los movimientos (aditiva)
-- =====================================================================================
-- La app de Android detecta Yapes desde las notificaciones (y pronto Plin). Hasta ahora se
-- guardaban con source = 'import'; con estos valores la app y la web muestran su logo y se
-- pueden filtrar por origen (WhatsApp · Yape · Plin · App).
--
-- Solo agrega valores al enum: no cambia ni borra nada. Idempotente.
-- Nota: Postgres no deja usar un valor nuevo de enum en la misma transacción en que se crea;
-- por eso el ajuste de los movimientos ya importados va en un paso aparte (abajo, opcional).
-- =====================================================================================

alter type public.transaction_source add value if not exists 'yape';
alter type public.transaction_source add value if not exists 'plin';

-- ------------------------------------------------------------------ paso 2 (opcional)
-- Ejecutar DESPUÉS, en otra consulta: marca como Yape los que ya se registraron como 'import'.
-- update public.transactions set source = 'yape'
--  where source = 'import' and description like 'Yape %';
