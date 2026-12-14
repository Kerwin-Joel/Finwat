import type { TransactionCategory, TransactionType } from "@/types/transaction";

// Borrador de un movimiento en los formularios de Nuevo/Editar movimiento.
export interface TransactionDraft {
  type: TransactionType;
  amount: string;
  description: string;
  category: TransactionCategory;
  accountId: string;
  date: string; // yyyy-MM-dd
  /** Transferencia: cuenta destino */
  toAccountId?: string;
  /** Compra con tarjeta de crédito: número de cuotas ("1" = al contado) */
  installments?: string;
  /** Cuotas con intereses */
  withInterest?: boolean;
  /** TEA % de las cuotas */
  tea?: string;
}

const num = (v?: string) => Number((v ?? "").replace(",", "."));

/** Cuotas del borrador (null = al contado) */
export const draftInstallments = (d: TransactionDraft) => {
  const n = Math.round(num(d.installments));
  return d.type === "expense" && n > 1 ? n : null;
};

/** TEA del borrador (0 = sin intereses) */
export const draftTea = (d: TransactionDraft) => (draftInstallments(d) && d.withInterest ? num(d.tea) : null);

export const draftErrors = (d: TransactionDraft, touched: boolean) => {
  const n = num(d.amount);
  const transfer = d.type === "transfer";
  const tea = draftTea(d);
  return {
    amount: touched && (!d.amount || !Number.isFinite(n) || n <= 0) ? "Ingresa un monto mayor a 0" : null,
    // En una transferencia la descripción es opcional ("Transferencia")
    description: touched && !transfer && !d.description.trim() ? "Escribe una descripción" : null,
    accountId: touched && !d.accountId ? "Elige una cuenta" : null,
    toAccountId:
      touched && transfer && !d.toAccountId
        ? "Elige a qué cuenta va"
        : touched && transfer && d.toAccountId === d.accountId
          ? "Elige dos cuentas distintas"
          : null,
    tea: touched && tea !== null && (!Number.isFinite(tea) || tea <= 0 || tea > 1000) ? "Escribe la TEA, p. ej. 45" : null,
    date: touched && !d.date ? "Elige la fecha" : null,
  };
};

/**
 * Lo que se guarda en Supabase a partir del borrador. Los campos de la migración 025 solo se
 * envían si se usan (o si hay que borrarlos al editar: `before`), para que lo demás funcione igual.
 */
export const draftPayload = (d: TransactionDraft, before?: { to_account_id?: string | null; installments?: number | null }) => {
  const transfer = d.type === "transfer";
  const installments = draftInstallments(d);
  return {
    type: d.type,
    amount: num(d.amount),
    description: d.description.trim() || (transfer ? "Transferencia" : ""),
    category: d.category,
    account_id: d.accountId,
    transaction_date: d.date,
    ...(transfer ? { to_account_id: d.toAccountId ?? null } : before?.to_account_id ? { to_account_id: null } : {}),
    ...(installments
      ? { installments, installment_tea: draftTea(d) ?? 0 }
      : before?.installments
        ? { installments: null, installment_tea: null }
        : {}),
  };
};
