import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/**
 * Datos en memoria: cada consulta se hace UNA vez y las páginas reutilizan lo guardado.
 *
 * Cuándo se vuelve a pedir al servidor:
 *  · Al cambiar algo (crear/editar/borrar): los stores actualizan su lista o fuerzan la carga.
 *  · Al tocar "Reintentar"/refrescar (force).
 *  · Al volver a la pestaña tras más de 5 min oculta: todo vence y la página visible recarga
 *    sola (sus efectos dependen de useCacheGeneration). Así aparece lo que llegó por WhatsApp.
 *
 * Si dos componentes piden lo mismo a la vez, se hace una sola consulta y ambos la esperan.
 */

const STALE_AFTER_MS = 5 * 60_000;

const loadedAt = new Map<string, number>();
const running = new Map<string, Promise<void>>();
const values = new Map<string, unknown>();
let generation = 0;
const listeners = new Set<() => void>();
let hiddenSince = 0;

const bump = () => {
  generation++;
  listeners.forEach((l) => l());
};

/** Ejecuta `load` solo si `key` nunca se cargó o venció (o si `force`). */
export function cached(key: string, load: () => Promise<void>, force = false): Promise<void> {
  if (!force && loadedAt.has(key)) return Promise.resolve();
  const current = running.get(key);
  if (current) return current;
  if (import.meta.env.DEV) console.debug("[dataCache] consulta:", key);
  const p = load()
    .then(() => {
      loadedAt.set(key, Date.now());
    })
    .finally(() => running.delete(key));
  running.set(key, p);
  return p;
}

/** Igual que `cached`, pero guarda y devuelve el valor (para datos sin store propio). */
export async function cachedValue<T>(key: string, load: () => Promise<T>, force = false): Promise<T> {
  await cached(key, async () => { values.set(key, await load()); }, force);
  return values.get(key) as T;
}

export const peekValue = <T,>(key: string): T | undefined => values.get(key) as T | undefined;
export const setValue = <T,>(key: string, v: T) => { values.set(key, v); };

/** Marca `key` como vencida: la próxima vez que se pida se consulta otra vez. */
export const invalidate = (key: string) => { loadedAt.delete(key); };
export const invalidatePrefix = (prefix: string) => {
  for (const k of [...loadedAt.keys()]) if (k.startsWith(prefix)) loadedAt.delete(k);
};

const resetters = new Set<() => void>();
/** Los stores registran aquí cómo vaciarse al cerrar sesión. */
export const onCacheReset = (fn: () => void) => { resetters.add(fn); };

/** Al cerrar sesión: se olvida todo lo de esa cuenta. */
export const resetCache = () => {
  loadedAt.clear();
  values.clear();
  resetters.forEach((fn) => fn());
  bump();
};

/** Cambia cuando todo vence: úsalo como dependencia de los efectos que cargan datos. */
export const useCacheGeneration = () =>
  useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => generation,
  );

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      hiddenSince = Date.now();
      return;
    }
    const away = hiddenSince ? Date.now() - hiddenSince : 0;
    hiddenSince = 0;
    if (away > STALE_AFTER_MS) {
      loadedAt.clear();
      bump();
    }
  });
}

/**
 * Lista/valor guardado en memoria para páginas sin store (préstamos, recordatorios, metas).
 * `key` null = aún no hay usuario. `setData` actualiza la pantalla y lo guardado a la vez.
 */
export function useCachedQuery<T>(
  key: string | null,
  load: () => Promise<T>,
  initial: T,
  onError?: (e: unknown) => void,
) {
  const gen = useCacheGeneration();
  const [data, setDataState] = useState<T>(() => (key ? (peekValue<T>(key) ?? initial) : initial));
  const [loading, setLoading] = useState(() => !(key && values.has(key)));

  const run = useCallback(
    async (force = false) => {
      if (!key) return;
      if (!values.has(key)) setLoading(true);
      try {
        const v = await cachedValue(key, load, force);
        setDataState(v);
      } catch (e) {
        onError?.(e);
      } finally {
        setLoading(false);
      }
    },
    // load/onError cambian en cada render; la clave identifica la consulta
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  useEffect(() => {
    void run(false);
  }, [run, gen]);

  const setData = useCallback(
    (u: T | ((prev: T) => T)) =>
      setDataState((prev) => {
        const next = typeof u === "function" ? (u as (p: T) => T)(prev) : u;
        if (key) values.set(key, next);
        return next;
      }),
    [key],
  );

  return { data, setData, loading, reload: () => run(true) };
}
