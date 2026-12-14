import { useRef, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import WhatsAppIcon from "@/assets/WhatsAppIcon";
import FinwatLogo from "@/assets/FinwatLogo";
import { BankBadge, WalletBadge } from "@/components/ui/origin-icon";
import { CATEGORIES } from "@/constants/categories";
import { haptics } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { SortOption, TransactionFilters } from "@/types/transaction";

// "Ordenar y filtrar" — opción B (igual que Android): tarjeta flotante de cristal.
// Movimiento sobrio: la tarjeta sube sin rebote, las secciones aparecen escalonadas, los
// indicadores se deslizan amortiguados y los colores se funden. Se cierra con "Ver…",
// tocando fuera, con Esc o jalando hacia abajo.

const CALM = { type: "spring" as const, bounce: 0, duration: 0.42 };
const EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

const Label = ({ children }: { children: ReactNode }) => (
  <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.06em] text-muted-foreground">{children}</p>
);

/** Segmentos con un indicador blanco que se desliza (sin rebote) */
const Segmented = <T extends string>({ id, items, value, onChange }: { id: string; items: [T, string][]; value: T; onChange: (v: T) => void }) => (
  <div role="radiogroup" className="flex rounded-[14px] bg-foreground/[0.06] p-1 dark:bg-white/[0.07]">
    {items.map(([k, l]) => {
      const on = value === k;
      return (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={on}
          onClick={() => !on && onChange(k)}
          className={cn(
            "relative h-8 flex-1 rounded-[11px] text-[12.5px] font-semibold transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            on ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {on && <motion.span layoutId={`seg-${id}`} transition={CALM} className="absolute inset-0 rounded-[11px] bg-card shadow-[0_2px_8px_rgba(10,23,72,0.14)] dark:bg-[#2A3350]" />}
          <span className="relative">{l}</span>
        </button>
      );
    })}
  </div>
);

/**
 * Mosaico de origen: como en "Ordenar por" y "Tipo", un solo fondo marino viaja hasta el
 * elegido (layoutId, sin rebote) y un destello de luz lo cruza al llegar.
 * El botón no recorta (overflow visible) para que el fondo se vea mientras viaja.
 */
const Tile = ({ on, label, icon, onClick }: { on: boolean; label: string; icon: ReactNode; onClick: () => void }) => (
  <button
    type="button"
    role="radio"
    aria-checked={on}
    onClick={() => !on && onClick()}
    className={cn(
      "relative flex h-[66px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl bg-foreground/[0.05] text-[10.5px] font-semibold transition-colors duration-[240ms] ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-white/[0.06]",
      on ? "text-white" : "text-muted-foreground",
    )}
  >
    {on && (
      <motion.span
        layoutId="origin-bg"
        transition={CALM}
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl bg-[#0A1748] shadow-[0_4px_14px_rgba(10,23,72,0.3)]"
      >
        <motion.span
          key={label}
          className="absolute inset-y-0 w-[80%] bg-gradient-to-r from-transparent via-[#7CC4FF]/35 to-transparent"
          initial={{ left: "-80%" }}
          animate={{ left: "120%" }}
          transition={{ duration: 0.9, ease: EASE }}
        />
      </motion.span>
    )}
    <span className="relative grid h-7 w-7 place-items-center rounded-full bg-white">{icon}</span>
    <span className="relative">{label}</span>
  </button>
);

const ORIGINS: { k: TransactionFilters["origin"] | "ALL"; l: string; icon: ReactNode }[] = [
  { k: "ALL", l: "Todos", icon: <LayoutGrid className="h-3.5 w-3.5 text-[#0A1748]" /> },
  { k: "whatsapp", l: "WhatsApp", icon: <WhatsAppIcon color="#25d366" /> },
  { k: "yape", l: "Yape", icon: <WalletBadge wallet="yape" size={17} /> },
  { k: "plin", l: "Plin", icon: <BankBadge bank="Interbank" size={16} /> },
  { k: "app", l: "App", icon: <FinwatLogo size={16} /> },
];

export const FilterSheet = ({
  open,
  onOpenChange,
  sort,
  onSortChange,
  filters,
  onFilterChange,
  advanced,
  resultCount,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  sort?: SortOption;
  onSortChange?: (s: SortOption) => void;
  filters?: TransactionFilters;
  onFilterChange?: (f: TransactionFilters) => void;
  /** Pantalla Movimientos: además categoría y fechas */
  advanced?: boolean;
  resultCount: number;
}) => {
  const reduce = useReducedMotion();
  const armed = useRef(false);
  const f = filters ?? {};
  const set = (patch: Partial<TransactionFilters>) => {
    haptics.select();
    onFilterChange?.({ ...f, ...patch });
  };
  const dirty = (sort && sort !== "DATE_DESC") || Object.values(f).some((v) => v !== undefined);
  const section = (i: number) => ({
    initial: reduce ? false : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.45, delay: 0.12 + i * 0.07, ease: EASE },
  });

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <DialogPrimitive.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-[#050a1c]/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} />
            </DialogPrimitive.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center px-2.5 pb-[max(12px,env(safe-area-inset-bottom))] md:items-center">
              <DialogPrimitive.Content asChild forceMount>
                <motion.div
                  className="pointer-events-auto flex max-h-[88dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-[28px] border border-white/80 bg-card/[0.94] shadow-[0_30px_60px_-20px_rgba(5,10,28,0.55)] backdrop-blur-xl focus:outline-none dark:border-white/10 dark:bg-card/90"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 120, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: 120, scale: 0.97 }}
                  transition={reduce ? { duration: 0.16 } : { type: "spring", bounce: 0, duration: 0.5 }}
                  style={{ transformOrigin: "50% 100%" }}
                  drag={reduce ? false : "y"}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.7 }}
                  onDrag={(_, info) => {
                    const over = info.offset.y > 96;
                    if (over !== armed.current) {
                      armed.current = over;
                      if (over) haptics.threshold();
                    }
                  }}
                  onDragEnd={(_, info) => {
                    armed.current = false;
                    if (info.offset.y > 96 || info.velocity.y > 700) onOpenChange(false);
                  }}
                >
                  <div className="bg-gradient-to-b from-white/50 to-transparent px-4 pb-4 pt-2.5 dark:from-white/[0.06]">
                    <div className="mx-auto mb-2.5 h-[5px] w-9 rounded-full bg-muted-foreground/25" aria-hidden="true" />
                    <div className="flex items-center">
                      <DialogPrimitive.Title className="flex-1 text-[19px] font-extrabold tracking-[-0.03em]">Ordenar y filtrar</DialogPrimitive.Title>
                      <DialogPrimitive.Description className="sr-only">Elige cómo ordenar y qué movimientos ver</DialogPrimitive.Description>
                      <button
                        type="button"
                        disabled={!dirty}
                        onClick={() => {
                          haptics.tap();
                          onSortChange?.("DATE_DESC");
                          onFilterChange?.({});
                        }}
                        className="rounded-full px-2.5 py-2 text-[13.5px] font-semibold text-brand transition-colors duration-200 disabled:text-muted-foreground/40"
                      >
                        Limpiar
                      </button>
                    </div>

                    <div className="max-h-[56dvh] space-y-3.5 overflow-y-auto overscroll-contain pt-1" onPointerDown={(e) => advanced && e.stopPropagation()}>
                      <LayoutGroup id="filters">
                        {onSortChange && (
                          <motion.div {...section(0)}>
                            <Label>Ordenar por</Label>
                            <Segmented
                              id="sort"
                              value={sort ?? "DATE_DESC"}
                              onChange={(v) => {
                                haptics.select();
                                onSortChange(v);
                              }}
                              items={[["DATE_DESC", "Recientes"], ["AMOUNT_DESC", "Mayor"], ["AMOUNT_ASC", "Menor"]]}
                            />
                          </motion.div>
                        )}
                        <motion.div {...section(1)}>
                          <Label>Tipo</Label>
                          <Segmented
                            id="type"
                            value={f.type ?? "ALL"}
                            onChange={(v) => set({ type: v === "ALL" ? undefined : (v as TransactionFilters["type"]) })}
                            items={[["ALL", "Todos"], ["income", "Ingresos"], ["expense", "Gastos"], ["transfer", "Transf."]]}
                          />
                        </motion.div>
                      </LayoutGroup>
                      <motion.div {...section(2)}>
                        <Label>Registrado por</Label>
                        <LayoutGroup id="origins">
                          <div role="radiogroup" className="flex gap-1.5">
                            {ORIGINS.map((o) => (
                              <Tile key={o.l} label={o.l} icon={o.icon} on={(f.origin ?? "ALL") === o.k} onClick={() => set({ origin: o.k === "ALL" ? undefined : o.k })} />
                            ))}
                          </div>
                        </LayoutGroup>
                      </motion.div>
                      {advanced && (
                        <motion.div {...section(3)} className="space-y-3.5">
                          <div>
                            <Label>Categoría</Label>
                            <div className="flex flex-wrap gap-1.5">
                              {[["", "Todas", ""] as const, ...Object.entries(CATEGORIES).map(([k, c]) => [k, c.label, c.icon] as const)].map(([k, l, icon]) => {
                                const on = (f.category ?? "") === k;
                                return (
                                  <button
                                    key={l}
                                    type="button"
                                    onClick={() => set({ category: (k || undefined) as TransactionFilters["category"] })}
                                    className={cn(
                                      "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors duration-200",
                                      on ? "bg-[#0A1748] text-white" : "bg-foreground/[0.05] text-muted-foreground dark:bg-white/[0.06]",
                                    )}
                                  >
                                    {icon && <span aria-hidden="true">{icon}</span>}
                                    {l}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div>
                            <Label>Fechas</Label>
                            <div className="grid grid-cols-2 gap-2.5">
                              <label className="space-y-1 text-xs text-muted-foreground">
                                Desde
                                <Input type="date" className="h-10" value={f.startDate?.slice(0, 10) ?? ""} onChange={(e) => set({ startDate: e.target.value || undefined })} />
                              </label>
                              <label className="space-y-1 text-xs text-muted-foreground">
                                Hasta
                                <Input type="date" className="h-10" value={f.endDate?.slice(0, 10) ?? ""} onChange={(e) => set({ endDate: e.target.value || undefined })} />
                              </label>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </div>

                    <Button size="lg" className="mt-4 w-full overflow-hidden" onClick={() => onOpenChange(false)}>
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span
                          key={resultCount}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          transition={{ duration: 0.24, ease: EASE }}
                        >
                          {resultCount === 1 ? "Ver 1 movimiento" : `Ver ${resultCount} movimientos`}
                        </motion.span>
                      </AnimatePresence>
                    </Button>
                  </div>
                </motion.div>
              </DialogPrimitive.Content>
            </div>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
};

export default FilterSheet;
