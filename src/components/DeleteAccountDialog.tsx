import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { ConfirmButton } from "./ui/confirm-button";
import { useToast } from "../hooks/use-toast";
import { deleteAccount } from "../api/authService";

const WORD = "ELIMINAR";

/**
 * Eliminación de cuenta real (no desactivación), como piden Google Play y Apple 5.1.1(v).
 * Explica qué se borra, pide escribir ELIMINAR y llama a deleteAccount().
 */
const DeleteAccountDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = confirm.trim().toUpperCase() === WORD;

  const close = (o: boolean) => {
    if (busy) return;
    if (!o) {
      setConfirm("");
      setError(null);
    }
    onOpenChange(o);
  };

  const run = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      toast({ title: "Cuenta eliminada", description: "Borramos tu cuenta y todos tus datos." });
      onOpenChange(false);
      navigate("/login", { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar la cuenta. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Eliminar mi cuenta</DialogTitle>
          <DialogDescription>Se borra para siempre y no se puede deshacer.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="space-y-1.5 rounded-2xl border border-destructive/25 bg-destructive/[0.07] p-4">
            <p className="font-semibold">Se eliminará:</p>
            <ul className="space-y-1 text-muted-foreground [&_li]:ml-4 [&_li]:list-disc">
              <li>Tus movimientos, cuentas y tarjetas</li>
              <li>Tus recordatorios y préstamos</li>
              <li>Tus inversiones como inversionista, con sus comprobantes</li>
              <li>Tu perfil, foto, celular y comentarios enviados</li>
            </ul>
          </div>
          <p className="text-muted-foreground">
            Si eres gestor en la inversión de otra persona, esa línea se conserva para ella, sin tus datos. El bot de
            WhatsApp dejará de reconocer tu número.
          </p>
          <div className="space-y-2">
            <Label htmlFor="delete-confirm">Escribe {WORD} para confirmar</Label>
            <Input
              id="delete-confirm"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                setError(null);
              }}
              placeholder={WORD}
              autoComplete="off"
              aria-invalid={!!error}
            />
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
          <ConfirmButton variant="destructive" className="w-full" disabled={!ready} loading={busy} loadingText="Eliminando…" onClick={run}>
            <Trash2 className="mr-2 h-4 w-4" /> Eliminar mi cuenta
          </ConfirmButton>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DeleteAccountDialog;
