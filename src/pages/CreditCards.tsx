import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, CreditCard, Settings2, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useCacheGeneration } from "@/lib/dataCache";
import useAccountStore from "@/stores/accountStore";
import useTransactionStore from "@/stores/transactionStore";
import AccountSheet from "@/components/cards/AccountSheet";
import PayCardSheet from "@/components/cards/PayCardSheet";
import { getCardCalendar, getCardSummary, type CardEvent, type CardSummary } from "@/api/cardService";
import { BuyToday, CycleTimeline, InstallmentBlocks, MonthCalendar, PayThisMonth, Tip } from "@/components/creditCards/CardVisuals";
import LearnCards from "@/components/creditCards/LearnCards";
import { isCreditCard, type Account } from "@/types/account";
import { formatCurrency } from "@/utils/formatCurrency";
import { shortDate, usageTone } from "@/utils/creditCard";

// Tarjetas de crédito: ciclo de facturación, cuándo pagar, el mejor día para comprar, cuotas y
// calendario de cortes y pagos. Números del motor de la base (migración 025). Fechas referenciales.

const DISCLAIMER = "Fechas y montos referenciales según lo que registras; si el pago cae feriado, tu banco puede moverlo. Es información general, no asesoría financiera.";

const CreditCards = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { accounts, fetchAccounts, isLoading } = useAccountStore();
  const { fetchTransactions } = useTransactionStore();
  const cards = accounts.filter((a) => a.type === "card" && (a.card_kind === "credito" || isCreditCard(a)));
  const selected: Account | undefined = cards.find((c) => c.id === params.get("id")) ?? cards[0];

  const [summary, setSummary] = useState<CardSummary | null>(null);
  const [events, setEvents] = useState<CardEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Account | null>(null);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState(false);
  const [version, setVersion] = useState(0);

  const gen = useCacheGeneration();
  useEffect(() => {
    fetchAccounts();
    fetchTransactions();
  }, [fetchAccounts, fetchTransactions, gen]);

  const selectedId = selected?.id;
  // Se vuelve a pedir si cambió la configuración de la tarjeta (al guardar en la hoja)
  const configKey = selected ? [selected.closing_day, selected.payment_mode, selected.payment_day, selected.payment_days_after, selected.balance].join("|") : "";
  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    getCardSummary(selectedId)
      .then((s) => {
        if (!alive) return;
        setSummary(s);
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [selectedId, configKey, version, gen]);

  useEffect(() => {
    if (cards.length === 0) return;
    let alive = true;
    getCardCalendar(3)
      .then((e) => alive && setEvents(e))
      .catch(() => alive && setEvents([]));
    return () => {
      alive = false;
    };
  }, [cards.length, configKey, version, gen]);

  const back = (
    <Button variant="ghost" size="sm" className="-ml-2 gap-1 text-muted-foreground" onClick={() => navigate(-1)}>
      <ArrowLeft className="h-4 w-4" /> Volver
    </Button>
  );

  const header = (
    <div>
      <h1 className="text-[26px] font-semibold tracking-[-0.03em]">Tarjetas de crédito</h1>
      <p className="text-sm text-muted-foreground">Tu tarjeta explicada: cuándo pagas, cuánto y cuándo conviene comprar.</p>
    </div>
  );

  if (isLoading && accounts.length === 0) {
    return (
      <div className="space-y-3 pb-24 pt-2" aria-busy="true">
        {back}
        {header}
        <Skeleton className="h-48 rounded-[28px]" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="space-y-4 pb-24 pt-2">
        {back}
        {header}
        <div className="surface flex flex-col items-center gap-3 p-8 text-center">
          <CreditCard className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-[15px] font-medium">Aún no tienes tarjetas de crédito</p>
          <p className="max-w-sm text-[13px] text-muted-foreground">Agrégala con su día de corte y de pago para ver tu ciclo, recordatorios y el mejor día para comprar.</p>
          <Button onClick={() => setCreating(true)}>Agregar tarjeta</Button>
        </div>
        {creating && <AccountSheet open onOpenChange={(o) => !o && setCreating(false)} account={null} />}
      </div>
    );
  }

  const s = summary && summary.account_id === selected?.id ? summary : null;
  const usedPct = s && s.credit_limit ? Math.min(100, Math.round((s.debt / Number(s.credit_limit)) * 100)) : null;

  return (
    <div className="space-y-4 pb-28 pt-2">
      {back}
      {header}

      {cards.length > 1 && (
        <div role="tablist" aria-label="Elegir tarjeta" className="flex gap-2 overflow-x-auto pb-1">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={c.id === selected?.id}
              onClick={() => setParams({ id: c.id }, { replace: true })}
              className={cn(
                "min-h-10 shrink-0 rounded-full border px-4 text-[13px] transition-colors",
                c.id === selected?.id ? "border-primary bg-primary font-medium text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {c.name}
              {c.last4 ? ` •••• ${c.last4}` : ""}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-orange-500/40 bg-orange-500/10 p-4 text-sm text-orange-700 dark:text-orange-300" role="alert">
          {error}
        </div>
      )}

      {!s ? (
        !error && (
          <div className="space-y-4">
            <Skeleton className="h-48 rounded-[28px]" />
            <Skeleton className="h-40 rounded-2xl" />
          </div>
        )
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
          <div className="space-y-4">
            {/* La tarjeta: cuánto debes y cuánto te queda */}
            <section className="hero-aurora overflow-hidden rounded-[28px] p-5 text-white shadow-float" aria-label="Tu tarjeta">
              <div className="flex items-center justify-between gap-3 text-[12.5px] text-white/80">
                <span className="flex items-center gap-2 font-medium">
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  {selected?.name}
                </span>
                <span className="flex items-center gap-2">
                  {selected?.last4 && <span className="tabular-nums tracking-wider">•••• {selected.last4}</span>}
                  <button
                    type="button"
                    onClick={() => selected && setEditing(selected)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                    aria-label="Configurar tarjeta"
                  >
                    <Settings2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </span>
              </div>
              <p className="mt-5 text-[12px] text-white/65">Debes en total</p>
              <p className="text-[36px] font-light leading-none tracking-[-0.045em] tabular-nums">{formatCurrency(s.debt)}</p>
              {s.credit_limit != null && usedPct != null ? (
                <>
                  <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
                    <div className={cn("h-full rounded-full transition-[width] duration-700", usageTone(usedPct).bar)} style={{ width: `${usedPct}%` }} />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[12px] text-white/75">
                    <span>Usaste {usedPct} % de tu línea</span>
                    <span>Te quedan {formatCurrency(Number(s.available ?? 0))}</span>
                  </div>
                  <p className="mt-2 text-[12px] text-white/70">{usageTone(usedPct).text}</p>
                </>
              ) : (
                <button type="button" onClick={() => selected && setEditing(selected)} className="mt-3 text-[12.5px] text-white/80 underline underline-offset-4">
                  Agrega tu línea de crédito para ver cuánto te queda
                </button>
              )}
            </section>

            {!s.configured && (
              <section className="surface space-y-3 p-5">
                <p className="text-[15px] font-semibold">Falta un dato para ayudarte</p>
                <p className="text-[13px] text-muted-foreground">
                  Anota tu <b className="text-foreground">día de corte</b> y tu <b className="text-foreground">fecha de pago</b>. Están en tu estado de cuenta o en la app de tu
                  banco. Con eso te mostramos tu ciclo, cuándo pagar y cuándo conviene comprar.
                </p>
                <Button onClick={() => selected && setEditing(selected)}>Configurar fechas</Button>
              </section>
            )}

            {s.configured && s.current && (
              <section className="surface p-5" aria-label="Tu ciclo de este mes">
                <p className="mb-1 text-[15px] font-semibold">Tu ciclo de este mes</p>
                <CycleTimeline s={s} />
                {s.current.billed > 0 && (
                  <p className="mt-3 text-[13px]">
                    Llevas <b className="num">{formatCurrency(s.current.billed)}</b> en este periodo. Lo pagarás hasta el {shortDate(s.current.due)}.
                  </p>
                )}
                <Tip className="mt-3">
                  El <b className="text-foreground">corte</b> es el día en que el banco suma tus compras. Tienes hasta la <b className="text-foreground">fecha de pago</b> para
                  pagarlas sin intereses.
                </Tip>
              </section>
            )}

            {s.configured && s.last && (
              <section className="surface p-5" aria-label="Cuánto pago este mes">
                <p className="mb-2 text-[15px] font-semibold">¿Cuánto pago este mes?</p>
                <PayThisMonth last={s.last} onPay={() => setPaying(true)} canPay={s.debt > 0} />
              </section>
            )}
          </div>

          <div className="space-y-4">
            {s.configured && s.buy_today && (
              <section className="surface p-5" aria-label="Conviene comprar hoy">
                <div className="mb-3 flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <p className="text-[15px] font-semibold">¿Conviene comprar hoy?</p>
                </div>
                <BuyToday b={s.buy_today} />
              </section>
            )}

            {s.configured && (s.installment_purchases?.length ?? 0) > 0 && (
              <section className="surface p-5" aria-label="Compras en cuotas">
                <p className="mb-3 text-[15px] font-semibold">Compras en cuotas</p>
                <ul className="space-y-4">
                  {s.installment_purchases!.map((p) => (
                    <li key={p.transaction_id}>
                      <InstallmentBlocks p={p} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {s.configured && (
              <section className="surface p-5" aria-label="Calendario de la tarjeta">
                <div className="mb-2 flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <p className="text-[15px] font-semibold">Calendario</p>
                </div>
                {events === null ? (
                  <Skeleton className="h-56 rounded-xl" />
                ) : (
                  <MonthCalendar events={events} s={s} />
                )}
              </section>
            )}

            <section className="surface p-5" aria-label="Aprende en 1 minuto">
              <p className="mb-3 text-[15px] font-semibold">Aprende en 1 minuto</p>
              <LearnCards />
            </section>

            <p className="px-1 text-[11.5px] leading-relaxed text-muted-foreground">{DISCLAIMER}</p>
          </div>
        </div>
      )}

      {editing && (
        <AccountSheet
          key={editing.id}
          open
          onOpenChange={(o) => {
            if (!o) {
              setEditing(null);
              setVersion((v) => v + 1);
            }
          }}
          account={editing}
        />
      )}
      {paying && selected && s && (
        <PayCardSheet
          card={selected}
          summary={s}
          onClose={() => setPaying(false)}
          onPaid={(ns) => {
            setSummary(ns);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </div>
  );
};

export default CreditCards;
