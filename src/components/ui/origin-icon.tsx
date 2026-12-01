import WhatsAppIcon from "@/assets/WhatsAppIcon";
import type { Transaction } from "@/types/transaction";
import { txOrigin } from "@/lib/origin";

/** Distintivo de billetera (Yape morado, Plin turquesa) */
export const WalletBadge = ({ wallet, size = 13 }: { wallet: "yape" | "plin"; size?: number }) => (
  <span
    aria-label={wallet === "yape" ? "Yape" : "Plin"}
    className="inline-grid shrink-0 place-items-center rounded-full font-extrabold leading-none text-white"
    style={{ width: size, height: size, fontSize: size * 0.72, background: wallet === "plin" ? "#00B5C8" : "#742384" }}
  >
    {wallet === "plin" ? "p" : "y"}
  </span>
);

/** Ícono de origen para una fila (nada para "app") */
export const OriginIcon = ({ t, color }: { t: Pick<Transaction, "source" | "description">; color: string }) => {
  const o = txOrigin(t);
  if (o === "whatsapp") return <WhatsAppIcon color={color} />;
  if (o === "yape" || o === "plin") return <WalletBadge wallet={o} />;
  return null;
};
