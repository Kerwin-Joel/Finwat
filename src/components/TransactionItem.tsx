import { forwardRef, useEffect, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { Transaction } from "../types/transaction";
import useCategoryStore from "../stores/categoryStore";
import { formatCurrency } from "../utils/formatCurrency";
import { formatDate } from "../utils/dateUtils";
import { OriginIcon } from "@/components/ui/origin-icon";
import { EASE_OUT } from "@/lib/motion";
import useTransactionStore from "../stores/transactionStore";
import { WaveSweep } from "@/components/ui/wave-sweep";
import useAccountStore from "../stores/accountStore";
import { ArrowLeftRight } from "lucide-react";

interface TransactionItemProps {
  transaction: Transaction;
  index: number;
  onClick?: (transaction: Transaction) => void;
}

// layout: al reordenar, cada fila se desliza a su nueva posición (FLIP) en vez de saltar.
const TransactionItem = forwardRef<HTMLButtonElement, TransactionItemProps>(({
  transaction,
  index,
  onClick,
}, ref) => {
  const { getCategory } = useCategoryStore();
  const reduce = useReducedMotion();
  const categoryData = getCategory(transaction.category);
  const isIncome = transaction.type === "income";
  // Transferencia entre cuentas propias (p. ej. pagar la tarjeta): ni ingreso ni gasto
  const isTransfer = transaction.type === "transfer";
  const accounts = useAccountStore((s) => s.accounts);
  const accName = (id?: string | null) => accounts.find((a) => a.id === id)?.name ?? "Cuenta";
  // Fila recién agregada/editada: la onda pasa por ella una vez y se lleva a la vista
  const highlighted = useTransactionStore((s) => s.highlightId === transaction.id);
  const clearHighlight = useTransactionStore((s) => s.clearHighlight);
  const localRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!highlighted) return;
    const t = setTimeout(() => localRef.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }), 250);
    return () => clearTimeout(t);
  }, [highlighted, reduce]);

  return (
    <motion.button
      ref={(el) => {
        localRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) ref.current = el;
      }}
      type="button"
      layout={reduce ? false : "position"}
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, transition: { duration: 0.2, ease: EASE_OUT } }}
      transition={{
        delay: Math.min(index, 10) * 0.035,
        duration: 0.45,
        ease: EASE_OUT,
        layout: { type: "spring", stiffness: 260, damping: 32, mass: 0.9, delay: 0 },
      }}
      className="relative isolate flex w-full items-center justify-between gap-3 overflow-hidden rounded-xl px-2.5 py-3 text-left transition-colors duration-200 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-accent"
      onClick={() => onClick?.(transaction)}
    >
      {highlighted && <WaveSweep delay={450} onDone={clearHighlight} />}
      <div className="flex min-w-0 items-center gap-3">
        <div
          className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-lg"
          style={{ backgroundColor: isTransfer ? "hsl(var(--secondary))" : `${categoryData.color}18` }}
        >
          {isTransfer ? (
            <ArrowLeftRight className="h-[18px] w-[18px] text-sky-600 dark:text-sky-400" aria-hidden="true" />
          ) : categoryData.type === "image" ? (
            <img
              src={categoryData.icon}
              alt={categoryData.label}
              className="h-full w-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
          ) : (
            <span aria-hidden="true">{categoryData.icon}</span>
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium tracking-[-0.01em] text-foreground">
            {transaction.description}
          </p>
          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <OriginIcon t={transaction} color={categoryData.color} />
            {isTransfer ? (
              <span className="truncate">
                {accName(transaction.account_id)} → {accName(transaction.to_account_id)}
              </span>
            ) : (
              <span>
                {categoryData.label}
                {transaction.installments && transaction.installments > 1 ? ` · ${transaction.installments} cuotas` : ""}
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span>{formatDate(transaction.transaction_date + "T12:00:00")}</span>
          </div>
        </div>
      </div>
      <p
        className={`num shrink-0 text-[14px] font-semibold ${isIncome ? "text-positive" : isTransfer ? "text-muted-foreground" : "text-foreground"}`}
      >
        {isIncome ? "+" : isTransfer ? "" : "−"}
        {formatCurrency(transaction.amount)}
      </p>
    </motion.button>
  );
});
TransactionItem.displayName = "TransactionItem";

export default TransactionItem;
