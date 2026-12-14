# Migraciones de Supabase (Finwat)

Hasta el 2026-11-13 el SQL se aplicaba a mano y sin registro. Desde ahora todo cambio de
base de datos pasa por esta carpeta.

## Un solo proyecto

Finwat usa **un único proyecto Supabase**: `tcltpyhxxgmwlhvztuba` (producción). No hay
proyecto de desarrollo (decidido 2026-11-13). Por eso:

- Cada migración se **confirma con el usuario antes de aplicarla**.
- Las migraciones de módulos nuevos son **aditivas**: crean tablas, funciones y policies
  propias y no modifican las existentes (`transactions`, `accounts`, `profiles`…), así que
  el bot y la app actuales no se ven afectados.
- Los tests se ejecutan dentro de `begin … rollback`: crean sus usuarios y datos de prueba
  dentro de la transacción y no dejan nada en la base.
- Nada de seeds persistentes en este proyecto.

## Reglas

- Archivos `NNN_nombre.sql`, numerados y **idempotentes** (`create table if not exists`,
  `create or replace function`, `drop policy if exists` antes de `create policy`,
  `drop trigger if exists` antes de `create trigger`).
- Se aplican **en orden**. Nunca se edita una migración ya aplicada: se agrega otra.
- Montos nuevos en `bigint` (céntimos). Las tablas viejas siguen en `numeric` (soles).

## Estado

| Migración | Qué hace | Aplicada |
|---|---|---|
| `000_baseline.sql` | Copia del esquema existente (2026-11-13). Referencia: **no se aplica**, ya existe. | n/a |
| `001_security_fixes.sql` | Quita policy abierta de `reminders`, INSERT en `profiles`, `search_path`, revoca RPC de triggers | **pendiente de aprobación** (toca objetos existentes) |
| `010_investments_schema.sql` | Inversiones: 7 tablas nuevas, RLS activo, sin escritura directa | aplicada 2026-11-15 |
| `011_investments_audit.sql` | `audit_log` + triggers; DELETE/TRUNCATE bloqueados | aplicada 2026-11-15 |
| `012_investments_engine.sql` | Motor de intereses (fechas ancladas, capital vigente, cuotas, saldo a favor) | aplicada 2026-11-15 |
| `013_investments_rpc.sql` | RPC de escritura/lectura (internas `_inv_*` + wrappers con `auth.uid()`) | aplicada 2026-11-15 |
| `014_investments_rls.sql` | Policies de lectura + `interest_schedules_view` | aplicada 2026-11-15 |
| `015_vouchers_storage.sql` | Bucket privado `investment-vouchers` + policies | aplicada 2026-11-15 |
| `016_account_cards.sql` | Columnas opcionales de tarjeta en `accounts` + RPC `set_default_account` (aditiva) | aplicada 2026-11-16 |
| `017_contribution_return_types.sql` | Aportes con monto fijo o sin interés + `update_contribution` (editar/corregir). Tests: `../tests/017_tests.sql` | aplicada 2026-11-16 |
| `018_commission_loans.sql` | Préstamos al 0 % con comisión (`return_type = comision`, `repayment_date`): una sola cuota por la comisión en la fecha de pago. Tests: `../tests/018_tests.sql` | aplicada 2026-11-17 |
| `019_feedback.sql` | Feedback de usuarios: tabla `feedback` (el usuario inserta y lee solo lo suyo; tú respondes en `admin_reply`), límite anti-spam. Aditiva. Tests: `../tests/019_tests.sql` (11/11 PASS en PGlite) | aplicada 2026-11-24 |
| `020_signup_phone_guard.sql` | El registro falla con mensaje claro si el celular ya está en otra cuenta (antes quedaba sin perfil); normaliza teléfonos a 51XXXXXXXXX. **Toca objetos existentes** (`create_profile_on_signup`, trigger nuevo en `profiles`). Tests: `../tests/020_tests.sql` (7/7 PASS en PGlite) | **pendiente de aprobación** |
| `021_wallet_sources.sql` | Agrega `yape` y `plin` al enum `transaction_source` (logo y filtro por origen). Aditiva. El ajuste de los ya importados va aparte (comentado en el archivo) | **pendiente** |
| `022_delete_account.sql` | Eliminar la cuenta desde la app: `delete_my_account()` (borra finanzas, inversiones propias con su auditoría, perfil y usuario; a líneas ajenas solo les quita el gestor), excepción controlada en `inv_block_delete()` y policy de DELETE de comprobantes para el inversionista. Tests: `../tests/022_tests.sql` | aplicada 2026-12-01 |
| `023_loan_analysis.sql` | Analizar préstamos: columnas opcionales en `loans` (sistema de amortización, origen del cronograma, plan de aporte mensual y avisos) y `loan_payments` (aporte a capital, n.º de cuota, origen); motor en la base `loan_simulate`, `loan_pay_installment`, `loan_apply_prepayment` (internas `_loan_*` para el bot). Aditiva. Tests: `../tests/023_tests.sql` (10/10 PASS en PGlite y en producción) | aplicada 2026-12-03 |
| `024_loan_schedule_engine.sql` | Analizar préstamos sobre el cronograma real: `_loan_project` recorre las cuotas pendientes con la tasa de cada cuota (sin depender de la TEA; respeta gracia, días del mes y seguro), `_loan_simulate` y `_loan_rebuild` la usan (simular = aplicar). Sin cuotas, sigue 023. Tests: `../tests/024_tests.sql` (10/10 PASS en PGlite, y 023 sigue 10/10; verificada en producción con un préstamo real) | aplicada 2026-12-03 |

| `025_credit_cards.sql` | Tarjetas de crédito: día de corte y de pago (día fijo o N días después del corte), TEA y avisos en `accounts`; tipo `transfer` + `to_account_id` y compras en cuotas (`installments`, `installment_tea`) en `transactions`; `sync_account_balance` recalcula origen y destino; validación de transferencias; motor `card_summary` / `card_calendar` / `card_pay` (internas `_card_*` para el bot) y `_card_due_reminders`. **Toca objetos existentes** (`sync_account_balance`, trigger `trigger_sync_balance`, enum `transaction_type`). Tests: `../tests/025_tests.sql` (14/14 PASS en PGlite; 023 y 024 siguen 20/20) | **aplicada 2026-12-13** (verificada por MCP; tests 14/14 PASS en prod) |

**Aplicar 010–015:** pegar `../bundles/fase1_aplicar_010-015.sql` en el SQL Editor (una sola transacción).
**Probar:** pegar `../tests/fase1_tests.sql` (todo con rollback; muestra PASS/FAIL).
El bundle se regenera desde las migraciones; también se verificó en un Postgres local (PGlite) con stubs de `auth`/`storage`: 17/17 tests PASS. En producción (2026-11-15): 17/17 PASS, sin datos residuales.
