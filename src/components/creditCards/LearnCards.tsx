import { useEffect, useState, type ReactNode } from "react";
import { motion, useReducedMotion, type Transition } from "framer-motion";
import { CalendarCheck, Layers, Percent, RotateCcw, Scale, Scissors, Wallet, type LucideIcon } from "lucide-react";
import BottomSheet from "@/components/investments/BottomSheet";
import { cn } from "@/lib/utils";
import { EASE_OUT } from "@/lib/motion";

// "Aprende en 1 minuto": cada ficha es una mini animación en 3 pasos, sincronizada con 3 frases
// (como historias: barritas arriba, la frase del paso se ilumina). Educación general sobre cómo
// funciona una tarjeta; no dicen a nadie qué hacer con su dinero.

const STEP_MS = 3600;

type Art = (props: { step: number; t: (delay?: number, duration?: number) => Transition }) => ReactNode;
type Lesson = { id: string; title: string; icon: LucideIcon; tone: string; body: [string, string, string]; Art: Art };

// Colores (SVG): violeta = compras/corte, verde = pago/disponible, ámbar = deuda, rojo = intereses
const C = {
  violet: "fill-violet-400 dark:fill-violet-500",
  violetSoft: "fill-violet-200 dark:fill-violet-500/40",
  green: "fill-emerald-400 dark:fill-emerald-500",
  greenSoft: "fill-emerald-200 dark:fill-emerald-500/40",
  amber: "fill-amber-400",
  red: "fill-red-400 dark:fill-red-500",
  redSoft: "fill-red-200 dark:fill-red-500/40",
  rest: "fill-slate-200 dark:fill-slate-700",
  text: "fill-muted-foreground",
};

const Label = ({ x, y, children, cls = C.text, anchor = "middle", show = true, delay = 0, bold }: { x: number; y: number; children: ReactNode; cls?: string; anchor?: "start" | "middle" | "end"; show?: boolean; delay?: number; bold?: boolean }) => (
  <motion.text
    x={x}
    y={y}
    textAnchor={anchor}
    className={cn("text-[11px]", bold && "font-semibold", cls)}
    initial={false}
    animate={{ opacity: show ? 1 : 0, y: show ? 0 : 4 }}
    transition={{ duration: 0.4, delay: show ? delay : 0, ease: EASE_OUT }}
  >
    {children}
  </motion.text>
);

/** Barra que crece de izquierda a derecha (ancho animado) */
const GrowBar = ({ x, y, w, h = 14, cls, show = true, t }: { x: number; y: number; w: number; h?: number; cls: string; show?: boolean; t: Transition }) => (
  <motion.rect x={x} y={y} height={h} rx={h / 2} className={cls} initial={false} animate={{ width: show ? w : 0 }} transition={t} />
);

// ------------------------------------------------------------------ ilustraciones

const CorteArt: Art = ({ step, t }) => (
  <>
    <rect x={10} y={50} width={280} height={14} rx={7} className={C.rest} />
    <GrowBar x={10} y={50} w={180} cls={C.violetSoft} t={t(0, 1.2)} />
    {[35, 80, 120, 160].map((x, i) => (
      <motion.circle
        key={x}
        className={C.violet}
        initial={{ cx: x, cy: 57, r: 0 }}
        animate={step >= 1 ? { cx: 100, cy: 20, r: 0 } : { cx: x, cy: 57, r: 5 }}
        transition={t(step >= 1 ? i * 0.08 : 0.5 + i * 0.25, step >= 1 ? 0.7 : 0.4)}
      />
    ))}
    <Label x={100} y={88} show={step === 0} delay={0.6}>
      tus compras del mes
    </Label>
    <motion.line
      x1={190}
      x2={190}
      y1={42}
      strokeWidth={3}
      strokeLinecap="round"
      className="stroke-violet-600 dark:stroke-violet-400"
      initial={false}
      animate={{ y2: step >= 1 ? 72 : 42, opacity: step >= 1 ? 1 : 0 }}
      transition={t(0, 0.5)}
    />
    <Label x={190} y={88} show={step >= 1} delay={0.3} cls="fill-violet-700 font-semibold dark:fill-violet-300">
      corte
    </Label>
    <motion.g initial={false} animate={{ opacity: step >= 1 ? 1 : 0, y: step >= 1 ? 0 : 6 }} transition={t(0.6, 0.45)}>
      <rect x={52} y={8} width={96} height={24} rx={12} className="fill-violet-600 dark:fill-violet-500" />
      <text x={100} y={24} textAnchor="middle" className="fill-white text-[11px] font-semibold">
        Total: S/ 600
      </text>
    </motion.g>
    <GrowBar x={192} y={50} w={98} cls={C.violetSoft} show={step >= 2} t={t(0, 0.6)} />
    <motion.circle cx={245} cy={57} className={C.violet} initial={false} animate={{ r: step >= 2 ? 5 : 0 }} transition={t(0.5, 0.4)} />
    <Label x={245} y={30} show={step >= 2} delay={0.7}>
      va al otro mes
    </Label>
  </>
);

const PagoArt: Art = ({ step, t }) => {
  const xToday = step === 0 ? 130 : step === 1 ? 205 : 262;
  return (
    <>
      <rect x={10} y={46} width={120} height={14} rx={7} className={C.violetSoft} />
      <line x1={130} y1={36} x2={130} y2={70} strokeWidth={2.5} className="stroke-violet-600 dark:stroke-violet-400" />
      <Label x={130} y={86} cls="fill-violet-700 dark:fill-violet-300">
        corte
      </Label>
      <GrowBar x={130} y={46} w={150} cls={C.greenSoft} t={t(0.2, 1.1)} />
      <Label x={205} y={36} delay={0.9} show={step === 0}>
        días para pagar
      </Label>
      <motion.g initial={false} animate={{ x: xToday - 130 }} transition={t(0, 1.4)}>
        <path d="M123 22 l7 10 l7 -10 z" className="fill-amber-500" />
        <circle cx={130} cy={53} r={4} className="fill-amber-500" />
      </motion.g>
      <Label x={205} y={18} show={step === 1} delay={0.3} cls="fill-amber-700 dark:fill-amber-300">
        sin intereses si pagas todo
      </Label>
      <motion.g initial={false} animate={{ opacity: step >= 2 ? 1 : 0 }} transition={t(1.2, 0.4)}>
        <circle cx={282} cy={53} r={10} className="fill-emerald-500" />
        <path d="M277 53 l3.5 3.5 l6 -7" fill="none" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="stroke-white" />
      </motion.g>
      <Label x={282} y={86} show={step >= 2} delay={1.3} cls="fill-emerald-700 font-semibold dark:fill-emerald-300" anchor="end">
        fecha de pago
      </Label>
      <Label x={205} y={18} show={step >= 2} delay={1.6} cls="fill-red-600 dark:fill-red-300">
        después: intereses + penalidad
      </Label>
    </>
  );
};

const MinimoArt: Art = ({ step, t }) => (
  <>
    <Label x={10} y={14} anchor="start" bold cls="fill-foreground">
      Pago total
    </Label>
    <rect x={10} y={20} width={280} height={14} rx={7} className={C.rest} />
    <GrowBar x={10} y={20} w={step >= 1 ? 0 : 280} cls={C.amber} t={t(step >= 1 ? 0.2 : 0, 1)} />
    <motion.g initial={false} animate={{ opacity: step >= 1 ? 1 : 0 }} transition={t(1, 0.4)}>
      <circle cx={282} cy={27} r={9} className="fill-emerald-500" />
      <path d="M278 27 l3 3 l5 -6" fill="none" strokeWidth={2} strokeLinecap="round" className="stroke-white" />
    </motion.g>
    <Label x={268} y={14} anchor="end" show={step >= 1} delay={1.1} cls="fill-emerald-700 dark:fill-emerald-300">
      debes S/ 0
    </Label>

    <Label x={10} y={60} anchor="start" bold cls="fill-foreground">
      Pago mínimo
    </Label>
    <rect x={10} y={66} width={280} height={14} rx={7} className={C.rest} />
    <GrowBar x={10} y={66} w={step >= 1 ? 245 : 280} cls={C.amber} t={t(0.2, 1)} />
    <motion.rect x={255} y={66} height={14} rx={7} className={C.red} initial={false} animate={{ width: step >= 2 ? 35 : 0, opacity: step >= 2 ? 1 : 0 }} transition={t(0.6, 0.9)} />
    <Label x={290} y={60} anchor="end" show={step >= 2} delay={0.7} cls="fill-red-600 dark:fill-red-300">
      lo que queda + intereses
    </Label>
    <Label x={150} y={96} show={step === 0} delay={0.3}>
      debes S/ 600 en los dos casos
    </Label>
  </>
);

const TeaArt: Art = ({ step }) => {
  const hs = [22, 26, 30, 35, 41, 48];
  const shown = step === 0 ? 1 : 6;
  return (
    <>
      {hs.map((h, i) => (
        <motion.rect
          key={i}
          x={22 + i * 44}
          width={28}
          rx={5}
          className={i === 0 ? "fill-sky-300 dark:fill-sky-500" : i === 5 && step >= 2 ? C.red : "fill-sky-400/70"}
          initial={false}
          animate={{ height: i < shown ? h + 10 : 0, y: i < shown ? 78 - (h + 10) : 78 }}
          transition={{ duration: 0.45, delay: i < shown ? (i === 0 ? 0 : 0.25 + (i - 1) * 0.3) : 0, ease: EASE_OUT }}
        />
      ))}
      <Label x={36} y={94}>S/ 1,000</Label>
      <Label x={150} y={14} show={step === 1} delay={0.5}>cada mes crece un poco más</Label>
      <Label x={256} y={94} show={step >= 2} delay={0.2} cls="fill-red-600 font-semibold dark:fill-red-300">≈ S/ 1,600</Label>
      <Label x={150} y={14} show={step >= 2} delay={0.4} cls="fill-foreground font-semibold">TEA 60 % = +60 % en un año</Label>
    </>
  );
};

const CuotasArt: Art = ({ step, t }) => (
  <>
    {Array.from({ length: 6 }, (_, i) => (
      <motion.rect
        key={i}
        y={34}
        height={24}
        rx={6}
        initial={false}
        animate={{ x: step === 0 ? 10 + i * 46.7 : 10 + i * 48, width: step === 0 ? 46.7 : 42 }}
        transition={t(0.6, 0.6)}
        className={cn("transition-colors duration-500", step >= 1 && i < 2 ? C.violet : C.violetSoft)}
        style={{ transitionDelay: step >= 1 ? `${600 + i * 350}ms` : "0ms" }}
      />
    ))}
    {Array.from({ length: 6 }, (_, i) => (
      <motion.rect key={`r${i}`} x={10 + i * 48} y={28} width={42} rx={3} className={C.red} initial={false} animate={{ height: step >= 2 ? 6 : 0, opacity: step >= 2 ? 1 : 0 }} transition={t(0.2 + i * 0.1, 0.4)} />
    ))}
    <Label x={150} y={20} show={step === 0} delay={0.1} cls="fill-foreground font-semibold">S/ 1,200 → 6 cuotas de S/ 200</Label>
    <Label x={10} y={78} anchor="start" show={step >= 1} delay={0.8} cls="fill-violet-700 dark:fill-violet-300">pagadas</Label>
    <Label x={290} y={78} anchor="end" show={step >= 1} delay={0.8}>por venir</Label>
    <Label x={150} y={18} show={step >= 2} delay={0.5} cls="fill-red-600 dark:fill-red-300">con intereses, cada cuota trae un extra</Label>
  </>
);

const LineaArt: Art = ({ step, t }) => {
  const debt = step === 0 ? 0 : step === 1 ? 170 : 50;
  return (
    <>
      <rect x={10} y={40} width={280} height={18} rx={9} className={C.greenSoft} />
      <GrowBar x={10} y={40} w={debt} h={18} cls={C.amber} t={t(0.2, 1)} />
      <Label x={150} y={26} show={step === 0} delay={0.2}>tu línea: todo lo que el banco te presta</Label>
      <Label x={95} y={78} show={step === 1} delay={0.7} cls="fill-amber-700 dark:fill-amber-300">compras: debes más</Label>
      <Label x={250} y={78} show={step >= 1} delay={0.7} cls="fill-emerald-700 dark:fill-emerald-300">disponible</Label>
      <Label x={150} y={26} show={step >= 2} delay={0.3} cls="fill-emerald-700 font-semibold dark:fill-emerald-300">pagas → vuelve tu disponible</Label>
    </>
  );
};

const LESSONS: Lesson[] = [
  {
    id: "corte",
    title: "¿Qué es el corte?",
    icon: Scissors,
    tone: "text-violet-600 dark:text-violet-300",
    Art: CorteArt,
    body: [
      "Durante el mes, cada compra con tu tarjeta se va sumando.",
      "El día de corte, el banco cierra la cuenta y suma todo: ese total es tu estado de cuenta.",
      "Lo que compres después del corte ya no entra: va al mes siguiente.",
    ],
  },
  {
    id: "pago",
    title: "¿Qué es la fecha de pago?",
    icon: CalendarCheck,
    tone: "text-emerald-600 dark:text-emerald-300",
    Art: PagoArt,
    body: [
      "Después del corte tienes unos días para pagar lo de tu estado de cuenta.",
      "Mientras pagues todo antes de la fecha, no pagas intereses por esas compras.",
      "La fecha de pago es el último día. Pagar tarde trae intereses, una penalidad y queda en tu historial.",
    ],
  },
  {
    id: "minimo",
    title: "Pago mínimo vs total",
    icon: Scale,
    tone: "text-orange-600 dark:text-orange-300",
    Art: MinimoArt,
    body: [
      "Tu estado de cuenta trae dos montos: el pago total y el pago mínimo (lo indica tu banco).",
      "Con el pago total quedas en cero. Con el mínimo, quedas al día, pero la deuda sigue ahí.",
      "Lo que queda después del mínimo empieza a generar intereses, que suelen ser altos.",
    ],
  },
  {
    id: "tea",
    title: "¿Qué es la TEA?",
    icon: Percent,
    tone: "text-sky-600 dark:text-sky-300",
    Art: TeaArt,
    body: [
      "TEA es la Tasa Efectiva Anual: cuánto crece una deuda en un año por intereses.",
      "Los intereses se suman mes a mes, y cada mes se calculan sobre una deuda más grande.",
      "Con una TEA de 60 %, S/ 1,000 que no pagas podrían volverse unos S/ 1,600 en un año.",
    ],
  },
  {
    id: "cuotas",
    title: "¿Cómo funcionan las cuotas?",
    icon: Layers,
    tone: "text-violet-600 dark:text-violet-300",
    Art: CuotasArt,
    body: [
      "Una compra en cuotas se divide en pagos mensuales iguales.",
      "Cada mes, una cuota entra a tu estado de cuenta, hasta completarlas todas.",
      "Con intereses, cada cuota trae un extra y al final pagas más que el precio. \"Sin intereses\" es solo el precio.",
    ],
  },
  {
    id: "linea",
    title: "Línea y disponible",
    icon: Wallet,
    tone: "text-amber-600 dark:text-amber-300",
    Art: LineaArt,
    body: [
      "La línea es el máximo que el banco te deja usar con tu tarjeta.",
      "Cada compra ocupa parte de tu línea: tu disponible baja.",
      "Cuando pagas, ese espacio se libera y tu disponible vuelve a subir.",
    ],
  },
];

// ------------------------------------------------------------------ reproductor

const LessonPlayer = ({ lesson }: { lesson: Lesson }) => {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0); // reinicia las barritas al repetir
  const done = step >= 2;

  useEffect(() => {
    if (step >= 2) return;
    const id = setTimeout(() => setStep((s) => s + 1), STEP_MS);
    return () => clearTimeout(id);
  }, [step, run]);

  const t = (delay = 0, duration = 0.8): Transition => (reduce ? { duration: 0 } : { delay, duration, ease: EASE_OUT });
  const { Art } = lesson;

  return (
    <div className="space-y-4">
      {/* Barritas de progreso, como historias, y repetir */}
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={`${run}-${i}`} className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
              <motion.span
                className="block h-full rounded-full bg-foreground/70"
                initial={{ width: i < step ? "100%" : "0%" }}
                animate={{ width: i <= step ? "100%" : "0%" }}
                transition={i === step && !reduce && step < 2 ? { duration: STEP_MS / 1000, ease: "linear" } : { duration: i === step ? 0.3 : 0 }}
              />
            </span>
          ))}
        </div>
        <motion.button
          type="button"
          onClick={() => {
            setStep(0);
            setRun((r) => r + 1);
          }}
          className="flex h-8 items-center gap-1 rounded-full bg-muted px-2.5 text-[11.5px] font-medium"
          animate={{ opacity: done ? 1 : 0.45 }}
          transition={{ duration: 0.3 }}
          aria-label="Repetir animación"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Repetir
        </motion.button>
      </div>

      <div className="rounded-2xl bg-muted/50 px-3 py-4">
        <svg key={run} viewBox="0 0 300 100" className="w-full" role="img" aria-label={lesson.body[step]}>
          <Art step={step} t={t} />
        </svg>
      </div>

      <ol className="space-y-1">
        {lesson.body.map((b, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => setStep(i)}
              className={cn(
                "flex w-full gap-2.5 rounded-xl px-2 py-2 text-left text-[14px] leading-relaxed transition-[opacity,background-color] duration-500",
                i === step ? "bg-muted/60 opacity-100" : i < step ? "opacity-70" : "opacity-40",
              )}
              aria-current={i === step ? "step" : undefined}
            >
              <motion.span
                className={cn(
                  "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                  i <= step ? "bg-primary text-primary-foreground dark:bg-brand dark:text-background" : "bg-muted text-muted-foreground",
                )}
                animate={i === step && !reduce ? { scale: [1, 1.15, 1] } : { scale: 1 }}
                transition={{ duration: 0.5 }}
              >
                {i + 1}
              </motion.span>
              <span>{b}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
};

const LearnCards = () => {
  const [open, setOpen] = useState<Lesson | null>(null);
  return (
    <>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {LESSONS.map((l, i) => (
          <motion.button
            key={l.id}
            type="button"
            onClick={() => setOpen(l)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05, duration: 0.35, ease: EASE_OUT }}
            whileTap={{ scale: 0.96 }}
            className="flex w-[128px] shrink-0 flex-col items-start gap-2 rounded-2xl bg-muted/70 p-3 text-left text-[12.5px] font-medium leading-snug focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <l.icon className={cn("h-5 w-5", l.tone)} aria-hidden="true" />
            {l.title}
            <span className="text-[11px] font-normal text-muted-foreground">Ver animación</span>
          </motion.button>
        ))}
      </div>
      <BottomSheet open={open !== null} onOpenChange={(o) => !o && setOpen(null)} title={open?.title ?? ""}>
        {open && <LessonPlayer key={open.id} lesson={open} />}
      </BottomSheet>
    </>
  );
};

export default LearnCards;
