import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import useAuthStore from "@/stores/authStore";
import FeedbackSheet from "@/components/FeedbackSheet";
import { Button } from "@/components/ui/button";

// Aviso cuando el número de WhatsApp del usuario está vinculado a OTRA cuenta Finwat (p. ej. se
// registró dos veces). Sin esto la app se ve vacía y no se entiende por qué: lo que escribe por
// WhatsApp se guarda en la otra cuenta.
const ProfileIssueBanner = () => {
  const issue = useAuthStore((s) => s.profileIssue);
  const [open, setOpen] = useState(false);
  if (issue !== "phone_taken") return null;
  return (
    <>
      <div role="status" className="mb-4 flex gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-[13.5px] leading-snug">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="space-y-2">
          <p>
            <span className="font-semibold">Tu WhatsApp está vinculado a otra cuenta Finwat.</span> Lo que registres por
            WhatsApp se guarda allí y no aparecerá en esta. Escríbenos y lo unimos.
          </p>
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            Avisar a Finwat
          </Button>
        </div>
      </div>
      <FeedbackSheet open={open} onOpenChange={setOpen} />
    </>
  );
};

export default ProfileIssueBanner;
