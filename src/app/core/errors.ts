/**
 * Un codice tecnico corto da mostrare in piccolo sotto i messaggi d'errore,
 * così da uno screenshot si capisce subito cosa è andato storto.
 */
export function errorCode(error: unknown): string {
  const e = error as { code?: string; message?: string; status?: number } | null;
  const parts = [e?.code, e?.status, e?.message].filter((p) => p !== undefined && p !== null && p !== '');
  const text = parts.join(' · ') || String(error);
  return text.length > 160 ? text.slice(0, 157) + '…' : text;
}
