// Cálculos de tarjeta de crédito que la app hace sin ir a la base (vista previa del formulario).
// Los números "oficiales" (ciclo, estados de cuenta, cuotas) salen del motor de la migración 025.

/** Tasa mensual equivalente a una TEA en % */
export const monthlyRate = (teaPct: number) => (teaPct > 0 ? Math.pow(1 + teaPct / 100, 1 / 12) - 1 : 0);

/** Cuota fija (sistema francés) y total de intereses de una compra en n cuotas. Igual que _card_installments. */
export const installmentPreview = (amount: number, n: number, teaPct: number) => {
  const i = monthlyRate(teaPct);
  const cuota = i > 0 ? Math.round(((amount * i) / (1 - Math.pow(1 + i, -n))) * 100) / 100 : Math.round((amount / n) * 100) / 100;
  let bal = amount;
  let interest = 0;
  for (let k = 1; k <= n; k++) {
    const it = Math.round(bal * i * 100) / 100;
    const cap = k === n ? bal : Math.min(Math.max(cuota - it, 0), bal);
    bal -= cap;
    interest += it;
  }
  return { cuota, interest: Math.round(interest * 100) / 100 };
};

/** "2027-03-05" → "5 mar" (o "5 mar 2028" si no es este año) */
export const shortDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(`${iso}T12:00:00`);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d
    .toLocaleDateString("es-PE", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })
    .replace(".", "");
};

export const daysLabel = (n: number) => (n === 0 ? "hoy" : n === 1 ? "mañana" : n < 0 ? `hace ${-n} d` : `en ${n} días`);

/** Color de la barra de uso de la línea y una frase corta (informativa) */
export const usageTone = (pct: number) =>
  pct < 30
    ? { bar: "bg-emerald-300", text: "Usas poco de tu línea." }
    : pct < 70
      ? { bar: "bg-amber-300", text: "Usas buena parte de tu línea." }
      : { bar: "bg-red-300", text: "Estás cerca de tu límite." };

// ------------------------------------------------------------------ calendario

export type CardCycle = { start: string | null; close: string; due: string; pending?: number; billed?: number };

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Ciclos conocidos de una tarjeta (corte → pago), del resumen y del calendario del motor.
 * Sirve para responder "si compro este día, ¿cuándo lo pago?" en cualquier día del calendario.
 */
export const cardCycles = (
  s: { last?: { start: string; close: string; due: string; pending: number; billed: number }; current?: { start: string; close: string; due: string; pending: number; billed: number } },
  events: { date: string; kind: "corte" | "pago"; close?: string; pending?: number }[],
): CardCycle[] => {
  const byClose = new Map<string, CardCycle>();
  for (const st of [s.last, s.current]) if (st) byClose.set(st.close, { start: st.start, close: st.close, due: st.due, pending: st.pending, billed: st.billed });
  for (const e of events) {
    if (e.kind === "pago" && e.close && !byClose.has(e.close)) byClose.set(e.close, { start: null, close: e.close, due: e.date, pending: e.pending });
  }
  const list = [...byClose.values()].sort((a, b) => a.close.localeCompare(b.close));
  list.forEach((c, i) => {
    if (!c.start && i > 0) c.start = addDays(list[i - 1].close, 1);
  });
  return list;
};

/** El ciclo en el que cae una compra hecha ese día (el primero cuyo corte es ese día o después) */
export const cycleFor = (day: string, cycles: CardCycle[]) => cycles.find((c) => c.close >= day && (!c.start || c.start <= day)) ?? null;
