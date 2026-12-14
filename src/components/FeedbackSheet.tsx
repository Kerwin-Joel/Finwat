import { useEffect, useState } from "react";
import { cachedValue, peekValue } from "@/lib/dataCache";
import { useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Bug, Check, Heart, Lightbulb, MessageSquare, Star } from "lucide-react";
import BottomSheet from "@/components/investments/BottomSheet";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Textarea } from "@/components/ui/textarea";
import RevealText from "@/components/ui/reveal-text";
import { celebrate } from "@/lib/celebrate";
import { haptics } from "@/lib/haptics";
import { EASE_OUT, IOS_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import {
  FEEDBACK_MAX,
  FEEDBACK_MIN,
  listMyFeedback,
  sendFeedback,
  type Feedback,
  type FeedbackKind,
  type FeedbackStatus,
} from "@/api/feedbackService";

// Buzón de comentarios: el usuario elige de qué se trata, puntúa (opcional) y escribe.
// Debajo ve lo que ya envió, su estado y la respuesta del equipo si la hay.

const KINDS: { value: FeedbackKind; label: string; icon: typeof Bug; tone: string; placeholder: string }[] = [
  { value: "idea", label: "Idea", icon: Lightbulb, tone: "text-amber-500", placeholder: "¿Qué te gustaría que Finwat hiciera por ti?" },
  { value: "problema", label: "Problema", icon: Bug, tone: "text-rose-500", placeholder: "Cuéntanos qué pasó y qué esperabas que pasara." },
  { value: "elogio", label: "Me gusta", icon: Heart, tone: "text-pink-500", placeholder: "¿Qué es lo que más te gusta de Finwat?" },
  { value: "otro", label: "Otro", icon: MessageSquare, tone: "text-sky-500", placeholder: "Escríbenos lo que quieras." },
];

const RATING_LABEL = ["", "Nada útil", "Poco útil", "Útil", "Muy útil", "Me encanta"];

const STATUS: Record<FeedbackStatus, { label: string; cls: string }> = {
  nuevo: { label: "Enviado", cls: "bg-muted text-muted-foreground" },
  visto: { label: "Leído", cls: "bg-sky-500/12 text-sky-600 dark:text-sky-400" },
  en_progreso: { label: "En progreso", cls: "bg-amber-500/12 text-amber-600 dark:text-amber-400" },
  resuelto: { label: "Resuelto", cls: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" },
  descartado: { label: "Cerrado", cls: "bg-muted text-muted-foreground" },
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" });

const FeedbackSheet = ({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) => {
  const reduce = useReducedMotion();
  const { toast } = useToast();
  const { pathname } = useLocation();

  const [sent, setSent] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState<Feedback[] | null>(null);

  // Historial guardado en memoria: se consulta al abrir la primera vez y tras enviar
  const loadHistory = (force = false) =>
    cachedValue("feedback", listMyFeedback, force)
      .then(setHistory)
      .catch(() => setHistory([]));

  // Al abrir: formulario limpio e historial fresco
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSent(false);
      setKind("idea");
      setRating(null);
      setMessage("");
      setTouched(false);
      setHistory(peekValue<typeof history>("feedback") ?? null);
    }
  }
  useEffect(() => {
    if (open) void loadHistory();
  }, [open]);

  const trimmed = message.trim();
  const error =
    trimmed.length < FEEDBACK_MIN ? "Escribe al menos unas palabras" : trimmed.length > FEEDBACK_MAX ? "Es demasiado largo" : null;
  const current = KINDS.find((k) => k.value === kind)!;

  const send = async () => {
    setTouched(true);
    if (error) {
      haptics.error();
      return;
    }
    setSending(true);
    try {
      await sendFeedback({ kind, rating, message: trimmed, page: pathname });
      await celebrate();
      setSent(true);
      void loadHistory(true);
    } catch (err) {
      toast({ title: "No se envió", description: (err as Error).message, variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  const swap = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 14, filter: "blur(6px)" },
    animate: { opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } },
    exit: reduce ? { opacity: 0 } : { opacity: 0, y: -8 },
    transition: { duration: 0.42, ease: IOS_EASE, opacity: { duration: 0.26, ease: EASE_OUT } },
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Enviar comentarios"
      description="Lo leemos todo. Tus ideas deciden qué construimos."
      footer={
        sent ? (
          <Button size="lg" className="w-full" onClick={() => onOpenChange(false)}>
            Listo
          </Button>
        ) : (
          <ConfirmButton size="lg" className="w-full" onClick={send} loading={sending} loadingText="Enviando…">
            Enviar
          </ConfirmButton>
        )
      }
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {sent ? (
          <motion.div key="sent" {...swap} className="flex flex-col items-center py-6 text-center">
            <motion.div
              initial={reduce ? false : { scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 22 }}
              className="mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
            >
              <Check className="h-8 w-8" strokeWidth={2.4} />
            </motion.div>
            <RevealText as="h2" text="¡Gracias por escribirnos!" animateFirst className="text-[21px] font-bold tracking-[-0.03em]" />
            <p className="mt-2 max-w-xs text-[14px] leading-relaxed text-muted-foreground">
              Recibimos tu comentario. Si te respondemos, lo verás aquí abajo en <span className="font-medium text-foreground">Tus comentarios</span>.
            </p>
          </motion.div>
        ) : (
          <motion.div key="form" {...swap} className="space-y-5 pt-1">
            {/* Tipo */}
            <div role="radiogroup" aria-label="¿De qué se trata?" className="grid grid-cols-4 gap-2">
              {KINDS.map((k) => {
                const active = k.value === kind;
                const Icon = k.icon;
                return (
                  <button
                    key={k.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setKind(k.value)}
                    className={cn(
                      "flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 py-3 text-[12.5px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "border-primary bg-primary/[0.07] text-foreground" : "border-border text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <motion.span
                      animate={reduce ? undefined : { scale: active ? 1.12 : 1 }}
                      transition={{ type: "spring", stiffness: 500, damping: 24 }}
                      className={cn(active ? k.tone : "text-muted-foreground")}
                    >
                      <Icon className="h-[22px] w-[22px]" strokeWidth={1.9} />
                    </motion.span>
                    {k.label}
                  </button>
                );
              })}
            </div>

            {/* Puntuación (opcional) */}
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <span className="text-xs font-medium">¿Qué tan útil te resulta Finwat?</span>
                <span className="text-[11px] text-muted-foreground">{rating ? RATING_LABEL[rating] : "Opcional"}</span>
              </div>
              <div role="radiogroup" aria-label="Puntuación" className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => {
                  const on = rating !== null && n <= rating;
                  return (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      aria-label={`${n} de 5: ${RATING_LABEL[n]}`}
                      onClick={() => setRating(rating === n ? null : n)}
                      className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <motion.span
                        animate={reduce ? undefined : { scale: on ? 1 : 0.9 }}
                        transition={{ type: "spring", stiffness: 520, damping: 22, delay: on ? (n - 1) * 0.03 : 0 }}
                      >
                        <Star
                          className={cn("h-7 w-7 transition-colors duration-200", on ? "fill-amber-400 text-amber-400" : "text-muted-foreground/45")}
                          strokeWidth={1.6}
                        />
                      </motion.span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mensaje */}
            <div className="space-y-1.5">
              <label htmlFor="feedback-message" className="text-xs font-medium">
                Tu comentario
              </label>
              <Textarea
                id="feedback-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onBlur={() => trimmed && setTouched(true)}
                placeholder={current.placeholder}
                maxLength={FEEDBACK_MAX}
                rows={5}
                aria-invalid={(touched && !!error) || undefined}
                aria-describedby="feedback-message-help"
                className={cn("resize-none rounded-2xl text-base", touched && error && "border-orange-500")}
              />
              <div id="feedback-message-help" className="flex justify-between text-[11px]">
                <span className={cn(touched && error ? "text-orange-400" : "text-muted-foreground")} role={touched && error ? "alert" : undefined}>
                  {touched && error ? error : kind === "problema" ? "Si puedes, dinos en qué pantalla pasó." : " "}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {message.length}/{FEEDBACK_MAX}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Historial */}
      {history && history.length > 0 && (
        <section className="mt-6 border-t border-border/60 pt-5" aria-label="Tus comentarios">
          <h3 className="mb-3 text-[15px] font-semibold tracking-[-0.02em]">Tus comentarios</h3>
          <ul className="space-y-2.5">
            {history.map((f, i) => {
              const k = KINDS.find((x) => x.value === f.kind) ?? KINDS[3];
              const Icon = k.icon;
              const st = STATUS[f.status] ?? STATUS.nuevo;
              return (
                <motion.li
                  key={f.id}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.36, ease: IOS_EASE, delay: Math.min(i, 6) * 0.04 }}
                  className="rounded-2xl border border-border/70 bg-card p-3.5"
                >
                  <div className="mb-1.5 flex items-center gap-2 text-[12px] text-muted-foreground">
                    <Icon className={cn("h-3.5 w-3.5", k.tone)} />
                    <span>{k.label}</span>
                    <span aria-hidden>·</span>
                    <span>{fmtDate(f.created_at)}</span>
                    <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", st.cls)}>{st.label}</span>
                  </div>
                  <p className="line-clamp-4 whitespace-pre-line text-[14px] leading-snug">{f.message}</p>
                  {f.admin_reply && (
                    <div className="mt-2.5 rounded-xl bg-primary/[0.06] px-3 py-2.5">
                      <p className="mb-0.5 text-[11px] font-semibold text-primary">Respuesta de Finwat</p>
                      <p className="whitespace-pre-line text-[13.5px] leading-snug">{f.admin_reply}</p>
                    </div>
                  )}
                </motion.li>
              );
            })}
          </ul>
        </section>
      )}
    </BottomSheet>
  );
};

export default FeedbackSheet;
