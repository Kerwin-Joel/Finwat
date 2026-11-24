import { supabase } from "@/lib/supabase";

// Feedback de usuarios (tabla `feedback`, migración 019). El usuario solo puede insertar
// contenido y leer lo suyo; el estado y la respuesta los pone el equipo desde Supabase.

export type FeedbackKind = "idea" | "problema" | "elogio" | "otro";
export type FeedbackStatus = "nuevo" | "visto" | "en_progreso" | "resuelto" | "descartado";

export interface Feedback {
  id: string;
  kind: FeedbackKind;
  rating: number | null;
  message: string;
  status: FeedbackStatus;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
}

export const FEEDBACK_MAX = 2000;
export const FEEDBACK_MIN = 3;

const friendly = (err: { code?: string; message: string; hint?: string | null }) => {
  if (err.hint === "feedback_rate_limit") return err.message;
  if (err.code === "42P01" || err.code === "PGRST205") return "El buzón de comentarios aún no está disponible. Intenta más tarde.";
  if (/fetch|network/i.test(err.message)) return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
  return "No pudimos enviar tu comentario. Inténtalo de nuevo.";
};

export const sendFeedback = async (input: { kind: FeedbackKind; rating: number | null; message: string; page?: string }) => {
  const { error } = await supabase.from("feedback").insert({
    kind: input.kind,
    rating: input.rating,
    message: input.message.trim(),
    platform: "web",
    page: input.page?.slice(0, 120) ?? null,
    device: typeof navigator === "undefined" ? null : navigator.userAgent.slice(0, 300),
  });
  if (error) throw new Error(friendly(error));
};

export const listMyFeedback = async (): Promise<Feedback[]> => {
  const { data, error } = await supabase
    .from("feedback")
    .select("id, kind, rating, message, status, admin_reply, replied_at, created_at")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(friendly(error));
  return (data ?? []) as Feedback[];
};
