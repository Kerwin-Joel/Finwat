import { vibrate } from "./haptics";

// Sonidos de dinero, sintetizados al vuelo con Web Audio (sin archivos), igual que la app:
//  · Ingreso: "cha-ching" de moneda, dos golpes metálicos ascendentes con brillo.
//  · Gasto: dos notas suaves que bajan, más discretas.
// En teléfonos con vibración (Android/Chrome) cada golpe va acompañado de un toque.
// Los navegadores solo permiten audio después de un gesto del usuario; como estos sonidos
// suenan tras tocar "Guardar", siempre hay uno.

type Ctx = AudioContext;
let ctx: Ctx | null = null;

const getCtx = (): Ctx | null => {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
};

/** Campanita metálica: parciales inarmónicos con caída exponencial y ataque de 2 ms */
const bell = (c: Ctx, out: AudioNode, at: number, freq: number, gain: number, decay: number) => {
  const partials = [1, 2, 2.76, 5.4, 8.93];
  const amps = [1, 0.45, 0.32, 0.14, 0.06];
  const dec = [1, 1.4, 1.9, 2.8, 4];
  partials.forEach((p, k) => {
    const f = freq * p;
    if (f > c.sampleRate / 2) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    o.frequency.value = f;
    const peak = gain * amps[k];
    const tau = 1 / (decay * dec[k]);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.002);
    g.gain.setTargetAtTime(0, at + 0.002, tau);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + 0.002 + tau * 7);
  });
};

/** Nota suave (seno + 2.º armónico) */
const soft = (c: Ctx, out: AudioNode, at: number, freq: number, gain: number, decay: number) => {
  [
    [freq, 1],
    [freq * 2, 0.18],
  ].forEach(([f, a]) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain * a, at + 0.006);
    g.gain.setTargetAtTime(0, at + 0.006, 1 / decay);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + 0.006 + (7 / decay));
  });
};

/**
 * iPhone/Safari solo deja sonar el audio si el AudioContext se "despierta" durante un toque.
 * El sonido de dinero suena después de guardar (fuera del toque), así que se despierta en el
 * primer toque de la sesión con un búfer en silencio.
 */
export const installAudioUnlock = () => {
  if (typeof window === "undefined") return;
  const unlock = () => {
    const c = getCtx();
    if (!c) return;
    try {
      const src = c.createBufferSource();
      src.buffer = c.createBuffer(1, 1, 22050);
      src.connect(c.destination);
      src.start(0);
    } catch {
      /* nada */
    }
    if (c.state === "running") {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("touchend", unlock, true);
    }
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("touchend", unlock, true);
};

/** Suena al registrar dinero: `income` = entra (moneda), si no sale (dos notas que bajan) */
export const playMoney = (income: boolean) => {
  const c = getCtx();
  if (c) {
    try {
      const master = c.createGain();
      master.gain.value = 0.9;
      master.connect(c.destination);
      const t = c.currentTime + 0.01;
      if (income) {
        bell(c, master, t, 1318.5, 0.22, 9); // E6 "cha"
        bell(c, master, t + 0.085, 1975.5, 0.3, 6); // B6 "ching"
        bell(c, master, t + 0.085, 2637, 0.08, 8); // brillo (E7)
      } else {
        soft(c, master, t, 783.99, 0.2, 11); // G5
        soft(c, master, t + 0.07, 587.33, 0.22, 9); // D5
      }
    } catch {
      /* el audio es un extra: nunca debe romper el guardado */
    }
  }
  vibrate(income ? [12, 63, 18] : [8, 52, 6]);
};

