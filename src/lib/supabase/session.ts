// R6: sessão expirada (erro "JWT expired").
// Quando o computador dorme ou a aba fica muito tempo parada, o token de acesso vence antes
// de o Supabase renová-lo sozinho. A tela ficava vazia. Agora: renova a sessão e tenta de novo uma vez.
import type { SupabaseClient } from "@supabase/supabase-js";

export function isExpiredSessionError(err: { message?: string; code?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || "").toLowerCase();
  return err.code === "PGRST301" || err.code === "PGRST303" || msg.includes("jwt expired") || msg.includes("invalid jwt");
}

/** Roda a consulta; se a sessão tiver vencido, renova e roda mais uma vez. */
export async function withFreshSession<T extends { error: { message?: string; code?: string } | null }>(
  supabase: SupabaseClient,
  run: () => PromiseLike<T>,
): Promise<T> {
  const first = await run();
  if (!isExpiredSessionError(first.error)) return first;
  const { error } = await supabase.auth.refreshSession();
  if (error) return first;
  return run();
}
