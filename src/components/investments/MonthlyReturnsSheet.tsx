import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cachedValue, peekValue } from "@/lib/dataCache";
import { investmentService } from "@/api/investmentService";
import { formatCents } from "@/utils/money";
import { formatDay } from "@/utils/investmentDates";
import { monthKey, monthlyReturns, pctLabel, shiftMonth, type LineMonth } from "@/utils/investmentReturns";
import type { InvestmentCurrency, LineSummary } from "@/types/investment";
import BottomSheet from "./BottomSheet";
import WaveLoader from "./WaveLoader";
import { EASE_OUT } from "@/lib/motion";

// Rendimiento mes a mes: lo cobrado en el mes (por fecha de pago), frente a lo esperado y al
// capital; gráfico de los últimos 6 meses y ranking de gestores por % sobre su capital.

type Portfolio = Awaited<ReturnType<typeof investmentService.getPortfolioSchedules>>;

const monthTitle = (m: string) => {
  const t = formatDay(`${m}-01`, "MMMM yyyy");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const status = (r: LineMonth, currency: InvestmentCurrency) => {
  const late = r.catchUp > 0 ? `incluye ${formatCents(r.catchUp, currency)} atrasado` : null;
  if (r.owed > 0) return { text: `debe ${formatCents(r.owed, currency)}${late ? ` · ${late}` : ""}`, warn: true };
  if (late) return { text: late, warn: false };
  if (r.late > 0) return { text: `${r.late} cuota${r.late === 1 ? "" : "s"} tarde`, warn: false };
  if (r.upcoming > 0) return { text: `por cobrar ${formatCents(r.upcoming, currency)}`, warn: false };
  if (r.dues > 0) return { text: "al día", warn: false };
  return { text: "pago de otro mes", warn: false };
};

const MonthlyReturnsSheet = ({
  open,
  onOpenChange,
  lines,
  currency,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lines: LineSummary[];
  currency: InvestmentCurrency;
  today: string;
}) => {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [data, setData] = useState<Portfolio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [month, setMonth] = useState(monthKey(today));

  const currencyLines = useMemo(() => lines.filter((l) => l.currency === currency), [lines, currency]);
  const lineIds = useMemo(() => currencyLines.map((l) => l.line_id), [currencyLines]);

  const load = async () => {
    // Mismo caché que el detalle de los indicadores (vence al refrescar el resumen)
    const key = `inv/kpi/${[...lineIds].sort().join(",")}`;
    const hit = peekValue<Portfolio>(key);
    if (hit?.allocations) setData(hit);
    else setLoading(true);
    setError(null);
    try {
      const [r] = await Promise.all([
        cachedValue(key, () => investmentService.getPortfolioSchedules(lineIds)),
        hit?.allocations ? null : new Promise((res) => setTimeout(res, 600)),
      ]);
      const p = r as Portfolio;
      // Un caché viejo (sin fechas de pago) se vuelve a pedir
      setData(p.allocations ? p : await investmentService.getPortfolioSchedules(lineIds));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setMonth(monthKey(today));
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lineIds.join(",")]);

  const calc = useMemo(
    () => (data ? monthlyReturns(data.schedules, data.allocations, currencyLines, today) : null),
    [data, currencyLines, today],
  );
  const first = calc?.months[0] ?? monthKey(today);
  const last = monthKey(today);
  const cur = calc?.get(month);
  const bars = calc?.window(month) ?? [];
  const max = Math.max(1, ...bars.map((b) => b.collected));
  const isThisYear = month.slice(0, 4) === last.slice(0, 4);
  const ranked = cur?.lines.filter((r) => r.collected > 0 || r.dues > 0) ?? [];
  const best = ranked.length > 1 && (ranked[0].pct ?? 0) > 0 ? ranked[0].line.line_id : null;

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Rendimiento" description="Lo que cobraste mes a mes en intereses y comisiones">
      {loading ? (
        <WaveLoader label="Calculando tu rendimiento" steps={["Revisando tus gestores", "Sumando cada mes"]} height={140} />
      ) : error ? (
        <div className="space-y-3 rounded-2xl border border-orange-500/40 bg-orange-500/10 p-4 text-sm text-orange-700 dark:text-orange-300" role="alert">
          <p>{error}</p>
          <Button variant="outline" className="h-11 gap-1" onClick={load}>
            <RefreshCcw className="h-4 w-4" /> Reintentar
          </Button>
        </div>
      ) : !cur ? null : (
        <div className="space-y-5">
          <div className="flex items-center justify-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-full"
              disabled={month <= first}
              onClick={() => setMonth(shiftMonth(month, -1))}
              aria-label="Mes anterior"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <p className="min-w-[150px] text-center text-[15px] font-semibold" aria-live="polite">
              {monthTitle(month)}
            </p>
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-full"
              disabled={month >= last}
              onClick={() => setMonth(shiftMonth(month, 1))}
              aria-label="Mes siguiente"
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          </div>

          <div className="text-center">
            <p className="text-[12px] text-muted-foreground">Cobrado en el mes</p>
            <p className={`num mt-0.5 text-[30px] font-semibold tracking-[-0.03em] ${cur.collected > 0 ? "text-positive" : ""}`}>
              {formatCents(cur.collected, currency)}
            </p>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              {cur.expected > 0
                ? `${Math.round((cur.collected / cur.expected) * 100)} % de lo esperado (${formatCents(cur.expected, currency)})`
                : "Sin cuotas que vencieran este mes"}
              {cur.pct != null ? ` · ${pctLabel(cur.pct)} sobre tu capital` : ""}
            </p>
          </div>

          {/* Últimos 6 meses: tocar una barra cambia de mes */}
          <div>
            <div className="flex h-28 items-end gap-2 px-1" role="group" aria-label="Cobrado en los últimos 6 meses">
              {bars.map((b, i) => {
                const disabled = b.month < first || b.month > last;
                const selected = b.month === month;
                return (
                  <button
                    key={b.month}
                    type="button"
                    disabled={disabled}
                    onClick={() => setMonth(b.month)}
                    className="group flex h-full flex-1 items-end focus:outline-none"
                    aria-label={`${monthTitle(b.month)}: ${formatCents(b.collected, currency)}`}
                    aria-pressed={selected}
                  >
                    <motion.span
                      className={`block w-full rounded-t-md ${selected ? "bg-positive" : "bg-muted-foreground/25 group-hover:bg-muted-foreground/40"} group-focus-visible:ring-2 group-focus-visible:ring-ring`}
                      initial={reduce ? false : { height: 0 }}
                      animate={{ height: `${Math.max(b.collected > 0 ? 4 : 2, (b.collected / max) * 100)}%` }}
                      transition={{ duration: 0.5, delay: reduce ? 0 : i * 0.04, ease: EASE_OUT }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex gap-2 px-1">
              {bars.map((b) => (
                <span key={b.month} className={`flex-1 text-center text-[11px] ${b.month === month ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                  {formatDay(`${b.month}-01`, "MMM").replace(".", "")}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-muted/60 px-3.5 py-3">
              <p className="text-[11.5px] text-muted-foreground">{isThisYear && month === last ? "En lo que va del año" : `Enero a ${formatDay(`${month}-01`, "MMMM")}`}</p>
              <p className="num mt-0.5 text-[16px] font-semibold">{formatCents(calc!.yearToDate(month), currency)}</p>
            </div>
            <div className="rounded-2xl bg-muted/60 px-3.5 py-3">
              <p className="text-[11.5px] text-muted-foreground">Promedio mensual (6 meses)</p>
              <p className="num mt-0.5 text-[16px] font-semibold">{formatCents(calc!.average(month), currency)}</p>
            </div>
          </div>

          <section aria-label="Ranking de gestores del mes">
            <p className="mb-2 text-[14px] font-semibold">Quién rindió más en {formatDay(`${month}-01`, "MMMM")}</p>
            {ranked.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Ningún gestor tuvo cuotas ni pagos este mes.</p>
            ) : (
              <ul className="surface divide-y divide-border/60 overflow-hidden">
                {ranked.map((r, i) => {
                  const st = status(r, currency);
                  return (
                    <li key={r.line.line_id}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        onClick={() => {
                          onOpenChange(false);
                          navigate(`/investments/${r.line.line_id}`);
                        }}
                      >
                        <span className="num w-4 shrink-0 text-[14px] font-semibold text-muted-foreground">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 truncate text-[14.5px] font-semibold">
                            <span className="truncate">{r.line.manager_display_name}</span>
                            {best === r.line.line_id && (
                              <span className="shrink-0 rounded-full bg-positive/15 px-2 py-0.5 text-[10.5px] font-medium text-positive">Mejor %</span>
                            )}
                          </p>
                          <p className="truncate text-[12px] text-muted-foreground">
                            {r.pct != null ? `${pctLabel(r.pct)} de ${formatCents(r.capital, currency)}` : "sin cuotas este mes"}
                            {" · "}
                            <span className={st.warn ? "text-orange-600 dark:text-orange-400" : ""}>{st.text}</span>
                          </p>
                        </div>
                        <span className={`num shrink-0 text-[14.5px] font-semibold ${r.collected > 0 ? "text-positive" : "text-muted-foreground"}`}>
                          {formatCents(r.collected, currency)}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            Cuenta lo cobrado en el mes en que te pagaron, según los pagos que registraste. El % compara lo cobrado con el capital de
            las cuotas de ese mes. Es informativo, no una recomendación de inversión.
          </p>
        </div>
      )}
    </BottomSheet>
  );
};

export default MonthlyReturnsSheet;
