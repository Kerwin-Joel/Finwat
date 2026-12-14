import RevealText from "@/components/ui/reveal-text";
import { useCachedQuery } from "@/lib/dataCache";
import { useState, useMemo, useRef } from "react";
import { motion } from "framer-motion";
import {
  Plus,
  TrendingUp,
  TrendingDown,
  DollarSign,
  AlertCircle,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../components/ui/tabs";
import { Progress } from "../components/ui/progress";
import { useToast } from "../hooks/use-toast";
import useAuthStore from "../stores/authStore";
import { loanService } from "../api/loanService";
import type { Loan } from "../types/loan";
import { LOAN_TYPE_CONFIG } from "../types/loan";
import AddLoanModal from "../components/AddLoanModal";
import LoanDetailModal from "../components/LoanDetailModal";
import { aiAvailable, parseSchedule } from "../api/loanAnalysisService";
import { useNavigate } from "react-router-dom";
import { FileText } from "lucide-react";

const fadeUp = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0 } };

const formatCurrency = (n: number) => `S/. ${n.toFixed(2)}`;

const Loans = () => {
  const { user } = useAuthStore();
  const { toast } = useToast();
  // Guardados en memoria (lib/dataCache): se consultan una vez; altas/ediciones actualizan la lista
  const { data: loans, setData: setLoans, loading } = useCachedQuery<Loan[]>(
    user?.id ? `loans:${user.id}` : null,
    async () => {
      await loanService.updateOverdueStatus(user!.id);
      return loanService.getAll(user!.id);
    },
    [],
    () => toast({ title: "Error al cargar préstamos", variant: "destructive" }),
  );
  const [showAdd, setShowAdd] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);
  // Subir cronograma (fotos, recortes o PDF; varias partes del mismo cronograma): la IA lo lee y
  // crea el préstamo con sus cuotas
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const onSchedule = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    setReading(true);
    try {
      const id = await parseSchedule(files);
      const loan = await loanService.getById(id);
      setLoans((prev) => [loan, ...prev.filter((l) => l.id !== id)]);
      toast({ title: "Cronograma leído", description: "Revisa que las cuotas coincidan con las de tu banco." });
      navigate(`/loans/${id}/analysis`);
    } catch (e) {
      toast({ title: "No se pudo leer el cronograma", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const summary = useMemo(() => {
    const active = loans.filter(
      (l) => l.status === "active" || l.status === "overdue",
    );
    const totalGiven = active
      .filter((l) => l.direction === "given")
      .reduce((s, l) => s + l.balance_remaining, 0);
    const totalReceived = active
      .filter((l) => l.direction === "received")
      .reduce((s, l) => s + l.balance_remaining, 0);
    const overdue = loans.filter((l) => l.status === "overdue").length;
    return { totalGiven, totalReceived, overdue };
  }, [loans]);

  const active = useMemo(
    () => loans.filter((l) => l.status === "active" || l.status === "overdue"),
    [loans],
  );
  const paid = useMemo(() => loans.filter((l) => l.status === "paid"), [loans]);

  const LoanCard = ({ loan }: { loan: Loan }) => {
    const typeConf = LOAN_TYPE_CONFIG[loan.type];
    const progress =
      loan.principal > 0
        ? ((loan.principal - loan.balance_remaining) / loan.principal) * 100
        : 100;

    return (
      <motion.div variants={fadeUp}>
        <Card
          className={`border-border/50 bg-card/60 cursor-pointer hover:bg-card/80 transition-colors ${loan.status === "overdue" ? "border-red-500/30" : ""}`}
          onClick={() => setSelectedLoan(loan)}
        >
          <CardContent className="p-4">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center text-xl"
                  style={{ backgroundColor: `${typeConf.color}20` }}
                >
                  {typeConf.icon}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold">{loan.entity_name}</p>
                    <Badge
                      variant="secondary"
                      className="text-[9px] px-1.5 py-0"
                    >
                      {typeConf.label}
                    </Badge>
                    {loan.status === "overdue" && (
                      <Badge
                        variant="destructive"
                        className="text-[9px] px-1.5 py-0"
                      >
                        Vencido
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span
                      className={`text-xs font-medium ${loan.direction === "given" ? "text-green-500" : "text-red-400"}`}
                    >
                      {loan.direction === "given" ? "↑ Prestado" : "↓ Recibido"}
                    </span>
                    {loan.due_date && (
                      <span className="text-xs text-muted-foreground">
                        · Vence{" "}
                        {format(parseISO(loan.due_date), "d MMM yyyy", {
                          locale: es,
                        })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p
                  className={`text-sm font-bold ${loan.direction === "given" ? "text-green-500" : "text-red-400"}`}
                >
                  {formatCurrency(loan.balance_remaining)}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  de {formatCurrency(loan.principal)}
                </p>
              </div>
            </div>

            {/* Progreso */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>
                  {loan.installments_paid}/{loan.installments_total} cuotas
                </span>
                <span>{progress.toFixed(0)}% pagado</span>
              </div>
              <Progress value={progress} className="h-1.5" />
            </div>

            {/* Interés */}
            {loan.interest_rate > 0 && (
              <p className="text-[10px] text-muted-foreground mt-2">
                💹 {loan.interest_rate}%{" "}
                {loan.interest_period === "monthly"
                  ? "mensual"
                  : loan.interest_period}
                {loan.installment_amount &&
                  ` · Cuota: ${formatCurrency(loan.installment_amount)}`}
              </p>
            )}
          </CardContent>
        </Card>
      </motion.div>
    );
  };

  return (
    <div className="space-y-4 pt-2 pb-24">
      <div className="flex items-center justify-between">
        <div>
          <RevealText as="h1" className="text-2xl font-bold" text="Préstamos" />
          <RevealText as="p" className="text-sm text-muted-foreground" text="Gestiona tus préstamos" delay={0.11} />
        </div>
        <div className="flex items-center gap-2">
          {aiAvailable && (
            <>
              <input ref={fileRef} type="file" multiple accept="application/pdf,image/*" className="hidden" onChange={(e) => onSchedule(e.target.files)} />
              <Button size="sm" variant="outline" className="gap-1" disabled={reading} onClick={() => fileRef.current?.click()}>
                <FileText size={14} /> {reading ? "Leyendo…" : "Subir cronograma"}
              </Button>
            </>
          )}
          <Button size="sm" className="gap-1" onClick={() => setShowAdd(true)}>
            <Plus size={14} /> Nuevo
          </Button>
        </div>
      </div>
      {reading && (
        <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground" aria-live="polite">
          Leyendo tu cronograma con IA… puede tardar unos 20 segundos.
        </p>
      )}

      {/* Resumen */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="border-border/50 bg-card/60">
          <CardContent className="p-3 text-center">
            <TrendingUp size={16} className="mx-auto mb-1 text-green-500" />
            <p className="text-sm font-bold text-green-500">
              {formatCurrency(summary.totalGiven)}
            </p>
            <p className="text-[10px] text-muted-foreground">Te deben</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 bg-card/60">
          <CardContent className="p-3 text-center">
            <TrendingDown size={16} className="mx-auto mb-1 text-red-400" />
            <p className="text-sm font-bold text-red-400">
              {formatCurrency(summary.totalReceived)}
            </p>
            <p className="text-[10px] text-muted-foreground">Debes</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 bg-card/60">
          <CardContent className="p-3 text-center">
            <AlertCircle size={16} className="mx-auto mb-1 text-yellow-400" />
            <p className="text-sm font-bold text-yellow-400">
              {summary.overdue}
            </p>
            <p className="text-[10px] text-muted-foreground">Vencidos</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="active">
        <TabsList className="w-full grid grid-cols-2">
          <TabsTrigger value="active">Activos ({active.length})</TabsTrigger>
          <TabsTrigger value="paid">Pagados ({paid.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="active" className="mt-4">
          {loading ? (
            <p className="text-center text-muted-foreground text-sm py-8">
              Cargando...
            </p>
          ) : active.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <DollarSign
                size={40}
                className="mx-auto text-muted-foreground/30"
              />
              <p className="text-muted-foreground text-sm">
                No tienes préstamos activos
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowAdd(true)}
              >
                <Plus size={13} className="mr-1" /> Agregar préstamo
              </Button>
            </div>
          ) : (
            <motion.div
              className="space-y-3"
              initial="hidden"
              animate="show"
              variants={{ show: { transition: { staggerChildren: 0.06 } } }}
            >
              {/* Vencidos primero */}
              {active.filter((l) => l.status === "overdue").length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-red-400 mb-2">
                    ⚠️ Vencidos
                  </p>
                  {active
                    .filter((l) => l.status === "overdue")
                    .map((l) => (
                      <LoanCard key={l.id} loan={l} />
                    ))}
                </div>
              )}
              {active.filter((l) => l.status === "active").length > 0 && (
                <div>
                  {active.filter((l) => l.status === "overdue").length > 0 && (
                    <p className="text-xs font-semibold text-muted-foreground mb-2 mt-4">
                      Al día
                    </p>
                  )}
                  {active
                    .filter((l) => l.status === "active")
                    .map((l) => (
                      <LoanCard key={l.id} loan={l} />
                    ))}
                </div>
              )}
            </motion.div>
          )}
        </TabsContent>

        <TabsContent value="paid" className="mt-4">
          {paid.length === 0 ? (
            <div className="text-center py-12">
              <DollarSign
                size={40}
                className="mx-auto text-muted-foreground/30"
              />
              <p className="text-muted-foreground text-sm mt-2">
                No hay préstamos pagados
              </p>
            </div>
          ) : (
            <motion.div
              className="space-y-3"
              initial="hidden"
              animate="show"
              variants={{ show: { transition: { staggerChildren: 0.06 } } }}
            >
              {paid.map((l) => (
                <LoanCard key={l.id} loan={l} />
              ))}
            </motion.div>
          )}
        </TabsContent>
      </Tabs>

      <AddLoanModal
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        onCreated={(loan) => {
          setLoans((prev) => [loan, ...prev]);
          setShowAdd(false);
        }}
      />

      {selectedLoan && (
        <LoanDetailModal
          isOpen={!!selectedLoan}
          loan={selectedLoan}
          onClose={() => setSelectedLoan(null)}
          onUpdated={(updated) => {
            setLoans((prev) =>
              prev.map((l) => (l.id === updated.id ? updated : l)),
            );
            setSelectedLoan(updated);
          }}
          onDeleted={(id) => {
            setLoans((prev) => prev.filter((l) => l.id !== id));
            setSelectedLoan(null);
          }}
        />
      )}
    </div>
  );
};

export default Loans;
