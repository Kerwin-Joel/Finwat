import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CalendarCheck, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Lightbulb, Scissors, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/utils/formatCurrency";
import { cardCycles, cycleFor, shortDate, type CardCycle } from "@/utils/creditCard";
import type { BuyLevel, CardEvent, CardInstallmentPurchase, CardSummary } from "@/api/cardService";
import { EASE_OUT } from "@/lib/motion";

// Piezas visuales de la sección Tarjetas: pensadas para quien recién usa una tarjeta de crédito.
// Colores fijos con significado: violeta = periodo de compras / corte, verde = pago, ámbar = hoy.

const DAY = 86_400_000;
const toTime = (iso: string) => new Date(`${iso}T12:00:00Z`).getTime();
const days = (a: string, b: string) => Math.round((toTime(b) - toTime(a)) / DAY);
/** "2027-01-05" → "5 ene" (sin año: en la línea de tiempo no entra) */
const dm = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-PE", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");

/** Píldora "Tip" con una explicación de una línea */
export const Tip = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <p className={cn("flex gap-2 rounded-xl bg-muted/70 px-3 py-2.5 text-[12.5px] leading-snug text-muted-foreground", className)}>
    <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

// ------------------------------------------------------------------ línea de tiempo del ciclo

/**
 * Inicio del periodo ── hoy ── corte ── fecha de pago. Lo que compras en el tramo violeta se cobra
 * en el corte y se paga hasta el final del tramo verde. Si el pago del mes anterior vence dentro del
 * periodo, se marca con un banderín.
 */
export const CycleTimeline = ({ s }: { s: CardSummary }) => {
  const reduce = useReducedMotion();
  const cur = s.current!;
  const today = s.today ?? cur.start;
  const total = Math.max(1, days(cur.start, cur.due));
  const x = (iso: string) => 12 + (Math.min(Math.max(days(cur.start, iso), 0), total) / total) * 316;
  const xClose = x(cur.close);
  const xToday = x(today);
  const lastDue = s.last && s.last.status !== "pagado" && s.last.due >= cur.start && s.last.due <= cur.close ? s.last.due : null;

  return (
    <figure className="m-0">
      <svg viewBox="0 0 340 100" className="w-full" role="img" aria-label={`Periodo de compras del ${dm(cur.start)} al ${dm(cur.close)}. Hoy es ${dm(today)}. Lo pagas hasta el ${dm(cur.due)}.`}>
        <motion.rect
          x={12} y={52} height={12} rx={6} className="fill-violet-300 dark:fill-violet-500/60"
          initial={reduce ? false : { width: 0 }} animate={{ width: xClose - 12 }} transition={{ duration: 0.7, ease: EASE_OUT }}
        />
        <motion.rect
          x={xClose} y={52} height={12} rx={6} className="fill-emerald-300 dark:fill-emerald-500/60"
          initial={reduce ? false : { width: 0 }} animate={{ width: 328 - xClose }} transition={{ duration: 0.5, delay: reduce ? 0 : 0.6, ease: EASE_OUT }}
        />
        <circle cx={12} cy={58} r={6} className="fill-violet-600 dark:fill-violet-400" />
        <line x1={xClose} y1={40} x2={xClose} y2={76} strokeWidth={2.5} className="stroke-violet-600 dark:stroke-violet-400" />
        <circle cx={328} cy={58} r={8} className="fill-emerald-600 dark:fill-emerald-400" />
        <path d="M324.5 58 l2.5 2.5 l4.5 -5" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="stroke-white dark:stroke-emerald-950" />

        {lastDue && <circle cx={x(lastDue)} cy={58} r={4.5} strokeWidth={2} className="fill-emerald-500 stroke-white dark:stroke-background" />}

        <motion.g initial={reduce ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduce ? 0 : 0.5, duration: 0.4 }}>
          <path d={`M${xToday - 7} 30 l7 12 l7 -12 z`} className="fill-amber-500" />
          <text x={Math.min(Math.max(xToday, 20), 320)} y={22} textAnchor="middle" className="fill-amber-600 text-[12px] font-semibold dark:fill-amber-400">
            Hoy
          </text>
        </motion.g>

        <text x={12} y={92} className="fill-muted-foreground text-[11px]">{dm(cur.start)}</text>
        <text x={Math.min(Math.max(xClose, 90), 215)} y={92} textAnchor="middle" className="fill-violet-700 text-[11.5px] font-semibold dark:fill-violet-300">
          Corte {dm(cur.close)}
        </text>
        <text x={328} y={92} textAnchor="end" className="fill-emerald-700 text-[11.5px] font-semibold dark:fill-emerald-300">
          Pagas {dm(cur.due)}
        </text>
      </svg>
      <div className="mt-1 grid grid-cols-2 gap-2 text-[12px]">
        <p className="flex items-start gap-1.5">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm bg-violet-400" aria-hidden="true" />
          <span>
            <b className="font-semibold">Lo que compras aquí</b>
            <span className="block text-muted-foreground">
              {cur.days_to_close === 0 ? "Hoy es el corte" : `Faltan ${cur.days_to_close} día${cur.days_to_close === 1 ? "" : "s"} para el corte`}
            </span>
          </span>
        </p>
        <p className="flex items-start gap-1.5">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm bg-emerald-400" aria-hidden="true" />
          <span>
            <b className="font-semibold">…lo pagas hasta aquí</b>
            <span className="block text-muted-foreground">sin intereses si pagas todo</span>
          </span>
        </p>
      </div>
      {lastDue && (
        <p className="mt-2 flex items-start gap-1.5 text-[12px]">
          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
          <span>
            Ojo: el <b className="font-semibold">{dm(lastDue)}</b> vence el pago de tu periodo anterior (el punto verde). Son dos ciclos que se cruzan.
          </span>
        </p>
      )}
    </figure>
  );
};

// ------------------------------------------------------------------ semáforo

const LIGHT: Record<BuyLevel, { title: string; text: string; on: number }> = {
  verde: { title: "Buen momento para comprar", text: "text-emerald-700 dark:text-emerald-300", on: 2 },
  ambar: { title: "Momento regular", text: "text-amber-700 dark:text-amber-300", on: 1 },
  rojo: { title: "Lo pagarías muy pronto", text: "text-red-700 dark:text-red-300", on: 0 },
};
const LAMP = ["bg-red-500", "bg-amber-400", "bg-emerald-500"];

export const TrafficLight = ({ level }: { level: BuyLevel }) => (
  <div className="flex shrink-0 flex-col gap-1.5 rounded-2xl bg-foreground/[0.06] p-2 dark:bg-white/10" aria-hidden="true">
    {LAMP.map((c, i) => (
      <motion.span
        key={c}
        className={cn("h-4 w-4 rounded-full", i === LIGHT[level].on ? c : "bg-foreground/15")}
        animate={i === LIGHT[level].on ? { scale: [1, 1.12, 1] } : {}}
        transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.4 }}
      />
    ))}
  </div>
);

export const BuyToday = ({ b }: { b: NonNullable<CardSummary["buy_today"]> }) => {
  const pct = Math.min(100, Math.round((b.days / Math.max(1, b.max_days)) * 100));
  return (
    <div>
      <div className="flex items-center gap-4">
        <TrafficLight level={b.level} />
        <div className="min-w-0">
          <p className={cn("text-[14px] font-semibold", LIGHT[b.level].text)}>{LIGHT[b.level].title}</p>
          <p className="mt-0.5 text-[13.5px] leading-snug">
            Si compras <b>hoy</b>, lo pagas el <b>{shortDate(b.due)}</b>: tienes <b>{b.days} días</b> para juntar el dinero, sin intereses.
          </p>
        </div>
      </div>
      <div className="mt-3 flex h-2 gap-1" aria-hidden="true">
        <span className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
        <span className="h-full flex-1 rounded-full bg-muted" />
      </div>
      <p className="mt-1 text-[11.5px] text-muted-foreground">
        {b.days} de {b.max_days} días posibles
      </p>
      <Tip className="mt-3">
        El mejor día para comprar es el <b className="text-foreground">{shortDate(b.best_day)}</b>, justo después del corte: lo pagarías el{" "}
        {shortDate(b.best_due)} y tendrías {b.best_days} días.
      </Tip>
    </div>
  );
};

// ------------------------------------------------------------------ pago del mes

export const PayThisMonth = ({ last, onPay, canPay }: { last: NonNullable<CardSummary["last"]>; onPay: () => void; canPay: boolean }) => {
  const [open, setOpen] = useState(false);
  const paidPct = last.billed > 0 ? Math.min(100, Math.round((last.paid / last.billed) * 100)) : 0;
  const status =
    last.status === "pagado"
      ? { text: "Pagado", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" }
      : last.status === "vencido"
        ? { text: `Venció el ${shortDate(last.due)}`, cls: "bg-red-500/15 text-red-700 dark:text-red-300" }
        : {
            text: last.days_to_due === 0 ? "Vence hoy" : last.days_to_due === 1 ? "Vence mañana" : `Vence en ${last.days_to_due} días · ${shortDate(last.due)}`,
            cls: last.days_to_due <= 3 ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground",
          };
  const rows: [string, number][] = [
    ["Compras", last.purchases],
    ["Cuotas", last.installments],
    ["Devoluciones", -last.credits],
  ];
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="num text-[28px] font-semibold tracking-[-0.03em]">{formatCurrency(last.status === "pagado" ? last.billed : last.pending)}</p>
        <span className={cn("rounded-full px-2.5 py-1 text-[11.5px] font-medium", status.cls)}>{status.text}</span>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <motion.div className="h-full rounded-full bg-emerald-500" initial={{ width: 0 }} animate={{ width: `${paidPct}%` }} transition={{ duration: 0.6, ease: EASE_OUT }} />
      </div>
      <p className="mt-1 text-[12px] text-muted-foreground">
        Pagaste {formatCurrency(last.paid)} de {formatCurrency(last.billed)} · compras del {shortDate(last.start)} al {shortDate(last.close)}
      </p>
      {last.status !== "pagado" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-emerald-500/10 p-3 text-emerald-800 dark:text-emerald-200">
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
            <p className="mt-1 text-[12.5px] font-semibold">Pagas todo</p>
            <p className="text-[11.5px] leading-snug opacity-80">No pagas intereses por estas compras.</p>
          </div>
          <div className="rounded-xl bg-red-500/10 p-3 text-red-800 dark:text-red-200">
            <CircleAlert className="h-4 w-4" aria-hidden="true" />
            <p className="mt-1 text-[12.5px] font-semibold">Pagas menos</p>
            <p className="text-[11.5px] leading-snug opacity-80">Lo que falte genera intereses desde el mes siguiente.</p>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-3 text-[12.5px] font-medium text-primary underline-offset-4 hover:underline dark:text-brand"
        aria-expanded={open}
      >
        {open ? "Ocultar detalle" : "¿De dónde sale este monto?"}
      </button>
      {open && (
        <div className="mt-2 space-y-1 rounded-xl bg-muted/60 p-3 text-[12.5px]">
          {rows
            .filter(([, v]) => v !== 0)
            .map(([k, v]) => (
              <p key={k} className="flex justify-between">
                <span className="text-muted-foreground">{k}</span>
                <span className="num">{v < 0 ? `−${formatCurrency(-v)}` : formatCurrency(v)}</span>
              </p>
            ))}
          {last.installments_interest > 0 && (
            <p className="flex justify-between text-[11.5px]">
              <span className="text-muted-foreground">de las cuotas, intereses</span>
              <span className="num">{formatCurrency(last.installments_interest)}</span>
            </p>
          )}
          <p className="flex justify-between border-t border-border/60 pt-1 font-semibold">
            <span>Total del mes</span>
            <span className="num">{formatCurrency(last.billed)}</span>
          </p>
        </div>
      )}
      <button
        type="button"
        onClick={onPay}
        disabled={!canPay}
        className="mt-3 h-11 w-full rounded-xl bg-primary text-[14px] font-medium text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-50"
      >
        Registrar pago
      </button>
    </div>
  );
};

// ------------------------------------------------------------------ cuotas

export const InstallmentBlocks = ({ p }: { p: CardInstallmentPurchase }) => {
  const reduce = useReducedMotion();
  const n = p.installments;
  const compact = n > 12;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-[14px] font-medium">{p.description || "Compra"}</p>
        <p className="num shrink-0 text-[14px] font-semibold">
          {formatCurrency(Number(p.next_amount ?? 0))}
          <span className="text-[11.5px] font-normal text-muted-foreground"> /mes</span>
        </p>
      </div>
      <div className={cn("my-2 flex", compact ? "h-2 gap-px" : "h-2.5 gap-1")} role="img" aria-label={`Cuota ${p.billed} de ${n}`}>
        {Array.from({ length: n }, (_, i) => (
          <motion.span
            key={i}
            className={cn("flex-1 rounded-full", i < p.billed ? "bg-violet-500" : "bg-muted")}
            initial={reduce ? false : { scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: reduce ? 0 : i * 0.03, duration: 0.25 }}
          />
        ))}
      </div>
      <p className="text-[12px] text-muted-foreground">
        Cuota {p.billed} de {n} · {formatCurrency(Number(p.amount))} en total · faltan {formatCurrency(Number(p.remaining ?? 0))}
        {p.total_interest > 0 ? ` · intereses ${formatCurrency(Number(p.total_interest))}` : " · sin intereses"}
      </p>
    </div>
  );
};

// ------------------------------------------------------------------ calendario del mes
// Toca un día y te dice qué pasa: si compras ese día, cuándo lo pagas. Pintado como la línea de
// tiempo: violeta = periodo de compras actual, verde = plazo para pagarlo.

const WEEK = ["L", "M", "M", "J", "V", "S", "D"];
const ymOf = (iso: string) => iso.slice(0, 7);
const shiftYm = (ym: string, k: number) => {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
const longDay = (iso: string) => {
  const t = new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

type DayInfo = { iso: string; corte: boolean; pago: CardCycle | null; inPeriod: boolean; inWindow: boolean; best: boolean; today: boolean; past: boolean };

export const MonthCalendar = ({ events, s }: { events: CardEvent[]; s: CardSummary }) => {
  const reduce = useReducedMotion();
  const today = s.today ?? new Date().toISOString().slice(0, 10);
  const mine = useMemo(() => events.filter((e) => e.account_id === s.account_id), [events, s.account_id]);
  const cycles = useMemo(() => cardCycles(s, mine), [s, mine]);
  const cur = s.current;
  const bestDay = s.buy_today?.best_day;
  const firstYm = ymOf(cur?.start && cur.start < today ? cur.start : today);
  const lastYm = [today, ...mine.map((e) => e.date), ...cycles.map((c) => c.due)].map(ymOf).sort().at(-1)!;
  const [ym, setYm] = useState(ymOf(today));
  const [selected, setSelected] = useState(today);
  const [dir, setDir] = useState(0);

  const go = (k: number) => {
    const next = shiftYm(ym, k);
    if (next < firstYm || next > lastYm) return;
    setDir(k);
    setYm(next);
  };
  const [touchX, setTouchX] = useState<number | null>(null);

  const [y, m] = ym.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("es-PE", { month: "long", year: "numeric", timeZone: "UTC" });
  const title = t.charAt(0).toUpperCase() + t.slice(1);

  const info = (iso: string): DayInfo => ({
    iso,
    corte: cycles.some((c) => c.close === iso),
    pago: cycles.find((c) => c.due === iso) ?? null,
    inPeriod: !!cur && iso >= cur.start && iso <= cur.close,
    inWindow: !!cur && iso > cur.close && iso <= cur.due,
    best: iso === bestDay,
    today: iso === today,
    past: iso < today,
  });
  const cells: (DayInfo | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, k) => info(`${ym}-${String(k + 1).padStart(2, "0")}`))];
  while (cells.length % 7) cells.push(null);

  const sel = info(selected);
  const selCycle = cycleFor(selected, cycles);
  const payDays = selCycle ? days(selected, selCycle.due) : null;
  const maxDays = s.buy_today?.max_days ?? null;
  const upcoming = [...cycles.flatMap((c) => [
    { date: c.close, kind: "corte" as const, c },
    { date: c.due, kind: "pago" as const, c },
  ])]
    .filter((e) => e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);

  return (
    <div>
      <div className="mb-3 flex items-center gap-1">
        <p className="flex-1 text-[15px] font-semibold" aria-live="polite">{title}</p>
        {(ym !== ymOf(today) || selected !== today) && (
          <button
            type="button"
            onClick={() => {
              setDir(ym < ymOf(today) ? 1 : -1);
              setYm(ymOf(today));
              setSelected(today);
            }}
            className="mr-1 h-8 rounded-full bg-amber-500/15 px-3 text-[12px] font-medium text-amber-700 dark:text-amber-300"
          >
            Hoy
          </button>
        )}
        <button type="button" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30" disabled={ym <= firstYm} onClick={() => go(-1)} aria-label="Mes anterior">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button type="button" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30" disabled={ym >= lastYm} onClick={() => go(1)} aria-label="Mes siguiente">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 text-center">
        {WEEK.map((w, k) => (
          <span key={k} className="pb-1.5 text-[11px] font-medium text-muted-foreground">{w}</span>
        ))}
      </div>
      <motion.div
        key={ym}
        className="grid grid-cols-7 gap-y-1"
        initial={reduce ? false : { opacity: 0, x: dir * 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
        onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX == null) return;
          const dx = e.changedTouches[0].clientX - touchX;
          if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          setTouchX(null);
        }}
        role="grid"
        aria-label={`Calendario de ${title}`}
      >
        {cells.map((d, k) => {
          if (!d) return <span key={`e${k}`} />;
          const col = k % 7;
          const prev = col > 0 ? cells[k - 1] : null;
          const next = col < 6 ? cells[k + 1] : null;
          const band = d.inPeriod ? "period" : d.inWindow ? "window" : null;
          const bandOf = (x: DayInfo | null) => (x?.inPeriod ? "period" : x?.inWindow ? "window" : null);
          const startsBand = band && bandOf(prev) !== band;
          const endsBand = band && bandOf(next) !== band;
          const isSel = d.iso === selected;
          return (
            <button
              key={d.iso}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-label={`${longDay(d.iso)}${d.corte ? ", corte" : ""}${d.pago ? ", fecha de pago" : ""}${d.today ? ", hoy" : ""}`}
              onClick={() => setSelected(d.iso)}
              className={cn(
                "relative flex h-11 items-center justify-center focus:outline-none",
                band === "period" && "bg-violet-500/10 dark:bg-violet-400/15",
                band === "window" && "bg-emerald-500/10 dark:bg-emerald-400/15",
                startsBand && "rounded-l-full",
                endsBand && "rounded-r-full",
              )}
            >
              <span
                className={cn(
                  "relative flex h-9 w-9 items-center justify-center rounded-full text-[13px] tabular-nums transition-colors",
                  d.past && !d.corte && !d.pago && "text-muted-foreground/60",
                  d.corte && "bg-violet-500 font-semibold text-white",
                  d.pago && "bg-emerald-500 font-semibold text-white",
                  d.best && !d.corte && !d.pago && "border-[1.5px] border-dashed border-emerald-500 font-medium text-emerald-700 dark:text-emerald-300",
                  d.today && !d.corte && !d.pago && "font-bold text-amber-700 dark:text-amber-300",
                  isSel && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                )}
              >
                {Number(d.iso.slice(8))}
                {d.today && <span className="absolute -bottom-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />}
              </span>
            </button>
          );
        })}
      </motion.div>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-[11.5px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-full bg-violet-500/20" />Periodo de compras</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-full bg-emerald-500/20" />Plazo para pagar</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-violet-500" />Corte</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-emerald-500" />Pago</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />Hoy</span>
      </div>

      {/* Qué pasa el día elegido */}
      <motion.div
        key={selected}
        className="mt-4 rounded-2xl border border-border/70 p-4"
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_OUT }}
        aria-live="polite"
      >
        <p className="text-[13px] font-semibold">
          {longDay(selected)}
          {sel.today && <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">Hoy</span>}
          {sel.best && <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Mejor día para comprar</span>}
        </p>
        <div className="mt-2 space-y-2.5 text-[13px] leading-snug">
          {sel.pago && (
            <p className="flex gap-2.5">
              <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>
                <b className="font-semibold">Fecha de pago.</b>{" "}
                {Number(sel.pago.pending ?? 0) > 0
                  ? <>Debes pagar <b className="num font-semibold">{formatCurrency(Number(sel.pago.pending))}</b> de lo que compraste{sel.pago.start ? ` del ${dm(sel.pago.start)}` : ""} al {dm(sel.pago.close)}.</>
                  : sel.pago.billed === 0 ? "No hubo compras en ese periodo." : <>Lo de ese periodo{sel.pago.start ? ` (${dm(sel.pago.start)} – ${dm(sel.pago.close)})` : ""} ya está pagado o aún no se conoce.</>}
              </span>
            </p>
          )}
          {sel.corte && (
            <p className="flex gap-2.5">
              <Scissors className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              <span>
                <b className="font-semibold">Corte.</b> El banco suma tus compras{(() => {
                  const c = cycles.find((x) => x.close === selected);
                  return c?.start ? ` del ${dm(c.start)} al ${dm(c.close)}` : "";
                })()} y te las cobra el {dm(cycles.find((x) => x.close === selected)?.due ?? selected)}.
              </span>
            </p>
          )}
          {sel.past ? (
            !sel.corte && !sel.pago && <p className="text-muted-foreground">Este día ya pasó.</p>
          ) : selCycle && payDays != null ? (
            <div className="flex gap-2.5">
              <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p>
                  Si compras {sel.today ? "hoy" : "este día"}, lo pagas el <b className="font-semibold">{dm(selCycle.due)}</b>:{" "}
                  <b className="font-semibold">{payDays} días</b> para pagar sin intereses.
                </p>
                {maxDays && (
                  <div className="mt-2 flex h-1.5 gap-1" aria-hidden="true">
                    <span className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, Math.round((payDays / maxDays) * 100))}%` }} />
                    <span className="h-full flex-1 rounded-full bg-muted" />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">Aún no hay fechas de tu banco para este día.</p>
          )}
        </div>
      </motion.div>

      {upcoming.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-[12px] font-medium text-muted-foreground">Próximas fechas</p>
          <ul className="space-y-2">
            {upcoming.map((e) => {
              const n = days(today, e.date);
              return (
                <li key={`${e.kind}-${e.date}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setDir(ymOf(e.date) > ym ? 1 : -1);
                      setYm(ymOf(e.date));
                      setSelected(e.date);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-1 py-1 text-left hover:bg-muted/60"
                  >
                    <span className={cn("flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-xl leading-none text-white", e.kind === "pago" ? "bg-emerald-500" : "bg-violet-500")}>
                      <span className="text-[13px] font-semibold">{Number(e.date.slice(8))}</span>
                      <span className="text-[9px] uppercase opacity-90">{dm(e.date).split(" ")[1]}</span>
                    </span>
                    <span className="min-w-0 flex-1 text-[13px]">
                      <b className="font-semibold">{e.kind === "pago" ? "Pagas tu tarjeta" : "Corte"}</b>
                      <span className="block text-[12px] text-muted-foreground">
                        {e.kind === "pago"
                          ? Number(e.c.pending ?? 0) > 0 ? `${formatCurrency(Number(e.c.pending))} por pagar` : "lo del periodo anterior"
                          : "se cierran tus compras del mes"}
                      </span>
                    </span>
                    <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium", n <= 3 ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground")}>
                      {n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};

