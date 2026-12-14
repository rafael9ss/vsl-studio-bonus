/**
 * Aceita o que a pessoa realmente cola nesse campo — link completo, link de
 * Shorts, link curto, ou o ID puro — e devolve só o ID de 11 caracteres que
 * o player do YouTube espera.
 *
 * Sem isso, colar `youtube.com/shorts/aqz-KE-bpKQ?feature=share` (nem
 * "v=", que é o único caso que o texto de ajuda menciona) faz o player
 * simplesmente não carregar, sem nenhum erro visível.
 */
export function extractYoutubeId(input: string): string {
  const value = input.trim();
  if (!value) return "";

  let url: URL | null = null;
  try {
    url = new URL(value.includes("://") ? value : `https://${value}`);
  } catch {
    url = null;
  }

  // não parece uma URL: assume que já é o ID
  if (!url || !/youtu/i.test(url.hostname)) return value;

  const fromQuery = url.searchParams.get("v");
  if (fromQuery) return fromQuery;

  // youtu.be/ID · /shorts/ID · /embed/ID · /live/ID · /v/ID
  const segments = url.pathname.split("/").filter(Boolean);
  const last = segments[segments.length - 1];
  if (last) return last;

  return value;
}

/** Para campos de texto: só troca pelo ID quando o link já está completo. */
export function typedYoutubeId(input: string): string {
  const id = extractYoutubeId(input);
  return isYoutubeId(id) ? id : input.trim();
}

export function isYoutubeId(value: string): boolean {
  return /^[\w-]{11}$/.test(value);
}
