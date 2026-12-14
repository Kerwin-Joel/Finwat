import { supabase } from "@/lib/supabase";

// Tarjetas de crédito: todo sale del motor de la base (migración 025), el mismo que usan la app
// Android y el bot de WhatsApp. Las fechas son referenciales (el banco puede moverlas por feriados).

export interface CardStatement {
  start: string;
  close: string;
  due: string;
  /** compras al contado del periodo */
  purchases: number;
  /** cuotas que se facturan en este estado */
  installments: number;
  installments_interest: number;
  /** devoluciones / abonos que no son pagos */
  credits: number;
  billed: number;
  paid: number;
  pending: number;
}

export interface CardInstallmentPurchase {
  transaction_id: string;
  description: string | null;
  purchase_date: string;
  amount: number;
  installments: number;
  billed: number;
  next_amount: number | null;
  next_due: string | null;
  remaining: number | null;
  total_interest: number;
}

export type BuyLevel = "verde" | "ambar" | "rojo";

export interface CardSummary {
  account_id: string;
  name: string;
  configured: boolean;
  credit_limit: number | null;
  debt: number;
  available: number | null;
  closing_day?: number;
  payment_mode?: "fixed_day" | "after_close";
  payment_day?: number | null;
  payment_days_after?: number | null;
  card_tea?: number | null;
  today?: string;
  current?: CardStatement & { days_to_close: number };
  last?: CardStatement & { days_to_due: number; status: "pagado" | "vencido" | "pendiente" };
  buy_today?: {
    due: string;
    days: number;
    max_days: number;
    level: BuyLevel;
    best_day: string;
    best_due: string;
    best_days: number;
  };
  installment_purchases?: CardInstallmentPurchase[];
}

export interface CardEvent {
  date: string;
  kind: "corte" | "pago";
  account_id: string;
  name: string;
  last4: string | null;
  close?: string;
  amount?: number;
  pending?: number;
}

const cardError = (message: string) =>
  /could not find the function|card_summary|card_calendar|card_pay/i.test(message) && /function/i.test(message)
    ? new Error("Las tarjetas de crédito aún no están activadas (migración 025).")
    : new Error(message || "No se pudo consultar la tarjeta. Intenta de nuevo.");

export const getCardSummary = async (accountId: string): Promise<CardSummary> => {
  const { data, error } = await supabase.rpc("card_summary", { p_account: accountId });
  if (error) throw cardError(error.message);
  return data as CardSummary;
};

export const getCardCalendar = async (months = 3): Promise<CardEvent[]> => {
  const { data, error } = await supabase.rpc("card_calendar", { p_months: months });
  if (error) throw cardError(error.message);
  return (data ?? []) as CardEvent[];
};

export interface CardPayResult {
  transfer_id: string;
  interest_id: string | null;
  interest: number;
  summary: CardSummary;
}

/** Paga la tarjeta desde otra cuenta (transferencia). Si el último estado tenía intereses de cuotas, se registran una vez. */
export const payCard = async (cardId: string, fromId: string, amount: number, date?: string): Promise<CardPayResult> => {
  const { data, error } = await supabase.rpc("card_pay", {
    p_card: cardId,
    p_from: fromId,
    p_amount: amount,
    ...(date ? { p_date: date } : {}),
  });
  if (error) throw cardError(error.message);
  return data as CardPayResult;
};
