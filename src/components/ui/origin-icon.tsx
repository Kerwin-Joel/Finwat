import WhatsAppIcon from "@/assets/WhatsAppIcon";
import FinwatLogo from "@/assets/FinwatLogo";
import type { Transaction } from "@/types/transaction";
import { plinBank, txOrigin } from "@/lib/origin";

/** "y" cursiva de Yape (24×24, con hueco: par-impar) — la misma de Android */
const YAPE_Y = "M15.61 2.00L14.88 2.00L14.88 2.05L14.80 2.15L14.64 2.23L14.39 2.45L14.25 2.52L13.88 2.89L13.81 3.04L13.67 3.23L13.63 3.68L13.47 3.99L13.44 4.17L13.28 4.48L13.25 4.65L13.18 4.77L13.05 5.24L12.89 5.54L12.86 5.82L12.79 5.93L12.66 6.40L12.40 6.90L12.37 7.08L11.87 8.08L11.64 8.33L11.58 8.47L11.19 8.86L10.90 8.99L10.56 8.99L10.20 8.86L10.06 8.63L10.04 8.33L10.14 8.08L10.14 7.74L10.22 7.57L10.24 7.36L10.32 7.18L10.35 6.90L10.51 6.50L10.54 6.22L10.71 5.92L10.72 5.71L10.82 5.46L10.83 5.16L10.90 5.04L10.93 4.86L11.11 4.49L11.11 3.96L11.06 3.84L10.80 3.59L10.51 3.46L9.93 3.47L9.82 3.55L9.69 3.80L9.67 4.59L9.59 4.77L9.56 5.04L9.49 5.16L9.36 5.61L9.20 5.85L9.17 6.01L9.10 6.13L9.09 6.34L9.01 6.51L8.97 6.69L8.81 7.00L8.78 7.18L8.72 7.29L8.70 7.50L8.60 7.74L8.59 8.15L8.52 8.26L8.39 8.73L8.21 9.10L8.23 9.70L8.39 10.01L8.46 10.24L8.76 10.56L8.83 10.71L9.10 10.98L9.33 11.09L10.17 11.09L10.37 10.95L10.66 10.80L10.83 10.58L11.19 10.40L11.48 10.16L11.61 10.16L11.69 10.24L11.71 10.71L11.53 11.08L11.50 11.34L11.34 11.58L11.32 11.77L11.24 11.95L11.21 12.13L10.95 12.63L10.92 12.81L10.79 13.05L10.41 13.33L9.99 13.54L9.82 13.57L9.51 13.73L9.35 13.76L9.15 13.91L8.62 14.17L8.47 14.30L8.04 14.56L7.70 14.88L7.26 15.14L5.92 16.48L5.85 16.63L5.72 16.77L5.46 17.31L5.33 17.45L5.03 18.07L4.90 18.54L4.73 18.84L4.72 19.06L4.62 19.28L4.61 19.44L4.52 19.52L4.52 20.48L4.61 20.54L4.64 20.67L4.94 21.29L5.24 21.60L5.58 21.89L5.64 21.98L7.57 21.98L7.58 21.94L7.68 21.85L8.28 21.56L8.81 21.05L9.02 20.92L9.10 20.75L9.62 20.22L9.69 20.07L10.01 19.73L10.07 19.59L10.40 19.15L10.66 18.62L10.80 18.42L10.83 18.26L11.05 17.84L11.19 17.65L11.22 17.49L11.39 17.18L11.42 17.00L11.58 16.69L11.71 16.22L11.87 15.92L12.00 15.45L12.21 15.03L12.50 14.73L12.92 14.52L13.10 14.49L13.21 14.43L13.39 14.39L13.57 14.31L14.10 14.31L14.35 14.22L14.69 14.22L14.93 14.12L15.17 14.12L15.35 14.04L15.66 14.02L15.90 13.93L16.43 13.93L16.68 13.83L17.11 13.83L17.36 13.73L17.76 13.72L17.87 13.65L18.05 13.62L18.23 13.54L18.57 13.54L18.75 13.46L18.93 13.42L19.15 13.31L19.38 13.10L19.46 13.08L19.46 12.24L19.41 12.23L19.33 12.11L19.20 12.02L19.04 11.98L18.93 11.92L18.75 11.89L18.57 11.81L18.04 11.81L17.79 11.90L17.45 11.90L17.21 12.00L16.68 12.00L16.43 12.10L15.90 12.10L15.66 12.19L15.32 12.19L15.07 12.29L14.83 12.29L14.59 12.39L14.25 12.39L14.07 12.47L13.76 12.49L13.52 12.58L13.20 12.58L13.12 12.55L13.07 12.49L13.05 11.92L13.13 11.74L13.17 11.47L13.23 11.35L13.26 11.17L13.42 10.77L13.46 10.50L13.52 10.38L13.55 10.20L13.62 10.09L13.65 9.91L13.72 9.80L13.75 9.62L13.91 9.22L13.93 8.91L14.01 8.73L14.04 8.55L14.10 8.44L14.14 8.17L14.30 7.76L14.31 7.55L14.39 7.37L14.43 7.10L14.59 6.79L14.61 6.58L14.69 6.40L14.70 6.19L14.78 6.01L14.82 5.74L14.88 5.62L14.91 5.45L15.07 5.04L15.11 4.77L15.17 4.65L15.20 4.48L15.37 4.07L15.38 3.86L15.48 3.62L15.48 3.28L15.56 3.10L15.58 2.89L15.67 2.65L15.67 2.21ZM9.99 15.61L10.06 15.72L10.06 15.85L9.78 16.42L9.75 16.60L9.15 17.79L8.83 18.23L8.57 18.76L8.25 19.10L8.18 19.25L7.11 20.32L6.82 20.45L6.58 20.45L6.47 20.40L6.27 20.17L6.26 19.88L6.17 19.67L6.26 19.44L6.26 19.20L6.77 18.13L6.90 17.99L6.97 17.84L7.19 17.60L7.26 17.45L8.13 16.58L8.28 16.51L8.52 16.29L8.67 16.22L9.01 15.90L9.62 15.59L9.91 15.58Z";

// Estilo de los íconos de notificación de los bancos: anillo redondeado con la marca dentro
const RING = "M6 1.5H18A4.5 4.5 0 0 1 22.5 6V18A4.5 4.5 0 0 1 18 22.5H6A4.5 4.5 0 0 1 1.5 18V6A4.5 4.5 0 0 1 6 1.5ZM6 3A3 3 0 0 0 3 6V18A3 3 0 0 0 6 21H18A3 3 0 0 0 21 18V6A3 3 0 0 0 18 3Z";
const INTERBANK_MARK = "M7 7H17V17H7ZM9.3 9.7L14.8 8.9L14.6 14.9L9.1 15.3Z";
const BANK_STYLE: Record<string, [string, string | null]> = {
  Interbank: ["#00A94F", null],
  BBVA: ["#1464A5", "B"],
  Scotiabank: ["#EC111A", "S"],
  BanBif: ["#0A3D8F", "b"],
  Pichincha: ["#F2A900", "P"],
};

/** Logo del Plin según el banco (Interbank con su marca; los demás, su inicial en el mismo estilo) */
export const BankBadge = ({ bank, size = 13 }: { bank?: string; size?: number }) => {
  const [color, letter] = BANK_STYLE[bank ?? ""] ?? ["#00B5C8", "p"];
  return (
    <svg aria-label={bank ? `Plin ${bank}` : "Plin"} role="img" width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
      <path d={RING} fill={color} fillRule="evenodd" />
      {letter ? (
        <text x="12" y="16.6" textAnchor="middle" fontSize="13" fontWeight="800" fill={color} fontFamily="Plus Jakarta Sans, sans-serif">
          {letter}
        </text>
      ) : (
        <path d={INTERBANK_MARK} fill={color} fillRule="evenodd" />
      )}
    </svg>
  );
};

/** Distintivo de billetera: la "y" de Yape en morado; Plin, el logo de su banco */
export const WalletBadge = ({ wallet, size = 13 }: { wallet: "yape" | "plin"; size?: number }) =>
  wallet === "yape" ? (
    <svg aria-label="Yape" role="img" width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
      <path d={YAPE_Y} fill="#742384" fillRule="evenodd" />
    </svg>
  ) : (
    <BankBadge size={size} />
  );

/** Ícono de origen para una fila (registrado en la app → logo de Finwat) */
export const OriginIcon = ({ t, color }: { t: Pick<Transaction, "source" | "description">; color: string }) => {
  const o = txOrigin(t);
  if (o === "whatsapp") return <WhatsAppIcon color={color} />;
  if (o === "yape") return <WalletBadge wallet="yape" />;
  if (o === "plin") return <BankBadge bank={plinBank(t)} />;
  return <FinwatLogo size={12} />;
};
