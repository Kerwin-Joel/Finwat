import type { InterestSchedule, LineSummary } from "@/types/investment";
import { limaDate } from "./investmentCalc";

// Rendimiento mes a mes de las inversiones con gestores.
// Cuenta lo cobrado en el MES EN QUE TE PAGARON (fecha de cada imputación del pago a la cuota);
// lo que se cubrió con saldo a favor va a la fecha en que la cuota quedó pagada. Así la suma de
// todos los meses es igual al "Rendimiento" total (sum(amount_paid_cents) de las cuotas).
// El capital del mes de un gestor = capital base de sus cuotas que vencen ese mes.

export type ScheduleAllocation = { schedule_id: string; amount_cents: number; effective_date: string };

export type LineMonth = {
  line: LineSummary;
  collected: number;
  expected: number;
  capital: number;
  /** cobrado ÷ capital del mes (0.021 = 2.1 %); null si ese mes no tenía capital con cuota */
  pct: number | null;
  /** lo que aún se debe de las cuotas de ese mes ya vencidas */
  owed: number;
  /** cuotas de ese mes que aún no vencen y faltan cobrar */
  upcoming: number;
  late: number;
  dues: number;
  /** cobrado este mes de cuotas de meses anteriores (pagos atrasados) */
  catchUp: number;
};

export type MonthReturns = { month: string; collected: number; expected: number; capital: number; pct: number | null; lines: LineMonth[] };

export const monthKey = (d: string) => d.slice(0, 7);

const toDate = (v: string) => (v.length <= 10 ? v : limaDate(v));

export const shiftMonth = (month: string, k: number) => {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};

/** Cuánto se cobró de cada cuota en cada mes: Map<scheduleId, Map<YYYY-MM, céntimos>> */
const collectedBySchedule = (schedules: InterestSchedule[], allocations: ScheduleAllocation[]) => {
  const out = new Map<string, Map<string, number>>();
  const add = (id: string, month: string, cents: number) => {
    if (cents <= 0) return;
    const m = out.get(id) ?? new Map<string, number>();
    m.set(month, (m.get(month) ?? 0) + cents);
    out.set(id, m);
  };
  const allocated = new Map<string, number>();
  const byId = new Map(schedules.map((s) => [s.id, s]));
  for (const a of allocations) {
    const s = byId.get(a.schedule_id);
    if (!s) continue;
    // nunca más de lo que la cuota tiene pagado (p. ej. si se anuló parte)
    const room = s.amount_paid_cents - (allocated.get(s.id) ?? 0);
    const cents = Math.min(a.amount_cents, room);
    allocated.set(s.id, (allocated.get(s.id) ?? 0) + Math.max(cents, 0));
    add(s.id, monthKey(a.effective_date), cents);
  }
  for (const s of schedules) {
    const rest = s.amount_paid_cents - (allocated.get(s.id) ?? 0);
    if (rest > 0) add(s.id, monthKey(toDate(s.paid_at ?? s.due_date)), rest);
  }
  return out;
};

export const monthlyReturns = (
  schedules: InterestSchedule[],
  allocations: ScheduleAllocation[],
  lines: LineSummary[],
  today: string,
) => {
  const ids = new Set(lines.map((l) => l.line_id));
  const scheds = schedules.filter((s) => ids.has(s.line_id) && s.status !== "anulada");
  const bySchedule = collectedBySchedule(scheds, allocations);
  const current = monthKey(today);

  // Primer mes con datos (cuota o cobro) hasta el mes actual
  let first = current;
  for (const s of scheds) if (monthKey(s.due_date) < first) first = monthKey(s.due_date);
  for (const m of bySchedule.values()) for (const k of m.keys()) if (k < first) first = k;

  const lineById = new Map(lines.map((l) => [l.line_id, l]));
  const forMonth = (month: string): MonthReturns => {
    const acc = new Map<string, LineMonth>();
    const row = (lineId: string) => {
      let r = acc.get(lineId);
      if (!r) {
        r = { line: lineById.get(lineId)!, collected: 0, expected: 0, capital: 0, pct: null, owed: 0, upcoming: 0, late: 0, dues: 0, catchUp: 0 };
        acc.set(lineId, r);
      }
      return r;
    };
    for (const s of scheds) {
      const got = bySchedule.get(s.id)?.get(month) ?? 0;
      if (got > 0) {
        const r = row(s.line_id);
        r.collected += got;
        if (monthKey(s.due_date) < month) r.catchUp += got;
      }
      if (monthKey(s.due_date) !== month) continue;
      const r = row(s.line_id);
      r.dues += 1;
      r.expected += s.amount_due_cents - s.amount_waived_cents;
      r.capital += s.base_capital_cents;
      const open = (s.status === "programada" || s.status === "parcial") && s.outstanding_cents > 0;
      if (open && s.display_status === "vencida") r.owed += s.outstanding_cents;
      else if (open) r.upcoming += s.outstanding_cents;
      const grace = r.line.payment_grace_days ?? 0;
      if (s.paid_at && !open) {
        const due = new Date(`${s.due_date}T12:00:00Z`);
        due.setUTCDate(due.getUTCDate() + grace);
        if (toDate(s.paid_at) > due.toISOString().slice(0, 10)) r.late += 1;
      }
    }
    const rows = [...acc.values()].map((r) => ({ ...r, pct: r.capital > 0 ? r.collected / r.capital : null }));
    // Ranking: primero por % sobre su capital; sin capital ese mes, por lo cobrado
    rows.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.collected - a.collected);
    const collected = rows.reduce((t, r) => t + r.collected, 0);
    const capital = rows.reduce((t, r) => t + r.capital, 0);
    return {
      month,
      collected,
      expected: rows.reduce((t, r) => t + r.expected, 0),
      capital,
      pct: capital > 0 ? collected / capital : null,
      lines: rows,
    };
  };

  const months: string[] = [];
  for (let m = first; m <= current; m = shiftMonth(m, 1)) months.push(m);
  const all = new Map(months.map((m) => [m, forMonth(m)]));
  const get = (m: string) => all.get(m) ?? forMonth(m);

  /** Últimos `n` meses que terminan en `month` (para el gráfico) */
  const window = (month: string, n = 6) => Array.from({ length: n }, (_, i) => get(shiftMonth(month, i - n + 1)));
  /** Lo cobrado en el año de `month`, de enero hasta ese mes */
  const yearToDate = (month: string) => {
    const y = month.slice(0, 4);
    let t = 0;
    for (const [m, r] of all) if (m.startsWith(y) && m <= month) t += r.collected;
    return t;
  };
  /** Promedio de lo cobrado en los meses del gráfico que tenían cuotas o cobros */
  const average = (month: string, n = 6) => {
    const active = window(month, n).filter((r) => r.collected > 0 || r.expected > 0);
    return active.length ? Math.round(active.reduce((t, r) => t + r.collected, 0) / active.length) : 0;
  };
  return { months, get, window, yearToDate, average };
};

/** 0.0213 → "2.1 %" */
export const pctLabel = (p: number | null) => (p == null ? "—" : `${(p * 100).toFixed(1)} %`);
