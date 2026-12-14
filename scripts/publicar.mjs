/**
 * Coloca o painel e o player na internet, na conta Vercel da pessoa:
 *
 *   npm run publicar
 *
 * Rode de novo sempre que atualizar a ferramenta.
 */
import { aviso, buscar, conferirNode, executar, feito, gravarEnv, lerEnv } from "./instalador/comum.mjs";
import { publicarNaVercel } from "./instalador/vercel.mjs";

await executar(async () => {
  conferirNode();
  const env = lerEnv();
  const site = await publicarNaVercel({
    nome: "vsl-studio",
    variaveis: {
      VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
      ...(env.VITE_TIMEZONE ? { VITE_TIMEZONE: env.VITE_TIMEZONE } : {}),
    },
  });
  gravarEnv({ VITE_PAINEL_URL: site });

  // 404 é a resposta certa para um vídeo que não existe: prova que a API fala com o banco
  const api = await buscar(`${site}/api/config/conferencia-da-instalacao`).catch(() => null);
  if (api?.status === 404 && (await api.json().catch(() => ({}))).error === "not_found") feito("o player consegue falar com o banco");
  else aviso("o player ainda não respondeu. Espere um minuto e rode `npm run diagnostico`.");

  console.log(`\nPRONTO. Painel: ${site}\nAbra, entre, cadastre um vídeo e copie o código da aba “Instalar”.\n`);
});
