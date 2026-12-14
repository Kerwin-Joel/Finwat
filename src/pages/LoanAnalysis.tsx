import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUp, Bell, Check, SlidersHorizontal, Sparkles } from "lucide-react";
import RevealText from "@/components/ui/reveal-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useToast } from "@/hooks/use-toast";
import { invalidatePrefix } from "@/lib/dataCache";
import { loanService } from "@/api/loanService";
import type { Loan } from "@/types/loan";
import {
  aiAvailable, applyPrepayment, chat, reportAnswer, setPlan, simulate,
  type ChatMsg, type LoanSim, type PrepayMode, type SimParams,
} from "@/api/loanAnalysisService";

// Analizar préstamo: simulador de aportes a capital, estrategias, lo que se ve en el cronograma
// y chat con IA. Los números salen de loan_simulate (motor en la base). No es asesoría financiera.

const DISCLAIMER = "Simulación con tu cronograma. No es asesoría financiera.";
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const monthYear = (ymd?: string | null) => (ymd ? `${MONTHS[Number(ymd.slice(5, 7)) - 1]} ${ymd.slice(0, 4)}` : "—");
const money = (n: number) => `S/ ${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const short = (n: number) => `S/ ${Math.round(Number(n)).toLocaleString("en-US")}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pct = (v?: number | null) => (v == null ? null : `${Number(v.toFixed(2))}%`);
const exampleOnce = (installment: number) => Math.max(500, Math.round((installment * 4) / 500) * 500);
const AMORT: Record<string, string> = { frances: "Cuota fija", aleman: "Cuota decreciente", americano: "Solo intereses", otro: "Cuotas variables" };

/** "**texto**" → negrita */
const Bold = ({ text }: { text: string }) => (
  <>{text.split("**").map((p, i) => (i % 2 === 1 ? <strong key={i}>{p}</strong> : <span key={i}>{p}</span>))}</>
);

function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
      {options.map(([v, l]) => (
        <button
          key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`h-10 rounded-full text-[13px] font-semibold transition-colors ${value === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

const LoanAnalysis = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loan, setLoan] = useState<Loan | null>(null);
  const [base, setBase] = useState<LoanSim | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plans, setPlans] = useState<{ title: string; params: SimParams; sim: LoanSim }[]>([]);
  const [kind, setKind] = useState<"once" | "monthly">("once");
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<PrepayMode>("plazo");
  const [sim, setSim] = useState<LoanSim | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const l = await loanService.getById(id);
        const b = await simulate(id);
        const cuota = b.installment;
        const round = Math.ceil((cuota + 10) / 50) * 50;
        const monthly = Math.max(50, Math.round((cuota * 0.25) / 50) * 50);
        const once = exampleOnce(cuota);
        const defs: { title: string; params: SimParams }[] = [
          { title: `Redondea tu cuota a ${short(round)}`, params: { monthly: Math.round((round - cuota) * 100) / 100 } },
          { title: `${short(monthly)} extra cada mes`, params: { monthly } },
          { title: `Un aporte único de ${short(once)}`, params: { once } },
        ];
        const ps = await Promise.all(defs.map(async (d) => ({ ...d, sim: await simulate(id, d.params) })));
        if (!alive) return;
        setLoan(l); setBase(b); setPlans(ps); setError(null);
        setAmount((a) => a || String(once));
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "No se pudo cargar el préstamo.");
      }
    })();
    return () => { alive = false; };
  }, [id, version]);

  const value = Number(amount.replace(/,/g, "")) || 0;
  const params: SimParams = kind === "once" ? { once: value, mode } : { monthly: value, mode };
  useEffect(() => {
    if (!base || value <= 0) { setSim(null); return; }
    let alive = true;
    const t = setTimeout(() => { simulate(id, params).then((s) => alive && setSim(s)).catch(() => alive && setSim(null)); }, 300);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, base, value, kind, mode]);

  const pending = useMemo(() => (loan?.installments ?? []).filter((i) => i.status !== "paid").sort((a, b) => a.installment_number - b.installment_number), [loan]);
  const byYear = useMemo(() => {
    const m = new Map<string, { interest: number; capital: number }>();
    for (const i of pending) {
      const y = i.due_date.slice(0, 4);
      const v = m.get(y) ?? { interest: 0, capital: 0 };
      v.interest += Number(i.interest_amount ?? 0); v.capital += Number(i.principal_amount ?? 0);
      m.set(y, v);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [pending]);

  const doApply = async () => {
    try {
      await applyPrepayment(id, value, mode, new Date().toISOString().slice(0, 10));
      invalidatePrefix("loans:");
      toast({ title: "Aporte registrado", description: "Tus cuotas se recalcularon." });
      setConfirmOpen(false); setAmount(""); setVersion((v) => v + 1);
    } catch (e) {
      toast({ title: "No se registró el aporte", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };
  const doPlan = async () => {
    try {
      await setPlan(id, value, mode, true);
      invalidatePrefix("loans:");
      toast({ title: "Plan activado", description: "Te avisamos por WhatsApp un día antes de cada cuota." });
      setVersion((v) => v + 1);
    } catch (e) {
      toast({ title: "No se guardó el plan", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  const back = (
    <Button variant="ghost" className="h-11 gap-1 px-2" onClick={() => navigate("/loans")}>
      <ArrowLeft className="h-4 w-4" /> Préstamos
    </Button>
  );
  if (error) {
    return (
      <div className="space-y-4 pb-24 pt-2">
        {back}
        <div className="rounded-xl border border-orange-500/40 bg-orange-500/10 p-4 text-sm text-orange-700 dark:text-orange-300" role="alert">{error}</div>
      </div>
    );
  }
  if (!loan || !base) {
    return (
      <div className="space-y-3 pb-24 pt-2" aria-busy="true" aria-label="Analizando préstamo">
        {back}
        <Skeleton className="h-48 rounded-[28px]" /><Skeleton className="h-64 rounded-2xl" /><Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  }
  // PostgREST devuelve loan_bank_details como lista (o como objeto según el esquema)
  const d = Array.isArray(loan.bank_details) ? loan.bank_details[0] : loan.bank_details;
  const planActive = Boolean(loan.prepay_reminders && Number(loan.prepay_monthly) === value && kind === "monthly");
  const payoff = kind === "once" && value >= base.outstanding - 0.01;
  const interest12 = pending.slice(0, 12).reduce((a, i) => a + Number(i.interest_amount ?? 0), 0);

  return (
    <div className="space-y-4 pb-28 pt-2">
      {back}
      <div>
        <RevealText as="h1" className="text-[26px] font-semibold tracking-[-0.03em]" text="Termina tu préstamo antes" />
        <p className="text-sm text-muted-foreground">{loan.entity_name} · simula aportes a capital con tu cronograma</p>
      </div>

      <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
        <div className="space-y-4">
          {/* Resumen */}
          <section className="hero-aurora overflow-hidden rounded-[28px] p-5 text-white shadow-float" aria-label="Resumen del préstamo">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12px] text-white/65">Capital por pagar</p>
              <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0a1748]">{AMORT[loan.amortization ?? ""] ?? "Cronograma"}</span>
            </div>
            <p className="mt-0.5 text-[36px] font-light leading-none tracking-[-0.045em] tabular-nums">{money(base.outstanding)}</p>
            <p className="mt-1 text-[12.5px] text-white/75">
              {d?.tea != null || d?.tcea != null
                ? [pct(d?.tea) && `TEA ${pct(d?.tea)}`, pct(d?.tcea) && `TCEA ${pct(d?.tcea)}`].filter(Boolean).join(" · ")
                : base.monthly_rate > 0 && `TEA aprox. ${pct((Math.pow(1 + base.monthly_rate, 12) - 1) * 100)} según tu cronograma`}
            </p>
            {loan.principal > 0 && <p className="text-[12.5px] text-white/75">{loan.direction === "given" ? "Prestaste" : "Te prestaron"} {money(loan.principal)}</p>}
            <div className="mt-5 grid grid-cols-2 gap-2">
              {[
                ["Cuota", money(base.installment)],
                ["Te faltan", plural(base.remaining, "cuota", "cuotas")],
                ["Intereses por pagar", short(base.base.interest)],
                ["Terminas en", monthYear(base.base.end_date)],
              ].map(([k, v]) => (
                <div key={k} className="glass-on-hero rounded-2xl px-3.5 py-2.5">
                  <p className="text-[11px] text-white/65">{k}</p>
                  <p className="text-[15px] font-semibold tabular-nums">{v}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Simulador */}
          <section className="space-y-4 rounded-2xl border border-border/60 bg-card p-4" aria-labelledby="sim-title">
            <h2 id="sim-title" className="flex items-center gap-2 text-[15px] font-semibold"><SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden /> Simulador de aportes</h2>
            <Segmented label="Frecuencia del aporte" value={kind} onChange={setKind} options={[["once", "Una sola vez"], ["monthly", "Cada mes"]]} />
            <div className="space-y-1.5">
              <Label htmlFor="aporte">{kind === "once" ? "¿Cuánto adelantas?" : "¿Cuánto extra al mes?"}</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">S/</span>
                <Input id="aporte" inputMode="decimal" className="h-11 pl-9 text-base tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} />
              </div>
            </div>
            <Segmented label="Qué reducir" value={mode} onChange={setMode} options={[["plazo", "Reducir plazo"], ["cuota", "Bajar cuota"]]} />
            {sim && (
              <div className="space-y-3" aria-live="polite">
                {payoff ? (
                  <p className="text-sm">Con ese monto cancelas todo el capital ({money(base.outstanding)}). Pide a tu banco el monto exacto de cancelación.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl bg-muted p-3"><p className="text-[11.5px] text-muted-foreground">Ahorras en intereses</p><p className="text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{short(sim.saved_interest)}</p></div>
                      {mode === "cuota" && kind === "once"
                        ? <div className="rounded-xl bg-muted p-3"><p className="text-[11.5px] text-muted-foreground">Nueva cuota</p><p className="text-lg font-bold tabular-nums">{money(sim.result.installment ?? 0)}</p></div>
                        : <div className="rounded-xl bg-muted p-3"><p className="text-[11.5px] text-muted-foreground">Terminas</p><p className="text-lg font-bold">{monthYear(sim.result.end_date)}</p></div>}
                    </div>
                    <p className="text-[12.5px] text-muted-foreground">
                      {mode === "plazo"
                        ? `${plural(sim.months_saved, "cuota", "cuotas")} menos: terminas en ${monthYear(sim.result.end_date)} en vez de ${monthYear(sim.base.end_date)}.`
                        : kind === "monthly"
                          ? `Tu cuota irá bajando mes a mes desde ${money(sim.installment)}.`
                          : `Tu cuota baja de ${money(sim.installment)} a ${money(sim.result.installment ?? 0)} y terminas en la misma fecha.`}
                    </p>
                  </>
                )}
                {kind === "once" ? (
                  <Button variant="outline" className="h-11 w-full gap-2" onClick={() => setConfirmOpen(true)}><Check className="h-4 w-4" /> Ya lo pagué: registrar aporte</Button>
                ) : (
                  <ConfirmButton variant="outline" className="h-11 w-full gap-2" disabled={planActive} onClick={doPlan}><Bell className="h-4 w-4" /> {planActive ? "Plan activo" : "Activar plan y avisos por WhatsApp"}</ConfirmButton>
                )}
              </div>
            )}
          </section>

          {/* Estrategias */}
          <section className="space-y-2" aria-labelledby="plans-title">
            <h2 id="plans-title" className="text-[15px] font-semibold">Formas de terminar antes</h2>
            <p className="text-[12.5px] text-muted-foreground">Reduciendo el plazo: tu cuota se mantiene y lo extra va a capital.</p>
            {plans.map((p) => (
              <button
                key={p.title} type="button"
                onClick={() => { setKind(p.params.monthly ? "monthly" : "once"); setMode("plazo"); setAmount(String(p.params.monthly || p.params.once)); }}
                className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-card px-4 py-3.5 text-left transition-colors hover:bg-muted/50"
              >
                <div className="flex-1"><p className="text-sm font-semibold">{p.title}</p><p className="text-xs text-muted-foreground">{p.params.monthly ? "Cada mes" : "Una sola vez"}</p></div>
                <div className="text-right"><p className="text-[15px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">−{short(p.sim.saved_interest)}</p><p className="text-xs text-muted-foreground">{plural(p.sim.months_saved, "mes", "meses")} antes</p></div>
              </button>
            ))}
          </section>

          {/* Lo que se ve */}
          <section className="space-y-2" aria-labelledby="insights-title">
            <h2 id="insights-title" className="text-[15px] font-semibold">Lo que se ve en tu cronograma</h2>
            {[
              interest12 > 0 && { dot: "bg-orange-500", t: `En tus próximas ${plural(Math.min(12, pending.length), "cuota", "cuotas")} pagas ${short(interest12)} de interés`, s: "Hoy el interés pesa más en tu cuota: por eso adelantar ahora ahorra más que al final." },
              base.insurance > 0 && { dot: "bg-amber-400", t: `Seguros y comisiones: ${money(base.insurance)} por cuota`, s: d?.tea != null && d?.tcea != null ? `Por eso tu TCEA (${pct(d.tcea)}) es mayor que la TEA (${pct(d.tea)}).` : "Están incluidos en tu cuota." },
              d?.tea != null && { dot: "bg-blue-600", t: `Adelantar te ahorra lo mismo que ganar ${pct(d.tea)} al año`, s: "Sobre el dinero que adelantas. Antes, guarda un fondo para emergencias." },
            ].filter(Boolean).map((x) => {
              const i = x as { dot: string; t: string; s: string };
              return (
                <div key={i.t} className="flex gap-3 rounded-2xl border border-border/60 bg-card p-4">
                  <span className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${i.dot}`} aria-hidden />
                  <div><p className="text-sm font-semibold">{i.t}</p><p className="mt-0.5 text-[13px] text-muted-foreground">{i.s}</p></div>
                </div>
              );
            })}
          </section>

          {byYear.some(([, v]) => v.interest > 0) && (
            <section className="space-y-3 rounded-2xl border border-border/60 bg-card p-4" aria-labelledby="year-title">
              <h2 id="year-title" className="text-[15px] font-semibold">Interés y capital por año</h2>
              <div className="flex gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-orange-500" aria-hidden /> Interés</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary" aria-hidden /> Capital</span>
              </div>
              {byYear.map(([y, v]) => {
                const total = v.interest + v.capital || 1;
                return (
                  <div key={y} className="space-y-1">
                    <div className="flex justify-between text-[12.5px]"><span className="font-semibold">{y}</span><span className="tabular-nums text-muted-foreground">{short(v.interest)} · {short(v.capital)}</span></div>
                    <div className="flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={`${y}: interés ${short(v.interest)}, capital ${short(v.capital)}`}>
                      <div className="bg-orange-500" style={{ width: `${(v.interest / total) * 100}%` }} />
                      <div className="bg-primary" style={{ width: `${(v.capital / total) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </section>
          )}
          <p className="text-center text-xs text-muted-foreground">{DISCLAIMER}</p>
        </div>

        <LoanChat loanId={id} subtitle={`${loan.entity_name} · ${money(base.outstanding)} por pagar`} />
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>¿Registrar el aporte de {money(value)}?</DialogTitle>
            <DialogDescription>
              Regístralo solo si ya lo pagaste en tu banco. Tus cuotas pendientes se recalculan {mode === "cuota" ? "con una cuota menor" : "manteniendo la cuota y con menos meses"}. El cronograma oficial es el que te entregue tu banco.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" className="h-11" onClick={() => setConfirmOpen(false)}>Cancelar</Button>
            <ConfirmButton className="h-11" onClick={doApply}>Registrar</ConfirmButton>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const CHIPS = ["¿Me conviene adelantar pagos?", "¿Cuánto pago de seguro?", "Explícame mi cronograma", "¿Qué es la TCEA?"];
const REASONS = ["Los números están mal", "No entendió mi pregunta", "Es ofensiva o inapropiada", "Otro motivo"];

function LoanChat({ loanId, subtitle }: { loanId: string; subtitle: string }) {
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [reportIdx, setReportIdx] = useState<number | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [messages, sending]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || sending) return;
    const next = [...messages, { role: "user" as const, text: q }];
    setMessages(next); setInput(""); setSending(true);
    try {
      const answer = await chat(loanId, next);
      setMessages((m) => [...m, { role: "assistant", text: answer }]);
    } catch (e) {
      toast({ title: "No se pudo responder", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally { setSending(false); }
  };
  const sendReport = async () => {
    if (reportIdx == null) return;
    try {
      const answer = messages[reportIdx]?.text ?? "";
      const question = [...messages.slice(0, reportIdx)].reverse().find((m) => m.role === "user")?.text ?? "";
      await reportAnswer(question, answer, reason);
      toast({ title: "Gracias por avisarnos", description: "Revisaremos esta respuesta." });
      setReportIdx(null);
    } catch (e) {
      toast({ title: "No se envió", description: e instanceof Error ? e.message : "", variant: "destructive" });
    }
  };

  if (!aiAvailable) return null;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card p-4 lg:sticky lg:top-8 lg:max-h-[calc(100vh-4rem)]" aria-labelledby="chat-title">
      <div>
        <h2 id="chat-title" className="flex items-center gap-2 text-[16px] font-bold"><Sparkles className="h-4 w-4 text-primary" aria-hidden /> Pregúntale a la IA</h2>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <div className="flex min-h-[200px] flex-1 flex-col gap-3 overflow-y-auto" aria-live="polite">
        {messages.length === 0 && (
          <p className="rounded-xl bg-muted p-3 text-[13px] text-muted-foreground">La IA usa tu cronograma y el simulador de Finwat para responder. Tus preguntas se procesan con Google Gemini.</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            <div className={`max-w-[88%] whitespace-pre-line px-3.5 py-3 text-sm leading-relaxed ${m.role === "user" ? "rounded-[20px_20px_6px_20px] bg-[#0a1748] text-white" : "rounded-[20px_20px_20px_6px] bg-muted"}`}>
              {m.role === "user" ? m.text : <Bold text={m.text} />}
            </div>
            {m.role === "assistant" && (
              <button type="button" className="mt-0.5 min-h-[32px] rounded-full px-2 text-[11.5px] font-medium text-muted-foreground hover:text-foreground" onClick={() => { setReason(REASONS[0]); setReportIdx(i); }}>
                Reportar respuesta
              </button>
            )}
          </div>
        ))}
        {sending && <p className="text-[13px] text-muted-foreground">Finwat IA está pensando…</p>}
        <div ref={endRef} />
      </div>
      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {CHIPS.map((c) => (
            <button key={c} type="button" onClick={() => send(c)} className="min-h-[40px] rounded-full border border-border px-3.5 text-[13px] font-semibold hover:bg-muted">{c}</button>
          ))}
        </div>
      )}
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <label htmlFor="pregunta" className="sr-only">Tu pregunta</label>
        <Input id="pregunta" className="h-11 flex-1 text-base" placeholder="¿Me conviene adelantar pagos?" value={input} maxLength={1000} onChange={(e) => setInput(e.target.value)} />
        <Button type="submit" size="icon" className="h-11 w-11 rounded-full" disabled={!input.trim() || sending} aria-label="Enviar pregunta"><ArrowUp className="h-5 w-5" /></Button>
      </form>
      <p className="text-center text-xs text-muted-foreground">Respuestas generadas por IA con tus datos. No es asesoría financiera.</p>

      <Dialog open={reportIdx != null} onOpenChange={(o) => !o && setReportIdx(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Reportar respuesta</DialogTitle>
            <DialogDescription>Nos llega la pregunta y la respuesta para revisarlas.</DialogDescription>
          </DialogHeader>
          <div role="radiogroup" aria-label="Motivo" className="space-y-2">
            {REASONS.map((r) => (
              <button key={r} type="button" role="radio" aria-checked={r === reason} onClick={() => setReason(r)}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 text-left text-sm ${r === reason ? "bg-primary/10 font-semibold" : "bg-muted"}`}>
                {r}{r === reason && <Check className="h-4 w-4 text-primary" aria-hidden />}
              </button>
            ))}
          </div>
          <ConfirmButton className="h-11 w-full" onClick={sendReport}>Enviar reporte</ConfirmButton>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default LoanAnalysis;
