import { useState } from "react";
import { format } from "date-fns";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import BottomSheet from "@/components/investments/BottomSheet";
import { AmountInput, Field } from "@/components/investments/fields";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useToast } from "@/hooks/use-toast";
import { haptics } from "@/lib/haptics";
import { celebrate } from "@/lib/celebrate";
import { payCard, type CardSummary } from "@/api/cardService";
import useAccountStore from "@/stores/accountStore";
import useTransactionStore from "@/stores/transactionStore";
import { isCreditCard, type Account } from "@/types/account";
import { formatCurrency } from "@/utils/formatCurrency";
import { cn } from "@/lib/utils";

// Pagar la tarjeta: es una transferencia desde otra cuenta (no un gasto; las compras ya se contaron).
// Si el último estado tenía intereses de cuotas, el motor los registra una sola vez como gasto.

const PayCardSheet = ({
  card,
  summary,
  onClose,
  onPaid,
}: {
  card: Account;
  summary: CardSummary;
  onClose: () => void;
  onPaid: (s: CardSummary) => void;
}) => {
  const { toast } = useToast();
  const { accounts, fetchAccounts } = useAccountStore();
  const { fetchTransactions } = useTransactionStore();
  const sources = accounts.filter((a) => a.id !== card.id && !isCreditCard(a));
  const pending = summary.last?.pending ?? 0;
  const [amount, setAmount] = useState(pending > 0 ? pending.toFixed(2) : summary.debt > 0 ? summary.debt.toFixed(2) : "");
  const [from, setFrom] = useState((sources.find((a) => a.is_default) ?? sources[0])?.id ?? "");
  const [date, setDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const value = Number(amount.replace(",", "."));
  const errors = {
    amount: !Number.isFinite(value) || value <= 0 ? "Ingresa un monto mayor a 0" : null,
    from: !from ? "Elige desde qué cuenta pagas" : null,
  };
  const valid = !errors.amount && !errors.from;

  const quick: { label: string; v: number }[] = [
    ...(pending > 0 ? [{ label: "Pago del mes", v: pending }] : []),
    ...(summary.debt > 0 && Math.abs(summary.debt - pending) > 0.009 ? [{ label: "Deuda total", v: summary.debt }] : []),
  ];

  const submit = async () => {
    setTouched(true);
    if (!valid) {
      haptics.error();
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      const r = await payCard(card.id, from, value, date);
      await Promise.all([fetchTransactions({ force: true }), fetchAccounts({ force: true })]);
      await celebrate(undefined, { haptic: false });
      toast({
        title: "Pago registrado",
        description:
          r.interest > 0
            ? `${formatCurrency(value)} a ${card.name}. También se registraron ${formatCurrency(r.interest)} de intereses de cuotas.`
            : `${formatCurrency(value)} a ${card.name}.`,
      });
      onPaid(r.summary);
      onClose();
    } catch (err) {
      toast({ title: "No se registró el pago", description: (err as Error).message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Pagar ${card.name}`}
      description="Se registra como transferencia: baja tu deuda y no cuenta como gasto."
      footer={
        <ConfirmButton className="h-11 w-full" onClick={submit} loading={saving} loadingText="Registrando…">
          {valid ? `Registrar pago de ${formatCurrency(value)}` : "Registrar pago"}
        </ConfirmButton>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field id="pay-amount" label="Monto" error={touched ? errors.amount : null}>
          <AmountInput id="pay-amount" value={amount} onChange={setAmount} currency={card.currency} invalid={touched && !!errors.amount} />
        </Field>
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => setAmount(q.v.toFixed(2))}
                className={cn(
                  "min-h-10 rounded-full border px-3.5 text-[13px] transition-colors",
                  Math.abs(value - q.v) < 0.005 ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {q.label} · {formatCurrency(q.v)}
              </button>
            ))}
          </div>
        )}
        <Field id="pay-from" label="Desde" error={touched ? errors.from : null} hint={sources.length === 0 ? "Agrega una cuenta (banco, billetera o efectivo) para registrar el pago" : undefined}>
          <Select value={from} onValueChange={setFrom}>
            <SelectTrigger id="pay-from" className="h-11 rounded-xl">
              <SelectValue placeholder="Elegir cuenta" />
            </SelectTrigger>
            <SelectContent>
              {sources.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                  {a.last4 ? ` •••• ${a.last4}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="pay-date" label="Fecha">
          <Input id="pay-date" type="date" className="h-11" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </BottomSheet>
  );
};

export default PayCardSheet;
