import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { X, ChevronRight, ChevronLeft, Wallet, MessageCircle, BarChart2, Shield, Check, Plus } from "lucide-react";
import { Button } from "./ui/button";
import RevealText from "./ui/reveal-text";
import { EASE_OUT, IOS_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";

// Guía de uso (se muestra al entrar, cada 7 días hasta completarla). Sigue el lenguaje de la
// app: fondo marino translúcido, tarjeta redondeada, puntos de progreso como los del carrusel,
// títulos que se revelan palabra por palabra y pasos que se deslizan según la dirección.
// Se dibuja en <body> (portal): así queda por encima de todo (barra inferior, tarjetas…) y
// cubre la pantalla completa aunque la página que la abre esté animándose.

type Step = {
  icon: React.ReactNode;
  tone: string;
  title: string;
  description: string;
  action: { label: string; hint: string } | null;
};

const steps: Step[] = [
  {
    icon: <Wallet className="h-8 w-8" strokeWidth={1.8} />,
    tone: "bg-primary/10 text-primary",
    title: "Bienvenido a Finwat",
    description: "Tu gestor financiero personal. Registra tus ingresos y gastos en segundos, desde la app o por WhatsApp.",
    action: null,
  },
  {
    icon: <Plus className="h-8 w-8" strokeWidth={1.8} />,
    tone: "bg-primary/10 text-primary",
    title: "Registra un movimiento",
    description: 'Toca "Agregar" en la pantalla principal. Ingresa el monto, la descripción, la categoría y la fecha. ¡Listo!',
    action: { label: "Entendido, lo haré", hint: "Confirma que entendiste cómo registrar un movimiento" },
  },
  {
    icon: <MessageCircle className="h-8 w-8" strokeWidth={1.8} />,
    tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    title: "Usa WhatsApp",
    description:
      'También puedes registrar movimientos escribiéndole a Finwat por WhatsApp. Por ejemplo: "Gasté 50 soles en taxi" y lo registramos automáticamente.',
    action: { label: "Genial, lo usaré", hint: "Confirma que entendiste cómo usar WhatsApp" },
  },
  {
    icon: <BarChart2 className="h-8 w-8" strokeWidth={1.8} />,
    tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    title: "Revisa tu balance",
    description:
      'En la pantalla principal verás tu balance con tus ingresos y gastos. En "Movimientos" puedes filtrar, buscar y editar cualquier registro.',
    action: { label: "Perfecto, entendido", hint: "Confirma que entendiste cómo ver tu balance" },
  },
  {
    icon: <Shield className="h-8 w-8" strokeWidth={1.8} />,
    tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    title: "Tus datos están seguros",
    description: "Tu información financiera es privada y solo tú puedes verla. Finwat protege tus datos con cifrado.",
    action: null,
  },
];

const ONBOARDING_KEY = "finwat_onboarding_last_shown";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const OnboardingModal = () => {
  const reduce = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const [[currentStep, dir], setStep] = useState<[number, number]>([0, 1]);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    let lastShown: string | null = null;
    try {
      lastShown = localStorage.getItem(ONBOARDING_KEY);
    } catch {
      /* sin almacenamiento: se muestra */
    }
    const shouldShow = !lastShown || Date.now() - parseInt(lastShown) > SEVEN_DAYS_MS;
    if (!shouldShow) return;
    const timer = setTimeout(() => setIsOpen(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  const close = () => {
    try {
      localStorage.setItem(ONBOARDING_KEY, Date.now().toString());
    } catch {
      /* sin almacenamiento */
    }
    setIsOpen(false);
  };

  // Mientras está abierta: sin scroll detrás y Escape la cierra
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  const step = steps[currentStep];
  const isLast = currentStep === steps.length - 1;
  const requiresConfirmation = !!step.action;

  const handleNext = () => {
    if (requiresConfirmation && !confirmed) return;
    setConfirmed(false);
    if (isLast) close();
    else setStep([currentStep + 1, 1]);
  };

  const handleBack = () => {
    setConfirmed(false);
    setStep([currentStep - 1, -1]);
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="onboarding"
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.15 : 0.25 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#050a1c]/60 px-4 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] backdrop-blur-[2px]"
        >
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 18 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
            transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 380, damping: 34 }}
            className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-border/70 bg-card p-6 pt-5 shadow-float"
          >
            {/* Progreso + saltar */}
            <div className="mb-5 flex h-11 items-center justify-between">
              <span className="w-11" aria-hidden />
              <div className="flex items-center gap-1.5" aria-label={`Paso ${currentStep + 1} de ${steps.length}`}>
                {steps.map((_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "block h-1.5 rounded-full transition-all duration-300 ease-out-expo",
                      i === currentStep ? "w-5 bg-primary" : i < currentStep ? "w-1.5 bg-primary/45" : "w-1.5 bg-border",
                    )}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Saltar guía"
                className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-[18px] w-[18px]" />
              </button>
            </div>

            {/* Contenido del paso: entra desde el lado hacia donde avanzas */}
            <div className="relative min-h-[212px]">
              <AnimatePresence mode="popLayout" initial={false} custom={dir}>
                <motion.div
                  key={currentStep}
                  custom={dir}
                  variants={{
                    in: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * 36, filter: "blur(6px)" }),
                    show: { opacity: 1, x: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } },
                    out: (d: number) => (reduce ? { opacity: 0 } : { opacity: 0, x: d * -36, filter: "blur(6px)" }),
                  }}
                  initial="in"
                  animate="show"
                  exit="out"
                  transition={{ duration: 0.42, ease: IOS_EASE, opacity: { duration: 0.26, ease: EASE_OUT } }}
                  className="flex flex-col items-center text-center"
                >
                  <div className={cn("mb-4 flex h-16 w-16 items-center justify-center rounded-[20px]", step.tone)}>{step.icon}</div>
                  <RevealText
                    as="h2"
                    text={step.title}
                    animateFirst
                    className="text-[21px] font-bold tracking-[-0.03em]"
                  />
                  <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{step.description}</p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Confirmación del paso */}
            <AnimatePresence initial={false}>
              {requiresConfirmation && (
                <motion.div
                  key={`confirm-${currentStep}`}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.3, ease: EASE_OUT }}
                  className="overflow-hidden"
                >
                  <div className="pb-4 pt-4">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={confirmed}
                      data-haptic="toggle"
                      onClick={() => setConfirmed(!confirmed)}
                      className={cn(
                        "flex min-h-[52px] w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        confirmed ? "border-primary bg-primary/[0.06] text-foreground" : "border-border bg-muted/40 text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200",
                          confirmed ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
                        )}
                      >
                        <motion.span
                          initial={false}
                          animate={{ scale: confirmed ? 1 : 0, opacity: confirmed ? 1 : 0 }}
                          transition={{ type: "spring", stiffness: 520, damping: 30 }}
                        >
                          <Check className="h-3.5 w-3.5" strokeWidth={3} />
                        </motion.span>
                      </span>
                      <span className="text-[14px] font-medium">{step.action?.label}</span>
                    </button>
                    <p
                      className={cn(
                        "mt-2 text-center text-[12px] text-muted-foreground transition-opacity duration-200",
                        confirmed && "opacity-0",
                      )}
                    >
                      {step.action?.hint}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Navegación */}
            <div className={cn("flex gap-3", !requiresConfirmation && "pt-4")}>
              {currentStep > 0 && (
                <Button variant="outline" size="icon" onClick={handleBack} aria-label="Paso anterior" className="shrink-0">
                  <ChevronLeft />
                </Button>
              )}
              <Button onClick={handleNext} disabled={requiresConfirmation && !confirmed} className="flex-1">
                {isLast ? "¡Empezar!" : "Siguiente"}
                {!isLast && <ChevronRight />}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

export default OnboardingModal;
