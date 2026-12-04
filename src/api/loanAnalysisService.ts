import { supabase } from "@/lib/supabase";
import { sendFeedback } from "./feedbackService";

// Analizar préstamo: los números salen del motor de la base (migración 023: loan_simulate,
// loan_apply_prepayment), los mismos que ven la app Android y el bot de WhatsApp. La IA (chat y
// lectura de cronogramas) vive en la API del bot (VITE_FINWAT_API_URL) y solo explica esos números.

export interface SimPart {
  months: number;
  interest: number;
  end_date: string | null;
  installment?: number;
  mode?: "plazo" | "cuota";
}

export interface LoanSim {
  outstanding: number;
  installment: number;
  insurance: number;
  /** tasa mensual (de la TEA o, si no hay, la que muestra el cronograma) */
  monthly_rate: number;
  remaining: number;
  next_due: string | null;
  next_number: number | null;
  base: SimPart;
  result: SimPart;
  saved_interest: number;
  months_saved: number;
}

export type PrepayMode = "plazo" | "cuota";
export interface SimParams { once?: number; monthly?: number; mode?: PrepayMode }
export interface ChatMsg { role: "user" | "assistant"; text: string }

const API_URL = (import.meta.env.VITE_FINWAT_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";
export const aiAvailable = API_URL.length > 0;

const rpcError = (message: string) =>
  /could not find the function/i.test(message) ? "El análisis de préstamos aún no está activado." : "No se pudo calcular. Intenta de nuevo.";

export const simulate = async (loanId: string, p: SimParams = {}): Promise<LoanSim> => {
  const { data, error } = await supabase.rpc("loan_simulate", {
    p_loan: loanId, p_once: p.once ?? 0, p_monthly: p.monthly ?? 0, p_mode: p.mode ?? "plazo",
  });
  if (error) throw new Error(rpcError(error.message));
  return data as LoanSim;
};

/** Aporte a capital ya pagado en el banco: rehace las cuotas pendientes */
export const applyPrepayment = async (loanId: string, amount: number, mode: PrepayMode, date: string) => {
  const { error } = await supabase.rpc("loan_apply_prepayment", { p_loan: loanId, p_amount: amount, p_mode: mode, p_date: date });
  if (error) throw new Error(rpcError(error.message));
};

/** Plan de aporte mensual + avisos por WhatsApp un día antes de cada cuota */
export const setPlan = async (loanId: string, monthly: number | null, mode: PrepayMode, reminders: boolean) => {
  const { error } = await supabase
    .from("loans")
    .update({ prepay_monthly: monthly, prepay_mode: mode, prepay_reminders: reminders, updated_at: new Date().toISOString() })
    .eq("id", loanId);
  if (error) throw new Error("No se guardó el plan. Intenta de nuevo.");
};

const API_ERRORS: Record<string, string> = {
  no_cronograma: "No encontramos un cronograma de pagos en ese archivo.",
  ilegible: "No pudimos leer bien las cuotas. Prueba con el PDF del banco o una foto más nítida.",
  pocas_cuotas: "Solo vimos una cuota. Sube el cronograma completo.",
  archivo_invalido: "Solo se pueden leer fotos (JPG, PNG) y PDF.",
  archivo_muy_pesado: "Los archivos pesan demasiado. Sube el PDF del banco o capturas más livianas.",
  demasiados_archivos: "Puedes subir hasta 10 archivos por cronograma.",
  demasiadas_solicitudes: "Hiciste muchas consultas seguidas. Intenta en unos minutos.",
  ia_no_disponible: "La IA no está disponible en este momento. Intenta en unos minutos.",
  sin_sesion: "Tu sesión venció. Vuelve a iniciar sesión.",
  sesion_invalida: "Tu sesión venció. Vuelve a iniciar sesión.",
};

const post = async <T,>(path: string, body: unknown): Promise<T> => {
  if (!aiAvailable) throw new Error("La IA aún no está disponible.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error(API_ERRORS.sin_sesion);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("No se pudo conectar. Revisa tu internet e inténtalo de nuevo.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (json.error === "incompleto") throw new Error(`Vimos ${json.seen} de ${json.total} cuotas: sube el cronograma completo (el PDF del banco es lo mejor).`);
    throw new Error(API_ERRORS[json.error] ?? "No se pudo completar. Intenta de nuevo.");
  }
  return json as T;
};

export const chat = async (loanId: string, messages: ChatMsg[]) =>
  (await post<{ answer: string }>(`/api/loans/${loanId}/chat`, { messages: messages.slice(-8) })).answer;

const toBase64 = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("No se pudo leer el archivo."));
    r.readAsDataURL(file);
  });

export const MAX_SCHEDULE_FILES = 10;
const MAX_TOTAL_BYTES = 14 * 1024 * 1024;
const MAX_SIDE = 2400;

/** Achica una foto (lado mayor 2400 px, JPEG) para subir rápido; si no se puede, va tal cual */
const shrinkImage = async (file: File): Promise<{ data: string; mimeType: string }> => {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * k);
    canvas.height = Math.round(bmp.height * k);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.88));
    if (!blob) throw new Error("sin blob");
    return { data: await toBase64(blob), mimeType: "image/jpeg" };
  } catch {
    return { data: await toBase64(file), mimeType: file.type };
  }
};

/**
 * Lee un cronograma con IA y crea el préstamo. Devuelve su id.
 * Acepta varias partes del mismo cronograma (fotos, recortes o PDFs), en orden: así el usuario
 * puede recortar sus datos personales y subir solo la tabla de cuotas.
 */
export const parseSchedule = async (files: File[]): Promise<string> => {
  if (files.length > MAX_SCHEDULE_FILES) throw new Error(API_ERRORS.demasiados_archivos);
  const parts = await Promise.all(files.map((f) =>
    f.type.startsWith("image/") && f.type !== "image/heic" && f.type !== "image/heif"
      ? shrinkImage(f)
      : toBase64(f).then((data) => ({ data, mimeType: f.type || "application/pdf" }))));
  // base64 pesa 4/3 del archivo
  if (parts.reduce((a, p) => a + p.data.length * 0.75, 0) > MAX_TOTAL_BYTES) throw new Error(API_ERRORS.archivo_muy_pesado);
  const r = await post<{ loan_id: string }>("/api/loans/parse-schedule", { files: parts.map((p) => ({ file: p.data, mimeType: p.mimeType })) });
  return r.loan_id;
};

/** "Reportar respuesta" de la IA → buzón de comentarios */
export const reportAnswer = (question: string, answer: string, reason: string) =>
  sendFeedback({
    kind: "problema",
    rating: null,
    message: `Respuesta de IA reportada (préstamos): ${reason}\n\nPregunta: ${question.slice(0, 400)}\n\nRespuesta: ${answer.slice(0, 1400)}`.slice(0, 2000),
    page: "ia/prestamo",
  });
