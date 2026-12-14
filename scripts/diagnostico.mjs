/**
 * Diz o que está funcionando e o que fazer com o que não está:
 *
 *   npm run diagnostico
 *
 * Só lê. Não mostra nenhuma chave.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Parada, RAIZ, apiSupabase, aviso, buscar, conferirNode, etapa, executar, feito, lerEnv, parar } from "./instalador/comum.mjs";

await executar(async () => {
  etapa("Computador");
  conferirNode();
  feito(`Node.js ${process.versions.node}`);
  if (!existsSync(join(RAIZ, ".env"))) parar("o arquivo .env ainda não existe. Rode `npm run instalar`.");
  const env = lerEnv();
  const faltam = ["SUPABASE_PROJECT_REF", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"].filter((n) => !env[n]);
  if (faltam.length) parar(`a instalação não terminou (falta ${faltam.join(", ")}). Rode \`npm run instalar\`.`);
  feito(".env preenchido");

  etapa("Projeto no Supabase");
  if (!env.SUPABASE_ACCESS_TOKEN) aviso("SUPABASE_ACCESS_TOKEN vazio: tudo continua funcionando, mas ele é preciso para atualizar");
  else {
    try {
      const projeto = await apiSupabase(env.SUPABASE_ACCESS_TOKEN)("GET", `/projects/${env.SUPABASE_PROJECT_REF}`);
      if (projeto.status === "ACTIVE_HEALTHY") feito("ligado");
      else aviso(`estado: ${projeto.status}. Se estiver pausado, abra https://supabase.com/dashboard/project/${env.SUPABASE_PROJECT_REF} e clique em “Resume project”`);
    } catch (erro) {
      if (!(erro instanceof Parada)) throw erro;
      aviso(erro.message);
    }
  }
  const banco = spawnSync(process.execPath, ["scripts/check.ts"], { cwd: RAIZ, stdio: "inherit" });
  if (banco.status !== 0) process.exitCode = 1;

  etapa("Na internet");
  const site = env.VITE_PAINEL_URL;
  if (!site) return aviso("ainda não publicado: o player só funciona neste computador. Para publicar: npm run publicar\n");
  for (const [nome, caminho, certo] of [
    ["painel", "/", 200],
    ["player (e.js)", "/e.js", 200],
    ["player falando com o banco", "/api/config/conferencia-da-instalacao", 404],
  ]) {
    const r = await buscar(`${site}${caminho}`, {}, 2).catch(() => null);
    if (r?.status === certo) feito(nome);
    else {
      process.exitCode = 1;
      aviso(`${nome}: respondeu ${r?.status ?? "nada"}. Rode \`npm run publicar\` de novo.`);
    }
  }
  console.log("");
});
