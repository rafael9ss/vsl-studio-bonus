/**
 * Lê um tempo digitado por gente: "12:30", "1:02:03", "90" ou "90s".
 * Devolve segundos, ou null quando não dá para entender.
 */
export function parseTime(input: string): number | null {
  const text = input.trim().replace(/s$/i, "").trim();
  if (!/^\d+(:\d{1,2}){0,2}$/.test(text)) return null;
  const parts = text.split(":").map(Number);
  // em "1:75" a pessoa errou a digitação; adivinhar 2:15 esconderia o erro
  if (parts.slice(1).some((part) => part > 59)) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
}
