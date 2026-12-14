import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import FinwatLogo from "@/assets/FinwatLogo";
import { LEGAL } from "@/lib/legal";

/** Página pública de texto legal: se lee sin iniciar sesión (Google Play pide URLs públicas) */
const LegalPage = ({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) => (
  <div className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto w-full max-w-2xl px-4 pb-20 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-2 text-[15px] font-bold tracking-[-0.02em]">
          <FinwatLogo size={22} /> Finwat
        </Link>
        <Link to="/" className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm text-muted-foreground hover:bg-muted">
          <ArrowLeft className="h-4 w-4" /> Volver
        </Link>
      </div>
      <h1 className="mt-8 text-[28px] font-bold leading-tight tracking-[-0.035em]">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Actualizado el {LEGAL.updated}</p>
      {intro && <p className="mt-5 text-[15px] leading-relaxed">{intro}</p>}
      <div className="legal-prose mt-6 space-y-6 text-[15px] leading-relaxed">{children}</div>
      <p className="mt-10 border-t border-border/60 pt-5 text-sm text-muted-foreground">
        ¿Dudas? Escríbenos a{" "}
        <a className="font-semibold text-foreground underline-offset-2 hover:underline" href={`mailto:${LEGAL.contactEmail}`}>
          {LEGAL.contactEmail}
        </a>
        .{" "}
        <Link className="underline-offset-2 hover:underline" to={LEGAL.privacyPath}>Privacidad</Link> ·{" "}
        <Link className="underline-offset-2 hover:underline" to={LEGAL.termsPath}>Términos</Link> ·{" "}
        <Link className="underline-offset-2 hover:underline" to={LEGAL.deletePath}>Eliminar cuenta</Link>
      </p>
    </div>
  </div>
);

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2">
    <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{title}</h2>
    <div className="space-y-2 text-foreground/85 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1">{children}</div>
  </section>
);

export default LegalPage;
