import { useLocation, useOutlet } from "react-router-dom";
import BottomNav from "./BottomNav";
import SideNav from "./SideNav";
import ProfileIssueBanner from "./ProfileIssueBanner";
import { motion, AnimatePresence, useReducedMotion, type Variants } from "framer-motion";
import { useEffect, useLayoutEffect, useState } from "react";
import useAuthStore from "@/stores/authStore";
import useCategoryStore from "@/stores/categoryStore";
import { EASE_IN_OUT, IOS_EASE, routeDepth } from "@/lib/motion";
import { PageEnterContext } from "@/lib/pageEnter";

// Transiciones de página, las mismas de la app:
//  · Push (abrir un detalle): entra desde la derecha con sombra; la de atrás se corre un
//    tercio y se oscurece. Pop (volver): exactamente lo inverso, y vuelves a donde estabas.
//  · Pestañas: la actual sube un poco y se desvanece rápido; la nueva sube desde abajo
//    pasando de desenfocada a nítida (como el texto de un motion design).
// La página que sale se "despega" del flujo (popLayout) para que ambas se vean a la vez, y
// conserva su contenido (useOutlet congelado) mientras se va.

type Dir = "none" | "push" | "pop" | "tab";
type Nav = { dir: Dir; dy: number };

/** Dónde dejaste cada página (para volver al mismo punto, como iOS) */
const scrolls = new Map<string, number>();

const PUSH = { duration: 0.5, ease: IOS_EASE };
const DIM = "brightness(0.86)";
const RELEASE = { filter: "none", zIndex: "auto" } as const;

const variants: Variants = {
  initial: ({ dir }: Nav) =>
    dir === "push"
      ? { x: "100%", y: 0, opacity: 1, filter: "brightness(1)", zIndex: 2 }
      : dir === "pop"
        ? { x: "-30%", y: 0, opacity: 1, filter: DIM, zIndex: 0 }
        : { x: 0, y: 26, opacity: 0, filter: "blur(10px)", zIndex: 1 },
  // Al terminar, la página suelta filtro y capa: un `filter` o `z-index` que se quede puesto
  // atrapa a los modales `position: fixed` de la página (quedarían debajo de la barra inferior
  // y sin cubrir la pantalla). Con x/y en 0, framer deja `transform: none`.
  enter: ({ dir }: Nav) =>
    dir === "push" || dir === "pop"
      ? { x: 0, y: 0, opacity: 1, filter: "brightness(1)", transition: PUSH, transitionEnd: RELEASE }
      : {
          x: 0,
          y: 0,
          opacity: 1,
          filter: "blur(0px)",
          transition: {
            opacity: { duration: 0.34, delay: 0.06, ease: [0.22, 1, 0.36, 1] },
            y: { duration: 0.56, delay: 0.06, ease: IOS_EASE },
            filter: { duration: 0.56, delay: 0.06, ease: IOS_EASE },
          },
          transitionEnd: RELEASE,
        },
  // `dy` compensa el salto de scroll: la que sale se queda visualmente donde estaba
  exit: ({ dir, dy }: Nav) =>
    dir === "push"
      ? { x: "-30%", y: [dy, dy], filter: DIM, zIndex: 0, transition: PUSH }
      : dir === "pop"
        ? { x: "100%", y: [dy, dy], filter: "brightness(1)", zIndex: 2, transition: PUSH }
        : {
            y: [dy, dy - 13],
            opacity: 0,
            zIndex: 0,
            transition: { duration: 0.18, ease: EASE_IN_OUT, y: { duration: 0.26, ease: IOS_EASE } },
          },
};

const AppLayout = () => {
  const location = useLocation();
  const outlet = useOutlet();
  const path = location.pathname;
  const reduce = useReducedMotion();
  const { user } = useAuthStore();
  const { loadCustomCategories } = useCategoryStore();

  useEffect(() => {
    if (user?.id) loadCustomCategories(user.id);
  }, [user?.id]);

  // Dirección del cambio y scroll: cada página recuerda dónde la dejaste (como iOS)
  // (estado derivado de la ruta: se recalcula en el mismo render en que cambia)
  const [nav, setNav] = useState<Nav & { path: string; target: number }>({ path, dir: "none", dy: 0, target: 0 });
  if (nav.path !== path) {
    const dFrom = routeDepth(nav.path);
    const dTo = routeDepth(path);
    const dir: Dir = dTo > dFrom ? "push" : dTo < dFrom ? "pop" : "tab";
    const before = typeof window === "undefined" ? 0 : window.scrollY;
    scrolls.set(nav.path, before);
    const target = dir === "pop" ? (scrolls.get(path) ?? 0) : 0;
    setNav({ path, dir, dy: target - before, target });
  }

  useEffect(() => {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  }, []);
  useLayoutEffect(() => {
    window.scrollTo({ top: nav.target, behavior: "instant" });
  }, [nav]);

  const custom: Nav = { dir: nav.dir, dy: nav.dy };
  const depth = routeDepth(path);

  // Páginas con layout propio de escritorio usan todo el ancho; el resto, una columna cómoda
  const wide = path === "/" || path.startsWith("/investments");

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-background pb-28 text-foreground md:pb-10 md:pl-[84px] lg:pl-[248px]">
      <SideNav />
      <div
        className={`relative mx-auto min-h-[80dvh] max-w-md ${
          wide ? "md:max-w-3xl lg:max-w-6xl" : "md:max-w-2xl"
        }`}
      >
        <AnimatePresence mode="popLayout" initial={false} custom={custom}>
          <motion.main
            key={path}
            custom={custom}
            variants={reduce ? undefined : variants}
            initial={reduce ? { opacity: 0 } : "initial"}
            animate={reduce ? { opacity: 1 } : "enter"}
            exit={reduce ? { opacity: 0 } : "exit"}
            style={depth > 0 ? { boxShadow: "-18px 0 36px -24px rgba(0,0,0,0.35)" } : undefined}
            className="relative min-h-[80dvh] bg-background px-4 pt-[max(1rem,env(safe-area-inset-top))] md:px-8 md:pt-8 lg:px-10"
          >
            {path === "/" && <ProfileIssueBanner />}
            <PageEnterContext.Provider value={custom.dir !== "pop"}>{outlet}</PageEnterContext.Provider>
          </motion.main>
        </AnimatePresence>
      </div>
      <BottomNav />
    </div>
  );
};

export default AppLayout;
