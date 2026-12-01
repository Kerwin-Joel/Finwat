import { create } from "zustand";
import { investmentService } from "../api/investmentService";
import type { InvestmentsOverview, LineDetail } from "../types/investment";
import { cached, invalidate, invalidatePrefix, onCacheReset } from "../lib/dataCache";

// Estado del módulo de inversiones. Nada financiero es optimista: tras cada escritura
// se vuelve a leer de la BD (que es la que calcula cuotas, saldos e imputaciones).

interface InvestmentState {
  overview: InvestmentsOverview | null;
  overviewLoading: boolean;
  overviewError: string | null;
  details: Record<string, LineDetail | undefined>;
  detailLoading: Record<string, boolean | undefined>;
  detailError: Record<string, string | undefined>;
  /** Usan lo guardado; consultan solo la primera vez, si venció o con force */
  fetchOverview: (opts?: { force?: boolean }) => Promise<void>;
  fetchLine: (lineId: string, opts?: { force?: boolean }) => Promise<void>;
  refreshAfterWrite: (lineId?: string) => Promise<void>;
  reset: () => void;
}

const useInvestmentStore = create<InvestmentState>((set, get) => ({
  overview: null,
  overviewLoading: false,
  overviewError: null,
  details: {},
  detailLoading: {},
  detailError: {},

  fetchOverview: async (opts) => {
    set({ overviewLoading: !get().overview, overviewError: null });
    try {
      await cached(
        "inv/overview",
        async () => {
          set({ overview: await investmentService.getOverview() });
          invalidatePrefix("inv/kpi/"); // el detalle de los KPI depende del resumen
        },
        opts?.force,
      );
      set({ overviewLoading: false });
    } catch (err) {
      set({
        overviewError: err instanceof Error ? err.message : "Error al cargar inversiones",
        overviewLoading: false,
      });
    }
  },

  fetchLine: async (lineId, opts) => {
    set((s) => ({
      detailLoading: { ...s.detailLoading, [lineId]: !s.details[lineId] },
      detailError: { ...s.detailError, [lineId]: undefined },
    }));
    try {
      await cached(
        `inv/line/${lineId}`,
        async () => {
          const detail = await investmentService.getLineDetail(lineId);
          set((s) => ({ details: { ...s.details, [lineId]: detail } }));
          invalidate(`inv/audit/${lineId}`); // el historial cambia con la línea
        },
        opts?.force,
      );
      set((s) => ({ detailLoading: { ...s.detailLoading, [lineId]: false } }));
    } catch (err) {
      set((s) => ({
        detailLoading: { ...s.detailLoading, [lineId]: false },
        detailError: {
          ...s.detailError,
          [lineId]: err instanceof Error ? err.message : "Error al cargar la línea",
        },
      }));
    }
  },

  refreshAfterWrite: async (lineId) => {
    await Promise.all([
      get().fetchOverview({ force: true }),
      lineId ? get().fetchLine(lineId, { force: true }) : Promise.resolve(),
    ]);
  },

  reset: () => set({ overview: null, details: {}, detailLoading: {}, detailError: {}, overviewError: null }),
}));

onCacheReset(() => useInvestmentStore.getState().reset());

export default useInvestmentStore;
