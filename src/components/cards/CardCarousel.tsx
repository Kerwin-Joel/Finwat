import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  animate,
  motion,
  motionValue,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
  type PanInfo,
} from "framer-motion";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { isCreditCard, type Account } from "@/types/account";
import type { Transaction } from "@/types/transaction";
import AccountCard from "@/components/AccountCard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EASE_OUT } from "@/lib/motion";
import { haptics } from "@/lib/haptics";

// Pila de tarjetas tipo billetera, con la misma física que la app (estilo Wallet):
//  · La tarjeta sigue al dedo 1:1, se eleva un poco al tocarla y se inclina levemente; las
//    de atrás avanzan en proporción al arrastre.
//  · Al soltar decide por velocidad (un toque rápido basta) o por distancia (30 % del ancho).
//    Sale volando con la MISMA velocidad del dedo (sin frenazo), pasa al fondo y reaparece.
//  · Todo es interrumpible: puedes volver a tomar una tarjeta a mitad de animación.
//  · Los valores animados son MotionValues: cero renders de React por cuadro.
//  · Vibración sutil al cruzar el umbral de cambio (en teléfonos que la soportan).
const PEEK = 14; // px que asoma cada tarjeta de atrás
const VISIBLE_BEHIND = 2;
const FLING = 380; // px/s

// Springs sin rebote (como UIKit), un poco más vivos para el regreso al soltar
const SETTLE = { type: "spring" as const, stiffness: 360, damping: 38 };
const SNAP_BACK = { type: "spring" as const, stiffness: 520, damping: 37 };
const LIFT = { type: "spring" as const, stiffness: 700, damping: 53 };
const EASE_OUT_CUBIC: [number, number, number, number] = [0.33, 1, 0.68, 1];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type CardMotion = {
  pos: MotionValue<number>; // posición en la pila (0 = frente)
  x: MotionValue<number>; // arrastre / vuelo horizontal (px)
  lift: MotionValue<number>; // 0→1 mientras el dedo la sostiene
  enter: MotionValue<number>; // 0→1 al reaparecer al fondo
};

/** Una tarjeta de la pila: capa 1 = lugar en la pila, capa 2 = el dedo */
const StackCard = ({
  m,
  progress,
  width,
  followsDrag,
  zIndex,
  onClick,
  children,
}: {
  m: CardMotion;
  progress: MotionValue<number>;
  width: MotionValue<number>;
  followsDrag: boolean;
  zIndex: number;
  onClick?: () => void;
  children: ReactNode;
}) => {
  // La del frente (y las que vuelan) no avanzan con el arrastre; las de atrás sí
  const follow = useMotionValue(followsDrag ? 1 : 0);
  useEffect(() => follow.set(followsDrag ? 1 : 0), [followsDrag, follow]);
  const pv = useTransform([m.pos, progress, follow], ([p, pr, f]: number[]) => (f ? p : Math.max(p - pr, 0)));
  const y = useTransform(pv, (v) => -v * PEEK);
  const scale = useTransform([pv, m.enter], ([v, e]: number[]) => (1 - v * 0.05) * (0.94 + 0.06 * e));
  const opacity = useTransform([pv, m.enter], ([v, e]: number[]) =>
    e * (v <= VISIBLE_BEHIND ? 1 : clamp01(1 - (v - VISIBLE_BEHIND) * 2)),
  );
  const dim = useTransform(pv, (v) => Math.min(v * 0.14, 0.3));
  const rotate = useTransform([m.x, width], ([x, w]: number[]) => (x / w) * 5);
  const liftScale = useTransform(m.lift, (l) => 1 + 0.02 * l);
  const xOpacity = useTransform([m.x, width], ([x, w]: number[]) => 1 - clamp01((Math.abs(x) / w - 0.65) / 0.5));

  return (
    <motion.div
      className={cn("relative h-full [grid-area:1/1]", onClick && "cursor-pointer")}
      style={{ y, scale, opacity, zIndex, transformOrigin: "50% 0%" }}
      onClick={onClick}
    >
      <motion.div
        className="relative h-full"
        style={{ x: m.x, rotate, scale: liftScale, opacity: xOpacity, transformOrigin: "50% 130%" }}
      >
        {children}
        {/* Profundidad: las de atrás un poco más oscuras */}
        <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[28px] bg-black" style={{ opacity: dim }} />
      </motion.div>
    </motion.div>
  );
};

const CardCarousel = ({
  accounts,
  transactions,
  onAdd,
}: {
  accounts: Account[];
  transactions: Transaction[];
  onAdd: () => void;
}) => {
  const reduce = !!useReducedMotion();
  const navigate = useNavigate();
  const [active, setActive] = useState(0);
  const [flying, setFlying] = useState<string[]>([]);
  const n = accounts.length;
  const multiple = n > 1;
  const current = Math.min(active, Math.max(n - 1, 0));
  const behind = Math.min(n - 1, VISIBLE_BEHIND);
  const frontAccount = accounts[current] as Account | undefined;

  // Refs para los manejadores (se llaman desde animaciones y gestos, fuera del render)
  const cur = useRef(current);
  const flyingRef = useRef(new Set<string>());
  const accountsRef = useRef(accounts);
  useLayoutEffect(() => {
    cur.current = current;
    accountsRef.current = accounts;
  });
  const width = useMotionValue(1);
  const box = useRef<HTMLDivElement>(null);
  const armed = useRef(false);

  const relOf = (i: number, c: number) => (i - c + n) % n;
  const relNow = (i: number) => relOf(i, cur.current);

  // Física de cada tarjeta (se crea una vez por cuenta y vive mientras el carrusel exista)
  const [motions] = useState(() => new Map<string, CardMotion>());
  const motionOf = (id: string, rel = 0): CardMotion => {
    let m = motions.get(id);
    if (!m) {
      m = { pos: motionValue(rel), x: motionValue(0), lift: motionValue(0), enter: motionValue(1) };
      motions.set(id, m);
    }
    return m;
  };
  accounts.forEach((a, i) => motionOf(a.id, relOf(i, current)));

  /** Cuánto avanzan las de atrás mientras arrastras la del frente (0..1) */
  const progress = useMotionValue(0);
  const frontId = accounts[current]?.id;
  useEffect(() => {
    if (!frontId) return;
    const m = motionOf(frontId);
    const update = (x: number) => progress.set(clamp01(Math.abs(x) / (width.get() * 0.55)));
    update(m.x.get());
    return m.x.on("change", update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frontId]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => width.set(Math.max(el.offsetWidth, 1)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);

  // Ingresos y gastos de cada cuenta a partir de sus movimientos. Las transferencias (p. ej. pagar
  // la tarjeta) mueven el saldo pero no son ingreso ni gasto: van aparte en "net".
  const stats = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; net: number }>();
    const of = (id: string) => {
      let s = map.get(id);
      if (!s) map.set(id, (s = { income: 0, expense: 0, net: 0 }));
      return s;
    };
    for (const t of transactions) {
      const amount = Number(t.amount);
      if (t.type === "income") {
        of(t.account_id).income += amount;
        of(t.account_id).net += amount;
      } else if (t.type === "expense") {
        of(t.account_id).expense += amount;
        of(t.account_id).net -= amount;
      } else if (t.type === "transfer") {
        of(t.account_id).net -= amount;
        if (t.to_account_id) of(t.to_account_id).net += amount;
      }
    }
    return map;
  }, [transactions]);

  const settleAll = (c?: number) => {
    const at = c ?? cur.current;
    accountsRef.current.forEach((a, i) => {
      if (flyingRef.current.has(a.id)) return;
      const m = motionOf(a.id);
      const rel = relOf(i, at);
      if (reduce) m.pos.jump(rel);
      else animate(m.pos, rel, SETTLE);
    });
  };
  useEffect(() => {
    settleAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts.map((a) => a.id).join()]);

  const setCurrent = (c: number) => {
    cur.current = c;
    setActive(c);
  };

  /** La del frente sale volando en `dir` (±1) a la velocidad `v` (px/s), pasa al fondo y reaparece */
  const throwFront = (dir: number, v = 0) => {
    const list = accountsRef.current;
    if (list.length < 2) return;
    const front = list[cur.current];
    const m = motionOf(front.id);
    // "Hornea" el avance de las de atrás para que no salten al cambiar de frente
    const prog = progress.get();
    list.forEach((a, i) => {
      if (i !== cur.current && !flyingRef.current.has(a.id)) {
        const mm = motionOf(a.id);
        mm.pos.jump(Math.max(mm.pos.get() - prog, 0));
      }
    });
    progress.set(0);
    flyingRef.current.add(front.id);
    setFlying([...flyingRef.current]);
    const next = (cur.current + 1) % list.length;
    setCurrent(next);
    settleAll(next);
    animate(m.lift, 0, LIFT);

    const home = () => {
      flyingRef.current.delete(front.id);
      setFlying([...flyingRef.current]);
      const idx = accountsRef.current.findIndex((a) => a.id === front.id);
      m.x.jump(0);
      if (idx < 0) return;
      const rel = relNow(idx);
      if (reduce) {
        m.pos.jump(rel);
        m.enter.jump(1);
      } else {
        m.pos.jump(rel + 0.5);
        m.enter.jump(0);
        animate(m.pos, rel, SETTLE);
        animate(m.enter, 1, { duration: 0.38, ease: EASE_OUT });
      }
    };
    if (reduce) return home();
    // Sigue con la velocidad del dedo: EaseOutCubic arranca a 3·d/t → t = 3·d/v
    const w = width.get();
    const target = dir * w * 1.2;
    const dist = Math.abs(target - m.x.get());
    const speed = Math.max(Math.abs(v), w * 2.6);
    const duration = Math.min(0.42, Math.max(0.22, (3 * dist) / speed));
    animate(m.x, target, { type: "tween", duration, ease: EASE_OUT_CUBIC, onComplete: home });
  };

  /** Flecha "anterior": la del fondo vuelve al frente entrando por la izquierda */
  const bringBack = () => {
    const list = accountsRef.current;
    if (list.length < 2) return;
    haptics.select();
    const prev = (cur.current - 1 + list.length) % list.length;
    const m = motionOf(list[prev].id);
    setCurrent(prev);
    m.pos.jump(0);
    m.enter.jump(1);
    if (reduce) m.x.jump(0);
    else {
      m.x.jump(-width.get() * 1.1);
      animate(m.x, 0, SETTLE);
    }
    settleAll(prev);
  };

  const jumpTo = (i: number) => {
    if (i === cur.current || accountsRef.current.length < 2) return;
    haptics.select();
    const steps = relNow(i);
    for (let k = 0; k < steps; k++) setTimeout(() => throwFront(-1), k * 90);
  };

  // Gesto: arrastre horizontal sobre toda la pila, siempre aplicado a la del frente
  const frontMotion = () => {
    const a = accountsRef.current[cur.current];
    return a ? motionOf(a.id) : null;
  };
  const onPanStart = () => {
    armed.current = false;
    const m = frontMotion();
    if (!m) return;
    m.x.stop();
    animate(m.lift, 1, LIFT);
  };
  const onPan = (_: PointerEvent, info: PanInfo) => {
    const m = frontMotion();
    if (!m) return;
    const w = width.get();
    const x = m.x.get();
    if (accountsRef.current.length < 2) {
      // Una sola tarjeta: resistencia elástica
      m.x.set(x + info.delta.x * (1 - Math.min(Math.abs(x) / (w * 0.5), 0.85)));
      return;
    }
    m.x.set(x + info.delta.x);
    const over = Math.abs(m.x.get()) > w * 0.3;
    if (over !== armed.current) {
      armed.current = over;
      if (over) haptics.threshold();
      else haptics.select();
    }
  };
  const onPanEnd = (_: PointerEvent, info: PanInfo) => {
    const m = frontMotion();
    if (!m) return;
    const w = width.get();
    const dx = m.x.get();
    const v = info.velocity.x;
    const many = accountsRef.current.length >= 2;
    if (many && Math.abs(v) > FLING && (dx === 0 || Math.sign(v) === Math.sign(dx) || Math.abs(dx) < w * 0.15)) {
      throwFront(Math.sign(v), v);
    } else if (many && Math.abs(dx) > w * 0.3) {
      throwFront(Math.sign(dx), v);
    } else {
      animate(m.x, 0, { ...SNAP_BACK, velocity: v });
      animate(m.lift, 0, LIFT);
    }
    armed.current = false;
  };

  return (
    <div
      role="region"
      aria-roledescription="carrusel"
      aria-label="Tus cuentas y tarjetas"
      onKeyDown={(e) => {
        if (!multiple) return;
        if (e.key === "ArrowRight") throwFront(-1);
        if (e.key === "ArrowLeft") bringBack();
      }}
    >
      {/* Todas las tarjetas comparten la misma celda: la altura es la de la más alta */}
      <motion.div
        ref={box}
        // isolate: las capas internas de la pila (z-index) no compiten con modales ni barras
        className="isolate grid select-none"
        style={{ paddingTop: behind * PEEK, touchAction: "pan-y" }}
        onPanStart={reduce || n === 0 ? undefined : onPanStart}
        onPan={reduce || n === 0 ? undefined : onPan}
        onPanEnd={reduce || n === 0 ? undefined : onPanEnd}
      >
        {accounts.map((a, i) => {
          const rel = relOf(i, current);
          const isFlying = flying.includes(a.id);
          const front = rel === 0 && !isFlying;
          const s = stats.get(a.id) ?? { income: 0, expense: 0, net: 0 };
          return (
            <StackCard
              key={a.id}
              m={motionOf(a.id)}
              progress={progress}
              width={width}
              followsDrag={front || isFlying}
              zIndex={isFlying ? 200 + flying.indexOf(a.id) : 100 - rel}
              onClick={front || isFlying ? undefined : () => jumpTo(i)}
            >
              {/* Las de atrás se dibujan en modo vista previa: sin botones enfocables */}
              <div aria-hidden={!front} className="h-full">
                <AccountCard
                  account={a}
                  totalIncome={s.income}
                  totalExpenses={s.expense}
                  totalBalance={s.net}
                  preview={!front}
                  className={cn("h-full", !front && "pointer-events-none")}
                />
              </div>
            </StackCard>
          );
        })}
      </motion.div>

      {/* Controles */}
      <div className="mt-3 flex h-9 flex-nowrap items-center justify-between gap-3">
        {multiple ? (
          <div className="flex min-w-0 items-center gap-0.5">
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={bringBack} aria-label="Tarjeta anterior">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center" role="tablist" aria-label="Elegir tarjeta">
              {accounts.map((a, i) => (
                <button
                  key={a.id}
                  type="button"
                  role="tab"
                  aria-selected={i === current}
                  aria-label={a.name}
                  onClick={() => jumpTo(i)}
                  className="flex h-8 items-center px-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "block h-1.5 rounded-full transition-all duration-300 ease-out-expo",
                      i === current ? "w-5 bg-primary" : "w-1.5 bg-border",
                    )}
                  />
                </button>
              ))}
            </div>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => throwFront(-1)} aria-label="Tarjeta siguiente">
              <ChevronRight className="h-4 w-4" />
            </Button>
            <span className="ml-1 min-w-0 truncate text-[12px] text-muted-foreground" aria-live="polite">
              {accounts[current]?.name}
            </span>
          </div>
        ) : (
          <span />
        )}
        {frontAccount && (frontAccount.card_kind === "credito" || isCreditCard(frontAccount)) ? (
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => navigate(`/cards?id=${frontAccount.id}`)}
          >
            <CalendarDays className="h-4 w-4" /> Ciclo y pagos
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground hover:text-foreground" onClick={onAdd}>
            <Plus className="h-4 w-4" /> Agregar tarjeta
          </Button>
        )}
      </div>
    </div>
  );
};

export default CardCarousel;
