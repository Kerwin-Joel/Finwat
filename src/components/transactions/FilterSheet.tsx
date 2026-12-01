import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import BottomSheet from "@/components/investments/BottomSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import WhatsAppIcon from "@/assets/WhatsAppIcon";
import { BankBadge, WalletBadge } from "@/components/ui/origin-icon";
import { CATEGORIES } from "@/constants/categories";
import { cn } from "@/lib/utils";
import type { SortOption, TransactionFilters } from "@/types/transaction";

// "Ordenar y filtrar" (igual que Android): hoja inferior con píldoras que se aplican al tocar.

const Pill = ({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) => {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      animate={reduce ? undefined : { scale: selected ? 1 : 0.98 }}
      transition={{ type: "spring", stiffness: 600, damping: 30 }}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-border font-medium text-muted-foreground hover:bg-muted",
      )}
    >
      {children}
    </motion.button>
  );
};

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="space-y-2.5">
    <p className="text-xs font-semibold text-muted-foreground">{title}</p>
    <div role="radiogroup" aria-label={title} className="flex flex-wrap gap-2">
      {children}
    </div>
  </div>
);

const Ring = ({ selected, children }: { selected: boolean; children: ReactNode }) => (
  <span className={cn("grid h-5 w-5 place-items-center rounded-full", selected && "bg-white")}>{children}</span>
);

export const FilterSheet = ({
  open,
  onOpenChange,
  sort,
  onSortChange,
  filters,
  onFilterChange,
  advanced,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  sort?: SortOption;
  onSortChange?: (s: SortOption) => void;
  filters?: TransactionFilters;
  onFilterChange?: (f: TransactionFilters) => void;
  /** Pantalla Movimientos: además categoría y fechas */
  advanced?: boolean;
}) => {
  const f = filters ?? {};
  const set = (patch: Partial<TransactionFilters>) => onFilterChange?.({ ...f, ...patch });
  const dirty = (sort && sort !== "DATE_DESC") || Object.values(f).some((v) => v !== undefined);

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Ordenar y filtrar"
      footer={
        <div className="flex gap-2.5">
          <Button
            variant="outline"
            disabled={!dirty}
            onClick={() => {
              onSortChange?.("DATE_DESC");
              onFilterChange?.({});
            }}
          >
            Limpiar
          </Button>
          <Button className="flex-1" onClick={() => onOpenChange(false)}>
            Ver resultados
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pt-1">
        {onSortChange && (
          <Section title="Ordenar por">
            {([["DATE_DESC", "Más recientes"], ["AMOUNT_DESC", "Mayor monto"], ["AMOUNT_ASC", "Menor monto"]] as const).map(([k, l]) => (
              <Pill key={k} selected={(sort ?? "DATE_DESC") === k} onClick={() => onSortChange(k)}>
                {l}
              </Pill>
            ))}
          </Section>
        )}

        <Section title="Tipo">
          {([[undefined, "Todos"], ["income", "Ingresos"], ["expense", "Gastos"]] as const).map(([k, l]) => {
            const sel = f.type === k;
            return (
              <Pill key={l} selected={sel} onClick={() => set({ type: k })}>
                {k === "income" && <ArrowDownLeft className={cn("h-3.5 w-3.5", !sel && "text-positive")} />}
                {k === "expense" && <ArrowUpRight className={cn("h-3.5 w-3.5", !sel && "text-destructive")} />}
                {l}
              </Pill>
            );
          })}
        </Section>

        <Section title="Registrado por">
          {([[undefined, "Todos"], ["whatsapp", "WhatsApp"], ["yape", "Yape"], ["plin", "Plin"], ["app", "App"]] as const).map(([k, l]) => {
            const sel = f.origin === k;
            return (
              <Pill key={l} selected={sel} onClick={() => set({ origin: k })}>
                {k === "whatsapp" && <WhatsAppIcon color={sel ? "currentColor" : "#25d366"} />}
                {k === "yape" && <Ring selected={sel}><WalletBadge wallet="yape" size={15} /></Ring>}
                {k === "plin" && <Ring selected={sel}><BankBadge bank="Interbank" size={15} /></Ring>}
                {k === "app" && <Wallet className={cn("h-3.5 w-3.5", !sel && "text-brand")} />}
                {l}
              </Pill>
            );
          })}
        </Section>

        {advanced && (
          <>
            <Section title="Categoría">
              <Pill selected={!f.category} onClick={() => set({ category: undefined })}>
                Todas
              </Pill>
              {Object.entries(CATEGORIES).map(([k, c]) => (
                <Pill key={k} selected={f.category === k} onClick={() => set({ category: k as TransactionFilters["category"] })}>
                  <span aria-hidden="true">{c.icon}</span>
                  {c.label}
                </Pill>
              ))}
            </Section>
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-muted-foreground">Fechas</p>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-muted-foreground">
                  Desde
                  <Input type="date" className="h-11" value={f.startDate?.slice(0, 10) ?? ""} onChange={(e) => set({ startDate: e.target.value || undefined })} />
                </label>
                <label className="space-y-1 text-xs text-muted-foreground">
                  Hasta
                  <Input type="date" className="h-11" value={f.endDate?.slice(0, 10) ?? ""} onChange={(e) => set({ endDate: e.target.value || undefined })} />
                </label>
              </div>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
};

export default FilterSheet;
