// Lenguaje de vibraciones de Finwat: el mismo de la app de Android (util/Haptics.kt). Pocas,
// con significado y siempre la misma para la misma intención: la vibración confirma lo que el
// ojo ya ve, nunca lo reemplaza.
//
// | Intención   | Cuándo                                                          |
// |-------------|-----------------------------------------------------------------|
// | tap         | Botones y enlaces (automático)                                  |
// | select      | Cambiar de opción: pestañas, segmentos, opciones (automático)   |
// | toggle      | Interruptores y mostrar/ocultar montos (automático)             |
// | threshold   | Un gesto cruza su punto de no retorno (cerrar hoja, tarjeta)    |
// | heavy       | Confirmar algo destructivo (botón "destructive", automático)    |
// | success     | Se guardó algo (junto al estallido de onda)                     |
// | error       | Falló o faltan datos (aviso rojo, formulario incompleto)        |
// | playMoney() | Movimientos de dinero: patrón propio sincronizado con el sonido |
//
// Android (Chrome, Samsung Internet, Firefox): navigator.vibrate con el patrón de cada intención.
// iPhone (iOS 18+, Safari y cualquier navegador de iOS): no existe navigator.vibrate, pero tocar
// un <input type="checkbox" switch> produce el "tic" del sistema; se usa uno invisible. iOS solo
// lo permite durante un toque del usuario y tiene un único tic, así que los patrones se aproximan
// con tics seguidos (éxito = 2, error = 3). En iOS más viejos o escritorio no hace nada.
//
// Lo automático sale de un único escucha global (installHaptics) que lee la semántica del
// elemento tocado: role="tab|radio|option|menuitemradio" → select (solo si cambia),
// role="switch" → toggle, botones/enlaces → tap. Se puede ajustar con data-haptic:
// "tap" | "select" | "toggle" | "heavy" | "none".

const canVibrate = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
const isIOS =
  typeof navigator !== "undefined" &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** Un tic del motor háptico de iOS (switch nativo invisible) */
const iosTick = () => {
  try {
    const label = document.createElement("label");
    label.ariaHidden = "true";
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {
    /* sin háptica */
  }
};

/** Patrón propio (p. ej. sincronizado con un sonido); en iOS se aproxima con tics */
export const vibrate = (pattern: number | number[]) => {
  try {
    if (canVibrate) {
      navigator.vibrate(pattern);
      return;
    }
    if (!isIOS || typeof document === "undefined") return;
    // Un tic por cada pulso del patrón (posiciones pares), con su pausa real entre ellos
    const parts = Array.isArray(pattern) ? pattern : [pattern];
    let at = 0;
    parts.forEach((ms, i) => {
      if (i % 2 === 0) {
        if (at === 0) iosTick();
        else setTimeout(iosTick, at);
      }
      at += Math.max(ms, i % 2 === 0 ? 0 : 60);
    });
  } catch {
    /* sin vibración */
  }
};

export const haptics = {
  tap: () => vibrate(6),
  select: () => vibrate(4),
  toggle: (on: boolean) => vibrate(on ? [5, 40, 9] : [9, 40, 5]),
  threshold: () => vibrate(12),
  heavy: () => vibrate(22),
  success: () => vibrate([10, 60, 16]),
  error: () => vibrate([14, 50, 14, 50, 14]),
};

const SELECTABLE = '[role="tab"],[role="radio"],[role="option"],[role="menuitemradio"]';

const isSelected = (el: Element) =>
  el.getAttribute("aria-selected") === "true" ||
  el.getAttribute("aria-checked") === "true" ||
  el.getAttribute("aria-pressed") === "true" ||
  el.getAttribute("data-state") === "active" ||
  el.getAttribute("data-state") === "checked";

const onClickCapture = (e: MouseEvent) => {
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;
  const el = target.closest<HTMLElement>(`[data-haptic],${SELECTABLE},[role="switch"],button,a[href],[role="button"]`);
  if (!el || el.matches(":disabled,[aria-disabled='true']")) return;

  const explicit = el.dataset.haptic;
  if (explicit === "none") return;
  if (explicit === "heavy") return haptics.heavy();
  if (explicit === "toggle") return haptics.toggle(!isSelected(el));
  if (explicit === "select") return isSelected(el) ? undefined : haptics.select();
  if (explicit === "tap") return haptics.tap();

  // Se lee ANTES de que React actualice (fase de captura): solo vibra si la selección cambia
  if (el.matches(SELECTABLE)) return isSelected(el) ? undefined : haptics.select();
  if (el.matches('[role="switch"]')) return haptics.toggle(!isSelected(el));
  haptics.tap();
};

let installed = false;
/** Activa las vibraciones automáticas (una vez, al montar la app) */
export const installHaptics = () => {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("click", onClickCapture, { capture: true });
};
