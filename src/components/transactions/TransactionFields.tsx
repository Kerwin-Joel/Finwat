import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AmountInput, Chips, Field } from "@/components/investments/fields";
import TypeToggle from "@/components/transactions/TypeToggle";
import useAccountStore from "@/stores/accountStore";
import useCategoryStore from "@/stores/categoryStore";
import { isCreditCard, toNumber, type Account } from "@/types/account";
import type { TransactionCategory } from "@/types/transaction";
import { formatCurrency } from "@/utils/formatCurrency";
import { draftErrors, draftInstallments, draftTea, type TransactionDraft } from "@/utils/transactionDraft";
import { installmentPreview } from "@/utils/creditCard";

// Campos de un movimiento con el mismo estilo que los formularios de Inversiones:
// etiquetas pequeñas, campos de 44 px, monto con "S/" y errores en línea.
// Transferencia: "Desde" y "Hacia" (sin categoría). Gasto con tarjeta de crédito: cuotas.

const INSTALLMENT_OPTIONS = ["1", "2", "3", "6", "9", "12", "18", "24", "36"];

const accountLabel = (acc: Account) =>
  `${acc.name}${acc.last4 ? ` •••• ${acc.last4}` : ""}${acc.is_default ? " · principal" : ""}`;

const AccountSelect = ({
  id,
  value,
  onChange,
  accounts,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  accounts: Account[];
}) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger id={id} className="h-11 rounded-xl">
      <SelectValue placeholder="Elegir" />
    </SelectTrigger>
    <SelectContent>
      {accounts.map((acc) => (
        <SelectItem key={acc.id} value={acc.id}>
          {accountLabel(acc)}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const TransactionFields = ({
  idPrefix,
  draft,
  onChange,
  touched,
  autoFocus,
}: {
  idPrefix: string;
  draft: TransactionDraft;
  onChange: (patch: Partial<TransactionDraft>) => void;
  touched: boolean;
  autoFocus?: boolean;
}) => {
  const { accounts } = useAccountStore();
  const { categories } = useCategoryStore();
  const errors = draftErrors(draft, touched);
  const transfer = draft.type === "transfer";
  const account = accounts.find((a) => a.id === draft.accountId);
  const toAccount = accounts.find((a) => a.id === draft.toAccountId);
  const toCard = !!toAccount && isCreditCard(toAccount);
  const credit = !!account && isCreditCard(account) && draft.type === "expense";
  const n = draftInstallments(draft);
  const amount = Number(draft.amount.replace(",", "."));
  const preview = credit && n && amount > 0 ? installmentPreview(amount, n, draftTea(draft) ?? 0) : null;

  return (
    <div className="space-y-4">
      <TypeToggle id={`${idPrefix}-type`} value={draft.type} onChange={(type) => onChange({ type })} />

      <Field id={`${idPrefix}-amount`} label="Monto" error={errors.amount}>
        <AmountInput
          id={`${idPrefix}-amount`}
          value={draft.amount}
          onChange={(amount) => onChange({ amount })}
          invalid={!!errors.amount}
          autoFocus={autoFocus}
        />
      </Field>

      {transfer ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field id={`${idPrefix}-from`} label="Desde" error={errors.accountId}>
              <AccountSelect id={`${idPrefix}-from`} value={draft.accountId} onChange={(accountId) => onChange({ accountId })} accounts={accounts} />
            </Field>
            <Field id={`${idPrefix}-to`} label="Hacia" error={errors.toAccountId}>
              <AccountSelect
                id={`${idPrefix}-to`}
                value={draft.toAccountId ?? ""}
                onChange={(toAccountId) => onChange({ toAccountId })}
                accounts={accounts.filter((a) => a.id !== draft.accountId)}
              />
            </Field>
          </div>
          <p className="-mt-1 text-[12px] text-muted-foreground">
            {toCard
              ? "Pago de tarjeta: baja tu deuda y no cuenta como gasto (tus compras ya se contaron)."
              : "Mueve plata entre tus cuentas. No cuenta como gasto ni como ingreso."}
          </p>
          <Field id={`${idPrefix}-desc`} label="Descripción (opcional)">
            <Input
              id={`${idPrefix}-desc`}
              className="h-11"
              placeholder={toCard ? "Pago de tarjeta" : "Transferencia"}
              value={draft.description}
              onChange={(e) => onChange({ description: e.target.value })}
            />
          </Field>
        </>
      ) : (
        <>
          <Field id={`${idPrefix}-desc`} label="Descripción" error={errors.description}>
            <Input
              id={`${idPrefix}-desc`}
              className="h-11"
              placeholder={draft.type === "expense" ? "¿A dónde se fue tu platita?" : "¿De dónde cayó este billuyo?"}
              value={draft.description}
              onChange={(e) => onChange({ description: e.target.value })}
              aria-invalid={!!errors.description || undefined}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field id={`${idPrefix}-cat`} label="Categoría">
              <Select value={draft.category} onValueChange={(v) => onChange({ category: v as TransactionCategory })}>
                <SelectTrigger id={`${idPrefix}-cat`} className="h-11 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(categories).map(([key, { label, icon, type }]) => (
                    <SelectItem key={key} value={key}>
                      <div className="flex items-center">
                        {type === "image" ? (
                          <img src={icon} alt="" className="mr-2 h-5 w-5 rounded-full object-cover" />
                        ) : (
                          <span className="mr-2">{icon}</span>
                        )}
                        {label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field id={`${idPrefix}-acc`} label="Cuenta" error={errors.accountId}>
              <AccountSelect id={`${idPrefix}-acc`} value={draft.accountId} onChange={(accountId) => onChange({ accountId })} accounts={accounts} />
            </Field>
          </div>

          {credit && (
            <div className="space-y-3 rounded-2xl bg-secondary/60 p-3">
              <Field id={`${idPrefix}-inst`} label="¿En cuántas cuotas?">
                <Select
                  value={draft.installments ?? "1"}
                  onValueChange={(installments) =>
                    onChange({
                      installments,
                      tea: draft.tea ?? (account?.card_tea != null ? String(toNumber(account.card_tea)) : ""),
                    })
                  }
                >
                  <SelectTrigger id={`${idPrefix}-inst`} className="h-11 rounded-xl bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INSTALLMENT_OPTIONS.map((o) => (
                      <SelectItem key={o} value={o}>
                        {o === "1" ? "Al contado (1 cuota)" : `${o} cuotas`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {n && (
                <>
                  <Chips
                    label="Intereses de las cuotas"
                    value={draft.withInterest ? "con" : "sin"}
                    onChange={(v) => onChange({ withInterest: v === "con" })}
                    options={[
                      { value: "sin", label: "Sin intereses" },
                      { value: "con", label: "Con intereses" },
                    ]}
                  />
                  {draft.withInterest && (
                    <Field id={`${idPrefix}-tea`} label="TEA de la tarjeta (%)" error={errors.tea} hint="Sale en tu estado de cuenta o en la app del banco">
                      <Input
                        id={`${idPrefix}-tea`}
                        className="h-11 bg-background"
                        inputMode="decimal"
                        placeholder="Ej. 59.9"
                        value={draft.tea ?? ""}
                        onChange={(e) => onChange({ tea: e.target.value })}
                      />
                    </Field>
                  )}
                  {preview && (
                    <p className="text-[13px] text-muted-foreground">
                      {n} cuotas de <b className="text-foreground">{formatCurrency(preview.cuota)}</b>
                      {preview.interest > 0 ? <> · {formatCurrency(preview.interest)} de intereses (referencial)</> : <> · sin intereses</>}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </>
      )}

      <Field id={`${idPrefix}-date`} label="Fecha" error={errors.date}>
        <Input
          id={`${idPrefix}-date`}
          type="date"
          className="h-11"
          value={draft.date}
          onChange={(e) => onChange({ date: e.target.value })}
        />
      </Field>
    </div>
  );
};

export default TransactionFields;
