/** "51987654321" → "+51 987 654 321" (para mostrar; en la base se guarda solo con dígitos). Igual que Android. */
export const displayPhone = (raw?: string | null): string | null => {
  const d = raw?.replace(/\D/g, "") ?? "";
  if (!d) return null;
  if (d.length === 9 && d.startsWith("9")) return `+51 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return d.length === 11 && d.startsWith("51") ? `+51 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : `+${d}`;
};
