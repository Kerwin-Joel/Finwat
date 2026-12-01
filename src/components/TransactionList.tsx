import { txOrigin } from "@/lib/origin";
import { ArrowUpDown, ChevronRight, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import FilterSheet from "./transactions/FilterSheet";
import { AnimatePresence, LayoutGroup } from "framer-motion";
import { Button } from "./ui/button";
import TransactionItem from "./TransactionItem";
import { SkeletonTransactionItem } from "./SkeletonLoader";
import type {
  Transaction,
  TransactionFilters,
  SortOption,
} from "../types/transaction";

interface TransactionListProps {
  transactions: Transaction[];
  isLoading: boolean;
  filters?: TransactionFilters;
  onFilterChange?: (filters: TransactionFilters) => void;
  sortOption?: SortOption;
  onSortChange?: (option: SortOption) => void;
  limit?: number;
  showScrollShadow?: boolean;
  enableAdvancedFilters?: boolean;
  onTransactionClick?: (transaction: Transaction) => void;
  /** En Inicio: el título "Movimientos" lleva a la pantalla completa */
  onTitleClick?: () => void;
}

const TransactionList: React.FC<TransactionListProps> = ({
  transactions,
  isLoading,
  filters,
  onFilterChange,
  sortOption,
  onSortChange,
  limit,
  showScrollShadow,
  enableAdvancedFilters = false,
  onTransactionClick,
  onTitleClick,
}) => {
  // El origen se filtra aquí (el servidor no lo conoce para los Yapes antiguos guardados como "import")
  const byOrigin = filters?.origin ? transactions.filter((t) => txOrigin(t) === filters.origin) : transactions;
  const displayTransactions = limit ? byOrigin.slice(0, limit) : byOrigin;
  const [sheetOpen, setSheetOpen] = useState(false);
  const activeFilters = Object.values(filters ?? {}).filter((v) => v !== undefined).length;


  return (
    <div className="space-y-4">
      <div
        className={`flex items-center justify-between sticky top-0 bg-background/90 backdrop-blur-md z-10 py-2 transition-all duration-300`}
      >
        {onTitleClick ? (
          <button
            type="button"
            onClick={onTitleClick}
            className="-ml-1 inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-[17px] font-semibold tracking-[-0.02em] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Movimientos
            <ChevronRight className="h-[18px] w-[18px] text-muted-foreground" aria-hidden="true" />
          </button>
        ) : (
          <h3 className="text-[17px] font-semibold tracking-[-0.02em] px-1">
            Movimientos
          </h3>
        )}
        <div className="flex space-x-2">
          {onSortChange && (
            <Button variant="outline" size="sm" className="h-8 gap-1 rounded-full text-xs" onClick={() => setSheetOpen(true)}>
              <ArrowUpDown className="h-3 w-3" />
              {sortOption === "AMOUNT_DESC" ? "Mayor monto" : sortOption === "AMOUNT_ASC" ? "Menor monto" : "Recientes"}
            </Button>
          )}
          <Button
            variant={activeFilters > 0 ? "default" : "outline"}
            size="sm"
            className="h-8 gap-1 rounded-full text-xs"
            onClick={() => setSheetOpen(true)}
          >
            <SlidersHorizontal className="h-3 w-3" />
            {activeFilters > 0 ? `Filtros · ${activeFilters}` : "Filtrar"}
          </Button>
        </div>
        <FilterSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          sort={sortOption}
          onSortChange={onSortChange}
          filters={filters}
          onFilterChange={onFilterChange}
          advanced={enableAdvancedFilters}
        />

        {/* Gradient Shadow */}
        <div
          className={`absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-b from-background via-background/60 to-transparent translate-y-full pointer-events-none transition-opacity duration-300 ${
            showScrollShadow ? "opacity-100" : "opacity-0"
          }`}
        />
      </div>

      <div className="surface overflow-hidden px-1.5 py-1">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <SkeletonTransactionItem key={i} />
          ))
        ) : displayTransactions.length > 0 ? (
          <LayoutGroup id="transactions">
            <AnimatePresence initial={false} mode="popLayout">
              {displayTransactions.map((transaction, index) => (
                <TransactionItem
                  key={transaction.id}
                  transaction={transaction}
                  index={index}
                  onClick={onTransactionClick}
                />
              ))}
            </AnimatePresence>
          </LayoutGroup>
        ) : (
          <div className="py-10 text-center text-sm text-muted-foreground">
            Aún no hay movimientos. Regístralos aquí o por WhatsApp.
          </div>
        )}
      </div>
    </div>
  );
};

export default TransactionList;
