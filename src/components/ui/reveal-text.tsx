import { useContext, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { IOS_EASE, EASE_IN_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { PageEnterContext } from "@/lib/pageEnter";

// Revelado de texto palabra por palabra (estilo motion design), igual que en la app:
// cada palabra sube desde abajo, pasa de desenfocada a nítida y aparece, en cascada.
// Si el texto cambia, las palabras viejas suben y se desvanecen en cascada y las nuevas
// entran detrás.

const WORD_IN = 0.56;
const WORD_OUT = 0.22;
const STAGGER = 0.055;
const STAGGER_OUT = 0.03;
const SWAP_GAP = 0.15;

type Props = {
  text: string;
  className?: string;
  /** Retraso extra en segundos (para que el subtítulo entre después del título) */
  delay?: number;
  /** Si la primera aparición también se revela (por defecto, si la página está entrando) */
  animateFirst?: boolean;
  as?: "span" | "h1" | "h2" | "p";
};

const RevealText = ({ text, className, delay = 0, animateFirst, as = "span" }: Props) => {
  const reduce = useReducedMotion();
  const entering = useContext(PageEnterContext);
  const first = animateFirst ?? entering;
  // El primer texto que se muestre decide si entra animado; los cambios posteriores siempre
  const [initialText] = useState(text);
  const [swapped, setSwapped] = useState(false);
  if (!swapped && text !== initialText) setSwapped(true);

  const Tag = motion[as];
  if (reduce) return <Tag className={className}>{text}</Tag>;

  const words = text.split(" ").filter(Boolean);
  const offset = delay + (swapped ? SWAP_GAP : 0);

  return (
    <Tag className={cn("relative", className)} aria-label={text}>
      <AnimatePresence mode="popLayout" initial={first}>
        <motion.span key={text} className="inline-block" aria-hidden>
          {words.map((w, i) => (
            <motion.span
              key={i}
              className="inline-block will-change-transform"
              initial={{ opacity: 0, y: "0.45em", filter: "blur(9px)" }}
              animate={{
                opacity: 1,
                y: 0,
                filter: "blur(0px)",
                transition: { duration: WORD_IN, delay: offset + i * STAGGER, ease: IOS_EASE },
              }}
              exit={{
                opacity: 0,
                y: "-0.35em",
                filter: "blur(9px)",
                transition: { duration: WORD_OUT, delay: i * STAGGER_OUT, ease: EASE_IN_OUT },
              }}
            >
              {w}
            </motion.span>
          )).flatMap((el, i) => (i < words.length - 1 ? [el, " "] : [el]))}
        </motion.span>
      </AnimatePresence>
    </Tag>
  );
};

export default RevealText;
