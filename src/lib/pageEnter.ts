import { createContext } from "react";

/** true si la página está entrando (pestaña o push); false al volver atrás a ella */
export const PageEnterContext = createContext(true);
