import RevealText from "@/components/ui/reveal-text";
import { useCacheGeneration } from "@/lib/dataCache";
import { applyTxFilters } from "@/stores/transactionStore";
import { useEffect, useState } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import useTransactionStore from "../stores/transactionStore";
// import useAccountStore from '../stores/accountStore';
import TransactionList from "../components/TransactionList";
import EditTransactionModal from "../components/EditTransactionModal";
import { Input } from "../components/ui/input";
import { formatCurrency } from "../utils/formatCurrency";
import type { TransactionFilters, Transaction } from "../types/transaction";
import useAccountStore from "../stores/accountStore";

const Transactions = () => {
  const {
    transactions,
    fetchTransactions,
    isLoading,
    filters,
    setFilters,
    setSortOption,
  } = useTransactionStore();
  // const { getTotalIncome, getTotalExpenses } = useAccountStore();

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const { fetchAccounts } = useAccountStore();
  const navigate = useNavigate();

  // Una sola consulta (lib/dataCache); los filtros se aplican en memoria
  const gen = useCacheGeneration();
  useEffect(() => {
    fetchAccounts();
    fetchTransactions();
  }, [fetchAccounts, fetchTransactions, gen]);

  const byFilters = applyTxFilters(transactions, filters);
  const filteredTransactions = byFilters.filter((t) =>
    (t.description ?? "").toLowerCase().includes(searchTerm.toLowerCase()),
  );

  // const totalIncome = getTotalIncome();
  // const totalExpenses = getTotalExpenses();
  const totalIncome = byFilters
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpenses = byFilters
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);

  const handleFilterChange = (newFilters: TransactionFilters) => {
    setFilters(newFilters);
  };

  const handleTransactionClick = (transaction: Transaction) => {
    setSelectedTransaction(transaction);
    setIsEditModalOpen(true);
  };

  const handleCloseEditModal = () => {
    setIsEditModalOpen(false);
    setSelectedTransaction(null);
  };

  return (
    <div className="space-y-6 pt-2 pb-20">
      <div>
        {/* Movimientos ya no está en la barra inferior: se llega desde Inicio y se vuelve aquí */}
        <Button variant="ghost" className="-ml-2 mb-1 h-10 gap-1 px-2 text-muted-foreground md:hidden" onClick={() => navigate("/")}>
          <ArrowLeft className="h-4 w-4" /> Inicio
        </Button>
        <RevealText as="h1" className="text-2xl font-bold" text="Movimientos" />
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col">
          <span className="text-xs text-muted-foreground">
            Ingresos Totales
          </span>
          <span className="text-lg font-bold text-green-500">
            {formatCurrency(totalIncome)}
          </span>
        </div>
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col">
          <span className="text-xs text-muted-foreground">Gastos Totales</span>
          <span className="text-lg font-bold text-red-500">
            {formatCurrency(totalExpenses)}
          </span>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Buscar movimiento..."
          className="pl-9 bg-card"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {/* List */}
      <TransactionList
        transactions={filteredTransactions}
        isLoading={isLoading}
        filters={filters}
        onFilterChange={handleFilterChange}
        sortOption={useTransactionStore((state) => state.sortOption)}
        onSortChange={setSortOption}
        enableAdvancedFilters={true}
        onTransactionClick={handleTransactionClick}
      />

      {/* Edit Modal */}
      <EditTransactionModal
        isOpen={isEditModalOpen}
        onClose={handleCloseEditModal}
        transaction={selectedTransaction}
      />
    </div>
  );
};

export default Transactions;
