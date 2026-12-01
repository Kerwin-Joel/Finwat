import type { Transaction } from "@/types/transaction";

// De dónde vino cada movimiento (igual que Android: FinanceComponents.kt → txOrigin).
// Los Yapes detectados antes de la migración 021 se guardaron con source = "import".

export type Origin = "whatsapp" | "yape" | "plin" | "app";

export const ORIGINS: { value: Origin; label: string }[] = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "yape", label: "Yape" },
  { value: "plin", label: "Plin" },
  { value: "app", label: "App" },
];

export const txOrigin = (t: Pick<Transaction, "source" | "description">): Origin => {
  const d = t.description ?? "";
  if (t.source === "whatsapp") return "whatsapp";
  if (t.source === "yape" || (t.source === "import" && /^yape/i.test(d))) return "yape";
  if (t.source === "plin" || (t.source === "import" && /^plin/i.test(d))) return "plin";
  return "app";
};

/** Banco de un Plin, guardado al final de la descripción: "Plin de Ana (Interbank)" */
export const plinBank = (t: Pick<Transaction, "description">): string | undefined =>
  /\((Interbank|BBVA|Scotiabank|BanBif|Pichincha)\)\s*$/.exec(t.description ?? "")?.[1];
