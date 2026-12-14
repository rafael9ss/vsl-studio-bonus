import { readFileSync } from "node:fs";

/**
 * Lê o .env sem nenhuma dependência.
 *
 * Variáveis já presentes no ambiente têm prioridade — é assim que dá para
 * rodar os scripts na Netlify ou num CI sem arquivo nenhum.
 */
export function loadEnv(): void {
  try {
    const raw = readFileSync(new URL("../.env", import.meta.url), "utf8");
    for (const line of raw.split("\n")) {
      const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (!match) continue;
      const [, key, value] = match;
      if (key && !process.env[key]) process.env[key] = value!.replace(/^["']|["']$/g, "");
    }
  } catch {
    // sem .env: assume variáveis exportadas no ambiente
  }
  // o endereço do projeto é um só; no .env ele aparece uma vez
  if (!process.env.SUPABASE_URL && process.env.VITE_SUPABASE_URL) process.env.SUPABASE_URL = process.env.VITE_SUPABASE_URL;
}

/**
 * Devolve os valores na mesma ordem dos nomes pedidos, já como `string` — o
 * tipo mapeado existe para que `const [a, b] = requireEnv(...)` não venha
 * como `string | undefined` e obrigue a checar de novo o que já foi checado.
 */
export function requireEnv<const T extends readonly string[]>(...names: T): { [K in keyof T]: string } {
  loadEnv();

  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(`Faltam variáveis no .env: ${missing.join(", ")}. Rode: npm run instalar`);
    process.exit(1);
  }

  return names.map((name) => process.env[name]!) as { [K in keyof T]: string };
}
