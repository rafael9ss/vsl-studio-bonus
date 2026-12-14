/** IP e país que a borda da Vercel injeta em toda requisição. */
export function visitor(request: Request): { ip: string; country: string; region: string } {
  const { headers } = request;
  return {
    ip: headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "0.0.0.0",
    country: headers.get("x-vercel-ip-country") ?? "",
    region: headers.get("x-vercel-ip-country-region") ?? "",
  };
}
